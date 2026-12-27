import { searchWebMultiSource, type SearchResult } from './search'
import { extractNounPhrases, isConcreteNoun, isFixedObject } from './wordClass'
import { PERSON_TRACE_PATTERN, type ThemeAnalysis } from './cinematography'
import { visualSignature, visualSimilarity } from './visualSanity'
import {
  ADVERTISING_QUERY_ANGLES, activeDimensionsFor, buildLocalConceptNetwork,
  conceptDimensionOf, conceptRelevance, detectConceptGenre, detectConceptPurpose,
  interleaveByConcept, requestConceptNetwork, splitThemeFoci,
  ALL_CONCEPT_DIMENSIONS, type ConceptDimension, type ConceptNetwork,
} from './conceptNetwork'
import type { ScriptModelConfig } from '../types'

// ---------- 联网检索产生关键词（不限名词，不使用本地泛化词库） ----------
function cleanTitle(raw: string): string {
  return raw
    .replace(/[（(].*?[)）]/g, '')
    // 保留书名号内的作品名与议题提问词，只剥除无关标点
    .replace(/[【】\[\]「」:：,，、。!！?？"'’“”\d]/g, '')
    .replace(/\s+/g, '')
    .replace(/^(关于|有关|在|从|一个|一家|一只|一种)/, '')
    .replace(/(是什么|怎么样|怎么办|在哪里|在哪看|有哪些|的意思|介绍|的拼音|的用法|是什么样子)$/, '')
    .trim()
}

// 排除「的/了/在/一个」等虚词组合，避免仅凭通用双字片段误判主题相关性
const STOP_GRAM = /的|了|着|过|在|与|和|或|及|并|而|里|中|上|下|前|后|一|个|段|场|次|这|那|是|有|为|把|被|让|从|到|向|往/

function themeGrams(theme: string, coreObject: string, coreAction: string): string[] {
  const s = `${theme}${coreObject}${coreAction}`.replace(/[^\u4e00-\u9fa5]/g, '')
  const grams = new Set<string>()
  for (let i = 0; i < s.length - 1; i++) {
    const g = s.slice(i, i + 2)
    if (!STOP_GRAM.test(g)) grams.add(g)
  }
  return Array.from(grams)
}

function themeGramOverlap(
  term: string, theme: string, coreObject: string, coreAction: string
): number {
  return themeGrams(theme, coreObject, coreAction).filter(g => term.includes(g)).length
}

// 泛化家装/街景凑数词：主题或具体内容未明确写出时，不得作为相关词或随机补充出现
const GENERIC_PROP_TOKENS = [
  '木质门', '木门', '门框', '门环', '门把手', '石阶', '金属栏杆', '旧木箱',
  '窗台', '长椅', '布帘', '藤编椅', '陶罐', '风铃', '青石板路', '铁艺大门',
]

function unanchoredGenericProp(term: string, anchorText: string): boolean {
  return GENERIC_PROP_TOKENS.some(token => term.includes(token) && !anchorText.includes(token))
}

// 判断一个事物是否与主题强相关（与核心对象/行为互含，或共享至少 2 字连续片段）
export function isThemeRelatedSuggestion(
  term: string, theme: string, coreObject: string, coreAction: string, specificContent = ''
): boolean {
  const anchorText = `${theme}${specificContent}`
  if (unanchoredGenericProp(term, anchorText)) return false
  return Boolean(
    (coreObject && (term.includes(coreObject) || coreObject.includes(term))) ||
    (coreAction && (term.includes(coreAction) || coreAction.includes(term))) ||
    themeGramOverlap(term, theme, coreObject, coreAction) >= 1
  )
}

// 关键词不要求为名词：允许动作、情绪、氛围、关系、场景短语，以及作品名、人物名、议题提问与审美价值词
// 硬性检索噪声：任何情况下都不得进入关键词池
const HARD_NOISE =
  /免费|在线观看|在线播放|完整版|高清|下载|网盘|资源|百度|贴吧|知乎|微博|豆瓣|官网|招聘|价格|多少钱|图片|视频|电影|日剧|电视剧|综艺|动漫|小说|漫画|游戏|百科|词条|教程|攻略|排行榜|最新|推荐|在线|播放|全集|迅雷|磁力|片源|字幕|预告|影评|剧情介绍|演员表|结局|百度百科|之恋|主角|人物介绍|角色|台词|主题曲|片尾曲|海报|剧照|拍摄|取景|同人|周边|手办|笔趣|顶点|起点中文|运镜|镜头|机位|光线|逆光|侧光|布光|色调|影调|转场|特效|专业|抽象|隐喻|象征|贴合|贴近|http|www|\.com|\.cn|\d{4}年/
// 搜索引擎句式噪声：概念网络收录的「为什么要…/什么人适合…/怎么学…」类议题词豁免
const SEARCH_SUFFIX_NOISE =
  /是什么|在哪看|怎么办|怎么样|好不好|有哪些|为什么|怎么|介绍/
const CONCEPT_QUESTION = (s: string) =>
  /^(什么人|什么时候|为什么|怎么|如何|谁|哪些|哪里|哪个|什么)/.test(s)
const WORK_TITLE = /《[^》]+》|节目/
// 用户概念网络中明确收录的单字语义词（水、茶、嘴、牙、壶、井、鱼、干、渴、喝等）
const SINGLE_CONCEPT = /^(水|茶|嘴|牙|壶|井|鱼|干|渴|吃|喝|饮|舔|吐|噎)$/

export function isValidKeyword(text: string, allowSingle = false): boolean {
  const s = cleanTitle(text)
  if (s.length < (allowSingle || SINGLE_CONCEPT.test(s) ? 1 : 2) || s.length > 22) return false
  if (HARD_NOISE.test(s)) return false
  const isConceptTerm = (CONCEPT_QUESTION(s) && s.length >= 3 && !/^(是什么|为什么|怎么样|怎么办|好不好|有哪些|在哪看|怎么)$/.test(s)) ||
    WORK_TITLE.test(s) ||
    /(的来历|的种类|的形状|的味道|的样子|的历史|的故事|的文化|的由来|的做法|的讲究|的含义|代表什么|像什么|的好处|的难度|如何传承|在.*的境遇|适合弹|风土人情|经典文学)/.test(s)
  if (!isConceptTerm && SEARCH_SUFFIX_NOISE.test(s)) return false
  if (/^\d+$/.test(s)) return false
  return /[\u4e00-\u9fa5A-Za-z]/.test(s)
}

// 行为与生理概念词：单字与抽象词不能被 isConcreteNoun 判定，须按语义角度落位
const DRINK_OBJECT = /^(水|茶|壶|井|鱼|热水|奶茶|河水|海水|含水量|杯子|瓶子)$/
const DRINK_ACTION =
  /^(吃|喝|饮|舔|吐|噎|不喝|你喝|我喝|正在喝|豪饮|喝酒|喝汤|打水|泡茶|端水|倒水|drink)$/i
const DRINK_CONCEPT =
  /^(动作|健康|生命|本能|能量|营养|干|渴|饥渴|嘴|舌头|牙|食道|消化系统|怎么喝|喝什么好|为什么喝)$/

// 关键词角度：物件/动作/情绪/场景/关系，决定它在剧本中的正确呈现形式
export type KeywordAngle = 'object' | 'action' | 'mood' | 'scene' | 'relation' | 'concept'

// 概念短语与概念词（来历/种类/形状/味道/样子/文化/人物作品/节目/议题/审美价值等）不是物件，
// 须化为可见物证、书页字样、陈列、举止或潜台词，不得当作道具摆放
const CONCEPT_PHRASE =
  /的来历|的种类|的形状|的味道|的样子|的历史|的故事|的文化|的由来|的做法|的讲究|的含义|的寓意|代表什么|是什么|怎么吃|怎么做的|的琴音|琴音|发声原理|制作|技法|如何传承|怎么学|怎么弹|适合弹|适合人群|的好处|的难度|的境遇|的个性|的发展|的变化|风土人情|经典文学|中国文化|北京文化|^北京$|历史|地理|方言|北京话|首都|政治中心|文化中心|开国大典|三朝古都|老北京|地道|人文|高雅|优雅|典雅|陶冶情操|手指灵活|余音绕梁|高山流水|五声音阶|中国古典音乐|民乐|乐器|音乐|古琴曲|京剧|老舍|北京人|《[^》]+》|节目|^(什么人|什么时候|为什么|谁|哪些|哪里|哪个|如何|怎么)/
const ACTION_WORD =
  /追逐|奔跑|行走|靠近|离开|告别|重逢|翻|推|拉|拾|放|打开|合上|探索|寻找|等待|回望|跟随|飘|落|流|闪|响起|低语|交谈|转身|停留|出发|抵达|停步|错身|伸手|移开|环绕|匀开|扫过|晃动|滴落|升起|吃|喝|点餐|排队|外带|咬|抚琴|学琴|听琴|弹古琴|弹古筝/
const MOOD_WORD =
  /安静|平静|温暖|冷清|孤独|紧张|压抑|欢快|明亮|阴郁|克制|怅然|静谧|怀旧|温柔|肃穆|空旷|喧嚣|柔和|沉重|轻松|神秘|不安|坚定|忧郁|浪漫|荒凉|从容|孤寂|清凉|沉静|舒缓|紧绷|美味|多汁|松软|金黄|酥脆|香气|便利|烟火气|高雅|优雅|典雅|地道|市井/
const RELATION_WORD =
  /重逢|告别|分别|相望|并肩|对峙|错过|等待|守护|陪伴|和解|依赖|距离|呼应|对照|连接|交接|回望|相随|错身/

// 概念网络维度到剧本呈现角度的映射：网络精确命中时以维度为准，避免作品名、人物名、议题词被误判为物件
const CONCEPT_DIM_ANGLE: Record<ConceptDimension, KeywordAngle> = {
  '分类': 'concept', '属于什么': 'concept', '拆解后的内涵': 'concept', '文化内涵': 'concept',
  '代表什么': 'concept', '可以由什么引申': 'concept', '可以引申出什么': 'concept',
  '上位文化归属': 'concept', '历史沿革': 'concept', '城市职能与象征': 'concept',
  '城市发展与变迁': 'concept', '人物与作家': 'concept', '经典文学与作品': 'concept',
  '戏曲与艺术': 'concept', '当代节目与衍生作品': 'concept', '方言与风土': 'concept',
  '技艺与技法': 'concept', '发声与机理': 'concept', '感官意象与典故': 'concept',
  '学习门槛与适合人群': 'concept', '传承与现代境遇': 'concept', '议题与提问': 'concept',
  '上位艺术类别': 'concept', '同类技艺与近邻': 'concept',
  '身体器官与机能': 'concept', '生理需求与本能': 'concept', '外文与别称': 'concept',
  '意义与哲学': 'concept', '象征与神话': 'concept', '媒介与节目': 'concept',
  '观念与审美行为': 'concept', '群体与集体情感': 'mood', '精神气质与态度': 'mood',
  '身心价值与审美': 'mood', '市井性格': 'mood', '特征': 'mood',
  '饮食与物产': 'object', '同类': 'object', '包含什么': 'object', '由什么组成': 'object',
  '盛装器具': 'object', '饮水来源': 'object', '生态层级与物种': 'object', '时令与意象': 'object',
  '在哪里': 'scene', '地理与地标': 'scene', '机构与场所': 'scene',
  '有什么经历': 'action', '与什么绑定': 'relation', '饮用方式': 'action', '行为风险与反应': 'action',
  '品牌与身份': 'concept', '原料来源': 'concept', '功能与卖点': 'concept',
  '工艺与品控': 'concept', '打理与耐用': 'action', '优势与对比': 'relation',
  '材质与成分': 'object', '款式与外观': 'object',
  '体验与触感': 'mood', '人群与使用情境': 'scene', '广告创意意象': 'scene',
}

// 复合句主题中「自然 / 民族」类词的角度判定：抽象词与意象词不得当可搬动物件摆放
const NATURE_CONCEPT =
  /^(自然感|生命的意义|生命的形态|生机|生机勃勃|欣欣向荣|积极|积极向上|积极向上的态度|乐观|活力|快乐|活泼|力量|繁盛|生生不息|微笑|发现美的眼睛|哲学|环保|人与自然和谐相处|喜爱自然|生态系统|生态|食物链|人文|骄傲|自豪|自豪感|荣誉|团结|凝聚力|家国|集体|民族|民族自信|家国情怀|复兴|崛起|时代精神|大地女神|自然频道|纪录片)$/
const NATURE_ACTION = /^(保护自然|发现|感受|思考|成长|冉冉升起|草木生长|万物复苏|欣赏|守护|生长|复苏|升起)$/
const NATURE_OBJECT =
  /^(大自然|人类|地球|动物|植物|草地|森林|海洋|羊|马|鸡|兔|朝阳|阳光|春天|夏天|河流|水源|大地|长城|黄河|长江|国旗|国歌|龙|人民|中国人|炎黄子孙|运动员)$/

// 广告创意词角度：品牌/卖点/品控为概念词，材质与成分为物件，体验触感为气质，意象与人群为场景
const AD_CONCEPT = /^(毛衣品牌|品牌|优势|工厂|质检|原料来源|原材料来源于哪里|毛衣的功能|毛衣的特点|功能|特点|卖点|可信|品质|工艺)$/
const AD_OBJECT = /^(羊毛|羊|聚酯纤维|羊绒|牛奶|奶制品|奶酪|酸奶|弹簧|喷泉|泉水|草原|厚实|速干|不起球|可机洗|易收纳)$/
const AD_MOOD = /^(舒服|柔软|好看|贴身|合身|触感|柔软舒适|亲肤|轻盈|蓬松)$/
const AD_SCENE = /^(草原|泉水|喷泉|幼儿|工厂|牧场|儿童|家庭)$/

export function classifyKeywordAngle(term: string): KeywordAngle {
  const s = term.trim()
  if (AD_CONCEPT.test(s)) return 'concept'
  if (AD_MOOD.test(s)) return 'mood'
  if (AD_OBJECT.test(s)) return 'object'
  if (AD_SCENE.test(s)) return 'scene'
  if (NATURE_CONCEPT.test(s)) return 'concept'
  if (NATURE_ACTION.test(s)) return 'action'
  if (NATURE_OBJECT.test(s)) return 'object'
  if (DRINK_CONCEPT.test(s)) return 'concept'
  if (DRINK_ACTION.test(s)) return 'action'
  if (DRINK_OBJECT.test(s)) return 'object'
  if (CONCEPT_PHRASE.test(s)) return 'concept'
  if (RELATION_WORD.test(s)) return 'relation'
  if (MOOD_WORD.test(s)) return 'mood'
  if (ACTION_WORD.test(s)) return 'action'
  if (isConcreteNoun(s)) return isFixedObject(s) ? 'scene' : 'object'
  return 'scene'
}

// 关键词分类：具象物件可进入焦点/陪衬槽位；动作、情绪、氛围、关系类只参与剧情推进与画面基调
export function classifyKeyword(text: string): 'object' | 'narrative' {
  return isConcreteNoun(text) ? 'object' : 'narrative'
}

export function splitKeywords(items: string[]): { objects: string[]; narratives: string[] } {
  const objects: string[] = []
  const narratives: string[] = []
  Array.from(new Set(items.map(s => s.trim()).filter(Boolean))).forEach(item => {
    // 按角度判断：动作/情绪/关系/场景词即使字面以名词字收尾（如「翻书」）也不得塞进物件槽位
    if (classifyKeywordAngle(item) === 'object') objects.push(item)
    else narratives.push(item)
  })
  return { objects, narratives }
}

// 按角度归类关键词，保证剧本中以对应形式体现而非一律当作物件
export function groupKeywordsByAngle(items: string[]): Record<KeywordAngle, string[]> {
  const out: Record<KeywordAngle, string[]> = { object: [], action: [], mood: [], scene: [], relation: [], concept: [] }
  Array.from(new Set(items.map(s => s.trim()).filter(Boolean))).forEach(item => {
    out[classifyKeywordAngle(item)].push(item)
  })
  return out
}

// 泛指时间/天气词：单独命中不足以证明与主题物件或事件相关
const GENERIC_THEME_GRAM = /清晨|黄昏|深夜|夜晚|雨夜|午后|黎明|春日|夏日|秋日|冬日|早晨|傍晚|晴天|雨天|雪后|季节|时光/

// 关键词相关度评分：具体内容中的双字锚权重最高，主题中的泛指时间词权重最低
// 核心物件 + 泛化后缀的回声词（如「旧书店道具」「旧书店细节」），与主题/具体内容无新增信息
const CORE_ECHO_TAIL = /(?:道具|器物|配件|清单|相关|细节|位置|材质|边缘|局部|光影|之中|之间|里面|周围|特写|画面|场景|描写|介绍|图片)$/

export function keywordRelevance(
  term: string,
  theme: string,
  coreObject: string,
  coreAction: string,
  specificContent = '',
  mood = ''
): number {
  const anchorText = `${theme}${specificContent}`
  // 未锚定的泛化门框/木箱类词一律否决，避免「清晨的木质门」这类跑题联想混入
  if (unanchoredGenericProp(term, anchorText)) return -1
  let score = 0
  const coreHit = Boolean(coreObject && term.includes(coreObject))
  // 主题若为「修复一只旧怀表」这类动宾短语，核心对象「怀表」是 coreObject 的子串，须视为强锚点
  const corePartHit = Boolean(coreObject && coreObject.includes(term) && term.length >= 2)
  const actionHit = Boolean(coreAction && term.includes(coreAction))
  const specificGrams = themeGrams(specificContent, '', '')
  const specificHit = specificGrams.filter(g => term.includes(g)).length
  const moodGrams = themeGrams(mood, '', '')
  const moodHit = moodGrams.filter(g => term.includes(g)).length
  const themeGramsList = themeGrams(`${theme}${coreAction}`, coreObject, coreAction)
  const coreOwnGrams = new Set(themeGrams(coreObject, '', ''))
  const otherThemeHit = themeGramsList.filter(g => term.includes(g) && !coreOwnGrams.has(g)).length

  // 仅重复核心物件且无具体内容/动作/情绪/其他主题锚点支撑，判为回声词，严格剔除
  if (coreHit && specificHit === 0 && moodHit === 0 && !actionHit && otherThemeHit === 0) return -1
  if (coreHit && CORE_ECHO_TAIL.test(term) && specificHit === 0 && moodHit === 0 && !actionHit) return -1

  if (coreHit) score += 3
  if (corePartHit) score += 5
  if (actionHit) score += 4
  // 具体内容锚点权重最高，保证关键词与用户填写的具体内容强相关
  score += specificHit * 4
  score += moodHit * 4
  score += otherThemeHit * 2
  // 仅命中泛指时间/天气词而无主题实体锚点，视为弱相关
  if (score > 0 && specificHit === 0 && moodHit === 0 && !coreHit && !actionHit &&
      themeGramsList.filter(g => term.includes(g)).every(g => GENERIC_THEME_GRAM.test(g))) {
    score -= 3
  }
  if (term.length < 3) score -= 1
  if (term.length > 12) score -= 1
  return score
}

// 从联网搜索结果中提取与主题相关的关键词（不限名词），按相关度排序并去重
// 词性/句法边界校验：杜绝「照书架」「的旧书」「旧书店道具」「翻书声怎么」等残缺或噪声词
const BROKEN_BOUNDARY =
  /^(的|了|着|过|在|和|与|或|及|并|而|且|把|被|让|从|向|往|给|对|将|正(?!在)|又|再|很|更|最)|(的|了|着|过|在|和|与|或|及|并|而|且|把|被|让|从|向|往|给|对|将)$/
const VERB_OBJECT_FRAGMENT = /^(照|映|铺|落|送|推|带|握|摆|放|拿|取|看|听|写|翻|擦|开|关|走|进|出|到|站|坐|停)[^，。；、]{0,2}(书|桌|门|窗|地|墙|灯|箱|椅|台)$/
const SCENE_TAIL = /(空间|场景|角落|街|巷|屋|室|场|站|边|旁|处|里|中|上|下|口|道|路|面|台|铺|店|园|院|楼|层)$/

export interface KeywordValidity {
  valid: boolean
  angle: KeywordAngle
  score: number
  reason?: string
}

// 关键词准入总闸：以「概念语义网络维度命中」为主、字面锚点为辅；允许与主题零字面重合但语义强相关的词
export function validateKeyword(
  raw: string,
  theme: string,
  coreObject: string,
  coreAction: string,
  specificContent = '',
  mood = '',
  network?: ConceptNetwork | null
): KeywordValidity {
  const term = cleanTitle(raw)
  const conceptScore = conceptRelevance(term, network)
  const inNetwork = conceptScore >= 9
  if (!isValidKeyword(term, inNetwork)) return { valid: false, angle: 'object', score: -1, reason: '格式或噪声' }
  if (!inNetwork && (BROKEN_BOUNDARY.test(term) || VERB_OBJECT_FRAGMENT.test(term))) {
    return { valid: false, angle: 'object', score: -1, reason: '词性残缺' }
  }
  const exactDim = conceptScore >= 12 ? conceptDimensionOf(term, network) : null
  // 概念网络精确命中时以所属维度决定剧本呈现角度，保证作品名、人物名、议题问句、审美词正确落位
  const angle: KeywordAngle = exactDim ? CONCEPT_DIM_ANGLE[exactDim] : classifyKeywordAngle(term)
  const anchorText = `${theme}${specificContent}`
  // 概念网络明确收录的词不再按泛化/回声规则否决；仅字面兜底时才启用严格防护
  if (!inNetwork && unanchoredGenericProp(term, anchorText)) {
    return { valid: false, angle, score: -1, reason: '未锚定泛化物' }
  }
  if (!inNetwork && coreObject && term.includes(coreObject) && CORE_ECHO_TAIL.test(term) &&
      !specificContent.includes(term) && !mood.includes(term)) {
    return { valid: false, angle, score: -1, reason: '核心词回声' }
  }
  const literalScore = keywordRelevance(term, theme, coreObject, coreAction, specificContent, mood)
  // 概念维度命中即判为强相关，不要求与主题有共同字；否则保留字面锚点兜底
  const score = Math.max(conceptScore, literalScore)
  if (conceptScore < 4 && literalScore < 4) {
    return { valid: false, angle, score, reason: '不在概念语义网络中' }
  }
  // 概念网络精确收录的具象物件（水、茶、杯子、瓶子、壶、井、鱼、含水量等）不受 isConcreteNoun 字数限制
  if (angle === 'object' && !inNetwork && !isConcreteNoun(term)) {
    return { valid: false, angle, score, reason: '非具象物件' }
  }
  if (angle === 'concept') return { valid: true, angle, score }
  if (angle === 'scene' && !inNetwork && !isFixedObject(term) && !SCENE_TAIL.test(term) && !isConcreteNoun(term)) {
    return { valid: false, angle, score, reason: '场景词不可定位' }
  }
  if (angle === 'action' && !inNetwork && !ACTION_WORD.test(term) && !/(动|走|跑|翻|开|合|停|落|升|响|亮|暗|变|转|回|来|去|找|等|送|收|放|取|拾|推|拉|擦|写|读|看|听|说|望)/.test(term)) {
    return { valid: false, angle, score, reason: '动作不明确' }
  }
  if (angle === 'mood' && !inNetwork && !MOOD_WORD.test(term) && !/(感|氛围|气息|味道|静|暖|冷|轻|沉)/.test(term)) {
    return { valid: false, angle, score, reason: '情绪不明确' }
  }
  return { valid: true, angle, score }
}

// 批量统计关键词有效性占比，用于验收「相关性有效性 ≥ 80%」
export function keywordQualityReport(
  pool: string[],
  theme: string,
  coreObject: string,
  coreAction: string,
  specificContent = '',
  mood = '',
  network?: ConceptNetwork | null
): { total: number; valid: number; ratio: number; rejected: Array<{ term: string; reason?: string }> } {
  const rejected: Array<{ term: string; reason?: string }> = []
  const unique = Array.from(new Set(pool))
  let valid = 0
  for (const term of unique) {
    const v = validateKeyword(term, theme, coreObject, coreAction, specificContent, mood, network)
    if (v.valid) valid++
    else rejected.push({ term, reason: v.reason })
  }
  return { total: unique.length, valid, ratio: unique.length ? valid / unique.length : 1, rejected }
}

export function extractWebSuggestions(
  results: SearchResult[],
  theme: string,
  coreObject: string,
  coreAction: string,
  specificContent = '',
  mood = '',
  exclude: string[] = [],
  dedupeThreshold = 0.84,
  network?: ConceptNetwork | null
): string[] {
  const scored = new Map<string, number>()
  const seen = new Set(exclude)
  for (const r of results) {
    const isWiki = /wikipedia\.org/.test(r.url)
    // 联想接口直接给短词；百科摘要只提取合规名词碎片，不截取任意汉字块
    const candidates = isWiki
      ? [r.title, ...extractNounPhrases(r.snippet)]
      : [r.title]
    for (const raw of candidates) {
      const term = cleanTitle(raw)
      if (scored.has(term) || seen.has(term)) continue
      const validity = validateKeyword(term, theme, coreObject, coreAction, specificContent, mood, network)
      if (!validity.valid) continue
      scored.set(term, validity.score)
    }
  }
  const ranked = Array.from(scored.entries())
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'zh-CN'))
    .map(([term]) => term)
  const out: string[] = []
  let coreCluster = 0
  const coreLimit = Math.max(20, Math.floor(2400 * 0.22))
  for (const term of ranked) {
    // 相关度高的短语可包含较短主题词，但剔除高度雷同的变体
    if (out.some(prev => visualSimilarity(term, prev) >= dedupeThreshold)) continue
    const hitsCore = Boolean(coreObject && term.includes(coreObject))
    // 限制「核心物件 + 词」的占比，给具体内容、动作、情绪、场景与关系类关键词留出空间
    if (hitsCore && coreCluster >= coreLimit) continue
    out.push(term)
    if (hitsCore) coreCluster++
    if (out.length >= 2400) break
  }
  return out
}

