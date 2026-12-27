// 叙事逻辑引擎：以专业编剧与分镜通则为依据，用「目标 → 阻力 → 可见行动 → 价值翻转 → 新状态」
// 串起整部片子；关键词按叙事功能自然埋设（setup）与回收（payoff），不按镜头配额硬塞。
//
// 内化的编剧/分镜通则（来自公开编剧理论、故事解剖、叙事分镜与连续性剪辑资料）：
// 1. 因果由角色/核心对象的选择驱动，不由作者安排；每镜必须承接上一镜的可见结果。
// 2. 每个场景必须造成一次价值或信息变化；没有变化的段落应压缩或删去。
// 3. 先定信息顺序：观众先看见什么 → 形成什么判断 → 下一条证据如何改变判断。
// 4. 伏笔与回收（契诃夫之枪）：被强调的细节必须在后文以行动兑现，不用解释性台词收场。
// 5. 关键词/道具按叙事功能落位，可跨镜缺席，绝不「每镜分配一个关键词」。
// 6. 连续性剪辑：视线、轴线、运动方向、道具状态跨镜可追踪；景别与机位服务于观看目的。

import type { GenerateParams } from '../types'
import type { Arc, ThemeAnalysis } from './cinematography'
import { resolveVideoCategory, type VideoCategoryProfile } from './videoCategories'
import { buildThemeSupplementPool, classifyKeywordAngle, splitKeywords, type KeywordAngle } from './suggestions'
import { keywordUsage } from './narrativeSpine'
import { extractNounPhrases, isConcreteNoun } from './wordClass'
import { purgeMeaningless } from './meaningfulText'

export const NARRATIVE_METHOD = [
  '因果驱动：每个行动都源于上一镜的可见结果，禁止无铺垫跳转或巧合翻盘',
  '场景价值翻转：每镜至少改变状态、信息或代价之一，不写只交代信息的水镜',
  '信息递进：先写「可见线索 → 观众判断 → 改变判断的新证据」，再排镜头',
  '伏笔回收：被强调的物件与关键词先作日常细节建立，后在关键时刻发挥功能',
  '关键词按叙事功能自然运用，允许部分镜头完全不含已选关键词',
  '连续性与观看目的：机位、景别与光线服务于看清动作与关系，跨镜保持方向、持物与状态一致',
  '对白有方向：只写推进冲突、暴露人物、制造悬念或埋设伏笔的短句，不用台词解释剧情',
].join('；')

export type StoryFunction =
  | 'establish'
  | 'inciting'
  | 'attempt'
  | 'reveal'
  | 'escalate'
  | 'crisis'
  | 'resolve'

export interface LogicalBeat {
  index: number
  func: StoryFunction
  goal: string
  obstacle: string
  action: string
  evidence: string
  valueShift: string
  cause: string
  endState: string
  focus: string
  supporting: string
  keywordUse?: string
}

export interface NarrativeBlueprint {
  engine: '广告' | '纪实' | '剧情'
  dramaticQuestion: string
  protagonistWant: string
  antagonisticForce: string
  cost: string
  infoOrder: string[]
  setupPayoff: Array<{ setup: string; payoff: string }>
  beats: LogicalBeat[]
}

const FUNCTION_LABEL: Record<StoryFunction, string> = {
  establish: '建置常态',
  inciting: '激励事件',
  attempt: '行动受阻',
  reveal: '新证揭示',
  escalate: '代价升级',
  crisis: '关键抉择',
  resolve: '结果回响',
}

function pickFunction(ratio: number, count: number): StoryFunction {
  if (count <= 5) {
    if (ratio < 0.18) return 'establish'
    if (ratio < 0.38) return 'inciting'
    if (ratio < 0.62) return 'attempt'
    if (ratio < 0.82) return 'crisis'
    return 'resolve'
  }
  // 固定叙事阶梯：保证相邻镜功能不重复，避免连续两镜写同一动作
  const ladder: StoryFunction[] = count >= 8
    ? ['establish', 'inciting', 'attempt', 'reveal', 'escalate', 'attempt', 'crisis', 'resolve']
    : ['establish', 'inciting', 'attempt', 'reveal', 'escalate', 'crisis', 'resolve']
  return ladder[Math.min(ladder.length - 1, Math.floor(ratio * count))]
}

function detectEngine(params: GenerateParams, category: VideoCategoryProfile): NarrativeBlueprint['engine'] {
  const text = `${params.theme} ${params.specificContent || ''} ${category.label}`
  if (/广告|宣传|推广|推荐|品牌|商业|带货|宣传片/.test(text)) return '广告'
  if (/纪录|科普|科教|教学|纪实|专题|介绍|纪录片|知识/.test(text)) return '纪实'
  return '剧情'
}

