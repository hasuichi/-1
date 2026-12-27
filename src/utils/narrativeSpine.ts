import type { GenerateParams } from '../types'
import { cleanObjectPhrase, extractNounPhrases, isConcreteNoun, isFixedObject, isLiquidOrSoftSurface } from './wordClass'
import { deriveAnchoredKeywords, isElementRelevant, splitKeywords, type KeywordAngle, classifyKeywordAngle } from './suggestions'
import { PERSON_TRACE_PATTERN, type Arc, type ThemeAnalysis } from './cinematography'
import { visualSimilarity } from './visualSanity'

export interface DramaticBeat {
  focus: string
  supporting: string
  goal: string
  obstacle: string
  action: string
  effect: string
  cause: string
  consequence: string
  themeBeat: string
  keywordUse: string
}

export interface DramaticSpine {
  mode: string
  premise: string
  question: string
  motif: string
  objectChain: string[]
  beats: DramaticBeat[]
}

type DramaticMode = 'memory' | 'farewell' | 'search' | 'repair' | 'encounter' | 'waiting' | 'time' | 'order'

const MODE_SIGNAL: Array<[DramaticMode, RegExp]> = [
  ['farewell', /告别|离开|离别|散场|最后|尽头|拆|迁|收起| Closing|别离|送走/],
  ['memory', /记忆|回忆|旧|从前|过去|照片|信|日记|童年|怀念|留念|老|经年/],
  ['search', /寻找|找|迷失|追问|线索|谜|追踪|寻回|查|探|答案|下落/],
  ['repair', /修复|修补|重建|恢复|修好|缝合|挽|重生|翻新|整理|归位/],
  ['encounter', /重逢|相遇|归来|回到|再会|碰面|重见|相逢/],
  ['waiting', /等待|守候|等|未至|迟迟|约定|赴约|候/],
  ['time', /时间|晨|黄昏|夜|季节|流年|钟|年轮|光阴|日出|日落|更迭/],
]

function detectMode(text: string): DramaticMode {
  for (const [mode, re] of MODE_SIGNAL) if (re.test(text)) return mode
  return 'order'
}

