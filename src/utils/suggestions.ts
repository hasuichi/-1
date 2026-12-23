import { searchWeb, type SearchResult } from './search'
import { extractNounPhrases, isConcreteNoun, isFixedObject } from './wordClass'
import { PERSON_TRACE_PATTERN, type ThemeAnalysis } from './cinematography'
import { visualSimilarity } from './visualSanity'

// 主题强相关事物建议库：按主题语义匹配，保证每个建议都是可入画的具象事物
interface SuggestionRule {
  test: RegExp
  items: string[]
}

const RULES: SuggestionRule[] = [
  {
    test: /雨|暴雨|rain/i,
    items: [
      '深色雨伞', '积水坑', '霓虹灯牌', '金属护栏', '雨衣下摆', '湿滑斑马线', '街角路灯',
      '玻璃幕墙水痕', '停靠的出租车', '排水格栅', '屋檐滴水', '雨靴', '公交站牌', '便利店招牌',
      '翻倒的垃圾桶', '透明雨披', '潮湿纸箱', '地下通道入口', '红绿灯', '窗台雨滴', '水洼倒影中的楼影',
      '人行道地砖', '共享单车', '塑料雨棚', '湿漉漉的木质长椅', '飘落的传单', '地铁站台阶', '伞骨', '雨刮器', '玻璃上的手印',
    ],
  },
  {
    test: /夜|深夜|午夜|night/i,
    items: [
      '路灯杆', '亮着灯的窗格', '夜市长椅', '停靠的车辆', '霓虹招牌', '天桥阶梯', '发光自动售货机',
      '便利店玻璃门', '远处高楼灯带', '报刊亭', '电话亭', '夜班公交', '地铁标识牌', '巷口铁门',
      '空荡的斑马线', '阳台晾衣杆', '楼顶水塔', '地下车库入口', '街边烧烤摊', '广告灯箱', '栏杆上的锁',
      '窗边台灯', '纸杯与烟灰缸', '钟表', '旧电视屏幕', '夜色中的电线杆', '公交站长椅', '楼道声控灯', '便利店关东煮锅', '月亮',
    ],
  },
  {
    test: /雪|冰|冬|snow/i,
    items: [
      '积雪石阶', '结霜栏杆', '木门框', '一串脚印', '雪人', '冰凌', '厚厚的积雪屋顶', '红色围巾',
      '冒热气的茶杯', '堆起的雪堆', '光秃的树枝', '木柴堆', '玻璃窗上的冰花', '暖炉', '冬日手套',
      '雪地里的长椅', '结冰的湖面', '松树枝上的积雪', '旧木屋', '路灯灯罩积雪', '毛线帽',
      '雪地脚印延伸向远方', '铁艺大门', '窗台上的积雪', '冻住的水龙头', '围炉铁壶', '雪橇', '枯黄芦苇', '羊绒披肩', '屋檐冰锥',
    ],
  },
  {
    test: /海|浪|沙滩|ocean|sea/i,
    items: [
      '礁石', '搁浅木船', '贝壳', '防波堤', '翻涌浪花', '湿沙纹理', '灯塔', '海边栈道',
      '渔网', '漂浮浮标', '沙滩遮阳伞', '椰子壳', '海鸥', '退潮水洼', '旧码头木桩', '救生圈',
      '磁带与随身听', '玻璃瓶中的纸条', '帆船桅杆', '滨海栏杆', '岩石缝隙的海草', '拖鞋印', '沙滩排球', '海堤石阶', '帆布躺椅', '小船锚链', '湿漉漉的渔筐', '远处货轮', '海螺', '防风外套', '潮水退去的纹路',
    ],
  },
  {
    test: /森|树林|林|山|野|forest/i,
    items: [
      '粗壮树干', '青苔岩石', '倒木', '蕨类丛', '藤蔓', '蘑菇', '林间小径', '木制路标',
      '树桩年轮', '溪水与鹅卵石', '落叶层', '鸟巢', '松果', '木桥', '树皮纹理', '野花',
      '苔藓石阶', '竹篱', '山涧瀑布', '枯枝', '猎人的旧背包', '石碑', '林间木屋', '藤编篮', '木栅栏', '苔痕斑驳的石墙', '山雾中的远峰', '蝴蝶', '树根盘绕', '生锈的铁链',
    ],
  },
  {
    test: /城|都市|街|巷|楼|city|street/i,
    items: [
      '招牌灯箱', '斑马线', '玻璃幕墙', '街边电话亭', '天桥', '地铁出入口', '老式居民楼阳台',
      '霓虹招牌', '街角报刊亭', '垃圾桶', '消防栓', '路灯', '停放的自行车', '电线与变压器',
      '便利店玻璃门', '橱窗模特', '公交车站牌', '铁艺阳台栏杆', '巷口石墩', '卷帘门', '空调外机',
      '涂鸦墙', '老旧信箱', '人行道砖缝', '咖啡馆外摆桌椅', '广告牌', '地下通道台阶', '街边绿化树', '报刊架', '红色邮筒',
    ],
  },
  {
    test: /黄昏|夕阳|日落|sunset/i,
    items: [
      '长椅', '砖墙', '晾衣绳', '铁艺栏杆', '拉长的影子', '屋檐', '石阶', '老式自行车',
      '窗台花盆', '咖啡杯', '晾晒的床单', '电线杆', '远处的塔尖', '屋顶天线', '铁门',
      '草丛', '旧木箱', '石子路', '街角邮筒', '藤椅', '编织篮', '玻璃瓶', '树影', '围墙', '阳台栏杆', '旧钟表', '书页', '陶罐', '风铃', '放学的书包',
    ],
  },
  {
    test: /清晨|黎明|晨光|dawn/i,
    items: [
      '木窗台', '陶瓷杯', '石阶', '晾晒的布匹', '薄雾', '窗台水珠', '鸟笼', '木桌',
      '冒热气的粥碗', '折好的报纸', '庭院水缸', '藤编椅', '竹扫帚', '门环', '菜篮',
      '窗帘一角', '玻璃水瓶', '旧收音机', '花盆里的露水', '木栅栏', '青石板路', '晾衣夹', '帆布包', '铁壶', '半开的木门', '竹席', '布鞋', '小闹钟', '书页', '窗棂',
    ],
  },
  {
    test: /追逐|逃跑|奔跑|飞驰|追击|chase/i,
    items: [
      '翻倒的摊位', '飞散的纸箱', '金属栅栏', '急刹的车辆', '急促脚步', '甩开的背包',
      '散落的文件', '街角路障', '撞开的木门', '翻飞的报纸', '破碎玻璃', '楼梯扶手', '垃圾桶',
      '狭窄巷道', '消防梯', '驶过的公交', '摆放的货箱', '雨棚支架', '铁门', '护栏缺口', '掉落的钥匙', '警示锥', '电线杆', '停放的摩托车', '广告牌支架', '湿滑地砖', '台阶', '玻璃橱窗', '纸箱堆', '施工围挡',
    ],
  },
  {
    test: /悬疑|谜|侦探|秘密|mystery/i,
    items: [
      '半掩的木门', '泛黄信封', '旧钥匙', '桌面台灯', '档案袋', '放大镜', '指纹痕迹',
      '拉开的抽屉', '倒扣的相框', '断点电话线', '旧照片', '钟表', '陌生名片', '窗帘缝隙',
      '上锁的箱子', '烧焦的纸角', '墨水印迹', '墙上的挂钟', '暗格', '手电筒', '绳索', '旧唱片', '药瓶', '泛黄笔记本', '门缝下的纸条', '铁盒', '印章', '皮鞋印', '百叶窗', '旧打字机',
    ],
  },
  {
    test: /赛博|机械|未来|全息|cyber/i,
    items: [
      '全息显示屏', '金属管线', '发光灯带', '玻璃舱门', '机械臂', '悬浮投影',
      '数据流屏幕', '霓虹广告牌', '通风管道', '电缆束', '金属格栅地面', '透明数据舱',
      '无人机', '工业阀门', '光导纤维', '芯片匣', '机械键盘', '废弃终端', '义体外壳', '电梯门',
      '警戒灯', '金属楼梯', '冷却液管', '玻璃幕墙', '立体路标', '全息招牌', '传感器探头', '能量电池', '磁悬浮轨道', '控制手柄',
    ],
  },
  {
    test: /对话|交谈|重逢|告别|talk/i,
    items: [
      '木桌', '两把椅子', '冒热气的茶杯', '窗边窗帘', '相框', '旧照片', '信封', '台灯',
      '书页', '钢笔', '窗台绿植', '咖啡杯', '手表', '纸巾盒', '玻璃水杯', '围巾', '外套搭在椅背', '留声机', '旧唱片', '花瓶', '菜单', '车钥匙', '背包', '窗棂', '书架', '地毯', '烛台', '糖果盒', '门牌', '雨伞架',
    ],
  },
  {
    test: /史诗|宏大|远征|宇宙|星|epic/i,
    items: [
      '高耸石柱', '绵延山脊', '巨型拱门', '成群旗帜', '古老石碑', '烽火台', '巨舰',
      '云海', '阶梯神殿', '青铜雕像', '星图', '战鼓', '盔甲', '漫长石阶', '悬崖栈道',
      '篝火', '远征车队', '石桥', '巨树', '披风', '号角', '玉璧', '古城墙', '浮雕壁画', '祭坛', '飞天石像', '穹顶', '沙盘地图', '青铜鼎', '旗帜残片',
    ],
  },
  {
    test: /宣传|企业|品牌|产品|广告/i,
    items: [
      '品牌标志墙', '精密仪器', '流水线', '产品特写', '玻璃展柜', '会议室长桌', '城市天际线',
      '员工协作', '工匠双手', '材料样本', '检测仪表', '包装盒', '交付箱', '展厅陈设', '产品陈列架',
      '样机', '蓝图', '质量证书', '钢架结构', '运输车队', '实验室器皿', '芯片', '精密齿轮', '洁净车间', '品牌色背景', '奖杯', '文件档案', '屏幕数据', '产品零件', '名片',
    ],
  },
]