function clean(s: string, fallback: string): string {
  const v = (s || '').trim().replace(/^[，。；、\s]+|[，。；、\s]+$/g, '')
  return v || fallback
}

// 去掉题材/用途后缀与套话，避免把「毛衣广告」「雨夜追逐片」整句当成物件
const GENRE_NOISE = /广告|宣传|推广|推荐|短片|宣传片|视频|文案|策划|脚本|镜头|画面|故事|主题|围绕|关于|的|一件|一个|一只|一场|如何|怎样|什么|为什么|介绍/
const LEADING_VERB = /^(?:修复|修好|制作|追逐|弹|喝|穿戴|拍摄|展示|体验|保护|整理|建造|寻找|守护|烹饪|品尝|冲泡|饮用|抚|挪|放|打开|合上)/
const ABSTRACT_CORE = /^(?:生机|活力|意义|精神|骄傲|自豪|情感|氛围|节奏|张力|关系|变化|状态|过程|品质|价值|力量|生命)$/
const SETTING_NOISE = /日间|夜间|白天|夜晚|清晨|黄昏|围绕|实体空间|场景|之中|里|中|的|和|与/
// 由核心主语与类型推导可拍摄的具体地点，杜绝「与X相关的真实使用场景」这类元叙述
function concreteSetting(core: string, engine: NarrativeBlueprint['engine']): { setting: string; props: string[] } {
  if (/毛衣|针织|衣|服|织物|布料|围巾/.test(core)) return { setting: '室内试衣镜前', props: ['试衣镜', '衣架', '木凳', '袖口'] }
  if (/怀表|钟表|手表|表|齿轮|指针/.test(core)) return { setting: '钟表铺的工作台', props: ['台灯', '镊子', '放大镜', '工作台'] }
  if (/自然|草木|春天|森林|山|草原|花|树|叶/.test(core)) return { setting: '清晨的林间空地', props: ['枝叶', '露水', '石块', '泥土'] }
  if (/茶|水|咖啡|杯|壶|汤|茶具/.test(core)) return { setting: '临窗的桌面', props: ['茶杯', '茶壶', '窗台', '杯托'] }
  if (/车|街道|城市|雨夜|路/.test(core)) return { setting: '夜色中的街口', props: ['路灯', '积水', '车窗', '护栏'] }
  if (/书|笔记|纸|信|画/.test(core)) return { setting: '安静的书桌前', props: ['台灯', '书页', '钢笔', '木椅'] }
  if (/食物|菜|餐|面|米|锅/.test(core)) return { setting: '厨房的操作台', props: ['瓷盘', '木勺', '灶台', '锅盖'] }
  if (/机器|零件|工具|修理/.test(core)) return { setting: '作坊的工作台', props: ['扳手', '零件', '台灯', '铁钳'] }
  return engine === '广告'
    ? { setting: '室内使用现场', props: ['桌面', '台灯', '木椅'] }
    : engine === '纪实'
      ? { setting: '户外实地', props: ['石块', '树叶', '木栏'] }
      : { setting: '旧屋的桌旁', props: ['木椅', '台灯', '旧箱'] }
}

// 从主题第一语义重心提取核心主语：「自然的生机勃勃…」→「自然」，「毛衣广告」→「毛衣」
function themeHeadNoun(theme: string): string {
  const strip = (raw: string) => raw
    .replace(GENRE_NOISE, '')
    .replace(LEADING_VERB, '')
    .replace(/(?:追逐|修复|制作|体验|展示|守护|寻找|建造|整理|拍摄|品尝|饮用)$/, '')
    .replace(/^(?:一只|一个|一件|一场|一双|一杯|一把|那|这)+/, '')
    .replace(/[里中上前后]$/, '')
    .trim()
  const parts = clean(theme, '').split(/[和及与、，,；;。\s的]+/).map(strip)
    .filter(p => p.length >= 2 && p.length <= 8 && !ABSTRACT_CORE.test(p))
  const nouns = [...parts, ...extractNounPhrases(theme).map(strip)]
    .filter(p => p.length >= 2 && p.length <= 8 && !ABSTRACT_CORE.test(p))
  return nouns.find(p => isConcreteNoun(p)) || parts[0] || ''
}

