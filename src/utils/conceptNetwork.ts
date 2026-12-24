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
  '生态层级与物种', '时令与意象', '精神气质与态度', '观念与审美行为',
  '媒介与节目', '群体与集体情感', '意义与哲学', '象征与神话',
  '品牌与身份', '材质与成分', '原料来源', '款式与外观', '功能与卖点',
  '体验与触感', '工艺与品控', '打理与耐用', '人群与使用情境', '广告创意意象', '优势与对比',
] as const
export const ALL_CONCEPT_DIMENSIONS: readonly string[] = [...CONCEPT_DIMENSIONS, ...CONCEPT_DIMENSIONS_EXT]
export type ConceptDimension = typeof ALL_CONCEPT_DIMENSIONS[number]

// 从「汉堡 / 北京 / 弹古琴 / 喝」几组示例中提炼出的通用概念发散法：
// 相关性不靠字面重合，而是沿「是什么 → 组成 → 近邻 → 场所 → 行为 → 特征 → 机理 → 价值 → 人文 → 引申 → 提问 → 别称」逐层追问
export interface ExpansionMove {
  id: string
  question: string
  dimensions: ConceptDimension[]
  wordClasses: string
  example: string
}

export const CONCEPT_EXPANSION_METHOD: ExpansionMove[] = [
  { id: 'hypernym', question: '它属于什么、分成哪几类、上位概念是什么', dimensions: ['属于什么', '分类', '上位文化归属', '上位艺术类别'], wordClasses: '上位词、类别名', example: '汉堡→快餐/美式快餐；弹古琴→中国古典音乐/民乐' },
  { id: 'composition', question: '由什么组成、包含什么、部件与器具是什么', dimensions: ['由什么组成', '包含什么', '制作与部件', '盛装器具', '身体器官与机能'], wordClasses: '部件、配料、材质、器具、器官', example: '汉堡→汉堡胚/番茄片/酸黄瓜；喝→杯子/瓶子/壶/嘴/舌头' },
  { id: 'kin', question: '和什么是同类、近邻、可替换', dimensions: ['同类', '同类技艺与近邻', '饮食与物产', '饮水来源'], wordClasses: '同类名词、近邻行为', example: '汉堡→披萨/肉夹馍/冰淇淋；弹古琴→弹古筝；喝→奶茶/茶/井/河水' },
  { id: 'place', question: '在哪里、来源地、场所、地标与机构', dimensions: ['在哪里', '地理与地标', '机构与场所', '饮水来源'], wordClasses: '地点、机构、地标、来源', example: '汉堡→麦当劳/美国；北京→故宫/胡同/天安门' },
  { id: 'action', question: '围绕它发生什么动作、怎么用、怎么学、有什么风险', dimensions: ['有什么经历', '饮用方式', '技艺与技法', '行为风险与反应'], wordClasses: '动词、动作短语、风险反应', example: '喝→打水/泡茶/端水/倒水/舔/噎/吐；弹古琴→抚琴/怎么学弹古琴' },
  { id: 'sense', question: '有什么特征、形状、味道、声音、感官意象与风土', dimensions: ['特征', '感官意象与典故', '市井性格', '方言与风土'], wordClasses: '形容词、感官词、典故、方言', example: '汉堡→美味/汉堡的形状；弹古琴→琴音/余音绕梁；北京→北京话/地道' },
  { id: 'mechanism', question: '机理为何、身体如何参与、需要什么条件与门槛', dimensions: ['发声与机理', '身体器官与机能', '生理需求与本能', '学习门槛与适合人群'], wordClasses: '机理名词、器官、生理状态、门槛', example: '弹古琴→古琴发声原理/手指灵活；喝→消化系统/干/渴/饥渴' },
  { id: 'value', question: '有什么价值、审美、代表什么、与什么绑定', dimensions: ['代表什么', '与什么绑定', '身心价值与审美', '文化内涵', '城市职能与象征'], wordClasses: '价值词、审美词、象征词', example: '弹古琴→陶冶情操/高雅；喝→健康/生命/能量/营养；北京→政治中心/文化中心' },
  { id: 'culture', question: '有什么历史、人物、经典作品、节目与衍生', dimensions: ['历史沿革', '人物与作家', '经典文学与作品', '戏曲与艺术', '当代节目与衍生作品', '城市发展与变迁'], wordClasses: '人名、书名、节目名、历史事件', example: '北京→老舍/《我与地坛》/节目《故宫来了》；弹古琴→《琴师》' },
  { id: 'extension', question: '可以由什么引申、可以引申出什么、如何传承', dimensions: ['可以由什么引申', '可以引申出什么', '传承与现代境遇', '拆解后的内涵'], wordClasses: '抽象概念、时代议题', example: '汉堡→快餐文化/美国文化；弹古琴→古琴在现代的境遇/古琴如何传承' },
  { id: 'question', question: '人们会问什么（为什么/怎么/谁/什么时候/什么人适合/不…）', dimensions: ['议题与提问'], wordClasses: '议题短语、问句、否定式', example: '为什么要弹古琴/什么人适合弹古琴/怎么喝/喝什么好/为什么喝/不喝/你喝/我喝' },
  { id: 'crosslingual', question: '外文名、别称、简称与单字概念', dimensions: ['外文与别称', '属于什么'], wordClasses: '外文词、别称、单字', example: '喝→drink/饮；水/茶/嘴/牙/壶/井/鱼/干/渴' },
  { id: 'purpose', question: '按用途/体裁追问：若是广告或宣传，问品牌、材质、原料来源、款式、功能、特点、体验触感、工艺品控、打理便利、优势与创意意象', dimensions: ['品牌与身份', '材质与成分', '原料来源', '款式与外观', '功能与卖点', '体验与触感', '工艺与品控', '打理与耐用', '广告创意意象'], wordClasses: '卖点词、成分词、感受词、品控词、创意场景词', example: '毛衣广告→毛衣品牌/羊毛/聚酯纤维/舒服/不起球/可机洗/工厂/质检；牛奶广告→草原/泉水/喷泉/幼儿' },
]

