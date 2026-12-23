// 联网搜索接口：替换 WIKI_API 与解析逻辑即可接入其他搜索服务
const WIKI_API = 'https://zh.wikipedia.org/w/api.php'

export interface SearchResult {
  title: string
  snippet: string
  url: string
}

function stripHtml(text: string): string {
  return text.replace(/<[^>]*>/g, '').replace(/&quot;/g, '"').replace(/&amp;/g, '&').trim()
}

export async function searchWeb(query: string, signal?: AbortSignal): Promise<SearchResult[]> {
  const q = query.trim()
  if (!q) return []
  const url = `${WIKI_API}?action=query&list=search&srsearch=${encodeURIComponent(q)}&srlimit=8&format=json&origin=*`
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

export function resultsToContext(results: SearchResult[]): string {
  return results
    .map(r => `${r.title}：${r.snippet.slice(0, 80)}`)
    .join('；')
    .slice(0, 400)
}