function meaningfulNoun(raw: string): string {
  const s = clean(raw, '')
    .replace(GENRE_NOISE, '')
    .replace(LEADING_VERB, '')
    .replace(/^[和和与及并的\s]+|[和和与及并的\s]+$/g, '')
    .trim()
  return s.length >= 2 && s.length <= 6 && !ABSTRACT_CORE.test(s) && isConcreteNoun(s) ? s : ''
}

// 重建核心主语、核心动作与场景：优先用主题/具体内容/关键词中的真实名词，纠正分析器把整句当物件的问题
function resolveStoryAnchors(
  params: GenerateParams,
  analysis: ThemeAnalysis,
  selected: string[],
  engine: NarrativeBlueprint['engine']
): { core: string; action: string; setting: string; anchorItems: string[] } {
  const specific = clean(params.specificContent || analysis.specificContent, '')
  const hasCharacter = params.hasCharacter !== false
  const { objects: objectKeywords } = splitKeywords(selected)
  // 主题自身的名词优先（「毛衣广告」→「毛衣」），其次具体内容，最后才是所选关键词与分析器兜底
  const candidates = [
    ...extractNounPhrases(params.theme),
    ...analysis.themeTokens,
    ...extractNounPhrases(specific),
    ...analysis.specificItems,
    meaningfulNoun(analysis.coreObject),
    ...objectKeywords,
    ...analysis.props,
  ].map(meaningfulNoun).filter(Boolean)
  const head = themeHeadNoun(params.theme)
  const core = (head && !LEADING_VERB.test(head) && !ABSTRACT_CORE.test(head) ? head : '')
    || candidates.find(item => isConcreteNoun(item))
    || concreteSetting('', engine).props[0]
  const scene = concreteSetting(core, engine)
  const objectKeywordsClean = objectKeywords.map(meaningfulNoun).filter(Boolean)
  const anchorItems = Array.from(new Set([
    ...objectKeywordsClean,
    ...extractNounPhrases(specific).map(meaningfulNoun),
    ...scene.props,
    ...analysis.props.map(meaningfulNoun),
    ...buildThemeSupplementPool(params.theme, analysis, hasCharacter).map(meaningfulNoun),
    ...candidates.filter(item => item !== core),
  ])).filter(item => item !== core && !SETTING_NOISE.test(item) && !GENRE_NOISE.test(item) &&
    !item.includes(core) && !core.includes(item) &&
    !/相$|真实使用|具体空间|相关$|场景$|使用场/.test(item))

  const rawAction = clean(analysis.coreAction, '')
  const genericAction = /位置变化|发生变化|出现|移动|呈现|推进|展开|持续|勃勃/.test(rawAction)
  const themeVerb = `${params.theme} ${specific}`.match(/(修复|追逐|制作|烹饪|冲泡|品尝|饮用|喝|弹|抚|穿戴|守护|寻找|建造|整理|拯救|告别|重逢|选择|证明|展示|体验|生长)/)?.[1] || ''
  const action = !genericAction && rawAction.length >= 2 && rawAction.length <= 10
    ? rawAction
    : themeVerb || (engine === '广告' ? '被真实体验并证明可靠' : engine === '纪实' ? '被观察并厘清真相' : '在阻力中完成改变')

  const rawSetting = clean(analysis.setting, '')
  const setting = rawSetting.length >= 3 && rawSetting.length <= 10 && !rawSetting.includes(params.theme) &&
    !/围绕|实体空间|真实使用|具体空间|日间|夜间|白天|夜晚|相关/.test(rawSetting)
    ? rawSetting
    : scene.setting
  return { core, action, setting, anchorItems }
}