// 每种戏剧内核有独立的「矛盾前提 / 隐含问题 / 四幕推进」，避免所有主题套同一套位置模板
const MODE_SCRIPT: Record<DramaticMode, {
  premise: (a: string, s: string, c: string, k: string) => string
  question: string
  acts: Record<Arc, { trigger: string; shift: (focus: string, support: string) => string; cost: string }>
}> = {
  memory: {
    premise: (a, s, c, k) => `${s}里的${a}仍保持着${k}留下的痕迹，${c}却让这份保存越来越难维持`,
    question: '被留下的东西，究竟是在替谁保管时间',
    acts: {
      opening: { trigger: '一处本不该还在的旧痕被光带了出来', shift: (f, sup) => `${f}被挪到${sup}旁，原先压住的折痕露出一角`, cost: '旧痕一旦显露，就无法再当作没看见' },
      development: { trigger: '顺着这处旧痕翻找，发现它并非独自存在', shift: (f, sup) => `${f}与${sup}并排展开，两处痕迹在边缘对上了`, cost: '越想拼齐，越发现缺的那一块已经不在' },
      climax: { trigger: '最后一件能印证旧事的东西被拿了起来', shift: (f, sup) => `${f}停在${sup}上方，迟迟没有落下，旧痕在光里变浅`, cost: '保存还是放下，必须在这一下之间选定' },
      ending: { trigger: '没有把旧痕抹去，只换了一种安放方式', shift: (f, sup) => `${f}被轻轻收在${sup}一侧，留出的空隙比先前更安静`, cost: '它不再属于当天，却仍在原处' },
    },
  },
  farewell: {
    premise: (a, s, c, k) => `${s}中的${a}即将随${k}离开，${c}让这场告别没有正式的路口`,
    question: '离开之后，什么会替人留下来',
    acts: {
      opening: { trigger: '原本整齐的摆放被一处空位打破', shift: (f, sup) => `${f}被从${sup}旁挪开，空出的位置比物件更显眼`, cost: '空位一旦形成，视线总会回到它上面' },
      development: { trigger: '一件留不住的东西被再次拿起', shift: (f, sup) => `${f}越过${sup}，朝出口的方向移了半寸又停住`, cost: '越接近离开，动作越慢' },
      climax: { trigger: '最后需要交接的动作终于发生', shift: (f, sup) => `${f}被安放在${sup}上，手在离开前顿了一下`, cost: '交出去之后，再没有理由折返' },
      ending: { trigger: '空间重新合拢，空位被光填平', shift: (f, sup) => `${sup}仍留在原处，${f}已不在它身旁，边缘的浅痕还在`, cost: '带走的是物件，留下的是位置的形状' },
    },
  },
  search: {
    premise: (a, s, c, k) => `${s}里的${a}少了一环，围绕${k}的${c}把线索指向了意料之外的方向`,
    question: '真正要找的，是否一直是眼前这一件',
    acts: {
      opening: { trigger: '一处细微的不对劲让视线停了下来', shift: (f, sup) => `${f}被从${sup}下抽出，露出一截先前被遮住的边缘`, cost: '线索出现的同时，原先的判断开始松动' },
      development: { trigger: '第二个细节推翻了第一个猜测', shift: (f, sup) => `${f}与${sup}叠在一起，原先以为的先后次序颠倒过来`, cost: '越往下查，已知越少' },
      climax: { trigger: '被忽略的那一处终于被翻开', shift: (f, sup) => `${f}被移到${sup}正中，隐藏的痕迹完整地显出来`, cost: '答案并不壮观，却推翻了整段寻找' },
      ending: { trigger: '寻找停下，物件回到它本来的位置', shift: (f, sup) => `${f}被放回${sup}旁，这一次连边缘的旧痕也一并被看清`, cost: '找到的不再是缺失，而是它一直在场' },
    },
  },
  repair: {
    premise: (a, s, c, k) => `${s}里的${a}带着未能复原的裂口，${k}让${c}成为一次笨拙却认真的修补`,
    question: '修补之后，裂痕是消失还是被接纳',
    acts: {
      opening: { trigger: '裂口在一道斜落的光下显露出来', shift: (f, sup) => `${f}的断口挨着${sup}边缘，错开的一线清清楚楚`, cost: '不碰它，就无法确认还能不能复原' },
      development: { trigger: '第一次尝试没有完全对上', shift: (f, sup) => `${f}被重新摆正，与${sup}贴得更近，边缘仍留一道细缝`, cost: '对得越齐，越显出曾经断过' },
      climax: { trigger: '关键的那一处终于被接回原位', shift: (f, sup) => `${f}与${sup}贴合在一起，细缝没有消失，却不再错开`, cost: '修好并不等于回到从前' },
      ending: { trigger: '修补完成，物件被重新启用', shift: (f, sup) => `${f}静静靠在${sup}旁，那道细缝在光里成了一条浅线`, cost: '裂痕成了它继续被使用的凭据' },
    },
  },
  encounter: {
    premise: (a, s, c, k) => `${s}里的${a}重新遇见${k}，${c}让这一场似曾相识带着说不出的生疏`,
    question: '重逢时，变了的究竟是物件还是看它的那一刻',
    acts: {
      opening: { trigger: '熟悉的位置上出现了一处陌生细节', shift: (f, sup) => `${f}与${sup}遥遥相对，中间隔着一整段未曾填上的距离`, cost: '认得出形状，却认不出此刻' },
      development: { trigger: '一个熟悉的动作触发了旧日的记忆', shift: (f, sup) => `${f}被轻轻转过来，与${sup}的朝向第一次对上`, cost: '越靠近，生疏越清楚' },
      climax: { trigger: '两者终于被放进同一个画面', shift: (f, sup) => `${f}停在${sup}旁，边沿几乎相触，谁也没有再往前`, cost: '重逢不是回到过去，而是承认中间的时间' },
      ending: { trigger: '距离被重新安放，不必再拉近', shift: (f, sup) => `${f}与${sup}各自留在原处，中间的光比先前柔和`, cost: '能同时看见彼此，已经足够' },
    },
  },
  waiting: {
    premise: (a, s, c, k) => `${s}里的${a}守着${k}迟迟未至的约定，${c}把等待一点点压进物件里`,
    question: '等待本身，最终会不会变成要等的那件事',
    acts: {
      opening: { trigger: '一切按约定摆好，只多出一处没人坐的位置', shift: (f, sup) => `${f}被放在${sup}对面，朝向留给了尚未到来的一侧`, cost: '摆得越妥帖，空着的部分越分明' },
      development: { trigger: '时间过去，细节开始偏离原样', shift: (f, sup) => `${f}的边缘被轻轻转正，${sup}旁的影子比先前拉长`, cost: '等待改变了物件，也改变了耐心' },
      climax: { trigger: '该来的没有来，动作却仍完成了', shift: (f, sup) => `${f}被再挪近一点，停在${sup}触手可及的地方又收住`, cost: '守着的是约定，还是守着这个动作本身' },
      ending: { trigger: '等待没有结果，却被安静地收束', shift: (f, sup) => `${f}留在${sup}旁，朝向不再对着空处`, cost: '它终于只属于此刻，不再属于那个约定' },
    },
  },
  time: {
    premise: (a, s, c, k) => `${s}里的${a}被${k}穿过，${c}让同一处空间在不同时刻显出两种模样`,
    question: '当光移开，留下来的还是不是原来的那一处',
    acts: {
      opening: { trigger: '一天里最早的一道光落在熟悉的位置', shift: (f, sup) => `${f}在${sup}旁投下一道细长的影子，边线安静`, cost: '这一刻很快就会被下一刻覆掉' },
      development: { trigger: '光的位置悄悄挪过，物件换了重心', shift: (f, sup) => `${f}的影子越过${sup}，先前被遮住的一面露出来`, cost: '同一种陈设，忽然显出陌生的一面' },
      climax: { trigger: '明暗拉开到最远，细节反而最清楚', shift: (f, sup) => `${f}与${sup}之间被一道窄光分开，一明一暗各自完整`, cost: '最亮的时候，也最接近转暗' },
      ending: { trigger: '光退下去，空间收回自己的轮廓', shift: (f, sup) => `${f}与${sup}又并进同一片柔暗里，细痕仍在原处`, cost: '时刻换了，物件替它记着' },
    },
  },
  order: {
    premise: (a, s, c, k) => `${s}里的${a}原本各安其位，围绕${k}的一处微小异常让${c}重新排出了次序`,
    question: '一处不起眼的偏移，如何改动了整片安静',
    acts: {
      opening: { trigger: '整齐的陈设里出现了一处极轻的偏移', shift: (f, sup) => `${f}比${sup}略向前了一点，边缘错开一道细线`, cost: '这道细线让其余物件都显得不再安稳' },
      development: { trigger: '为了抹平偏移，另一件东西被牵动', shift: (f, sup) => `${f}被推回与${sup}齐平，旁边却多出一道新痕`, cost: '修正一处，总会惊动另一处' },
      climax: { trigger: '偏移的源头终于被碰到', shift: (f, sup) => `${f}被抬离${sup}半寸，压在下面的旧痕完整显露`, cost: '要恢复原状，就得承认它从来不曾齐平' },
      ending: { trigger: '物件被重新安放，秩序换了定义', shift: (f, sup) => `${f}斜靠在${sup}旁，那道细线留着，整片空间反而松了下来`, cost: '新的次序容得下那一点偏差' },
    },
  },
}

