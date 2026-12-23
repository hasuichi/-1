import type { ScriptModelConfig } from '../types'

// 用户定义的 14 个概念联想维度：关键词相关性不再依赖字面重合，而取决于是否落在概念网络中
export const CONCEPT_DIMENSIONS = [
  '分类', '属于什么', '在哪里', '包含什么', '同类', '特征',
  '拆解后的内涵', '由什么组成', '有什么经历', '文化内涵',
  '代表什么', '与什么绑定', '可以由什么引申', '可以引申出什么',
] as const
// 细化维度：用于地域文化、历史沿革、人物作品、技艺机理、生理本能与议题型联想，全部归入概念网络判定
export const CONCEPT_DIMENSIONS_EXT = [
  '上位文化归属', '历史沿革', '地理与地标', '机构与场所', '方言与风土', '饮食与物产',
  '人物与作家', '经典文学与作品', '戏曲与艺术', '当代节目与衍生作品', '城市职能与象征',
  '城市发展与变迁', '市井性格', '技艺与技法', '制作与部件', '发声与机理', '学习门槛与适合人群',
  '感官意象与典故', '上位艺术类别', '身心价值与审美', '传承与现代境遇', '同类技艺与近邻', '议题与提问',
  '身体器官与机能', '生理需求与本能', '盛装器具', '饮水来源', '饮用方式', '行为风险与反应', '外文与别称',
] as const
export const ALL_CONCEPT_DIMENSIONS: readonly string[] = [...CONCEPT_DIMENSIONS, ...CONCEPT_DIMENSIONS_EXT]
export type ConceptDimension = typeof ALL_CONCEPT_DIMENSIONS[number]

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
  {
    match: /北京|故宫|胡同|天安门|地坛|老舍|王府井/,
    map: {
      '上位文化归属': ['北京文化', '中国文化', '首都', '中华文化'],
      '历史沿革': ['北京历史', '三朝古都', '开国大典', '老北京', '北京的发展', '北京的变化'],
      '地理与地标': ['北京地理', '北京胡同', '大兴机场', '天安门', '故宫', '王府井', '圆明园', '北海公园', '天坛', '地坛', '故宫博物院'],
      '机构与场所': ['故宫博物院', '北京的博物馆', '政治中心', '文化中心'],
      '方言与风土': ['北京话', '北京风土人情', '地道', '老北京', '北京人的个性'],
      '饮食与物产': ['北京豆汁'],
      '人物与作家': ['北京人', '老舍'],
      '经典文学与作品': ['北京经典文学', '《我与地坛》', '老舍'],
      '戏曲与艺术': ['京剧'],
      '当代节目与衍生作品': ['节目《故宫来了》', '《故宫来了》'],
      '城市职能与象征': ['首都', '政治中心', '文化中心', '天安门'],
      '城市发展与变迁': ['北京的发展', '北京的变化', '大兴机场'],
      '市井性格': ['北京人的个性', '地道', '北京话', '北京风土人情'],
      '文化内涵': ['北京文化', '中国文化', '人文', '北京历史', '北京风土人情'],
      '同类': ['中国文化', '古都', '老北京'],
      '在哪里': ['北京', '北京胡同', '王府井', '故宫', '天坛', '地坛'],
    },
  },
  {
    match: /古琴|抚琴|琴音|古筝|高山流水|民乐|五声音阶/,
    map: {
      '同类技艺与近邻': ['弹古筝', '古筝', '抚琴', '中国古典音乐'],
      '技艺与技法': ['弹古琴', '抚琴', '古琴技法', '弹古琴的难度', '手指灵活', '怎么学弹古琴'],
      '制作与部件': ['古琴制作', '琴弦', '琴身', '琴徽'],
      '发声与机理': ['古琴发声原理', '琴弦', '琴音', '余音绕梁'],
      '感官意象与典故': ['古琴的琴音像什么', '琴音', '余音绕梁', '高山流水'],
      '上位艺术类别': ['古琴曲', '中国古典音乐', '民乐', '乐器', '音乐', '五声音阶'],
      '身心价值与审美': ['陶冶情操', '高雅', '优雅', '典雅', '手指灵活', '古琴的好处', '为什么要弹古琴'],
      '历史沿革': ['古琴的来历', '古琴的发展', '古琴如何传承', '古琴在现代的境遇'],
      '学习门槛与适合人群': ['什么人适合弹古琴', '弹古琴的难度', '怎么学弹古琴', '谁弹古琴'],
      '议题与提问': ['什么人适合弹古琴', '为什么要弹古琴', '什么时候可以弹古琴', '谁弹古琴', '怎么学弹古琴', '古琴的琴音像什么', '古琴如何传承', '古琴的好处'],
      '当代节目与衍生作品': ['《琴师》', '琴师'],
      '有什么经历': ['抚琴', '弹古琴', '学琴', '听琴'],
      '由什么组成': ['琴弦', '琴身', '琴徽', '琴音'],
      '代表什么': ['高雅', '典雅', '中国古典音乐', '高山流水'],
      '文化内涵': ['中国古典音乐', '高山流水', '陶冶情操', '古琴如何传承'],
    },
  },
  {
    match: /喝|饮水|饮|奶茶|泡茶|喝茶|喝水|渴|drink|^水$|^茶$|^吃$/,
    map: {
      '饮用方式': ['喝', '吃', '饮', '豪饮', '喝酒', '喝汤', '正在喝', '不喝', '你喝', '我喝', 'drink'],
      '身体器官与机能': ['嘴', '舌头', '牙', '食道', '消化系统'],
      '生理需求与本能': ['健康', '生命', '本能', '能量', '营养', '干', '渴', '饥渴'],
      '盛装器具': ['杯子', '瓶子', '壶'],
      '饮水来源': ['井', '河水', '海水', '水', '含水量'],
      '饮食与物产': ['水', '热水', '奶茶', '茶', '鱼'],
      '行为风险与反应': ['噎', '吐', '不喝', '干', '渴'],
      '外文与别称': ['drink', '饮'],
      '有什么经历': ['打水', '泡茶', '端水', '倒水', '舔', '吐', '喝', '吃', '饮'],
      '议题与提问': ['怎么喝', '喝什么好', '为什么喝', '不喝', '你喝', '我喝'],
      '属于什么': ['动作', '饮', 'drink'],
      '与什么绑定': ['杯子', '瓶子', '壶', '嘴', '渴', '健康', '消化系统'],
      '由什么组成': ['水', '含水量', '茶', '奶茶'],
      '代表什么': ['生命', '本能', '健康', '能量', '营养'],
      '文化内涵': ['泡茶', '茶', '喝酒', '奶茶'],
    },
  },
]