const GENERIC_ITEMS = [
  '木质门框', '石阶', '金属栏杆', '旧木箱', '陶瓷杯', '玻璃窗', '窗台', '长椅',
  '泛黄书页', '台灯', '麻绳', '铁艺大门', '青石板路', '相框', '旧钟表', '藤编椅',
  '布帘', '铜钥匙', '纸信封', '花瓶', '木桌', '地板纹理', '墙面刻痕', '玻璃瓶',
  '折扇', '编织篮', '陶罐', '门环', '旧皮箱', '木栅栏', '雨伞架', '风铃',
]

export const SUGGESTIONS_PER_ROUND = 20

export function buildSuggestionPool(theme: string): string[] {
  const input = theme.trim()
  const pool: string[] = []
  for (const rule of RULES) {
    if (rule.test.test(input)) pool.push(...rule.items)
  }
  if (pool.length < SUGGESTIONS_PER_ROUND * 2) pool.push(...GENERIC_ITEMS)
  return Array.from(new Set(pool.map(s => s.trim()).filter(Boolean)))
}

// 主题强相关事物：优先包含主题核心对象与主题原文中出现的具象名词
export function buildThemeSuggestions(theme: string, coreObject: string): string[] {
  const head = [coreObject].filter(Boolean)
  const nouns = (theme.match(/[\u4e00-\u9fa5]{2,4}/g) || [])
    .filter(s => !/^(关于|一个|一段|山|的|在|与|和|里|中|上|下)$/.test(s))
  return Array.from(new Set([...head, ...nouns, ...buildSuggestionPool(theme)]))
}