const OBJECT_VERBS: Record<'movable' | 'fixed' | 'liquid', string[]> = {
  movable: ['轻轻挪开', '翻到光下', '沿着边缘转正', '收进近旁', '抬离原位', '贴近另一件', '放回原处', '按住一角'],
  fixed: ['衬出旁边的轮廓', '接住投来的细影', '在边缘留下一线反光', '把远近两层分开', '稳稳立在原处', '映出邻近的形状'],
  liquid: ['泛起一圈细纹', '把倒影轻轻揉开', '映出一道晃动的边线', '沿边缘慢慢铺平', '收住一瞬的光'],
}

function objectKind(focus: string): 'movable' | 'fixed' | 'liquid' {
  if (isLiquidOrSoftSurface(focus)) return 'liquid'
  if (isFixedObject(focus)) return 'fixed'
  return 'movable'
}

function pickUnused<T>(list: T[], used: Set<string>, key: (item: T) => string, seed: number): T {
  const fresh = list.filter(item => !used.has(key(item)))
  const pool = fresh.length ? fresh : list
  const chosen = pool[Math.abs(seed) % pool.length]
  used.add(key(chosen))
  return chosen
}

function polishSentence(text: string): string {
  return text
    .replace(/，。/g, '。')
    .replace(/；；+/g, '；')
    .replace(/，；/g, '；')
    .replace(/位置明确|间距清楚|清晰可辨|画面中可数出|围绕位置变化的动作在[^；。]*继续/g, '')
    .replace(/，([，、])/g, '，$1')
    .trim()
}