// 按叙事功能把关键词分配到「建立」与「回收」两个位置；不要求的镜头保持无关键词
function assignKeywordSlots(
  selected: string[],
  beats: LogicalBeat[],
  analysis: ThemeAnalysis,
  hasCharacter: boolean
): Array<{ setup: string; payoff: string }> {
  const pairs: Array<{ setup: string; payoff: string }> = []
  const cues = Array.from(new Set(selected.map(s => s.trim()).filter(Boolean)))
  if (!cues.length || beats.length < 2) return pairs

  const opening = beats[0]
  const climax = beats[Math.floor(beats.length * 0.78)]
  const ending = beats[beats.length - 1]
  // 依据词性选择最契合的叙事位置：物件进建置/抉择，动作进行动镜，情绪/氛围进建置与结尾，概念进揭示/结尾
  cues.forEach((term, k) => {
    const angle: KeywordAngle = classifyKeywordAngle(term)
    const cueText = keywordUsage(term, analysis.coreObject, opening.supporting, analysis, hasCharacter, k, '自然落在画面中')
    if (!cueText) return
    let setupIdx = 0
    let payoffIdx = beats.length - 1
    if (angle === 'action' || angle === 'relation') {
      setupIdx = Math.min(beats.length - 2, Math.max(1, Math.floor(beats.length * 0.3)))
      payoffIdx = Math.min(beats.length - 1, Math.floor(beats.length * 0.72))
    } else if (angle === 'mood' || angle === 'scene') {
      setupIdx = 0
      payoffIdx = beats.length - 1
    } else if (angle === 'concept') {
      setupIdx = Math.min(beats.length - 2, Math.floor(beats.length * 0.45))
      payoffIdx = beats.length - 1
    } else {
      setupIdx = 0
      payoffIdx = k % 2 === 0 ? Math.max(1, beats.indexOf(climax)) : beats.indexOf(ending)
    }
    const setupBeat = beats[setupIdx]
    const payoffBeat = beats[payoffIdx]
    if (!setupBeat || !payoffBeat) return
    setupBeat.keywordUse = setupBeat.keywordUse
      ? `${setupBeat.keywordUse}；${cueText}`
      : cueText
    payoffBeat.keywordUse = payoffBeat.keywordUse
      ? `${payoffBeat.keywordUse}；${cueText}`
      : cueText
    pairs.push({ setup: `第 ${setupIdx + 1} 镜铺垫「${term}」`, payoff: `第 ${payoffIdx + 1} 镜以行动回收「${term}」` })
  })
  return pairs
}

