import type { ScriptModelConfig } from '../types'

// 用户定义的 14 个概念联想维度：关键词相关性不再依赖字面重合，而取决于是否落在概念网络中
export const CONCEPT_DIMENSIONS = [
  '分类', '属于什么', '在哪里', '包含什么', '同类', '特征',
  '拆解后的内涵', '由什么组成', '有什么经历', '文化内涵',
  '代表什么', '与什么绑定', '可以由什么引申', '可以引申出什么',
] as const
export type ConceptDimension = typeof CONCEPT_DIMENSIONS[number]

export interface ConceptTerm {
  term: string
  dimension: ConceptDimension
  reason: string
}

export interface ConceptNetwork {
  core: string
  terms: ConceptTerm[]
  source: 'model' | 'local'
}

// 本地常识概念图谱：覆盖高频主题域，即使联网/模型暂不可用也具备「汉堡 → 番茄片/麦当劳/美国/披萨」这类语义联想
const LOCAL_GRAPH: Array<{ match: RegExp; map: Partial<Record<ConceptDimension, string[]>> }> = [
  {
    match: /汉堡|三明治|热狗|快餐/,
    map: {
      '由什么组成': ['汉堡胚', '番茄片', '酸黄瓜', '牛肉饼', '鸡肉饼', '生菜', '芝士片', '洋葱圈', '沙拉酱', '薯条'],
      '包含什么': ['鸡肉汉堡', '牛肉汉堡', '双层汉堡', '芝士汉堡', '素食汉堡', '薯条', '可乐'],
      '属于什么': ['快餐', '西式快餐', '街头美食', '美式快餐', '垃圾食品'],
      '分类': ['鸡肉汉堡', '牛肉汉堡', '芝士汉堡', '汉堡的种类'],
      '在哪里': ['汉堡店', '麦当劳', '肯德基', '快餐店', '美国', '街角小店'],
      '同类': ['披萨', '肉夹馍', '三明治', '热狗', '炸鸡', '薯条', '冰淇淋'],
      '与什么绑定': ['麦当劳', '肯德基', '可乐', '薯条', '美国', '快餐', '外卖'],
      '特征': ['美味', '多汁', '松软', '金黄', '层次分明', '香气', '汉堡的味道', '汉堡的形状', '汉堡的样子'],
      '有什么经历': ['吃汉堡', '点餐', '排队', '外带', '咬下第一口'],
      '拆解后的内涵': ['汉堡的来历', '汉堡的种类', '汉堡的形状', '汉堡的味道', '汉堡的样子', '汉堡的做法'],
      '可以引申出什么': ['汉堡的来历', '汉堡的种类', '快餐文化', '美国文化', '便利', '汉堡的味道'],
      '可以由什么引申': ['美国', '移民', '快餐', '麦当劳', '肯德基'],
      '代表什么': ['快餐', '美国', '便利', '饱腹', '美味'],
      '文化内涵': ['快餐文化', '美国文化', '街头饮食', '汉堡的来历'],
    },
  },
  {
    match: /披萨|肉夹馍|面|饺子|火锅|蛋糕|面包|冰淇淋|咖啡|茶| rice|米饭|早餐/,
    map: {
      '由什么组成': ['面饼', '番茄酱', '芝士', '肉馅', '蔬菜', '酱料'],
      '属于什么': ['快餐', '小吃', '主食', '街头美食'],
      '同类': ['汉堡', '披萨', '肉夹馍', '三明治', '炸鸡', '薯条'],
      '在哪里': ['小店', '街边摊', '餐馆', '厨房', '餐桌'],
      '特征': ['美味', '香气', '温热', '松软', '酥脆'],
      '与什么绑定': ['可乐', '外卖', '朋友', '午餐'],
      '拆解后的内涵': ['来历', '种类', '做法', '形状', '味道'],
      '可以引申出什么': ['家乡味', '手艺', '烟火气'],
    },
  },
  {
    match: /书店|书|阅读|图书馆/,
    map: {
      '由什么组成': ['书页', '书脊', '封面', '书签', '书架', '台灯'],
      '包含什么': ['旧书', '新书', '画册', '字典', '信纸'],
      '属于什么': ['文化空间', '知识场所', '安静的角落'],
      '在哪里': ['街角', '老街', '阁楼', '窗边', '书架旁'],
      '同类': ['图书馆', '报刊亭', '咖啡馆', '旧货店'],
      '与什么绑定': ['安静', '纸香', '回忆', '台灯', '雨夜'],
      '特征': ['安静', '怀旧', '纸页泛黄', '墨香', '沉静'],
      '有什么经历': ['翻书', '整理书架', '读到一页', '合上书'],
      '拆解后的内涵': ['书店的来历', '旧书的故事', '阅读的意义'],
      '可以引申出什么': ['记忆', '时间', '告别', '保存'],
      '代表什么': ['知识', '安静', '过去'],
      '文化内涵': ['阅读文化', '旧书文化', '城市记忆'],
    },
  },
  {
    match: /雨|雪|夜|黄昏|清晨|季节|时间/,
    map: {
      '在哪里': ['街道', '窗边', '屋檐下', '巷口', '站台'],
      '同类': ['晨光', '暮色', '微风', '薄雾', '积水'],
      '与什么绑定': ['伞', '灯光', '倒影', '安静', '脚步'],
      '特征': ['安静', '湿润', '清凉', '朦胧', '缓慢'],
      '有什么经历': ['等雨停', '走过积水', '收起伞'],
      '可以引申出什么': ['等待', '告别', '回忆', '新的开始'],
      '代表什么': ['时间流逝', '安静', '过渡'],
    },
  },
]