// 单关键词也能长出完整物件谱系：由主题锚点、具体内容与关键词关联物件共同组成，按叙事作用分配
function buildObjectChain(
  params: GenerateParams,
  analysis: ThemeAnalysis, selected: string[], hasCharacter: boolean, count: number
): string[] {
  const { objects: objectKeywords } = splitKeywords(selected)
  // 主题/具体内容可能是一整句（如「修复一只旧怀表」），必须先拆成可入画的具象名词
  const raw = [
    ...objectKeywords,
    ...analysis.specificItems,
    ...extractNounPhrases(`${analysis.coreObject} ${analysis.specificContent} ${analysis.setting} ${analysis.detail}`),
    ...analysis.props,
    // 主题锚点派生词：让物件稀少的主题也能拥有完整的叙事物件谱系，绝不引入未锚定物件
    ...deriveAnchoredKeywords(
      params.theme, analysis.coreObject, analysis.coreAction, analysis.specificContent, params.mood
    ),
  ]
  const BAD_CHAIN = /^(?:修复|一次|一只|一个|绕|在|从|把|被|的|另|这|那|沿着|围绕)|(?:修复|一次|一只|一个)/
  const candidates = Array.from(new Set(raw.flatMap(item =>
    item.length <= 6 ? [item] : extractNounPhrases(item)
  ))).filter(item =>
    item.length >= 2 && item.length <= 6 && isConcreteNoun(item) &&
    !BAD_CHAIN.test(item) &&
    isElementRelevant(item, analysis, hasCharacter) &&
    (hasCharacter || !PERSON_TRACE_PATTERN.test(item))
  )
  // 关键词只有一个时，从主题与具体内容中补足承担「触发/阻碍/转机/呼应」角色的物件
  const chain: string[] = []
  const push = (item: string) => {
    if (item && item.length <= 6 && !BAD_CHAIN.test(item) && !chain.includes(item)) chain.push(item)
  }
  objectKeywords.forEach(push)
  analysis.specificItems.forEach(push)
  candidates.forEach(push)
  // 非物件关键词（动作/情绪/关系）不进物件链，避免把「安静」当物件摆放
  if (!chain.length && isConcreteNoun(analysis.coreObject)) push(analysis.coreObject.slice(0, 8))
  // 兜底：主题或关键词全为抽象词/外语时也必须给出非空物件链，防止逐镜 focus 为空导致生成失败
  if (!chain.length) {
    const fallback = [analysis.coreObject, ...selected, params.theme]
      .map(s => (s || '').trim().replace(/[，。；、,.!！?？:：]/g, ''))
      .find(s => s.length >= 1)
    push((fallback || '画面主体').slice(0, 6))
  }
  return chain.slice(0, Math.max(5, Math.min(count + 3, 14)))
}