export type ConceptPurpose = 'advertising' | 'general'

// 用途/体裁识别：广告、宣传、推荐、带货类主题需启用卖点与创意意象维度，而非只做概念联想
export function detectConceptPurpose(theme: string, specificContent = ''): ConceptPurpose {
  return /广告|宣传|推荐|带货|营销|推广|种草|卖点|促销|品牌|文案|创意/.test(`${theme} ${specificContent}`)
    ? 'advertising' : 'general'
}

export const ADVERTISING_QUERY_ANGLES = [
  '品牌', '材质', '款式', '原材料来源于哪里', '功能', '特点', '优势',
  '舒服', '触感', '质检', '工厂', '可机洗', '易收纳', '不起球', '贴身', '合身',
  '广告创意', '创意意象', '适用人群', '使用场景',
]

export type ConceptGenre = 'place' | 'craft' | 'food' | 'action' | 'object' | 'abstract'

// 按主题性质激活最相关的发散维度，避免所有主题都只围绕核心物件打转
export function detectConceptGenre(theme: string, specificContent = ''): ConceptGenre {
  const text = `${theme} ${specificContent}`
  if (/北京|上海|广州|城市|故宫|胡同|古镇|故乡|家乡|地域|国家|首都|省|街|村|镇/.test(text)) return 'place'
  if (/弹|奏|画|写|书法|茶道|琴|棋|舞|唱|技艺|工艺|制作|修复|传承|学习/.test(text)) return 'craft'
  if (/吃|喝|饮|食|餐|汉堡|茶|咖啡|面|饭|菜|酒|汤|奶茶|烹饪|烘焙/.test(text)) return 'food'
  if (/^[^，。]{1,6}(喝|吃|跑|走|等|找|修|读|看|听|写|弹|送|别|想|哭|笑)$|动作|行为|过程/.test(text)) return 'action'
  if (/爱|孤独|时间|记忆|梦|自由|希望|失落|成长|告别|情绪|意义|生命|健康|本能|自然|生机|生态|骄傲|自豪|集体|民族/.test(text)) return 'abstract'
  return 'object'
}

