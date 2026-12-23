// 联网搜索：优先使用国内可达的 JSONP 联想接口（不受浏览器 CORS 限制），
// 再尝试维基百科 API；任一来源成功即返回，全部失败时抛出明确错误。
export interface SearchResult {
  title: string
  snippet: string
  url: string
}

function stripHtml(text: string): string {
  return text
    .replace(/<[^>]*>/g, '')
    .replace(/&quot;/g, '"').replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .trim()
}

let jsonpSeq = 0

// 通过 <script> 加载 JSONP，绕过纯前端静态站的跨域限制
function fetchJsonp<T>(
  url: string,
  callbackParam: string,
  signal?: AbortSignal,
  timeoutMs = 2600
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    if (signal?.aborted) { reject(new Error('已取消')); return }
    const callbackName = `__sbJsonp_${Date.now()}_${++jsonpSeq}`
    const script = document.createElement('script')
    script.charset = 'utf-8'
    script.async = true
    let settled = false
    const cleanup = () => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      signal?.removeEventListener('abort', onAbort)
      delete (window as unknown as Record<string, unknown>)[callbackName]
      script.remove()
    }
    const onAbort = () => { cleanup(); reject(new Error('已取消')) }
    const timer = setTimeout(() => { cleanup(); reject(new Error('联网检索超时')) }, timeoutMs)
    ;(window as unknown as Record<string, unknown>)[callbackName] = (data: T) => {
      cleanup()
      resolve(data)
    }
    script.onerror = () => { cleanup(); reject(new Error('联网检索接口不可用')) }
    signal?.addEventListener('abort', onAbort, { once: true })
    script.src = `${url}${url.includes('?') ? '&' : '?'}${callbackParam}=${callbackName}`
    document.head.appendChild(script)
  })
}

interface BaiduSuggest {
  q?: string
  s?: string[]
}

interface YoudaoEntry {
  entry?: string
  explain?: string
}

interface YoudaoSuggest {
  data?: { entries?: YoudaoEntry[] }
}

interface BingSuggest {
  AS?: {
    Results?: Array<{ Suggests?: Array<{ Txt?: string }> }>
  }
}

function toResults(terms: string[], explain?: (term: string) => string): SearchResult[] {
  return Array.from(new Set(terms.map(stripHtml).filter(Boolean))).map(title => ({
    title,
    snippet: explain ? explain(title) : title,
    url: `https://www.baidu.com/s?wd=${encodeURIComponent(title)}`,
  }))
}

// 百度搜索联想：必须显式 ie=utf-8，否则默认 GBK 编码在浏览器 JSONP 中解码为中文乱码
async function searchBaiduSuggest(q: string, signal?: AbortSignal): Promise<SearchResult[]> {
  const data = await fetchJsonp<BaiduSuggest>(
    `https://suggestion.baidu.com/su?wd=${encodeURIComponent(q)}&ie=utf-8`,
    'cb',
    signal
  )
  if (!data || !Array.isArray(data.s)) throw new Error('百度联想返回为空')
  return toResults(data.s.filter(s => s !== q))
}

// 必应搜索联想：第三个独立来源，中文 UTF-8 编码，补充百度/有道未覆盖的搭配词
async function searchBingSuggest(q: string, signal?: AbortSignal): Promise<SearchResult[]> {
  const data = await fetchJsonp<BingSuggest>(
    `https://api.bing.com/qsonhs.aspx?type=cb&q=${encodeURIComponent(q)}`,
    'cb',
    signal
  )
  const terms = (data?.AS?.Results || []).flatMap(r => (r.Suggests || []).map(s => s.Txt || ''))
  if (!terms.length) throw new Error('必应联想返回为空')
  return toResults(terms.filter(s => s !== q))
}

// 有道搜索联想：第二个独立联网来源，提供词条与释义
async function searchYoudaoSuggest(q: string, signal?: AbortSignal): Promise<SearchResult[]> {
  const data = await fetchJsonp<YoudaoSuggest>(
    `https://dict.youdao.com/suggest?num=20&ver=3.0&doctype=json&le=zh&q=${encodeURIComponent(q)}`,
    'callback',
    signal
  )
  const entries = data?.data?.entries || []
  const terms = entries.map(e => e.entry || '').filter(Boolean)
  if (!terms.length) throw new Error('有道联想返回为空')
  const explains = new Map(entries.map(e => [e.entry || '', e.explain || '']))
  return toResults(terms.filter(t => t !== q), t => explains.get(t) || t)
}

// 维基百科 API：作为海外网络环境下的补充来源
async function searchWikipedia(q: string, signal?: AbortSignal): Promise<SearchResult[]> {
  const url = `https://zh.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(q)}&srlimit=8&format=json&origin=*`
  const res = await fetch(url, { signal })
  if (!res.ok) throw new Error(`搜索服务返回 ${res.status}`)
  const json = await res.json()
  const list: Array<{ title: string; snippet: string }> = json?.query?.search || []
  return list.map(item => ({
    title: stripHtml(item.title),
    snippet: stripHtml(item.snippet),
    url: `https://zh.wikipedia.org/wiki/${encodeURIComponent(item.title.replace(/ /g, '_'))}`,
  }))
}

// 单源快速检索：任一来源成功即返回，供剧本/分镜阶段轻量参考使用
export async function searchWeb(query: string, signal?: AbortSignal): Promise<SearchResult[]> {
  const q = query.trim()
  if (!q) return []
  const sources = [searchBaiduSuggest, searchBingSuggest, searchYoudaoSuggest, searchWikipedia]
  let lastError: unknown = null
  for (const source of sources) {
    if (signal?.aborted) return []
    try {
      const results = await source(q, signal)
      if (results.length) return results
    } catch (e) {
      lastError = e
    }
  }
  throw lastError instanceof Error ? lastError : new Error('联网检索失败')
}

// 维基百科兜底源加短超时，避免海外接口不可达时拖慢整轮检索
function searchWikipediaBounded(q: string, signal?: AbortSignal, timeoutMs = 2200): Promise<SearchResult[]> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  const onAbort = () => controller.abort()
  signal?.addEventListener('abort', onAbort, { once: true })
  return searchWikipedia(q, controller.signal).finally(() => {
    clearTimeout(timer)
    signal?.removeEventListener('abort', onAbort)
  })
}

// 多重网络检索：同一检索词并发汇聚多个独立来源，交叉验证相关性并扩大关键词覆盖
export async function searchWebMultiSource(
  query: string,
  signal?: AbortSignal,
  includeWikipedia = false
): Promise<SearchResult[]> {
  const q = query.trim()
  if (!q) return []
  const sources: Array<(q: string, signal?: AbortSignal) => Promise<SearchResult[]>> = [
    searchBaiduSuggest, searchBingSuggest, searchYoudaoSuggest,
  ]
  if (includeWikipedia) sources.push(searchWikipediaBounded)
  const settled = await Promise.allSettled(sources.map(source => source(q, signal)))
  const merged: SearchResult[] = []
  const seen = new Set<string>()
  let succeeded = 0
  settled.forEach(item => {
    if (item.status !== 'fulfilled') return
    succeeded++
    item.value.forEach(r => {
      const key = r.title.trim()
      if (!key || seen.has(key)) return
      seen.add(key)
      merged.push(r)
    })
  })
  if (!succeeded) throw new Error('联网检索失败')
  return merged
}

export function resultsToContext(results: SearchResult[]): string {
  return results
    .map(r => `${r.title}：${r.snippet.slice(0, 80)}`)
    .join('；')
    .slice(0, 400)
}