// 根据戏剧内核、因果链、物件谱系与关键词角度，生成有逻辑、有内涵、无机械重复的逐镜剧本骨架
export function buildDramaticSpine(
  params: GenerateParams,
  analysis: ThemeAnalysis,
  count: number,
  arcs: Arc[],
  selected: string[]
): DramaticSpine {
  const hasCharacter = params.hasCharacter !== false
  const seedText = `${params.theme}|${params.specificContent || ''}|${selected.join('|')}|${params.generationSeed || 0}`
  let seed = 0
  for (let i = 0; i < seedText.length; i++) seed = (Math.imul(seed, 31) + seedText.charCodeAt(i)) >>> 0
  const context = `${params.theme} ${params.specificContent || ''} ${params.mood || ''} ${analysis.coreAction}`
  const mode = detectMode(context)
  const script = MODE_SCRIPT[mode]
  const objectChain = buildObjectChain(params, analysis, selected, hasCharacter, count)
  const motif = objectChain[0] || analysis.coreObject || params.theme.slice(0, 6)
  const anchorKeyword = selected[0] || motif
  const premise = script.premise(analysis.coreObject, analysis.setting, analysis.coreAction, anchorKeyword)
  const usedVerbs = new Set<string>()
  const usedActions = new Set<string>()
  const beats: DramaticBeat[] = []
  let prevResult = ''

  for (let i = 0; i < count; i++) {
    const arc = arcs[i] || 'development'
    const act = script.acts[arc]
    // 物件谱系轮转：相邻镜头不复用同一 focus，结尾回到母题物件时若与上一镜撞车则换一件
    let focus = i === count - 1 && count >= 3
      ? motif
      : objectChain[i % objectChain.length]
    if (i > 0 && focus === beats[i - 1].focus) {
      focus = objectChain.find(item => item !== beats[i - 1].focus) || focus
    }
    const supporting = objectChain[(i + 1 + Math.floor(i / objectChain.length)) % objectChain.length] || motif
    const safeSupport = supporting === focus
      ? (objectChain.find(item => item !== focus) || focus)
      : supporting
    focus = focus || motif || params.theme.slice(0, 6) || '画面主体'
    const verb = pickUnused(OBJECT_VERBS[objectKind(focus)], usedVerbs, v => v, seed + i * 7)
    const shift = act.shift(focus, safeSupport)
    // 动作句写「被做了什么 + 触发事件」，效果句写「可见变化 + 代价」，两者不互相复述
    const actionBase = hasCharacter
      ? `${focus}被${verb}，${act.trigger}`
      : `${focus}${verb}，${act.trigger}`
    const action = polishSentence(
      usedActions.size && Array.from(usedActions).some(prev => visualSimilarity(prev, actionBase) >= 0.55)
        ? `${act.trigger}，${focus}${verb}，与${safeSupport}的关系随之松动`
        : actionBase
    )
    usedActions.add(action)

    // 因果硬链：本镜起因逐字承接上一镜结果，杜绝「无故切换场景/情绪」
    const cause = prevResult
      ? `承接上一刻：${prevResult}，于是${act.trigger}，${focus}成为这一刻的落点`
      : `起始状态：${act.trigger}，${focus}进入画面`
    const effect = polishSentence(`${shift}；${act.cost}`)
    const consequence = polishSentence(`${shift}，${act.cost}`)
    const themeBeat = polishSentence(
      i === count - 1
        ? `这一次，${motif}与开篇时处在同一处，却不再意味着同一件事`
        : `${focus}上留下的细小变化，替${analysis.coreAction}记下了这一刻的分量`
    )

    // 关键词按角度以正确形式进入该镜：物件作动作承受者，动作作真实行为，情绪/关系作可见间距
    const cue = selected.length
      ? keywordUsage(selected[i % selected.length], focus, safeSupport, analysis, hasCharacter, i, verb)
      : ''

    beats.push({ focus, supporting: safeSupport, goal: act.trigger, obstacle: act.cost, action, effect, cause, consequence, themeBeat, keywordUse: cue })
    prevResult = consequence
  }

  return {
    mode,
    premise,
    question: script.question,
    motif,
    objectChain,
    beats,
  }
}