// 多角度、不同词性的检索词矩阵：同时以主题与具体内容为锚点，覆盖
// 物件名词 / 动作动词 / 情绪形容 / 场景空间 / 关系互动 / 材质纹理 / 时间光线 / 感官细节
const ANGLE_GROUPS: Array<{ pos: string; patterns: string[] }> = [
  { pos: '物件名词', patterns: ['{a} 道具', '{a} 器物', '{a} 配件', '{t} 常见物品', '{a} 随身物件', '{s} 物件', '{a} 摆件', '{a} 用品'] },
  { pos: '动作动词', patterns: ['{a} {coreAction}', '{t} {coreAction} 过程', '{a} 动作 变化', '{a} 正在做什么', '{a} 动作 结果', '{s} 动作', '{a} 手势', '{t} 行为'] },
  { pos: '情绪形容', patterns: ['{m} 氛围', '{t} 情绪 基调', '{m} 细节', '{a} 感受 形容', '{t} 气氛 形容词', '{s} 情绪', '{m} 气息', '{t} 心境'] },
  { pos: '场景空间', patterns: ['{t} 场景 空间', '{a} 环境 地点', '{t} 背景 陈设', '{a} 所在位置', '{t} 空间 层次', '{s} 场景', '{t} 角落', '{a} 方位'] },
  { pos: '关系互动', patterns: ['{t} 关系 变化', '{a} 前后 对照', '{t} 呼应 连接', '{a} 距离 变化', '{t} 联系 对照', '{s} 前后', '{a} 交错', '{t} 对照'] },
  { pos: '材质纹理', patterns: ['{a} 材质 纹理', '{t} 表面 质感', '{a} 细节 局部', '{a} 边缘 轮廓', '{a} 光泽 肌理', '{s} 材质', '{a} 触感', '{t} 磨痕'] },
  { pos: '时间光线', patterns: ['{t} 光线 时间', '{a} 天气 季节', '{t} 时刻 光影', '{a} 明暗 对比', '{t} 时间 流逝', '{s} 光影', '{a} 晨昏', '{t} 时令'] },
  { pos: '感官细节', patterns: ['{s}', '{a} 声音 细节', '{t} 气味 触感', '{a} 特写 局部', '{a} 温度 触感', '{s} 声音', '{a} 回响', '{t} 气息'] },
  { pos: '状态变化', patterns: ['{a} 状态', '{a} 新旧 变化', '{s} 残留', '{a} 开启 合上', '{t} 前后 状态', '{a} 静止 移动', '{s} 痕迹', '{a} 完整 破损'] },
  { pos: '意象联想', patterns: ['{t} 意象', '{a} 象征物', '{m} 画面', '{t} 记忆 物件', '{s} 联想', '{a} 隐喻', '{t} 氛围 元素', '{m} 物象'] },
]