// ---------- 联网检索产生关键词（不限名词，不使用本地词库） ----------
function cleanTitle(raw: string): string {
  return raw
    .replace(/[（(].*?[)）]/g, '')
    .replace(/[【】\[\]《》「」:：,，、。!！?？"'’“”\d]/g, '')
    .replace(/\s+/g, '')
    .replace(/^(关于|有关|在|从|一个|一家|一只|一种|如何|怎样|为什么|什么是)/, '')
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

// 判断一个事物是否与主题强相关（与核心对象/行为互含，或共享至少 2 字连续片段）
export function isThemeRelatedSuggestion(
  term: string, theme: string, coreObject: string, coreAction: string
): boolean {
  return Boolean(
    (coreObject && (term.includes(coreObject) || coreObject.includes(term))) ||
    (coreAction && (term.includes(coreAction) || coreAction.includes(term))) ||
    themeGramOverlap(term, theme, coreObject, coreAction) >= 1
  )
}

// 关键词不要求为名词：允许动作、情绪、氛围、关系、场景短语，但排除检索噪声、影视周边与技术参数
const KEYWORD_NOISE =
  /免费|在线观看|在线播放|完整版|高清|下载|网盘|资源|百度|贴吧|知乎|微博|豆瓣|官网|招聘|价格|多少钱|是什么|在哪看|怎么办|怎么样|好不好|有哪些|为什么|怎么|图片|视频|电影|日剧|电视剧|综艺|动漫|小说|漫画|游戏|百科|词条|教程|攻略|排行榜|最新|推荐|在线|播放|全集|迅雷|磁力|片源|字幕|预告|影评|剧情介绍|演员表|结局|百度百科|之恋|主角|人物介绍|角色|台词|主题曲|片尾曲|海报|剧照|拍摄|取景|同人|周边|手办|笔趣|顶点|起点中文|运镜|镜头|机位|光线|逆光|侧光|布光|色调|影调|转场|特效|专业|抽象|隐喻|象征|贴合|贴近|http|www|\.com|\.cn|\d{4}年/

export function isValidKeyword(text: string): boolean {
  const s = cleanTitle(text)
  if (s.length < 2 || s.length > 16) return false
  if (KEYWORD_NOISE.test(s)) return false
  if (/^\d+$/.test(s)) return false
  return /[\u4e00-\u9fa5A-Za-z]/.test(s)
}

// 关键词角度：物件/动作/情绪/场景/关系，决定它在剧本中的正确呈现形式
export type KeywordAngle = 'object' | 'action' | 'mood' | 'scene' | 'relation'

const ACTION_WORD =
  /追逐|奔跑|行走|靠近|离开|告别|重逢|翻|推|拉|拾|放|打开|合上|探索|寻找|等待|回望|跟随|飘|落|流|闪|响起|低语|交谈|转身|停留|出发|抵达|停步|错身|伸手|移开|环绕|匀开|扫过|晃动|滴落|升起/
const MOOD_WORD =
  /安静|平静|温暖|冷清|孤独|紧张|压抑|欢快|明亮|阴郁|克制|怅然|静谧|怀旧|温柔|肃穆|空旷|喧嚣|柔和|沉重|轻松|神秘|不安|坚定|忧郁|浪漫|荒凉|从容|孤寂|清凉|沉静|舒缓|紧绷/
const RELATION_WORD =
  /重逢|告别|分别|相望|并肩|对峙|错过|等待|守护|陪伴|和解|依赖|距离|呼应|对照|连接|交接|回望|相随|错身/

export function classifyKeywordAngle(term: string): KeywordAngle {
  const s = term.trim()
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
  const out: Record<KeywordAngle, string[]> = { object: [], action: [], mood: [], scene: [], relation: [] }
  Array.from(new Set(items.map(s => s.trim()).filter(Boolean))).forEach(item => {
    out[classifyKeywordAngle(item)].push(item)
  })
  return out
}

// 泛指时间/天气词：单独命中不足以证明与主题物件或事件相关
const GENERIC_THEME_GRAM = /清晨|黄昏|深夜|夜晚|雨夜|午后|黎明|春日|夏日|秋日|冬日|早晨|傍晚|晴天|雨天|雪后|季节|时光/

// 关键词相关度评分：具体内容中的双字锚权重最高，主题中的泛指时间词权重最低
export function keywordRelevance(
  term: string,
  theme: string,
  coreObject: string,
  coreAction: string,
  specificContent = ''
): number {
  let score = 0
  if (coreObject && term.includes(coreObject)) score += 6
  if (coreAction && term.includes(coreAction)) score += 3
  const specificGrams = themeGrams(specificContent, '', '')
  score += specificGrams.filter(g => term.includes(g)).length * 3
  const themeGramsList = themeGrams(`${theme}${coreAction}`, coreObject, coreAction)
  score += themeGramsList.filter(g => term.includes(g))
    .reduce((sum, g) => sum + (GENERIC_THEME_GRAM.test(g) ? 1 : 2), 0)
  if (term.length < 3) score -= 1
  if (term.length > 12) score -= 1
  return score
}

// 从联网搜索结果中提取与主题相关的关键词（不限名词），按相关度排序并去重
export function extractWebSuggestions(
  results: SearchResult[],
  theme: string,
  coreObject: string,
  coreAction: string,
  specificContent = ''
): string[] {
  const scored = new Map<string, number>()
  for (const r of results) {
    const isWiki = /wikipedia\.org/.test(r.url)
    // 联想接口直接给短词；百科摘要只提取合规名词碎片，不截取任意汉字块
    const candidates = isWiki
      ? [r.title, ...extractNounPhrases(r.snippet)]
      : [r.title]
    for (const raw of candidates) {
      const term = cleanTitle(raw)
      if (!isValidKeyword(term) || scored.has(term)) continue
      const score = keywordRelevance(term, theme, coreObject, coreAction, specificContent)
      // 严格相关性：须命中具体内容锚、核心对象/行为，或至少两个主题有效双字锚
      if (score < 3) continue
      scored.set(term, score)
    }
  }
  const ranked = Array.from(scored.entries())
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'zh-CN'))
    .map(([term]) => term)
  const out: string[] = []
  for (const term of ranked) {
    // 相关度高的短语可包含较短主题词，但剔除高度雷同的变体
    if (out.some(prev => visualSimilarity(term, prev) >= 0.78)) continue
    out.push(term)
    if (out.length >= 200) break
  }
  return out
}

// 多角度检索词：主体、行为、场景、道具、材质、动作、情绪、关系、时间、细节，兼顾丰富度与主题锚定
export function buildSearchQueries(theme: string, coreObject: string, coreAction: string, specificContent = ''): string[] {
  const t = theme.trim()
  const q: string[] = [
    t,
    coreObject,
    `${coreObject || t} ${coreAction}`.trim(),
    ...extractNounPhrases(`${t} ${specificContent}`).slice(0, 4),
    `${t} 场景 空间`,
    `${t} 物件 道具`,
    `${t} 动作 细节`,
    `${t} 情绪 氛围`,
    `${t} 关系 变化`,
    `${coreObject || t} 材质 纹理`,
    `${t} 光线 时间`,
    `${coreObject || t} 特写 局部`,
  ]
  if (specificContent.trim()) q.push(specificContent.trim().slice(0, 20))
  return Array.from(new Set(q.filter(Boolean))).slice(0, 12)
}

// 通过联网检索产生主题相关关键词池，全部展示完后由调用方从第一轮循环
export async function fetchWebSuggestionPool(
  theme: string,
  coreObject: string,
  coreAction: string,
  signal?: AbortSignal,
  specificContent = ''
): Promise<string[]> {
  const queries = buildSearchQueries(theme, coreObject, coreAction, specificContent)
  const collected: SearchResult[] = []
  let succeeded = 0
  for (const q of queries) {
    if (signal?.aborted) return []
    try {
      const list = await searchWeb(q, signal)
      succeeded++
      collected.push(...list)
    } catch {
      // 首个查询三个来源全失败说明当前网络不可达，避免每条查询重复等待超时
      if (succeeded === 0) break
    }
  }
  // 全部查询均失败：交由上层提示联网检索失败并重试，不退回本地词库
  if (succeeded === 0) throw new Error('联网检索失败')
  const pool = extractWebSuggestions(collected, theme, coreObject, coreAction, specificContent)
  // 主题核心对象优先，确保与主题最直接相关；关键词不限名词
  const head = [coreObject, theme].filter(isValidKeyword)
  const rest = pool.filter(item => !head.includes(item))
  // 按角度轮转交织：每个轮次都能同时看到物件、动作、情绪、场景与关系类关键词
  const buckets = groupKeywordsByAngle(rest)
  const angles: KeywordAngle[] = ['object', 'action', 'mood', 'scene', 'relation']
  const interleaved: string[] = []
  let remaining = rest.length
  while (remaining > 0) {
    for (const angle of angles) {
      const item = buckets[angle].shift()
      if (item) { interleaved.push(item); remaining-- }
    }
  }
  return Array.from(new Set([...head, ...interleaved]))
}

const SUGGESTION_ROUND_STEP = 10

export function totalSuggestionRounds(pool: string[]): number {
  if (!pool.length) return 1
  return Math.max(1, Math.ceil(pool.length / SUGGESTION_ROUND_STEP))
}

// 轮次重叠滑动：每轮展示 20 个、步进 10 个，保证「换一个」始终带来新组合且覆盖全部池
export function getSuggestionRound(pool: string[], roundIndex: number): string[] {
  if (!pool.length) return []
  const rounds = totalSuggestionRounds(pool)
  const idx = ((roundIndex % rounds) + rounds) % rounds
  return Array.from({ length: Math.min(SUGGESTIONS_PER_ROUND, pool.length) }, (_, k) =>
    pool[(idx * SUGGESTION_ROUND_STEP + k) % pool.length]
  )
}

function termBigrams(text: string): Set<string> {
  const clean = text.replace(/[^\u4e00-\u9fa5a-zA-Z0-9]/g, '')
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
  { anchor: /雪|冰|冬|寒/, items: ['积雪石阶', '结霜栏杆', '冰凌', '雪地脚印', '木门框', '屋檐冰锥', '冬日手套', '围炉铁壶'] },
  { anchor: /海|浪|船|岸|码头|沙滩/, items: ['礁石', '防波堤', '搁浅木船', '渔网', '贝壳', '救生圈', '旧码头木桩', '帆布桅杆'] },
  { anchor: /表|钟|修表|齿轮/, items: ['旧钟表', '放大镜', '钟表齿轮', '发条盒', '柜台', '玻璃罩', '旧钥匙', '绒布垫'] },
  { anchor: /收音机|录音|唱片|磁带|音响/, items: ['收音机旋钮', '刻度盘', '金属天线', '扬声器网罩', '电源线', '木质外壳', '旧唱片', '磁带盒'] },
  { anchor: /操场|校园|跑道|球场/, items: ['看台栏杆', '跑道白线', '帆布包', '篮球架', '自行车棚', '木质长椅', '粉笔盒'] },
  { anchor: /街|巷|城|楼|胡同/, items: ['街角路灯', '斑马线', '卷帘门', '公交站牌', '老式信箱', '铁艺栏杆', '石墩', '广告灯箱'] },
  { anchor: /林|树|山|木屋|森/, items: ['粗壮树干', '青苔岩石', '落叶层', '木桥', '树桩年轮', '藤编篮', '木栅栏'] },
  { anchor: /花|草|园|盆/, items: ['花盆', '藤编篮', '木栅栏', '花瓶', '盆栽', '竹篱'] },
  { anchor: /桌|吧台/, items: ['木桌', '藤编椅', '杯垫', '木质吧台', '纸菜单', '阅读灯'] },
  { anchor: /厨房|灶|餐/, items: ['陶瓷碗', '铁锅', '调料瓶', '木托盘', '杯垫'] },
  { anchor: /门|走廊|房间/, items: ['木门框', '门环', '布帘', '门把手'] },
  { anchor: /窗/, items: ['玻璃窗', '窗台', '窗棂', '布帘'] },
]

export function buildAssociatedElements(
  analysis: ThemeAnalysis,
  hasCharacter: boolean,
  count: number,
  seed: number
): string[] {
  const text = `${analysis.subject}${analysis.specificContent}`
  const out: string[] = []
  for (const rule of ASSOCIATION_RULES) {
    if (!rule.anchor.test(text)) continue
    for (const item of rule.items) {
      if (!isConcreteNoun(item)) continue
      if (!hasCharacter && PERSON_TRACE_PATTERN.test(item)) continue
      if (ACTION_PROP.test(item) && !actionPropAllowed(analysis)) continue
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

// 补充元素按顺序：具体内容名词 → 高相关联网名词；按相关度分档后在档内确定性随机，绝不凑数塞无关元素
export function getRelatedExtras(
  pool: string[],
  exclude: string[],
  count: number,
  seed: number,
  preferred: string[] = [],
  analysis?: ThemeAnalysis,
  hasCharacter = true,
  trusted: string[] = []
): string[] {
  const filterValid = (arr: string[]) => Array.from(new Set(arr)).filter(item =>
    analysis
      ? (trusted.includes(item)
        ? !exclude.includes(item) && isConcreteNoun(item) &&
          (hasCharacter || !PERSON_TRACE_PATTERN.test(item)) &&
          !(ACTION_PROP.test(item) && !actionPropAllowed(analysis))
        : isElementRelevant(item, analysis, hasCharacter, exclude))
      : !exclude.includes(item) && isConcreteNoun(item)
  )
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