// 从主题、具体内容与类型出发建立整片因果骨架；不随机轮转物件，也不为每镜分配关键词
export function buildNarrativeBlueprint(
  params: GenerateParams,
  analysis: ThemeAnalysis,
  category: VideoCategoryProfile,
  count: number,
  arcs: Arc[],
  selected: string[]
): NarrativeBlueprint {
  void arcs
  const engine = detectEngine(params, category)
  const hasCharacter = params.hasCharacter !== false
  const { core, action, setting, anchorItems } = resolveStoryAnchors(params, analysis, selected, engine)
  const specific = clean(params.specificContent || analysis.specificContent, '')
  const chase = /(?:追逐|追赶|追杀|逃亡|逃跑)/.test(`${params.theme} ${specific}`)
  const actor = hasCharacter ? '人物' : core
  const prop = (i: number) => anchorItems[i % Math.max(1, anchorItems.length)] || core

  const protagonistWant = engine === '广告'
    ? `让观众真实看见${core}如何回应「${specific || params.theme}」中的具体需要`
    : engine === '纪实'
      ? `在${setting}中看清${core}与「${params.theme}」相关的真实状态与成因`
      : `${actor}在${setting}中完成${action}，并守住对${core}有利的局面`
  const antagonisticForce = engine === '广告'
    ? `替代品或旧有做法在效果、质感与可信度上的落差`
    : engine === '纪实'
      ? `表象与真相之间的信息缺口，以及观察条件的限制`
      : `${setting}中与${action}相冲突的现实阻力，以及${actor}不愿付出的代价`
  const cost = engine === '广告'
    ? `若选错方案，投入的时间与期待都会落空`
    : engine === '纪实'
      ? `仅凭印象下判断会误读${core}的真实处境`
      : `${actor}若坚持${action}，必须放弃原先稳妥的做法并承担可见后果`
  const dramaticQuestion = engine === '广告'
    ? `${core}能否用可验证的体验证明自己值得选择？`
    : engine === '纪实'
      ? `关于${core}的哪一个证据会改变我们此前的判断？`
      : `${actor}能否在代价升高之前，以正确的方式完成${action}？`

  const beats: LogicalBeat[] = []
  const funcSeen: Partial<Record<StoryFunction, number>> = {}
  for (let i = 0; i < count; i++) {
    const ratio = count === 1 ? 0.9 : i / (count - 1)
    const func = pickFunction(ratio, count)
    const repeat = funcSeen[func] || 0
    funcSeen[func] = repeat + 1
    const prev = i > 0 ? beats[i - 1] : undefined
    let support = prop(i)
    if (anchorItems.length > 1 && (support === prev?.supporting || support === core)) {
      support = anchorItems[(anchorItems.indexOf(support) + 1) % anchorItems.length]
    }

    let goal = ''
    let obstacle = ''
    let actionText = ''
    let evidence = ''
    let valueShift = ''
    let endState = ''

    if (chase && engine === '剧情') {
      // 追逐/逃亡题材：核心是人物在空间中的行动与距离变化，绝不把城市或场景当作可搬动对象
      switch (func) {
        case 'establish':
          goal = `${actor}在${setting}中尚未察觉追逼，先交代去路与退路`
          obstacle = `环境本身限制了可供转向的通道`
          actionText = `${setting}，${actor}在${support}旁正要起步，前方的去路还可通行，身后尚无动静`
          evidence = `通道与${support}的位置先被看清，为后面的转向留下依据`
          valueShift = '从平静动身 → 去路出现变数'
          endState = `起点与可走的道路已经建立`
          break
        case 'inciting':
          goal = `让追逼成为无法回避的现实，迫使${actor}立即改变路线`
          obstacle = `迟疑一步就会被逼入死角`
          actionText = `身后出现紧逼的动静，${actor}被迫改变方向，${support}被带得晃动`
          evidence = `距离骤然收窄，身后的动静已不可当作偶然`
          valueShift = '从从容动身 → 被迫奔逃'
          endState = `${actor}被推入追逐，退路开始收窄`
          break
        case 'attempt':
          goal = `${actor}借熟悉的路线甩开追逼，先求脱身`
          obstacle = `${setting}的通道与${support}的位置不接受这种直接跑法`
          actionText = repeat
            ? `${actor}换用更短的路线折返，${support}的反馈让奔逃方向再次改变`
            : `${actor}沿${setting}加速摆脱，${support}挡在去路上，只能贴身绕开`
          evidence = `改道时擦过地面的痕迹留在转角处`
          valueShift = '从直线摆脱 → 承认必须借环境周旋'
          endState = `第一次脱身未成，距离仍在收紧`
          break
        case 'reveal':
          goal = `看见此前忽略的通道，重新判断可行的脱身方向`
          obstacle = `新线索出现得太晚，选择余地已经不多`
          actionText = `贴近${support}时露出一条先前忽略的岔路，决定了下一步的去向`
          evidence = `这条岔路直通开篇出现过的那段通道`
          valueShift = '从盲目奔逃 → 有了明确的转向依据'
          endState = `${actor}获得改变策略所需的关键信息`
          break
        case 'escalate':
          goal = `在距离继续收窄时保住去路，避免被逼进死胡同`
          obstacle = `时间与空间同时压缩，${support}已无法再提供掩护`
          actionText = `身后距离继续收窄，${actor}与${support}之间只剩一线空隙，退路被封住`
          evidence = `前一轮折返留下的痕迹横在巷口，挡住退路`
          valueShift = '从尚有回旋 → 必须做出取舍'
          endState = `局面被推到必须决断的关口`
          break
        case 'crisis':
          goal = `在两条都不轻松的路线之间作出选择，用行动承担后果`
          obstacle = `保全去路与守住${support}难以两全`
          actionText = `${actor}在岔口做出取舍，借${support}完成决定性的一步`
          evidence = `${support}与先前看见的岔路在此刻接上，决定下一步去向`
          valueShift = '从犹豫两难 → 以选择定下结果'
          endState = `选择造成不可撤回的位移，代价落地`
          break
        default:
          goal = `让追逐的结果落在${actor}可见的状态上`
          obstacle = `结尾不能凭空和解，必须带着前一步的代价`
          actionText = `${setting}恢复平静，${actor}在${support}一侧停住，奔跑的后果留在可见的状态里`
          evidence = `开篇的去路与此刻停住的位置隔着整段街道相对`
          valueShift = '从紧逼奔逃 → 带着代价的新平衡'
          endState = `追逐在此闭合，余味落在画面里`
          break
      }
    } else if (engine === '广告') {
      switch (func) {
        case 'establish':
          goal = `在${setting}中看见${actor}使用${support}时的具体不便`
          obstacle = `${support}的现有状态留下一个可感的小麻烦`
          actionText = hasCharacter
            ? `人物在${setting}按习惯摆弄${support}，手停在半途，动作没有顺势完成`
            : `${support}在${setting}静置，接触处留着一处未整理妥帖的痕迹`
          evidence = `${support}与相邻物件的接触处显出那一处不合手`
          valueShift = '从习以为常的将就 → 察觉这一处不便'
          endState = hasCharacter
            ? `${support}仍留在原来的位置`
            : `${support}仍留在原来的位置，未整理的一角对着空处`
          break
        case 'inciting':
          goal = `让${core}以真实形态进入，成为可比较的选项`
          obstacle = `观众还不确定它是否真能解决问题`
          actionText = `${core}被带到${support}近旁，第一次与目标发生接触`
          evidence = `${core}的材质、结构与${support}形成可辨对照`
          valueShift = '从抽象期待 → 出现可验证的对象'
          endState = `${core}与${support}在${setting}并排停住，差别一眼可见`
          break
        case 'attempt':
          goal = `用一次具体使用动作展示${core}的核心功能`
          obstacle = `单一角度不足以证明稳定表现`
          actionText = repeat
            ? `${actor}换一个角度使用${core}，${support}的反应与第一次相互印证`
            : `${actor}按真实方式使用${core}，${support}随之出现可见回应`
          evidence = `接触之后${support}的状态与先前形成可见对照`
          valueShift = '从摆看 → 可观察的效果'
          endState = `接触处的变化与先将就时形成对照`
          break
        case 'reveal':
          goal = `揭示此前未被注意的关键细节，改变观众对${core}的判断`
          obstacle = `表面相似的产品容易混淆真正差别`
          actionText = `贴近${core}与${support}的接触处细看，露出决定体验的细部与做工`
          evidence = `细部与先前忽略的做工并排留在画面里`
          valueShift = '从外观比较 → 内在依据'
          endState = `收边与接缝的差别就此落在画面里`
          break
        case 'escalate':
          goal = `把效果放进更接近真实使用的处境里加压验证`
          obstacle = `时间、负荷或使用环境可能暴露短板`
          actionText = `${core}在连续使用中保持状态，${support}的反馈没有回落`
          evidence = `前后两次使用留下的状态彼此一致`
          valueShift = '从单次巧合 → 稳定可信'
          endState = `${core}与${support}的接触处仍保持开始时的形状`
          break
        case 'crisis':
          goal = `在「继续将就」与「选择${core}」之间给出决定性依据`
          obstacle = `必须让代价与收益同时可见，不能只夸优点`
          actionText = `${actor}在真实使用中完成最终比较，${core}与${support}共同给出明确结果`
          evidence = `此前铺垫的细节在此刻与最终状态接上`
          valueShift = '从犹豫比较 → 做出判断'
          endState = `${actor}停下动作，${core}留在${support}旁`
          break
        default:
          goal = `让${core}带来的变化落在主题所指的生活结果上`
          obstacle = `结尾不能停在空泛口号，必须留下可见物证`
          actionText = `${setting}，${core}与${support}归于新的平衡，${action}的结果留在画面中`
          evidence = `${core}与${support}此刻的状态与开篇形成可见对照`
          valueShift = `从待解决 → 回到「${params.theme}」所承诺的确定感`
          endState = `以可见状态回应「${params.theme}」，全片闭合`
          break
      }
    } else if (engine === '纪实') {
      switch (func) {
        case 'establish':
          goal = `建立${setting}中${core}的真实环境，让观众先看见而非先听结论`
          obstacle = `第一眼所见往往只是表象`
          actionText = `${setting}，${core}与${support}处于初始状态，一个待解释的细节留在画面边缘`
          evidence = `该细节此刻只被看见、尚未被解释`
          valueShift = '从空白观察 → 产生具体问题'
          endState = `一个值得追查的疑点被建立起来`
          break
        case 'inciting':
          goal = `把疑问具体化，使观察有了明确方向`
          obstacle = `线索零散，还不足以支持判断`
          actionText = `${actor}循着${core}的异常变化靠近${support}，开始记录第一手痕迹`
          evidence = `变化留下的可见痕迹成为第一条证据`
          valueShift = '从泛泛观看 → 带着问题观察'
          endState = `问题收束为一个可验证的判断`
          break
        case 'attempt':
          goal = `通过一次实地查验检验初步判断`
          obstacle = `环境限制让关键部分一时无法看清`
          actionText = repeat
            ? `${actor}贴近${support}再核对一次，${core}与周边条件的对应关系更加明确`
            : `${actor}调整观察位置与距离，让${core}与${support}的关系完整显露`
          evidence = `位置调整让此前被遮挡的关联显露出来`
          valueShift = '从推测 → 有方位依据的观察'
          endState = `初步判断被证实或修正，但仍有缺口`
          break
        case 'reveal':
          goal = `呈现改变全局的新证据，让观众重新理解前文`
          obstacle = `新证据与先前印象冲突`
          actionText = `贴近${core}的关键部位细看，${support}作为参照显出此前忽略的成因`
          evidence = `这条证据同时解释了开篇细节与当前状态`
          valueShift = '从表层印象 → 触及真实成因'
          endState = `此前的信息缺口被补齐，判断随之翻转`
          break
        case 'escalate':
          goal = `检验成因是否在更大范围成立，避免以偏概全`
          obstacle = `单一案例仍可能是偶然`
          actionText = `${core}在相邻条件中再次呈现同一规律，${support}的变化与之同步`
          evidence = `重复出现的对应关系排除了偶然解释`
          valueShift = '从个例 → 可成立的规律'
          endState = `结论获得足够支撑`
          break
        case 'crisis':
          goal = `把全部证据汇到最能说明主题的那一刻`
          obstacle = `必须让证据自己说话，不能靠解说替观众下结论`
          actionText = `${actor}将${core}与${support}并置，关键因果在同一画面内合拢`
          evidence = `开篇埋下的细节在此刻获得明确解释`
          valueShift = '从分散线索 → 完整认识'
          endState = `关于${core}的核心问题得到有据回答`
          break
        default:
          goal = `把事实收束到「${params.theme}」所指向的意义上`
          obstacle = `结尾需保留余味，不把复杂现实压成一句口号`
          actionText = `${setting}恢复平静，${core}带着已被理解的痕迹留在画面里`
          evidence = `观众此刻比开篇多知道了一条改变判断的事实`
          valueShift = '从弄清事实 → 理解「${params.theme}」的分量'
          endState = `以可见状态回应主题，纪录闭合`
          break
      }
    } else {
      switch (func) {
        case 'establish':
          goal = `${actor}在${setting}中维持${core}的既有秩序，尚未意识到代价`
          obstacle = `一处与${action}相抵触的细微变化已经出现，却容易被忽略`
          actionText = `${setting}，${core}停在惯常位置，${support}旁留下一处尚无人处理的偏差`
          evidence = `这处偏差先于任何人表态就清楚可见`
          valueShift = '从安稳的日常 → 潜伏的不平衡'
          endState = `常态被建立，同时埋下改变局面的第一处物证`
          break
        case 'inciting':
          goal = `偏差扩大为无法回避的事件，迫使${actor}做出回应`
          obstacle = `回应意味着打破惯常做法，且后果无法预先确认`
          actionText = `${core}因那处偏差发生可见变化，${actor}第一次为${action}采取行动`
          evidence = `变化已经影响${support}，不再能被当作偶然`
          valueShift = '从可以忽略 → 必须处理'
          endState = `${actor}被推入行动，退路随之收窄`
          break
        case 'attempt':
          goal = `${actor}按最熟悉的方式推进${action}，试图快速恢复原状`
          obstacle = `${setting}的条件与${support}的状态不接受这种简单做法`
          actionText = repeat
            ? `${actor}改用另一套手法处理${core}，${support}的反馈暴露出更深的阻碍`
            : `${actor}着手处理${core}，动作在中途被具体阻力挡住，只能改换方式`
          evidence = `受阻的痕迹留在${core}或${support}上，说明此路不通`
          valueShift = '从轻率尝试 → 承认阻力真实存在'
          endState = `第一次办法失败，代价开始显性化`
          break
        case 'reveal':
          goal = `看见此前被忽略的关联，重新理解冲突的真正来源`
          obstacle = `新线索推翻了${actor}原先对${core}的判断`
          actionText = `视角转到${support}与${core}的接触处，一条先前铺垫的细节显出真实作用`
          evidence = `这条细节把开篇偏差与眼前的阻碍连成同一条因果`
          valueShift = '从误判表面原因 → 看清真正症结'
          endState = `观众与${actor}同时获得改变策略所需的认识`
          break
        case 'escalate':
          goal = `${actor}换用更直接的手段推进${action}，同时避免更大的损失`
          obstacle = `时间或空间收紧，${core}的状态已经容不得再次失误`
          actionText = `${actor}在${setting}加速动作，${core}与${support}的关系逼近临界点`
          evidence = `前一轮留下的痕迹此刻限制了可用的选择`
          valueShift = '从有余地 → 必须承担代价'
          endState = `局面被推到必须做决定的关口`
          break
        case 'crisis':
          goal = `在两条都不轻松的路之间作出选择，并用可见行动承担后果`
          obstacle = `保全${core}与坚持${action}无法同时两全`
          actionText = `${actor}做出取舍，以明确动作作用于${core}，${support}同步给出回应`
          evidence = `此前铺垫的物件或线索在此刻发挥功能，不靠解释性对白点破`
          valueShift = '从犹豫两难 → 以选择定义立场'
          endState = `选择造成不可撤回的可见变化，代价落地`
          break
        default:
          goal = `让选择的结果回到${core}上，回应「${params.theme}」`
          obstacle = `结尾不能凭空和解，必须带着前一步的代价`
          actionText = `${setting}恢复平静，${core}以与开篇不同的状态留在${support}近旁`
          evidence = `开篇埋下的偏差此时得到呼应，前后状态可以对照`
          valueShift = `从冲突爆发 → 带着代价的新平衡，回应「${params.theme}」`
          endState = `可见结果落在${core}上，故事闭合且余味可辨`
          break
      }
    }

    // 从源头剥离元叙述与空转词：只合并紧邻同一名词，不用「它」替代，避免「放回它旁」等病句
    const tidy = (text: string) => purgeMeaningless(text)
      .replace(new RegExp(`${core}与${core}`, 'g'), core)
      .replace(new RegExp(`${core}和${core}`, 'g'), core)
    const cleanAction = tidy(actionText)
    const effect = tidy(`${evidence}；${endState}`)
    const cause = tidy(prev
      ? `承接上一刻：${prev.endState}，因此${goal}`
      : `起始状态：${setting}，${core}与${support}尚维持旧有秩序，由此${goal}`)

    beats.push({
      index: i,
      func,
      goal: tidy(goal),
      obstacle: tidy(obstacle),
      action: cleanAction,
      evidence: tidy(evidence),
      valueShift: tidy(valueShift),
      cause: cause || (prev ? tidy(prev.action) : `${setting}中${core}与${support}并排摆着`),
      endState: effect || cleanAction,
      focus: core,
      supporting: support === core ? (anchorItems[0] || core) : support,
    })
  }

  const setupPayoff = assignKeywordSlots(selected, beats, analysis, hasCharacter)
  const infoOrder = beats.map((b, i) =>
    `第 ${i + 1} 镜（${FUNCTION_LABEL[b.func]}）：可见线索「${b.evidence}」→ 观众据此形成判断 → 下镜以「${i + 1 < beats.length ? beats[i + 1].evidence : b.endState}」推进或修正`
  )

  return {
    engine,
    dramaticQuestion,
    protagonistWant,
    antagonisticForce,
    cost,
    infoOrder,
    setupPayoff,
    beats,
  }
}