export function buildSearchQueries(
  theme: string, coreObject: string, coreAction: string,
  specificContent = '', mood = '', refreshIndex = 0, seen: string[] = [],
  extraSeeds: string[] = []
): string[] {
  const t = theme.trim()
  const spec = specificContent.trim().slice(0, 20)
  const anchor = (coreObject || t).trim()
  const m = mood.trim()
  const themeNouns = extractNounPhrases(t).slice(0, 2)
  const specNouns = extractNounPhrases(spec).slice(0, 2)
  // 主题与具体内容的具象名词共同作为检索锚，避免只围绕主题空转
  const anchors = Array.from(new Set([anchor, ...specNouns, ...themeNouns])).filter(Boolean)
  const fill = (pattern: string, a: string) => pattern
    .replace('{a}', a || t)
    .replace('{t}', t)
    .replace('{s}', spec || `${t} 声音 细节`)
    .replace('{coreAction}', coreAction || t)
    .replace('{m}', m || `${t} 情绪`)
    .replace(/\s+/g, ' ')
    .trim()

  // 复合句主题：每个语义重心都作为独立检索锚，避免只围绕前半句或核心物件空转
  const foci = splitThemeFoci(t).filter(f => f !== t)
  const purpose = detectConceptPurpose(t, spec)
  const q: string[] = [t, ...foci, ...(spec ? [spec] : []), ...specNouns, ...themeNouns]
  if (m) q.push(`${anchor} ${m}`)
  // 广告/宣传用途：按卖点与创意角度优先检索，而不是只围绕核心物件打转
  if (purpose === 'advertising') {
    const rotatedAngles = [...ADVERTISING_QUERY_ANGLES.slice(refreshIndex % ADVERTISING_QUERY_ANGLES.length),
      ...ADVERTISING_QUERY_ANGLES.slice(0, refreshIndex % ADVERTISING_QUERY_ANGLES.length)]
    rotatedAngles.slice(0, 16).forEach(a => q.push(`${t} ${a}`, `${anchor} ${a}`))
  }
  // 用户自行添加的创意拓展词优先级最高：不作相关度拦截，直接作为检索角度种子开拓新联想
  extraSeeds.forEach(seed => {
    if (!seed) return
    q.push(seed, `${anchor} ${seed}`, `${seed} 关联`, `${seed} 创意`)
    if (purpose === 'advertising') q.push(`${seed} 广告`)
  })
  // 每个角度取 4 条模板并按 refreshIndex 轮换顺序与锚点，单次检索量大幅扩大且每次角度组合不同
  for (let g = 0; g < ANGLE_GROUPS.length; g++) {
    const group = ANGLE_GROUPS[(g + refreshIndex) % ANGLE_GROUPS.length]
    for (let k = 0; k < 6; k++) {
      const pattern = group.patterns[(refreshIndex * 3 + g + k) % group.patterns.length]
      const a = anchors[(refreshIndex + g + k) % anchors.length]
      q.push(fill(pattern, a))
    }
  }
  // 从已检索词派生新检索词，打破重复检索陷入同一批联想结果的问题
  const offsets = ['细节', '状态', '变化', '局部', '痕迹', '轮廓', '前后', '对照', '材质', '声音']
  q.push(`${anchor} ${offsets[Math.abs(refreshIndex) % offsets.length]}`)
  if (seen.length) {
    const s1 = seen[Math.abs(refreshIndex * 2) % seen.length]
    const s2 = seen[Math.abs(refreshIndex * 2 + 1) % seen.length]
    q.push(`${s1} 相关`, `${anchor} ${s2} 细节`, `${s2} 变化`)
  }
  // 按主题类型优先检索「用户方式」的激活维度，再轮转其余维度，保证任意主题都覆盖多角度而非只搜核心物件
  const dimShort = (d: string) => d.replace(/^由什么|^有什么|^可以|^与什么/, '')
  const active = activeDimensionsFor(detectConceptGenre(t, spec), purpose)
  const restDims = ALL_CONCEPT_DIMENSIONS.filter(d => !active.includes(d as ConceptDimension))
  const rotatedAll = [...active, ...restDims].map(dimShort)
  const rotated = [...rotatedAll.slice(refreshIndex % rotatedAll.length), ...rotatedAll.slice(0, refreshIndex % rotatedAll.length)]
  rotated.slice(0, 34).forEach((d, idx) => q.push(`${t} ${d}`, `${anchors[idx % anchors.length]} ${d}`));
  foci.forEach((focus, fi) => {
    const focusAnchors = [focus, ...extractNounPhrases(focus).slice(0, 2)]
    focusAnchors.forEach(a => active.slice(fi * 3, fi * 3 + 10).forEach(d => q.push(`${a} ${dimShort(d)}`)))
  });
  // 议题与提问类检索词，覆盖「来历 / 适合人群 / 传承 / 境遇 / 衍生作品 / 为什么 / 怎么」等概念短语
  [`${t} 的来历`, `${t} 的历史`, `${t} 什么人适合`, `${t} 为什么要${coreAction || t}`,
   `${t} 如何传承`, `${t} 在现代的境遇`, `${t} 衍生作品`, `${t} 相关文学作品`,
   `${t} 和什么是同类`, `${t} 由什么组成`, `${t} 与什么绑定`, `${t} 可以引申出什么`,
   `${t} 怎么${coreAction || '做'}`, `${t} 有什么特征`, `${t} 代表什么`]
    .forEach(item => q.push(item))
  return Array.from(new Set(q.filter(Boolean))).slice(0, 160)
}