function isCleanConceptTerm(raw: string): boolean {
  const s = raw.replace(/[（(].*?[)）]/g, '')
    .replace(/[【】\[\]《》「」:：,，、。!！?？"'’“”\d]/g, '')
    .replace(/\s+/g, '').trim()
  if (s.length < 2 || s.length > 16) return false
  if (/免费|在线|下载|资源|百度|贴吧|知乎|官网|招聘|价格|多少钱|图片|视频|电影|电视剧|小说|游戏|百科|词条|攻略|排行榜|最新|推荐|字幕|影评|海报|剧照|拍摄|取景|运镜|镜头|机位|光线|色调|转场|特效|http|www|\.com|\.cn/.test(s)) return false
  if (/^(的|了|在|和|与|或|把|被|让|从|向|往)|(的|了|着|过|在|和|与|或|把|被|让)$/.test(s)) return false
  return /[\u4e00-\u9fa5A-Za-z]/.test(s)
}

export function buildLocalConceptNetwork(
  theme: string,
  specificContent = '',
  mood = ''
): ConceptNetwork {
  const core = theme.trim().slice(0, 24)
  const context = `${theme} ${specificContent} ${mood}`
  const terms: ConceptTerm[] = []
  const seen = new Set<string>()
  const add = (term: string, dimension: ConceptDimension, reason: string) => {
    const t = term.trim()
    if (!isCleanConceptTerm(t) || seen.has(t)) return
    seen.add(t)
    terms.push({ term: t, dimension, reason })
  }
  for (const entry of LOCAL_GRAPH) {
    if (!entry.match.test(context)) continue
    for (const [dim, list] of Object.entries(entry.map) as Array<[ConceptDimension, string[]]>) {
      list.forEach(t => add(t, dim, `${core}在「${dim}」维度上的常见关联`))
    }
  }
  // 任何主题都具备的「拆解后的内涵」维度：来历/种类/形状/味道/样子等概念短语
  const conceptPhrases = [
    `${core}的来历`, `${core}的种类`, `${core}的形状`, `${core}的味道`,
    `${core}的样子`, `${core}的做法`, `${core}的故事`, `${core}的文化`,
  ]
  conceptPhrases.forEach(t => add(t, '拆解后的内涵', `对「${core}」的概念拆解与延伸提问`))
  return { core, terms, source: 'local' }
}

const CONCEPT_SYSTEM_PROMPT = `你是资深概念语义分析师与分镜编剧顾问。
你的任务不是做字面拆词，而是围绕给定主题建立「概念语义网络」，找出所有与它在语义、类属、组成、场景、文化、引申上强相关的关键词。

必须严格覆盖以下 14 个维度，每个维度给 3–8 个词：
${CONCEPT_DIMENSIONS.join('、')}

硬性要求：
1. 相关性看语义关系，不看字面重合。例如「汉堡」的强相关词包括：汉堡胚、番茄片、酸黄瓜、麦当劳、肯德基、快餐、炸鸡、薯条、可乐、美味、吃汉堡、汉堡的来历、汉堡的种类、鸡肉汉堡、牛肉汉堡、汉堡的形状、汉堡的味道、汉堡的样子、汉堡店、披萨、肉夹馍、美国、冰淇淋。
2. 词可以是具象物件、动作、情绪、场景、关系，也可以是「XX的来历/种类/形状/味道/样子」这类概念短语，或地域、品牌、时代、文化词；不要拘泥于名词。
3. 每个词必须给出所属维度与一句简短理由（10–24 字），说明它与主题的具体语义联系。
4. 排除检索噪声：免费、在线、下载、资源、贴吧、图片、视频、电影、攻略、百科、运镜、光线、色调、镜头等；排除明显脱离主题或凭空出现的突发道具。
5. 总计输出 60–120 个互不重复的词，尽量包含与主题字面完全不重叠但概念强相关的词。
6. 严格只输出一个 JSON 对象，不要任何解释或 markdown 之外的文字：
{"core":"主题","terms":[{"term":"词","dimension":"维度名","reason":"语义理由"}]}`

export async function requestConceptNetwork(
  config: ScriptModelConfig,
  theme: string,
  specificContent = '',
  mood = '',
  signal?: AbortSignal
): Promise<ConceptNetwork | null> {
  if (!config.apiKey?.trim() || !config.model?.trim()) return null
  const base = config.baseUrl.replace(/\/+$/, '')
  const endpoint = /\/chat\/completions$/.test(base) ? base : `${base}/chat/completions`
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), Math.min(config.timeoutMs, 120000))
  const onAbort = () => controller.abort()
  signal?.addEventListener('abort', onAbort)
  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${config.apiKey}` },
      body: JSON.stringify({
        model: config.model,
        temperature: 0.8,
        messages: [
          { role: 'system', content: CONCEPT_SYSTEM_PROMPT },
          { role: 'user', content: [
            `主题：${theme}`,
            specificContent ? `具体内容：${specificContent}` : '',
            mood ? `情绪基调：${mood}` : '',
            '请按 14 个维度输出完整概念语义网络 JSON。',
          ].filter(Boolean).join('\n') },
        ],
      }),
      signal: controller.signal,
    })
    if (!res.ok) return null
    const json = await res.json() as { choices?: Array<{ message?: { content?: string } }> }
    const content = json?.choices?.[0]?.message?.content
    if (!content) return null
    const fenced = content.match(/```(?:json)?\s*([\s\S]*?)```/i)
    const body = (fenced ? fenced[1] : content).trim()
    const start = body.indexOf('{')
    const end = body.lastIndexOf('}')
    if (start < 0 || end <= start) return null
    const parsed = JSON.parse(body.slice(start, end + 1)) as { terms?: unknown }
    if (!Array.isArray(parsed.terms)) return null
    const seen = new Set<string>()
    const terms: ConceptTerm[] = []
    for (const item of parsed.terms) {
      const obj = item as Record<string, unknown>
      const term = typeof obj?.term === 'string' ? obj.term.trim() : ''
      const dim = typeof obj?.dimension === 'string' ? obj.dimension.trim() : ''
      const reason = typeof obj?.reason === 'string' ? obj.reason.trim() : ''
      if (!isCleanConceptTerm(term) || seen.has(term)) continue
      if (!(CONCEPT_DIMENSIONS as readonly string[]).includes(dim)) continue
      seen.add(term)
      terms.push({ term, dimension: dim as ConceptDimension, reason: reason.slice(0, 60) })
    }
    if (terms.length < 20) return null
    return { core: theme.trim(), terms, source: 'model' }
  } catch {
    return null
  } finally {
    clearTimeout(timer)
    signal?.removeEventListener('abort', onAbort)
  }
}

function bigrams(text: string): string[] {
  const clean = text.replace(/[^\u4e00-\u9fa5a-zA-Z0-9]/g, '')
  const out: string[] = []
  for (let i = 0; i < clean.length - 1; i++) out.push(clean.slice(i, i + 2))
  return out
}

// 概念网络相关度：维度命中即强相关，允许与主题字面完全不重叠（番茄片/麦当劳/美国/披萨）
export function conceptRelevance(term: string, network?: ConceptNetwork | null): number {
  if (!network || !network.terms.length) return 0
  const exact = network.terms.find(t => t.term === term)
  if (exact) return 12
  const grams = new Set(bigrams(term))
  let best = 0
  for (const item of network.terms) {
    if (item.term.includes(term) || term.includes(item.term)) {
      best = Math.max(best, 9)
      continue
    }
    const itemGrams = bigrams(item.term)
    if (!itemGrams.length || !grams.size) continue
    const shared = itemGrams.filter(g => grams.has(g)).length
    if (shared >= 2) best = Math.max(best, 7)
    else if (shared === 1) best = Math.max(best, 4)
  }
  return best
}

export function conceptDimensionOf(term: string, network?: ConceptNetwork | null): ConceptDimension | null {
  return network?.terms.find(t => t.term === term)?.dimension || null
}

// 按 14 个维度交织输出，保证词池覆盖分类/组成/同类/场所/特征/内涵/引申等全部角度
export function interleaveByConcept(terms: string[], network?: ConceptNetwork | null): string[] {
  if (!network) return terms
  const buckets = new Map<ConceptDimension, string[]>()
  const rest: string[] = []
  for (const term of terms) {
    const dim = term === network.core ? '分类' : conceptDimensionOf(term, network)
    if (dim) buckets.set(dim, [...(buckets.get(dim) || []), term])
    else rest.push(term)
  }
  const dims = CONCEPT_DIMENSIONS.filter(d => buckets.get(d)?.length)
  const out: string[] = []
  let remaining = dims.reduce((n, d) => n + (buckets.get(d)?.length || 0), 0)
  while (remaining > 0) {
    for (const d of dims) {
      const item = buckets.get(d)?.shift()
      if (item) { out.push(item); remaining-- }
    }
  }
  return [...out, ...rest]
}