// 纠正主题分析器把整句广告语/动作句当成核心物件的问题，让全链路（剧本、分镜、画面描述、提示词）共享同一准确锚点
export function normalizeThemeAnalysis(
  analysis: ThemeAnalysis,
  params: GenerateParams,
  selected: string[]
): ThemeAnalysis {
  const engine = detectEngine(params, resolveVideoCategory(params.videoCategory))
  const { core, action, setting } = resolveStoryAnchors(params, analysis, selected, engine)
  const coreNoisy = !core || analysis.coreObject === params.theme.trim() ||
    GENRE_NOISE.test(analysis.coreObject) || LEADING_VERB.test(analysis.coreObject) ||
    ABSTRACT_CORE.test(analysis.coreObject) || analysis.coreObject.length > 6 ||
    (!isConcreteNoun(analysis.coreObject) && analysis.coreObject !== core) ||
    analysis.coreObject.includes(params.theme.trim())
  const actionGeneric = /位置变化|发生变化|出现|移动|呈现|推进|展开|持续/.test(analysis.coreAction)
  const settingNoisy = analysis.setting.includes(params.theme.trim()) || SETTING_NOISE.test(analysis.setting) ||
    analysis.setting.length > 10
  const sanitizeList = (list: string[]) => Array.from(new Set(list
    .map(item => item.replace(/^(?:绕|沿着|围绕|在|从|把|被|向)+/, '').replace(LEADING_VERB, '').trim())
    .filter(item => item.length >= 2 && item.length <= 8 && !/^(?:绕|日间|夜间|白天|夜晚)/.test(item) && !GENRE_NOISE.test(item))
    .filter(item => item !== core && item !== analysis.coreObject)))
  const props = sanitizeList(analysis.props)
  const specificItems = sanitizeList(analysis.specificItems)
  if (!coreNoisy && !actionGeneric && !settingNoisy && props.length === analysis.props.length && specificItems.length === analysis.specificItems.length) {
    return analysis
  }
  return {
    ...analysis,
    coreObject: coreNoisy ? core : analysis.coreObject,
    coreAction: actionGeneric ? action : analysis.coreAction,
    setting: settingNoisy ? setting : analysis.setting,
    specificItems,
    detail: coreNoisy && analysis.detail.includes(analysis.coreObject)
      ? analysis.detail.replace(new RegExp(analysis.coreObject, 'g'), core)
      : analysis.detail,
    themeTokens: coreNoisy && !analysis.themeTokens.includes(core)
      ? [core, ...analysis.themeTokens.filter(t => t !== analysis.coreObject)]
      : analysis.themeTokens,
    props: Array.from(new Set([core, ...props])),
  }
}