// 通过多重联网检索产生主题相关关键词池；refreshIndex 每次递增时切换检索角度与模板，
// 并可由 exclude 排除已检索过的词，确保「重新检索」得到不同关键词
export async function fetchWebSuggestionPool(
  theme: string,
  coreObject: string,
  coreAction: string,
  signal?: AbortSignal,
  specificContent = '',
  mood = '',
  refreshIndex = 0,
  exclude: string[] = [],
  modelConfig?: ScriptModelConfig,
  onNetwork?: (network: ConceptNetwork) => void,
  extraSeeds: string[] = []
): Promise<string[]> {
  // 概念语义网络：外接模型按全维度生成，本地常识图谱兜底并补足维度
  const localNetwork = buildLocalConceptNetwork(theme, specificContent, mood)
  const modelNetwork = modelConfig ? await requestConceptNetwork(modelConfig, theme, specificContent, mood, signal) : null
  const mergedMap = new Map(localNetwork.terms.map(t => [t.term, t]))
  if (modelNetwork) modelNetwork.terms.forEach(t => mergedMap.set(t.term, t))
  // 用户自定义创意词不经过相关度查验，直接注入概念网络作为检索角度种子
  extraSeeds.forEach(seed => {
    if (seed && !mergedMap.has(seed)) {
      mergedMap.set(seed, { term: seed, dimension: '广告创意意象', reason: '用户自行添加的创意拓展词' })
    }
  })
  const network: ConceptNetwork = {
    core: theme.trim(),
    terms: Array.from(mergedMap.values()),
    source: modelNetwork ? 'model' : 'local',
  }
  onNetwork?.(network)
  const queries = buildSearchQueries(theme, coreObject, coreAction, specificContent, mood, refreshIndex, exclude, extraSeeds)
  const collected: SearchResult[] = []
  let succeeded = 0
  const batchSize = 12
  for (let start = 0; start < queries.length; start += batchSize) {
    if (signal?.aborted) return []
    const batch = queries.slice(start, start + batchSize)
    // 百度 + 有道双源并发已覆盖多角度，省略不可达时耗时较长的维基兜底以保证检索速度
    const settled = await Promise.allSettled(
      batch.map(q => searchWebMultiSource(q, signal))
    )
    let batchSucceeded = false
    settled.forEach(item => {
      if (item.status === 'fulfilled' && item.value.length) {
        succeeded++
        batchSucceeded = true
        collected.push(...item.value)
      }
    })
    // 首批全部来源失败说明当前网络不可达，避免后续批次重复等待超时
    if (start === 0 && !batchSucceeded) break
  }
  // 全部查询均失败：交由上层提示联网检索失败并重试，不退回本地词库
  if (succeeded === 0) throw new Error('联网检索失败')
  // 新词不足时放宽字面去重，确保多次重新检索仍可产出不同关键词
  let pool = extractWebSuggestions(collected, theme, coreObject, coreAction, specificContent, mood, exclude, 0.84, network)
  if (pool.length < 16 && exclude.length) {
    pool = extractWebSuggestions(collected, theme, coreObject, coreAction, specificContent, mood, exclude, 0.94, network)
  }
  // 概念网络词与联网词合并：语义联想词不受字面去重挤压，覆盖零字面重合的强相关概念
  const conceptTerms = network.terms
    .map(t => t.term)
    .filter(t => validateKeyword(t, theme, coreObject, coreAction, specificContent, mood, network).valid)
  pool = Array.from(new Set([...pool, ...conceptTerms]))
  const seen = new Set(exclude)
  // 主题与具体内容核心名词优先（仅首次），确保关键词同时参考两者
  const head = refreshIndex === 0
    ? [coreObject, theme, ...extractNounPhrases(specificContent).slice(0, 2)]
        .filter(term => validateKeyword(term, theme, coreObject, coreAction, specificContent, mood, network).valid)
    : []
  // 与已检索词做相似度过滤，保证「重新检索」得到的是不同关键词而非近义换皮
  const seenGrams = exclude.map(s => visualSignature(s))
  const similarToSeen = (term: string, threshold: number): boolean => {
    const a = visualSignature(term)
    if (!a.size) return false
    return seenGrams.some(b => {
      if (!b.size) return false
      let shared = 0
      for (const g of a) if (b.has(g)) shared++
      return shared / Math.min(a.size, b.size) >= threshold
    })
  }
  let rest = pool.filter(item =>
    !head.includes(item) && !seen.has(item) && !similarToSeen(item, 0.82)
  )
  if (rest.length < 8 && exclude.length) {
    rest = pool.filter(item => !head.includes(item) && !seen.has(item) && !similarToSeen(item, 0.93))
  }
  if (rest.length < 4 && exclude.length) {
    rest = pool.filter(item => !head.includes(item) && !seen.has(item))
  }
  // 按角度轮转交织，且起始角度随 refreshIndex 变化，每次检索都覆盖不同词性
  const buckets = groupKeywordsByAngle(rest)
  const angles: KeywordAngle[] = ['object', 'action', 'mood', 'scene', 'relation', 'concept']
  const rotatedAngles = [...angles.slice(refreshIndex % angles.length), ...angles.slice(0, refreshIndex % angles.length)]
  const interleaved: string[] = []
  let remaining = rest.length
  while (remaining > 0) {
    for (const angle of rotatedAngles) {
      const item = buckets[angle].shift()
      if (item) { interleaved.push(item); remaining-- }
    }
  }
  const baseResult = Array.from(new Set([...head.filter(item => !seen.has(item)), ...interleaved]))
  // 联网词优先，再用同锚点派生词补足词池规模；派生词同样须通过严格准入总闸
  const derived = deriveAnchoredKeywords(
    theme, coreObject, coreAction, specificContent, mood,
    [...exclude, ...baseResult],
    network
  )
  // 自添创意词无条件置顶保留，不做相关度或字面去重过滤，确保始终可用于检索与勾选
  const ordered = interleaveByConcept(Array.from(new Set([...baseResult, ...derived])), network)
  return Array.from(new Set([...extraSeeds.filter(s => s && !seen.has(s)), ...ordered]))
}