// 关键词使用规范化：以正确词性与叙事功能落位，绝不把动作/情绪词硬写成物件
export function keywordUsage(
  term: string,
  focus: string,
  supporting: string,
  _analysis: ThemeAnalysis,
  hasCharacter: boolean,
  index: number,
  verb: string
): string {
  void _analysis
  const angle: KeywordAngle = classifyKeywordAngle(term)
  const salt = index % 3
  // 质感/功能/气质类关键词必须转成「可看见的物证」，并保留关键词语义回声，避免被抽象套话吞掉
  const SENSORY_TRAIT: Array<[RegExp, string]> = [
    [/柔软|舒服|舒适|亲肤/, `${focus}被轻轻压出一道浅褶，边缘顺着手势弯折，显出「${term}」的质地`],
    [/贴身|合身/, `${focus}顺着肩线贴合，抬臂时衣摆跟着移动却不移位，显出「${term}」的分寸`],
    [/保暖|厚实|加厚|御寒/, `${focus}的织物拢住一层暖意，袖口收紧后边缘没有透风，「${term}」落在厚薄的层次里`],
    [/轻薄|透气|速干|凉爽/, `${focus}在斜光下透出细微织纹，风过时布面轻轻鼓起，「${term}」从布料的舒展里可见`],
    [/不起球|耐穿|耐磨|易收纳|可机洗|质检|品控/, `${focus}的织面与收边经得起近看，一处细节印证了「${term}」的可靠`],
    [/美味|好吃|香|多汁|鲜嫩/, `${focus}被切开时露出新鲜层次，热气与光泽把「${term}」落在可见的质感上`],
    [/高雅|优雅|典雅|宁静|安静|沉静/, `${focus}与${supporting}之间留出一段克制间距，光线放慢下来，显出「${term}」`],
    [/生机|活力|欣欣向荣|繁盛|积极|乐观/, `${focus}在光里舒展开来，新生的枝芽与动静对照把「${term}」落在可见形态上`],
    [/骄傲|自豪|庄重|恢弘/, `${focus}在开阔光线里稳稳立住，周围层次依次展开，显出「${term}」的分量`],
  ]
  const trait = SENSORY_TRAIT.find(([re]) => re.test(term))
  if (trait) return trait[1]
  // 季节与时段词是环境氛围，不是可搬动的道具
  if (/^(?:春天|夏天|秋天|冬天|清晨|黄昏|四季|季节|自然)$/.test(term)) {
    return `${term}的光落在${focus}上，${supporting}边缘留下一道浅影`
  }
  if (angle === 'relation') {
    return `${focus}紧挨${supporting}放稳，接触处压出一道浅印`
  }
  if (angle === 'object') {
    const other = cleanObjectPhrase(term === focus || focus.includes(term) || term.includes(focus) ? supporting : focus).slice(0, 6)
    const shortSupport = cleanObjectPhrase(supporting).slice(0, 6)
    return [
      `${term}摆在${other}近旁，底边压着一道浅印`,
      `${term}与${other}并排搁着，${shortSupport}贴在一侧`,
      `${term}上留着一处浅痕，正好对着${other}的一角`,
    ][salt]
  }
  if (angle === 'action') {
    // 饮用与进食类动作：化为杯沿、唇边、水纹与喉间细节，不套用「被挪动」的物件句式
    if (/^(吃|喝|饮|舔|吐|噎|不喝|你喝|我喝|正在喝|豪饮|喝酒|喝汤|打水|泡茶|端水|倒水|drink)$/i.test(term)) {
      if (/打水|泡茶|端水|倒水/.test(term)) {
        return hasCharacter
          ? [`${term}时，${focus}沿着${supporting}边沿慢慢倾侧，水面晃出一道细纹`,
             `${term}之后，杯口停回${focus}旁，桌面上多了一圈淡淡的水痕`,
             `${term}的动作停在半途，${focus}与${supporting}之间留着一线未落的水光`][salt]
          : [`${term}过后，${focus}旁的水纹一圈圈散开，${supporting}的倒影轻轻晃动`,
             `水面沿${focus}边缘缓缓铺平，${term}留下的细痕还没干`,
             `${term}带起的一点水光贴在${focus}上，与${supporting}隔着一线安静`][salt]
      }
      return hasCharacter
        ? [`杯沿贴近唇边，${term}的动作停在半途，${focus}旁的水面轻轻晃了一下`,
           `${term}之后，唇上留着一点水光，${focus}与${supporting}之间换了朝向`,
           `${term}刚过，喉间轻轻一动，${focus}沿上还挂着一滴未落的水`][salt]
        : [`水面在${focus}旁晃出一道细纹，一圈水痕慢慢沿杯壁退回原处`,
           `${term}留下的湿痕沿着${focus}延开，${supporting}的倒影随之轻轻一歪`,
           `${term}经过处，${focus}旁的水光收住，只剩一线未干的痕迹`][salt]
    }
    if (/^(冉冉升起|草木生长|万物复苏|保护自然|发现|感受|思考|成长|欣赏|守护|生长|复苏|升起)$/.test(term)) {
      return `${term}的细节落在${focus}旁，${supporting}的轮廓在近处慢慢显出层次，留着这段安静的变化`
    }
    return hasCharacter
      ? [`${term}的时候，${focus}被${verb}，动作停在半途`,
         `${term}之后，${focus}与${supporting}之间换了位置`,
         `${term}刚过，${focus}旁多了一道尚浅的痕迹`][salt]
      : [`${term}留下的细痕沿着${focus}延开`,
         `${term}之后，${focus}的朝向与${supporting}错开一线`,
         `${term}经过处，${focus}旁的气息轻轻一沉`][salt]
  }
  if (angle === 'mood') {
    const quiet = /安静|静谧|平静|沉静|克制|从容|柔和|温柔|舒缓|怀旧/.test(term)
    const lonely = /孤独|空旷|荒凉|孤寂|冷清|清冷/.test(term)
    const tense = /紧张|压抑|不安|紧绷|沉重|忧郁|阴郁/.test(term)
    if (quiet) return `${focus}与${supporting}隔着一段舒缓距离，表面只留一处浅淡反光，显出「${term}」`
    if (lonely) return `${focus}单独留在画面一侧，远端只剩${supporting}模糊的轮廓，显出「${term}」`
    if (tense) return `${focus}与${supporting}几乎贴在一起，边沿收紧，光只落在窄窄一线，显出「${term}」`
    return `${focus}置于开阔处，与${supporting}之间留出匀称的空隙，显出「${term}」`
  }
  if (angle === 'concept') {
    // 概念词不是物件：化为可见物证、书页字样、旧地图、陈列、举止或纸面提问，绝不当作道具摆放
    const display = term.replace(/[《》【】]/g, '')
    // 自然与家国复合主题的概念词：化为自然笔记、旧合影、画册与物候留白，绝不当作可搬动物件
    if (/^(自然感|生命的意义|生命的形态|生机|生机勃勃|欣欣向荣|积极|积极向上|积极向上的态度|乐观|活力|快乐|活泼|力量|繁盛|生生不息|微笑|发现美的眼睛|哲学|环保|人与自然和谐相处|喜爱自然|生态系统|生态|食物链|骄傲|自豪|自豪感|荣誉|团结|凝聚力|家国|集体|民族|民族自信|家国情怀|复兴|崛起|时代精神|大地女神|自然频道|纪录片)$/.test(term)) {
      if (/^(自然频道|纪录片|发现美的眼睛)$/.test(term)) {
        return `桌上一册自然画册翻到「${display}」那一页，纸角压着${focus}，旁边留着半截观察笔记`
      }
      if (/^(骄傲|自豪|自豪感|荣誉|团结|凝聚力|家国|集体|民族|民族自信|家国情怀|复兴|崛起|时代精神)$/.test(term)) {
        return `墙上一面旧合影与一枚纪念章并排挂着，「${display}」的字样印在褪色纸边上，${focus}停在下方`
      }
      if (/^(生命的意义|生命的形态|生机|生机勃勃|欣欣向荣|生生不息|哲学|人与自然和谐相处|生态系统|生态|食物链)$/.test(term)) {
        return `一页摊开的自然笔记上写着「${display}」，旁边压着一片干叶与${focus}，纸角被风掀起`
      }
      return `窗外的草木新芽与${focus}前后相映，把「${display}」收进一段舒展的留白里`
    }
    // 身体器官与生理需求：化为唇边水光、喉间动作、干痕与并排吃食，绝不当作可搬动物件
    if (/^(嘴|舌头|牙|食道|消化系统|健康|生命|本能|能量|营养|干|渴|饥渴|动作)$/.test(term)) {
      if (/^(嘴|舌头|牙|食道|消化系统)$/.test(term)) {
        return [
          `杯沿停在唇边，唇上留着一圈未干的水痕，${focus}静在近旁`,
          `喉间轻轻一动，${focus}沿上的水痕慢慢收窄，${supporting}的倒影跟着一晃`,
          `舌尖抵过齿列，杯口的水面微颤，${focus}与${supporting}之间只隔着一线湿痕`,
        ][salt]
      }
      if (/^(干|渴|饥渴)$/.test(term)) {
        return `${focus}旁留着一小片干痕，壶嘴在杯口停了一瞬，水面轻轻晃了一下`
      }
      if (/^(能量|营养|健康|生命|本能)$/.test(term)) {
        return `桌上并排放着一杯温水与一小碟吃食，${focus}停在两者之间，水汽贴着杯沿慢慢散开`
      }
      return `抬手取水的一瞬被收进画面，${focus}与${supporting}之间只留下一道极轻的动作余痕`
    }
    // 人物、作家、经典文学、节目与衍生作品：落在书脊、节目单、旧海报等纸面物证上
    if (/《[^》]+》|节目|老舍|作家|经典文学|琴师|我与地坛|故宫来了/.test(term)) {
      return [
        `一册翻旧的书脊上印着「${display}」，被搁在${focus}旁，纸角微微卷起`,
        `柜台边的旧节目单上排着「${display}」的字样，${focus}恰好停在纸页一侧`,
        `墙上旧海报的一角写着「${display}」，与${focus}隔着一段安静的距离`,
      ][salt]
    }
    // 地域文化、城市职能、历史沿革、地标机构：落在旧地图、路牌或远景轮廓上
    if (/文化|历史|人文|首都|政治中心|文化中心|古都|开国大典|发展|变化|境遇|传承|地理|中国|北京|博物馆|博物院|故宫|天安门|机场|王府井|公园|天坛|地坛|圆明园/.test(term)) {
      return [
        `墙上一张旧地图里标着「${display}」，${focus}的影子慢慢移过纸面`,
        `窗框外${display}的轮廓浮在远处，${focus}落在近处，前后叠成两层`,
        `一张旧照片压在${focus}下面，照片边上的手写字样记着「${display}」`,
      ][salt]
    }
    // 方言、风土、市井性格、饮食物产：落在碗碟、手写街巷俗语与烟火细节上
    if (/豆汁|风土|胡同|方言|北京话|老北京|地道|个性|市井/.test(term)) {
      if (/豆汁/.test(term)) {
        return `一只粗瓷碗里盛着${display}，热气贴着碗沿散开，与${focus}并排停在桌上`
      }
      return `墙边几行手写的街巷俗语带着「${display}」的口吻，${focus}搁在下面的一角`
    }
    // 技艺、制作、部件、发声机理：落在摊开的图谱、配件与将触未触的手势分寸上
    if (/技法|制作|发声|原理|怎么学|怎么弹|适合|难度|手指灵活|琴弦|琴音|高山流水|五声音阶|民乐|乐器|音乐|古琴曲|京剧|抚琴|弹古琴|弹古筝/.test(term)) {
      return [
        `案上摊开一页标着「${display}」的旧图谱，几根备用配件与${focus}并排搁着`,
        `指尖在${focus}旁虚按了一下，像在比划「${display}」的分寸，停在将触未触之间`,
        `一页旧谱的边注写着「${display}」，${focus}静静停在原处，纹路对着摊开的书页`,
      ][salt]
    }
    // 审美价值、身心收益、典故意象：落在留白、停顿与材质反光上
    if (/高雅|优雅|典雅|陶冶情操|好处|余音绕梁|美感|意境/.test(term)) {
      return `窗光落在${focus}上，留白与停顿一点点铺开，把「${display}」收进这段安静里`
    }
    // 议题与提问、来历/种类/形状/味道/样子：化为纸面提问、并排对照与感官物证
    if (/来历|历史|故事|由来/.test(term)) {
      return `柜台边一张旧海报上印着早年的「${display}」字样，边角已经卷起，恰好与${focus}相对`
    }
    if (/种类|分类|做法|讲究/.test(term)) {
      return `两种不同做法的${focus}并排摆着，夹层里的配料一厚一薄，形成清楚对照`
    }
    if (/形状|样子|外观/.test(term)) {
      return `${focus}圆润的轮廓在光里显出层层叠起的边线，厚度与层次都看得见`
    }
    if (/味道|香气|口感|美味/.test(term)) {
      return `${focus}切开的缝隙里漫出一点热气，酱汁沿着边缘慢慢渗出`
    }
    return [
      `一页旧笔记上写着关于「${display}」的几行字，纸页压在${focus}一侧，边角被风掀起`,
      `柜台上的旧展签印着「${display}」，与${focus}隔着一段安静距离`,
      `墙边小告示里留着「${display}」的字样，${focus}停在下方，纸面被斜光扫过`,
      `收音机里正播到「${display}」这一句，${focus}停在同一处光影里没有动`,
    ][salt]
  }
  if (angle === 'scene') {
    if (/^(草原|泉水|喷泉|幼儿|牧场|工厂|人群|家庭|儿童|河流|海洋|森林|草地|阳光|春天)$/.test(term)) {
      return `${term}在${focus}后方缓缓展开，${supporting}停在近处，前后叠成鲜明的两层`
    }
    return `${term}一侧的${focus}停在近处，${cleanObjectPhrase(supporting).slice(0, 6)}压在其侧后方`
  }
  return [
    `${term}前后，${focus}被挪到${cleanObjectPhrase(supporting).slice(0, 6)}旁，接触处留下一道浅印`,
    `${term}之后，${focus}压住${cleanObjectPhrase(supporting).slice(0, 6)}的一角，边缘翘起半寸`,
    `${term}时，${focus}贴着${cleanObjectPhrase(supporting).slice(0, 6)}放稳，底下的影子跟着移开`,
  ][salt]
}