export function activeDimensionsFor(genre: ConceptGenre, purpose: ConceptPurpose = 'general'): ConceptDimension[] {
  const focus = new Set<ConceptDimension>([
    '属于什么', '分类', '由什么组成', '包含什么', '同类', '在哪里', '有什么经历',
    '特征', '拆解后的内涵', '文化内涵', '代表什么', '与什么绑定',
    '可以引申出什么', '议题与提问', '外文与别称',
    '生态层级与物种', '时令与意象', '精神气质与态度', '观念与审美行为',
    '媒介与节目', '群体与集体情感', '意义与哲学', '象征与神话',
  ])
  if (genre === 'place') {
    ['上位文化归属', '历史沿革', '地理与地标', '机构与场所', '方言与风土', '饮食与物产',
      '人物与作家', '经典文学与作品', '戏曲与艺术', '当代节目与衍生作品',
      '城市职能与象征', '城市发展与变迁', '市井性格'].forEach(d => focus.add(d as ConceptDimension))
  } else if (genre === 'craft') {
    ['同类技艺与近邻', '技艺与技法', '制作与部件', '发声与机理', '学习门槛与适合人群',
      '感官意象与典故', '上位艺术类别', '身心价值与审美', '传承与现代境遇',
      '人物与作家', '经典文学与作品', '当代节目与衍生作品'].forEach(d => focus.add(d as ConceptDimension))
  } else if (genre === 'food') {
    ['饮食与物产', '饮水来源', '盛装器具', '身体器官与机能', '生理需求与本能',
      '饮用方式', '行为风险与反应', '感官意象与典故', '与什么绑定'].forEach(d => focus.add(d as ConceptDimension))
  } else if (genre === 'action') {
    ['饮用方式', '身体器官与机能', '生理需求与本能', '行为风险与反应',
      '盛装器具', '学习门槛与适合人群', '身心价值与审美'].forEach(d => focus.add(d as ConceptDimension))
  } else if (genre === 'abstract') {
    ['身心价值与审美', '生理需求与本能', '传承与现代境遇', '感官意象与典故',
      '人物与作家', '经典文学与作品', '可以由什么引申'].forEach(d => focus.add(d as ConceptDimension))
  }
  if (purpose === 'advertising') {
    ['品牌与身份', '材质与成分', '原料来源', '款式与外观', '功能与卖点',
      '体验与触感', '工艺与品控', '打理与耐用', '人群与使用情境',
      '广告创意意象', '优势与对比'].forEach(d => focus.add(d as ConceptDimension))
  }
  return ALL_CONCEPT_DIMENSIONS.filter(d => focus.has(d as ConceptDimension)) as ConceptDimension[]
}