// 锚点派生词：以主题与具体内容中真实出现的具象名词为词根，组合自然可入画的部位/状态/动作搭配。
// 所有派生词一律经过 validateKeyword 同一道准入总闸，不得引入主题未提及的物件（如木质门）
const UNIVERSAL_SUFFIX = ['边', '角', '旁', '痕', '影', '光', '声', '纹']
const ROOT_COMPOUND: Array<[RegExp, string[]]> = [
  [/书|报|信|册|本|页/, ['页', '角', '脊', '封', '摊', '堆', '纸', '签', '香', '翻页', '合上']],
  [/灯|烛|火/, ['罩', '座', '绳', '芯', '晕', '影', '光', '亮起', '暗下']],
  [/表|钟|针/, ['壳', '盖', '链', '盘', '针', '带', '面', '声', '停摆', '走动']],
  [/桌|椅|台|架|柜/, ['面', '腿', '边', '角', '沿', '影', '痕']],
  [/列车|车|门|窗|街|巷/, ['门', '窗', '灯', '座', '线', '牌', '边', '影', '声']],
  [/箱|包|盒|袋/, ['盖', '扣', '锁', '带', '把', '边', '角', '影']],
  [/积水|水|雨|雪|波/, ['面', '边', '影', '纹', '光', '声', '洼', '滴落']],
  [/花|树|叶|草|枝/, ['瓣', '叶', '枝', '影', '香', '色', '痕']],
  [/琴|弦|音/, ['弦', '身', '徽', '音', '案', '谱', '声', '谱页']],
]

