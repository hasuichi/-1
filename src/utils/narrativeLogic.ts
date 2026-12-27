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
  if (ratio < 0.13) return 'establish'
  if (ratio < 0.28) return 'inciting'
  if (ratio < 0.44) return 'attempt'
  if (ratio < 0.6) return 'reveal'
  if (ratio < 0.75) return 'escalate'
  if (ratio < 0.9) return 'crisis'
  return 'resolve'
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

// 从主题第一语义重心提取核心主语：「自然的生机勃勃…」→「自然」，「毛衣广告」→「毛衣」
function themeHeadNoun(theme: string): string {
  const head = clean(theme, '').split(/[和及与、，,；;。\s]/)[0] || ''
  const beforeDe = head.split('的')[0].trim()
  const stripped = (beforeDe.length >= 2 ? beforeDe : head)
    .replace(GENRE_NOISE, '')
    .replace(LEADING_VERB, '')
    .replace(/^(?:一只|一个|一件|一场|一双|一杯|一把|那|这)+/, '')
    .trim()
  return stripped.length >= 2 && stripped.length <= 6 && !ABSTRACT_CORE.test(stripped) ? stripped : ''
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
  const core = themeHeadNoun(params.theme) || candidates[0] || meaningfulNoun(params.theme) || clean(analysis.coreObject, params.theme.slice(0, 6))
  const objectKeywordsClean = objectKeywords.map(meaningfulNoun).filter(Boolean)
  const anchorItems = Array.from(new Set([
    ...extractNounPhrases(specific).map(meaningfulNoun),
    ...analysis.props.map(meaningfulNoun),
    ...buildThemeSupplementPool(params.theme, analysis, hasCharacter).map(meaningfulNoun),
    ...candidates.filter(item => item !== core),
    ...objectKeywordsClean,
  ])).filter(item => item !== core && !SETTING_NOISE.test(item) && !GENRE_NOISE.test(item) &&
    !/相$|真实使用|具体空间|相关$|场景$|使用场/.test(item))

  const rawAction = clean(analysis.coreAction, '')
  const genericAction = /位置变化|发生变化|出现|移动|呈现|推进|展开|持续/.test(rawAction)
  const themeVerb = `${params.theme} ${specific}`.match(/(修复|追逐|制作|烹饪|冲泡|品尝|饮用|喝|弹|抚|穿戴|守护|寻找|建造|整理|拯救|告别|重逢|选择|证明|展示|体验)/)?.[1] || ''
  const action = !genericAction && rawAction.length >= 2 && rawAction.length <= 10
    ? rawAction
    : themeVerb || (engine === '广告' ? '被真实体验并证明可靠' : engine === '纪实' ? '被观察并厘清真相' : '在阻力中完成改变')

  const rawSetting = clean(analysis.setting, '')
  const setting = rawSetting.length >= 3 && rawSetting.length <= 10 && !rawSetting.includes(params.theme) && !SETTING_NOISE.test(rawSetting)
    ? rawSetting
    : engine === '广告' ? `与${core}相关的真实使用场景`
      : engine === '纪实' ? `与${core}相关的真实环境`
        : `围绕${core}的具体空间`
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
      : `作为日常细节先行铺垫：${cueText}`
    payoffBeat.keywordUse = payoffBeat.keywordUse
      ? `${payoffBeat.keywordUse}；${cueText}`
      : `在关键节点发挥叙事作用：${cueText}`
    // 关键词必须进入叙事主干（目标与证据），而非仅作为画面边角注释
    if (!setupBeat.goal.includes(term)) setupBeat.goal = `${setupBeat.goal}；围绕「${term}」建立第一处可见线索`
    if (!payoffBeat.evidence.includes(term)) payoffBeat.evidence = `${payoffBeat.evidence}；「${term}」在此刻兑现为可见物证`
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
  for (let i = 0; i < count; i++) {
    const ratio = count === 1 ? 0.9 : i / (count - 1)
    const func = pickFunction(ratio, count)
    const support = prop(i)
    const prev = i > 0 ? beats[i - 1] : undefined

    let goal = ''
    let obstacle = ''
    let actionText = ''
    let evidence = ''
    let valueShift = ''
    let endState = ''

    if (engine === '广告') {
      switch (func) {
        case 'establish':
          goal = `先让观众认出「${specific || params.theme}」里那个尚未被解决的具体不便`
          obstacle = `旧办法只是将就，${core}尚未进入画面`
          actionText = `场景里${core}尚未出现，${support}停在尚未满足需要的位置，空缺清楚可见`
          evidence = `${support}与需求之间的距离清楚可见`
          valueShift = '从不自觉的将就 → 意识到需要改变'
          endState = `需求被明确摆到台面上，${core}即将登场`
          break
        case 'inciting':
          goal = `让${core}以真实形态进入，成为可比较的选项`
          obstacle = `观众还不确定它是否真能解决问题`
          actionText = `${core}被带到${support}近旁，第一次与目标发生接触`
          evidence = `${core}的材质、结构与${support}形成可辨对照`
          valueShift = '从抽象期待 → 出现可验证的对象'
          endState = `${core}与${setting}建立清晰的空间关系`
          break
        case 'attempt':
          goal = `用一次具体使用动作展示${core}的核心功能`
          obstacle = `单一角度不足以证明稳定表现`
          actionText = `${actor}按真实方式使用${core}，${support}随之出现可见回应`
          evidence = `接触之后${support}的状态改变，而非口播承诺`
          valueShift = '从摆看 → 可观察的效果'
          endState = `第一次效果成立，但还需要更可靠的证据`
          break
        case 'reveal':
          goal = `揭示此前未被注意的关键细节，改变观众对${core}的判断`
          obstacle = `表面相似的产品容易混淆真正差别`
          actionText = `镜头贴近${core}与${support}的接触处，露出决定体验的细部与做工`
          evidence = `细部证据把「看起来差不多」改写为「确实不同」`
          valueShift = '从外观比较 → 内在依据'
          endState = `观众获得了一条无法靠口号替代的实证`
          break
        case 'escalate':
          goal = `把效果放进更接近真实使用的处境里加压验证`
          obstacle = `时间、负荷或使用环境可能暴露短板`
          actionText = `${core}在连续使用中保持状态，${support}的反馈没有回落`
          evidence = `前后两次使用结果一致，变化可以复现`
          valueShift = '从单次巧合 → 稳定可信'
          endState = `可信度建立，选择的方向已经清楚`
          break
        case 'crisis':
          goal = `在「继续将就」与「选择${core}」之间给出决定性依据`
          obstacle = `必须让代价与收益同时可见，不能只夸优点`
          actionText = `${actor}在真实使用中完成最终比较，${core}与${support}共同给出明确结果`
          evidence = `此前铺垫的细节在此刻发挥实际作用，替代口头解释`
          valueShift = '从犹豫比较 → 做出判断'
          endState = `选择已经成立，代价与回报都被看见`
          break
        default:
          goal = `让${core}带来的变化落在主题所指的生活结果上`
          obstacle = `结尾不能停在空泛口号，必须留下可见物证`
          actionText = `${setting}里${core}与${support}归于新的平衡，${action}的结果留在画面中`
          evidence = `开篇的空缺已被填平，状态前后可对照`
          valueShift = `从待解决 → 回到「${params.theme}」所承诺的确定感`
          endState = `以可见状态回应「${params.theme}」，全片闭合`
          break
      }
    } else if (engine === '纪实') {
      switch (func) {
        case 'establish':
          goal = `建立${setting}中${core}的真实环境，让观众先看见而非先听结论`
          obstacle = `第一眼所见往往只是表象`
          actionText = `${setting}里的${core}与${support}处于初始状态，一个待解释的细节留在画面边缘`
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
          actionText = `${actor}调整观察位置与距离，让${core}与${support}的关系完整显露`
          evidence = `取景变化揭示出此前被遮挡的关联`
          valueShift = '从推测 → 有方位依据的观察'
          endState = `初步判断被证实或修正，但仍有缺口`
          break
        case 'reveal':
          goal = `呈现改变全局的新证据，让观众重新理解前文`
          obstacle = `新证据与先前印象冲突`
          actionText = `镜头贴近${core}的关键部位，${support}作为参照显出此前忽略的成因`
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
          actionText = `${setting}里${core}停在惯常位置，${support}旁留下一处尚无人处理的偏差`
          evidence = `这处偏差先于任何人表态被镜头清楚看见`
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
          actionText = `${actor}着手处理${core}，动作在中途被具体阻力挡住，只能改换方式`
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
          actionText = `${actor}在${setting}中加速动作，${core}与${support}的关系逼近临界点`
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

    const tidy = (text: string) => text
      .replace(new RegExp(`${core}与${core}`, 'g'), core)
      .replace(new RegExp(`${core}和${core}`, 'g'), core)
    const cause = prev
      ? `承接上一刻：${prev.endState}，因此${goal}`
      : `起始状态：${setting}中${core}与${support}尚维持旧有秩序，由此${goal}`
    if (specific && (func === 'establish' || func === 'inciting')) {
      actionText = `${actionText}；须落实具体内容：${specific}`
    }

    beats.push({
      index: i,
      func,
      goal: tidy(goal),
      obstacle: tidy(obstacle),
      action: tidy(actionText),
      evidence: tidy(evidence),
      valueShift: tidy(valueShift),
      cause: tidy(cause),
      endState: tidy(endState),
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
    .filter(item => item !== analysis.coreObject)))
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
    themeTokens: coreNoisy && !analysis.themeTokens.includes(core)
      ? [core, ...analysis.themeTokens.filter(t => t !== analysis.coreObject)]
      : analysis.themeTokens,
    props: Array.from(new Set([core, ...props])),
  }
}