function isCleanConceptTerm(raw: string, allowSingle = false): boolean {
  // 保留书名号内的作品名与问句语义，只剥除无关标点
  const s = raw.replace(/[【】\[\]"'’“”]/g, '')
    .replace(/[，,、。；;：:]/g, '')
    .replace(/\s+/g, '').trim()
  if (s.length < (allowSingle ? 1 : 2) || s.length > 22) return false
  // 仅拦截真正的检索垃圾，不拦截人名、作品名、节目名或议题型短语
  if (/免费|在线观看|在线播放|完整版|下载|网盘|资源|百度|贴吧|知乎|官网|招聘|价格|多少钱|字幕|影评|剧照|拍摄|取景|运镜|机位|布光|色调|转场|特效|http|www|\.com|\.cn|全集|磁力|迅雷/.test(s)) return false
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
    // 概念网络中的单字语义词（水、茶、嘴、牙、壶、井、鱼、干、渴等）须保留
    if (!isCleanConceptTerm(t, true) || seen.has(t)) return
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

const CONCEPT_SYSTEM_PROMPT = `你是资深概念语义分析师、文化研究者与分镜编剧顾问。
你的任务不是做字面拆词，而是围绕给定主题建立「概念语义网络」，找出所有与它在语义、类属、组成、场景、文化、历史、人物作品、技艺机理、审美价值与引申上强相关的关键词。

必须严格覆盖以下全部维度（基础 14 维 + 细化 23 维），每个维度给 2–6 个词：
${ALL_CONCEPT_DIMENSIONS.join('、')}

硬性要求：
1. 相关性看语义关系，不看字面重合。例如「汉堡」的强相关词包括：汉堡胚、番茄片、酸黄瓜、麦当劳、肯德基、快餐、炸鸡、薯条、可乐、美味、吃汉堡、汉堡的来历、汉堡的种类、鸡肉汉堡、牛肉汉堡、汉堡的形状、汉堡的味道、汉堡的样子、汉堡店、披萨、肉夹馍、美国、冰淇淋。
2. 地域文化类示例：「北京」强相关词包括北京文化、中国文化、北京历史、人文、北京人、北京地理、北京豆汁、北京胡同、大兴机场、天安门、故宫、北京话、首都、老北京、地道、王府井、政治中心、文化中心、开国大典、三朝古都、圆明园、北京的博物馆、北京的发展、北京的变化、北京风土人情、北海公园、天坛、地坛、在北京创作的《我与地坛》、老舍、北京经典文学、京剧、故宫博物院、节目《故宫来了》、北京人的个性。
3. 技艺文化类示例：「弹古琴」强相关词包括弹古筝、古琴技法、古琴制作、古琴发声原理、古琴的琴音像什么、高山流水、古琴曲、五声音阶、中国古典音乐、民乐、乐器、音乐、陶冶情操、高雅、优雅、典雅、手指灵活、什么人适合弹古琴、弹古琴的难度、古琴的来历、古琴的发展、古琴如何传承、为什么要弹古琴、什么时候可以弹古琴、谁弹古琴、怎么学弹古琴、琴弦、关于古琴的衍生作品如《琴师》、古琴在现代的境遇、古琴的好处、抚琴、琴音、余音绕梁。
4. 词可以是具象物件、动作、情绪、场景、关系，也可以是「XX的来历/种类/形状/味道/样子」这类概念短语，或地域、机构、地标、时代、人物、作家、经典文学作品、节目与衍生作品、审美价值词、议题型提问（为什么要…、什么人适合…、怎么学…、谁…、什么时候…）；不要拘泥于名词，也不要把作品名、人物名、议题问句改写成物件。允许「水、茶、嘴、牙、壶、井、鱼、干、渴」这类单字概念词，也允许 drink 等外文词。
4.1 行为与生理类示例：「喝」的强相关词包括吃、饮、豪饮、喝酒、喝汤、水、奶茶、茶、动作、嘴、消化系统、健康、热水、生命、本能、能量、营养、怎么喝、喝什么好、为什么喝、不喝、你喝、我喝、舔、含水量、杯子、瓶子、井、河水、海水、鱼、打水、泡茶、端水、倒水、壶、drink、正在喝、吐、舌头、牙、食道、噎、干、渴、饥渴。
5. 每个词必须给出所属维度（必须是上面列出的维度原名之一）与一句简短理由（10–24 字），说明它与主题的具体语义联系。
6. 排除检索噪声：免费、在线、下载、资源、贴吧、图片、视频、电影、攻略、百科、运镜、光线、色调、镜头等；排除明显脱离主题或凭空出现的突发道具。
7. 总计输出 80–160 个互不重复的词，尽量包含与主题字面完全不重叠但概念强相关的词。
8. 严格只输出一个 JSON 对象，不要任何解释或 markdown 之外的文字：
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
            `请按全部 ${ALL_CONCEPT_DIMENSIONS.length} 个维度输出完整概念语义网络 JSON，覆盖上位文化归属、历史沿革、地标机构、人物作品、衍生节目、技艺机理、审美价值与议题提问。`,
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
      if (!isCleanConceptTerm(term, true) || seen.has(term)) continue
      if (!ALL_CONCEPT_DIMENSIONS.includes(dim)) continue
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

// 按概念全维度交织输出，保证词池覆盖分类/组成/同类/场所/特征/内涵/引申/文化/人物作品/技艺/议题等全部角度
export function interleaveByConcept(terms: string[], network?: ConceptNetwork | null): string[] {
  if (!network) return terms
  const buckets = new Map<ConceptDimension, string[]>()
  const rest: string[] = []
  for (const term of terms) {
    const dim = term === network.core ? '分类' : conceptDimensionOf(term, network)
    if (dim) buckets.set(dim, [...(buckets.get(dim) || []), term])
    else rest.push(term)
  }
  const dims = ALL_CONCEPT_DIMENSIONS.filter(d => buckets.get(d)?.length)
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