export function deriveAnchoredKeywords(
  theme: string,
  coreObject: string,
  coreAction: string,
  specificContent = '',
  mood = '',
  exclude: string[] = [],
  network?: ConceptNetwork | null
): string[] {
  const roots = Array.from(new Set([
    ...extractNounPhrases(`${theme} ${specificContent}`),
    coreObject,
  ])).filter(r => r.length >= 2 && r.length <= 6 && isConcreteNoun(r) && !unanchoredGenericProp(r, `${theme}${specificContent}`))
  const out: string[] = []
  const seen = new Set(exclude)
  for (const root of roots.slice(0, 8)) {
    const rule = ROOT_COMPOUND.find(([re]) => re.test(root))
    // 命中语义词根规则时只使用自然搭配；未命中才回退通用部位后缀，避免「古琴角」这类生造词
    const suffixes = rule ? rule[1] : UNIVERSAL_SUFFIX
    for (const suffix of suffixes) {
      const term = `${root}${suffix}`
      if (seen.has(term) || out.includes(term)) continue
      if (!validateKeyword(term, theme, coreObject, coreAction, specificContent, mood, network).valid) continue
      if (out.some(prev => visualSimilarity(term, prev) >= 0.84)) continue
      out.push(term)
      seen.add(term)
    }
  }
  return out
}