// 通用锚定提问短语：任何主题都安全成立，且只由主题自身派生，不臆造木质门等无关物件
const UNIVERSAL_PROBES: Array<[string, ConceptDimension]> = [
  ['的来历', '拆解后的内涵'], ['的种类', '分类'], ['属于什么', '属于什么'],
  ['由什么组成', '由什么组成'], ['包含什么', '包含什么'], ['和什么是同类', '同类'],
  ['在哪里', '在哪里'], ['有什么特征', '特征'], ['有什么经历', '有什么经历'],
  ['有什么文化内涵', '文化内涵'], ['代表什么', '代表什么'], ['与什么绑定', '与什么绑定'],
  ['可以由什么引申', '可以由什么引申'], ['可以引申出什么', '可以引申出什么'],
  ['怎么', '议题与提问'], ['为什么', '议题与提问'], ['谁', '议题与提问'],
  ['什么人适合', '学习门槛与适合人群'], ['在现代的境遇', '传承与现代境遇'],
  ['如何传承', '传承与现代境遇'], ['的故事', '拆解后的内涵'], ['的文化', '文化内涵'],
]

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
    match: /自然|生机|生命|生态|春天|万物复苏|草木|大地|环保|朝阳|动物|植物|森林|海洋/,
    map: {
      '上位文化归属': ['大自然', '地球', '人类', '自然感'],
      '生态层级与物种': ['动物', '植物', '生态', '生态系统', '食物链', '草地', '森林', '海洋',
        '羊', '马', '鸡', '兔', '河流', '水源', '大地', '草木生长'],
      '时令与意象': ['朝阳', '阳光', '冉冉升起', '春天', '夏天', '万物复苏', '欣欣向荣', '繁盛', '生生不息'],
      '精神气质与态度': ['生机', '活力', '快乐', '积极', '活泼', '乐观', '力量',
        '积极向上的态度', '微笑', '生机勃勃'],
      '身心价值与审美': ['喜爱自然', '发现美的眼睛', '发现', '感受', '积极向上的态度'],
      '观念与审美行为': ['保护自然', '环保', '人与自然和谐相处', '喜爱自然', '发现', '感受', '哲学', '思考', '成长'],
      '意义与哲学': ['生命', '生命的形态', '生命的意义', '哲学', '思考', '生生不息', '成长', '人与自然和谐相处'],
      '媒介与节目': ['自然频道', '纪录片'],
      '象征与神话': ['大地女神', '朝阳', '冉冉升起'],
      '有什么经历': ['草木生长', '万物复苏', '冉冉升起', '发现', '感受', '思考', '成长', '保护自然'],
      '代表什么': ['生机', '活力', '生生不息', '积极', '乐观', '希望'],
      '与什么绑定': ['大自然', '人类', '地球', '春天', '阳光', '水源', '微笑'],
      '可以引申出什么': ['生命的意义', '哲学', '人与自然和谐相处', '保护自然', '发现美的眼睛', '积极向上的态度'],
      '文化内涵': ['自然感', '人与自然和谐相处', '生生不息', '大地女神'],
    },
  },
  {
    match: /中华民族|骄傲|自豪|集体|民族|家国|国耻|复兴|红旗|升旗/,
    map: {
      '群体与集体情感': ['中华民族', '集体', '骄傲', '自豪', '自豪感', '荣誉', '团结', '凝聚力', '人民', '家国'],
      '历史沿革': ['文明', '历史', '复兴', '崛起', '时代', '发展', '成就'],
      '象征与神话': ['长城', '黄河', '长江', '国旗', '龙', '国歌'],
      '地理与地标': ['长城', '黄河', '长江', '天安门'],
      '媒介与节目': ['纪录片', '晚会', '升旗仪式'],
      '人物与作家': ['中国人', '炎黄子孙', '运动员', '人民'],
      '精神气质与态度': ['骄傲', '自豪', '昂扬', '振奋', '坚定'],
      '代表什么': ['团结', '荣誉', '复兴', '自豪'],
      '与什么绑定': ['国旗', '国歌', '长城', '黄河', '集体', '时代'],
      '可以引申出什么': ['民族自信', '家国情怀', '集体记忆', '时代精神'],
    },
  },
  {
    match: /毛衣|针织|羊毛|羊绒|服装|服饰|布料|面料|纺织|聚酯纤维/,
    map: {
      '品牌与身份': ['毛衣品牌', '品牌', '工厂'],
      '材质与成分': ['毛衣的材质', '羊毛', '羊', '聚酯纤维', '羊绒', '厚实', '柔软', '触感'],
      '原料来源': ['毛衣的原材料来源于哪里', '羊毛', '羊', '工厂'],
      '款式与外观': ['毛衣的款式', '好看', '合身', '贴身', '厚实'],
      '功能与卖点': ['毛衣的功能', '毛衣的特点', '优势', '舒服', '速干', '厚实', '贴身', '合身', '不起球'],
      '体验与触感': ['舒服', '柔软', '触感', '贴身', '合身', '好看'],
      '工艺与品控': ['工厂', '质检', '不起球', '聚酯纤维'],
      '打理与耐用': ['可机洗', '易收纳', '速干', '不起球'],
      '人群与使用情境': ['贴身', '合身', '好看', '厚实'],
      '广告创意意象': ['羊毛', '羊', '工厂', '质检', '柔软'],
      '有什么经历': ['可机洗', '易收纳', '速干', '不起球', '贴身'],
      '代表什么': ['舒服', '柔软', '厚实', '好看'],
      '与什么绑定': ['羊', '羊毛', '工厂', '质检', '聚酯纤维'],
    },
  },
  {
    match: /牛奶|奶制品|乳品|牧场|酸奶|奶酪|鲜奶/,
    map: {
      '原料来源': ['草原', '泉水', '牧场', '奶制品'],
      '广告创意意象': ['草原', '泉水', '喷泉', '幼儿', '奶制品'],
      '材质与成分': ['奶制品', '牛奶'],
      '人群与使用情境': ['幼儿', '泉水', '草原'],
      '功能与卖点': ['奶制品', '营养', '草原', '泉水'],
      '品牌与身份': ['牧场', '草原'],
      '与什么绑定': ['草原', '泉水', '幼儿', '奶制品'],
      '有什么经历': ['喷泉', '幼儿', '草原'],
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

// 主题常为复合句（如「自然的生机勃勃和中华民族集体的骄傲与自豪」），须先拆出语义重心，
// 逐重心按概念发散法展开，再寻找各重心之间的交汇意象，避免只围绕其中一个词打转
export function splitThemeFoci(theme: string): string[] {
  const whole = theme.trim()
  if (!whole) return []
  // 「和/以及/、/，」切分并列重心；「与」多连接短语内部成分（如「骄傲与自豪」），仅长句才切
  const separator = whole.length > 16 && !/(?:和|以及|并且|同时|、|，|,|；|;)/.test(whole)
    ? /(?:与|及)/
    : /(?:以及|并且|同时|和|、|，|,|；|;)/
  const parts = whole.split(separator)
    .map(s => s.trim()).filter(s => s.length >= 2)
  const out = Array.from(new Set([whole, ...parts]))
  return out.slice(0, 6)
}

export function buildLocalConceptNetwork(
  theme: string,
  specificContent = '',
  mood = ''
): ConceptNetwork {
  const core = theme.trim().slice(0, 24)
  const foci = splitThemeFoci(theme)
  const context = `${theme} ${specificContent} ${mood} ${foci.join(' ')}`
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
  // 通用发散法兜底：任何主题都沿「分类/组成/同类/场所/特征/经历/内涵/代表/绑定/引申」逐维追问，
  // 且只由主题自身派生短语，绝不臆造主题未提及的物件
  const anchor = (specificContent.trim() || core).replace(
    /^(修复|修补|寻找|制作|弹|喝|吃|读|看|等|一只|一个|一次|一场|一把|一盏|一段|一份)+/g, ''
  ).slice(0, 8) || core
  const safeProbes = UNIVERSAL_PROBES.filter(([suffix]) => !/^(怎么|为什么|谁|什么人适合|在现代的境遇|如何传承)$/.test(suffix))
  safeProbes.forEach(([suffix, dim]) => {
    if (!activeDimensionsFor(detectConceptGenre(theme, specificContent)).includes(dim)) return
    add(`${anchor}${suffix}`, dim, `按「${dim}」维度对「${core}」作概念追问`)
  })
  return { core, terms, source: 'local' }
}

const CONCEPT_SYSTEM_PROMPT = `你是资深概念语义分析师、文化研究者与分镜编剧顾问。
你的任务不是做字面拆词，而是围绕给定主题建立「概念语义网络」，找出所有与它在语义、类属、组成、场景、文化、历史、人物作品、技艺机理、审美价值与引申上强相关的关键词。

必须严格覆盖以下全部 ${ALL_CONCEPT_DIMENSIONS.length} 个维度，每个维度给 2–6 个词：
${ALL_CONCEPT_DIMENSIONS.join('、')}

通用发散方法（按此顺序逐层追问，适用于任意主题，不限于下列示例）：
${CONCEPT_EXPANSION_METHOD.map(m => `- ${m.question}【${m.dimensions.join('/')}｜${m.wordClasses}｜例：${m.example}】`).join('\n')}

硬性要求：
1. 相关性看语义关系，不看字面重合。例如「汉堡」的强相关词包括：汉堡胚、番茄片、酸黄瓜、麦当劳、肯德基、快餐、炸鸡、薯条、可乐、美味、吃汉堡、汉堡的来历、汉堡的种类、鸡肉汉堡、牛肉汉堡、汉堡的形状、汉堡的味道、汉堡的样子、汉堡店、披萨、肉夹馍、美国、冰淇淋。
2. 地域文化类示例：「北京」强相关词包括北京文化、中国文化、北京历史、人文、北京人、北京地理、北京豆汁、北京胡同、大兴机场、天安门、故宫、北京话、首都、老北京、地道、王府井、政治中心、文化中心、开国大典、三朝古都、圆明园、北京的博物馆、北京的发展、北京的变化、北京风土人情、北海公园、天坛、地坛、在北京创作的《我与地坛》、老舍、北京经典文学、京剧、故宫博物院、节目《故宫来了》、北京人的个性。
3. 技艺文化类示例：「弹古琴」强相关词包括弹古筝、古琴技法、古琴制作、古琴发声原理、古琴的琴音像什么、高山流水、古琴曲、五声音阶、中国古典音乐、民乐、乐器、音乐、陶冶情操、高雅、优雅、典雅、手指灵活、什么人适合弹古琴、弹古琴的难度、古琴的来历、古琴的发展、古琴如何传承、为什么要弹古琴、什么时候可以弹古琴、谁弹古琴、怎么学弹古琴、琴弦、关于古琴的衍生作品如《琴师》、古琴在现代的境遇、古琴的好处、抚琴、琴音、余音绕梁。
4. 词可以是具象物件、动作、情绪、场景、关系，也可以是「XX的来历/种类/形状/味道/样子」这类概念短语，或地域、机构、地标、时代、人物、作家、经典文学作品、节目与衍生作品、审美价值词、议题型提问（为什么要…、什么人适合…、怎么学…、谁…、什么时候…）；不要拘泥于名词，也不要把作品名、人物名、议题问句改写成物件。允许「水、茶、嘴、牙、壶、井、鱼、干、渴」这类单字概念词，也允许 drink 等外文词。
4.1 行为与生理类示例：「喝」的强相关词包括吃、饮、豪饮、喝酒、喝汤、水、奶茶、茶、动作、嘴、消化系统、健康、热水、生命、本能、能量、营养、怎么喝、喝什么好、为什么喝、不喝、你喝、我喝、舔、含水量、杯子、瓶子、井、河水、海水、鱼、打水、泡茶、端水、倒水、壶、drink、正在喝、吐、舌头、牙、食道、噎、干、渴、饥渴。
4.2 复合句主题示例：「自然的生机勃勃和中华民族集体的骄傲与自豪」须先拆出「自然的生机勃勃」「中华民族集体的骄傲与自豪」两个语义重心，分别展开并寻找交汇意象。前半句强相关词包括大自然、生命、生命的形态、生命的意义、生机、动物、植物、生态、生态系统、保护自然、人类、地球、环保、草地、森林、海洋、食物链、朝阳、阳光、冉冉升起、欣欣向荣、积极、活力、快乐、羊、马、鸡、兔、自然感、活泼、繁盛、草木生长、万物复苏、春天、夏天、人与自然和谐相处、微笑、大地女神、河流、水源、积极向上的态度、乐观、力量、生生不息、自然频道、纪录片、喜爱自然、发现美的眼睛、发现、感受、哲学、思考、成长；后半句须覆盖中华民族、集体、骄傲、自豪、荣誉、团结、国旗、国歌、长城、黄河、复兴、家国、时代等词。注意词义重心必须均衡覆盖，不能只围绕其中一个词发散。
4.3 广告与宣传类示例：「毛衣广告，宣传推荐毛衣」的强相关词包括毛衣品牌、毛衣的材质、毛衣的款式、毛衣的原材料来源于哪里、毛衣的功能、毛衣的特点、舒服、速干、厚实、羊毛、羊、聚酯纤维、好看、不起球、柔软、可机洗、易收纳、工厂、质检、触感、优势、贴身、合身；用户额外提供的创意拓展词（如牛奶广告的草原、泉水、奶制品、喷泉、幼儿）无需与主题字面相关，须作为检索角度种子保留并据此继续联想。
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
            `主题语义重心：${splitThemeFoci(theme).join(' / ')}；请对每个重心分别按发散法展开，并补充连接各重心的交汇词（如人与自然、家国、生生不息、积极向上的态度等）。`,
            `用途体裁：${detectConceptPurpose(theme, specificContent)}；若为广告/宣传/推荐，须按品牌、材质与成分、原料来源、款式、功能与特点、优势、体验触感、工艺品控、打理便利与创意意象全面展开，不局限于字面重合。`,
            `主题类型：${detectConceptGenre(theme, specificContent)}；优先展开维度：${activeDimensionsFor(detectConceptGenre(theme, specificContent)).join('、')}。`,
            `请按通用发散法（属于什么→组成→同类→场所→行为→特征→机理→价值→人文→引申→提问→别称）逐层追问，输出全部 ${ALL_CONCEPT_DIMENSIONS.length} 个维度的完整概念语义网络 JSON，尤其不要遗漏零字面重合的强相关词、人物作品、议题提问与单字/外文词。`,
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