export const SUGGESTIONS_PER_ROUND = 60
const SUGGESTION_ROUND_STEP = 30

export function totalSuggestionRounds(pool: string[]): number {
  if (!pool.length) return 1
  return Math.max(1, Math.ceil(pool.length / SUGGESTION_ROUND_STEP))
}

// 轮次重叠滑动：每轮展示 40 个、步进 20 个，保证「换一个」始终带来新组合且覆盖全部池
export function getSuggestionRound(pool: string[], roundIndex: number): string[] {
  if (!pool.length) return []
  const rounds = totalSuggestionRounds(pool)
  const idx = ((roundIndex % rounds) + rounds) % rounds
  return Array.from({ length: Math.min(SUGGESTIONS_PER_ROUND, pool.length) }, (_, k) =>
    pool[(idx * SUGGESTION_ROUND_STEP + k) % pool.length]
  )
}

export function termBigrams(text: string): Set<string> {
  const clean = (typeof text === 'string' ? text : '').replace(/[^\u4e00-\u9fa5a-zA-Z0-9]/g, '')
  const set = new Set<string>()
  for (let i = 0; i < clean.length - 1; i++) set.add(clean.slice(i, i + 2))
  return set
}

// 剔除「旧书箱 / 旧书箱盖」这类字面高度重叠的近义元素，避免同一物件反复出现
export function isNearDuplicate(item: string, existing: string[]): boolean {
  const a = termBigrams(item)
  if (!a.size) return false
  return existing.some(other => {
    const b = termBigrams(other)
    if (!b.size) return false
    let shared = 0
    for (const g of a) if (b.has(g)) shared++
    return shared / Math.min(a.size, b.size) >= 0.5
  })
}

// 与静态主题无因果关联的突发/激烈道具：若主题、具体内容、场景均未提及，不得随机塞入
const ACTION_PROP = /出租车|夜班公交|摩托车|急刹|翻倒|破碎|甩开|散落|施工围挡|警示锥|飞散|追逐|逃|警报|枪|刀刃/

function actionPropAllowed(analysis: ThemeAnalysis): boolean {
  return ACTION_PROP.test(
    `${analysis.subject}${analysis.specificContent}${analysis.coreAction}${analysis.setting}${analysis.detail}`
  )
}

// 内部自动补充专用：只从主题原文、具体内容、场景设定与主题物件抽取，绝不从泛化词库随机取词
// 注意：与 UI「关键词」不同，UI 关键词仍严格只来自联网检索
export function buildThemeSupplementPool(
  theme: string,
  analysis: ThemeAnalysis,
  hasCharacter: boolean
): string[] {
  const fromText = extractNounPhrases(
    `${theme} ${analysis.setting} ${analysis.detail} ${analysis.specificContent}`
  )
  const candidates = Array.from(new Set([
    ...fromText,
    ...analysis.specificItems,
    ...analysis.props,
  ]))
  return candidates.filter(item =>
    isConcreteNoun(item) &&
    (hasCharacter || !PERSON_TRACE_PATTERN.test(item)) &&
    !(ACTION_PROP.test(item) && !actionPropAllowed(analysis)) &&
    isElementRelevant(item, analysis, hasCharacter)
  )
}

// 主题相关度评分：只有能与主题锚点、具体内容或场景设定建立明确联系的元素才允许补充
export function elementRelevance(item: string, analysis: ThemeAnalysis): number {
  let score = 0
  if (item === analysis.coreObject) score += 6
  if (analysis.specificItems.includes(item)) score += 5
  if (analysis.setting.includes(item) || analysis.detail.includes(item)) score += 3
  if (analysis.props.includes(item)) score += 2
  if (analysis.themeTokens.some(t => item.includes(t) || t.includes(item))) score += 2
  if (isThemeRelatedSuggestion(item, analysis.subject, analysis.coreObject, analysis.coreAction)) score += 2
  return score
}

// 元素是否逻辑可行：词性合格、无人物泄漏、无突发道具冲突、与主题有可验证的直接联系
export function isElementRelevant(
  item: string,
  analysis: ThemeAnalysis,
  hasCharacter = true,
  exclude: string[] = []
): boolean {
  if (exclude.includes(item) || !isConcreteNoun(item)) return false
  if (!hasCharacter && PERSON_TRACE_PATTERN.test(item)) return false
  if (ACTION_PROP.test(item) && !actionPropAllowed(analysis)) return false
  const themeText = `${analysis.subject}${analysis.specificContent}`
  const core = analysis.coreObject
  // 主题与具体内容未点名的泛化门框/木箱类物件，一律不得作为随机补充
  if (unanchoredGenericProp(item, themeText)) return false
  const directAnchor =
    item === core ||
    analysis.specificItems.includes(item) ||
    themeText.includes(item) ||
    (Boolean(core) && (item.includes(core) || core.includes(item))) ||
    analysis.themeTokens.some(t => t.length >= 2 && (item.includes(t) || t.includes(item)))
  // 以主题原文 + 核心对象 + 核心行为中的有效双字片段为语义锚，不信任泛化设定中的凑数物件
  const meaningfulGrams = themeGramOverlap(item, analysis.subject, core, analysis.coreAction)
  return directAnchor || meaningfulGrams >= 1
}

// 主题锚点驱动的关联物件：仅在主题或具体内容明确出现该语义锚时才启用，
// 用于在不塞入泛化词的前提下，为长片提供逻辑自洽的配套物件
const ASSOCIATION_RULES: Array<{ anchor: RegExp; items: string[] }> = [
  { anchor: /书|读|阅|书店|书架/, items: ['书架', '书页', '书签', '旧书箱', '书脊', '木书桌', '阅读灯', '纸信封', '目录页'] },
  { anchor: /咖啡|茶|杯|吧台/, items: ['咖啡杯', '陶瓷杯', '玻璃水杯', '茶碟', '杯垫', '木质吧台', '玻璃窗', '铁皮壶'] },
  { anchor: /雨|伞|水洼|积水/, items: ['深色雨伞', '积水坑', '雨靴', '排水格栅', '屋檐滴水', '玻璃水痕', '透明雨披', '雨棚支架'] },
  { anchor: /夜|灯|霓虹|街灯/, items: ['路灯杆', '霓虹招牌', '亮着灯的窗格', '街角灯箱', '夜市长椅', '灯罩', '灯绳'] },
  { anchor: /雪|冰|冬|寒/, items: ['积雪石阶', '结霜栏杆', '冰凌', '雪地脚印', '屋檐冰锥', '冬日手套', '围炉铁壶'] },
  { anchor: /海|浪|船|岸|码头|沙滩/, items: ['礁石', '防波堤', '搁浅木船', '渔网', '贝壳', '救生圈', '旧码头木桩', '帆布桅杆'] },
  { anchor: /表|钟|修表|齿轮/, items: ['旧钟表', '放大镜', '钟表齿轮', '发条盒', '柜台', '玻璃罩', '旧钥匙', '绒布垫'] },
  { anchor: /收音机|录音|唱片|磁带|音响/, items: ['收音机旋钮', '刻度盘', '金属天线', '扬声器网罩', '电源线', '木质外壳', '旧唱片', '磁带盒'] },
  { anchor: /操场|校园|跑道|球场/, items: ['看台栏杆', '跑道白线', '帆布包', '篮球架', '自行车棚', '木质长椅', '粉笔盒'] },
  { anchor: /街|巷|城|楼|胡同/, items: ['街角路灯', '斑马线', '卷帘门', '公交站牌', '老式信箱', '铁艺栏杆', '石墩', '广告灯箱'] },
  { anchor: /林|树|山|木屋|森/, items: ['粗壮树干', '青苔岩石', '落叶层', '木桥', '树桩年轮', '藤编篮', '木栅栏'] },
  { anchor: /花|草|园|盆/, items: ['花盆', '藤编篮', '木栅栏', '花瓶', '盆栽', '竹篱'] },
  { anchor: /桌|吧台/, items: ['木桌', '藤编椅', '杯垫', '木质吧台', '纸菜单', '阅读灯'] },
  { anchor: /厨房|灶|餐/, items: ['陶瓷碗', '铁锅', '调料瓶', '木托盘', '杯垫'] },
  { anchor: /窗/, items: ['玻璃窗', '窗棂', '布帘'] },
]

function validSupplement(
  item: string,
  analysis: ThemeAnalysis,
  hasCharacter: boolean,
  exclude: string[],
  retrieved: string[]
): boolean {
  if (!isConcreteNoun(item)) return false
  // 随机补充绝不与已检索过的关键词相同，也不与既有元素重复
  if (exclude.includes(item) || retrieved.includes(item)) return false
  if (!hasCharacter && PERSON_TRACE_PATTERN.test(item)) return false
  if (ACTION_PROP.test(item) && !actionPropAllowed(analysis)) return false
  if (unanchoredGenericProp(item, `${analysis.subject}${analysis.specificContent}`)) return false
  return true
}

export function buildAssociatedElements(
  analysis: ThemeAnalysis,
  hasCharacter: boolean,
  count: number,
  seed: number,
  retrieved: string[] = [],
  exclude: string[] = []
): string[] {
  const text = `${analysis.subject}${analysis.specificContent}`
  const out: string[] = []
  for (const rule of ASSOCIATION_RULES) {
    if (!rule.anchor.test(text)) continue
    for (const item of rule.items) {
      if (!validSupplement(item, analysis, hasCharacter, exclude, retrieved)) continue
      if (!isNearDuplicate(item, out)) out.push(item)
    }
  }
  // 同主题下按 seed 确定性轮转，保证「重新生成」能换出不同搭配
  if (out.length > 1) {
    const offset = Math.abs(seed) % out.length
    const rotated = [...out.slice(offset), ...out.slice(0, offset)]
    return rotated.slice(0, count)
  }
  return out.slice(0, count)
}

// 从已选关键词的角度扩展全新随机补充：先按物件/动作/情绪/场景/关系定位角度，
// 再以该词本身触发关联物件规则，产出的词既不与已检索关键词重复，也不与已选词相同
export function expandFromSelectedKeywords(
  selected: string[],
  analysis: ThemeAnalysis,
  hasCharacter: boolean,
  count: number,
  seed: number,
  retrieved: string[] = [],
  exclude: string[] = []
): string[] {
  const chosen = Array.from(new Set(selected.map(s => s.trim()).filter(Boolean)))
  if (!chosen.length || count <= 0) return []
  const candidates: string[] = []
  const angleByTerm = new Map(chosen.map(term => [term, classifyKeywordAngle(term)]))
  for (const rule of ASSOCIATION_RULES) {
    // 已选词命中该语义锚时，按该角度引入配套物件；动作/情绪/关系词也借此落到具体可见事物
    const hitDirect = chosen.some(term => rule.anchor.test(term))
    if (!hitDirect && !rule.anchor.test(`${analysis.subject}${analysis.specificContent}`)) continue
    for (const item of rule.items) {
      if (!validSupplement(item, analysis, hasCharacter, [...exclude, ...chosen], retrieved)) continue
      if (!isNearDuplicate(item, [...chosen, ...candidates])) candidates.push(item)
    }
  }
  // 角度驱动的具体化扩展：为动作/情绪/关系词补齐主题核心对象的可见伴随物
  const narrativeAngles = new Set(
    Array.from(angleByTerm.values()).filter(a => a === 'action' || a === 'mood' || a === 'relation')
  )
  if (narrativeAngles.size) {
    for (const item of buildAssociatedElements(analysis, hasCharacter, 40, seed, retrieved, [...exclude, ...chosen])) {
      if (validSupplement(item, analysis, hasCharacter, [...exclude, ...chosen], retrieved) &&
          !isNearDuplicate(item, [...chosen, ...candidates])) {
        candidates.push(item)
      }
    }
  }
  if (candidates.length <= 1) return candidates.slice(0, count)
  const offset = Math.abs(seed) % candidates.length
  const rotated = [...candidates.slice(offset), ...candidates.slice(0, offset)]
  const out: string[] = []
  for (const item of rotated) {
    if (out.length >= count) break
    if (!isNearDuplicate(item, out)) out.push(item)
  }
  return out
}

// 补充元素按顺序：具体内容名词 → 高相关联网名词；按相关度分档后在档内确定性随机，绝不凑数塞无关元素
export function getRelatedExtras(
  pool: string[],
  exclude: string[],
  count: number,
  seed: number,
  preferred: string[] = [],
  analysis?: ThemeAnalysis,
  hasCharacter = true,
  trusted: string[] = [],
  retrieved: string[] = []
): string[] {
  const filterValid = (arr: string[]) => Array.from(new Set(arr)).filter(item => {
    if (retrieved.includes(item)) return false
    if (!analysis) return !exclude.includes(item) && isConcreteNoun(item)
    if (trusted.includes(item)) return validSupplement(item, analysis, hasCharacter, exclude, retrieved)
    return isElementRelevant(item, analysis, hasCharacter, exclude)
  })
  const out: string[] = []
  const pickFrom = (arr: string[]) => {
    const ranked = filterValid(arr)
      .sort((a, b) => {
        const sa = analysis ? elementRelevance(a, analysis) : 0
        const sb = analysis ? elementRelevance(b, analysis) : 0
        return sb - sa
      })
    // 按相关度分档：每档内确定性随机，优先取高相关档，避免纯随机命中无关词
    const bands: string[][] = []
    ranked.forEach(item => {
      const score = analysis ? elementRelevance(item, analysis) : 0
      const band = bands.find(b => (analysis ? elementRelevance(b[0], analysis) : 0) === score)
      if (band) band.push(item)
      else bands.push([item])
    })
    for (const band of bands) {
      const shuffled = band.slice()
      for (let k = shuffled.length - 1; k > 0; k--) {
        const j = Math.floor(Math.abs(Math.sin((seed + k * 17.3) * 12.9898) * 43758.5453)) % (k + 1)
        ;[shuffled[k], shuffled[j]] = [shuffled[j], shuffled[k]]
      }
      for (const item of shuffled) {
        if (out.length >= count) return
        if (!isNearDuplicate(item, [...exclude, ...out])) out.push(item)
      }
      if (out.length >= count) return
    }
  }
  pickFrom(preferred)
  pickFrom(pool)
  return out
}

// 兼容旧调用名：关键词校验（不限名词）
export const isValidCustomSuggestion = isValidKeyword
