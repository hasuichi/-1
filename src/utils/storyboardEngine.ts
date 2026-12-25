import type {
  CameraMove,
  GenerateParams,
  GlobalVisual,
  Shot,
  ShotSize,
  Storyboard,
} from '../types'
import { buildPrompt, promptRelevanceScore, type PromptContext } from './prompt'
import { alignDurations } from './durationAlign'
import { distributeDuration, MIN_SHOT_DURATION } from './durationDistribute'
import { resolveStyleProfile, type StyleProfile } from './styleProfiles'
import { resolveVideoCategory, type VideoCategoryProfile } from './videoCategories'
import {
  analyzeThemeDetailed,
  buildConcreteVisualDetailed,
  EDITING_EFFECTS,
  formatEditingEffect,
  formatLighting,
  isValidConcreteVisual,
  NO_CHARACTER_NARRATION,
  type Arc,
  type EditingEffect,
  type ThemeAnalysis,
} from './cinematography'
import { buildAssociatedElements, buildThemeSupplementPool, getRelatedExtras, isNearDuplicate, splitKeywords } from './suggestions'
import { isConcreteNoun } from './wordClass'
import { sanitizeVisualDescription, visualSimilarity } from './visualSanity'
import { buildScriptPlan, composeShotVisual, refreshScriptBeat, type ScriptBeat, type ScriptPlan } from './scriptPlanner'
import {
  adaptCameraMoveToVisual,
  adaptLightingToVisual,
  adaptShotSizeToVisual,
  buildPromptSuggestion,
  buildShotBrief,
  deriveBriefFromVisual,
  humanizeBrief,
} from './shotBrief'

export function arcOf(progress: number): Arc {
  if (progress < 0.2) return 'opening'
  if (progress < 0.55) return 'development'
  if (progress < 0.85) return 'climax'
  return 'ending'
}

function deterministic(seed: number, offset: number): number {
  return Math.abs(Math.sin((seed + offset * 37.13) * 12.9898) * 43758.5453)
}

function pick<T>(arr: T[], seed: number, offset: number): T {
  return arr[Math.floor(deterministic(seed, offset)) % arr.length]
}

// 随机镜头范围自动校正：确保每镜 ≥2 秒且落在合法区间内，无需用户干预
export function resolveRandomShotRange(params: Pick<GenerateParams, 'duration' | 'randomMin' | 'randomMax'>): { min: number; max: number } {
  const maxAllowed = Math.max(1, Math.floor(params.duration / MIN_SHOT_DURATION))
  const minAllowed = Math.min(3, maxAllowed)
  const rawMin = Number(params.randomMin)
  const rawMax = Number(params.randomMax)
  const userMin = /^\d+$/.test(String(params.randomMin ?? '')) ? Math.max(3, Math.min(80, Math.round(rawMin))) : 8
  const userMax = /^\d+$/.test(String(params.randomMax ?? ''))
    ? Math.max(userMin, Math.min(80, Math.round(rawMax)))
    : Math.max(userMin, 30)
  const lo = Math.max(userMin, minAllowed)
  const hi = Math.min(userMax, maxAllowed)
  if (lo <= hi) return { min: lo, max: hi }
  return { min: minAllowed, max: maxAllowed }
}

export function resolveShotCount(params: GenerateParams): number {
  const mode = params.shotCountMode || 'auto'
  const maxAllowed = Math.max(1, Math.floor(params.duration / MIN_SHOT_DURATION))
  let count: number
  if (mode === 'fixed') {
    count = Math.max(3, Math.min(80, Math.round(params.fixedCount || 8)))
  } else if (mode === 'random') {
    const range = resolveRandomShotRange(params)
    count = range.min + Math.floor(Math.random() * (range.max - range.min + 1))
  } else {
    const d = params.duration
    if (d <= 15) count = 5
    else if (d <= 30) count = 8
    else if (d <= 60) count = 10
    else if (d <= 180) count = 14
    else if (d <= 300) count = 18
    else if (d <= 600) count = 24
    else count = Math.round(d / 25)
    count = Math.max(3, Math.min(60, count))
  }
  return Math.min(count, maxAllowed)
}

function fitEditingEffect(
  arc: Arc,
  analysis: ThemeAnalysis,
  category: VideoCategoryProfile,
  seed: number,
  offset: number,
  recentNames: string[] = []
): EditingEffect {
  const pool = EDITING_EFFECTS.filter(
    e => e.arcs.includes(arc) && e.paces.includes(analysis.pace)
  )
  const candidates = pool.length ? pool : EDITING_EFFECTS.filter(e => e.arcs.includes(arc))
  const kindPool =
    category.preferEditingKind === '均衡'
      ? candidates
      : candidates.filter(e => e.kind === category.preferEditingKind)
  const focusedPool = kindPool.length ? kindPool : candidates
  // 优先穿插转场与特效，避免连续重复
  const preferTransition = offset % 2 === 0
  const focused = focusedPool.filter(e => (preferTransition ? e.kind === '转场' : e.kind === '特效'))
  const primary = focused.length ? focused : focusedPool
  // 以确定性起点轮换，并排除最近 3 镜已用效果，避免剪辑建议反复
  const start = Math.floor(deterministic(seed, offset * 5 + 2) * primary.length)
  const rotated = primary.map((_, k) => primary[(start + k) % primary.length])
  const fresh = rotated.filter(e => !recentNames.includes(e.name))
  if (fresh.length) return fresh[0]
  const wider = candidates.filter(e => !recentNames.includes(e.name))
  if (wider.length) return pick(wider, seed, offset * 5 + 2)
  const arcFallback = EDITING_EFFECTS.filter(e => e.arcs.includes(arc) && !recentNames.includes(e.name))
  if (arcFallback.length) return pick(arcFallback, seed, offset * 5 + 2)
  const globalFallback = EDITING_EFFECTS.filter(e => !recentNames.includes(e.name))
  return globalFallback.length ? pick(globalFallback, seed, offset * 5 + 2) : rotated[0]
}

const FOLEY_RULES: Array<[RegExp, string]> = [
  [/雨|积水|水|雪|冰|雾/, '水珠与湿面接触的细响'],
  [/纸|书|报|信封|笔记/, '纸页翻动与边缘摩擦的轻响'],
  [/金属|栏杆|铁|锁|钥|铜/, '金属边缘相碰的短促轻响'],
  [/木|门|桌|箱|椅|窗框/, '木件挪动时的低沉摩擦声'],
  [/布|伞|衣|帘|塑料|雨披/, '布料与塑料表面展开的窸窣声'],
  [/玻璃|窗|杯|瓶|瓷/, '玻璃器皿轻触的清脆声'],
]

function composeAudio(
  effect: EditingEffect,
  analysis: ThemeAnalysis,
  arc: Arc,
  category: VideoCategoryProfile,
  focus: string,
  index: number
): string {
  // 用具体可听的材质拟音与空间变化表现推进，不直接告知观众「应当产生什么感受」
  const prefix =
    arc === 'opening' ? '环境底噪先于画面进入，物件静置无明显响动'
      : arc === 'development' ? '物件挪动与接触地面的摩擦声沿空间依次出现'
        : arc === 'climax' ? '物件接触处的轻响与近处环境声叠合在一起'
          : '环境声逐步收细，只留物件归位后残余的轻响'
  const foley = FOLEY_RULES.find(([re]) => re.test(focus))?.[1] || '物件与地面接触的轻响'
  const tail = index % 2 === 0 ? '声源位置与本镜焦点保持一致' : '声音随物件位移自然过渡'
  return `${prefix}；${foley}；${tail}；${category.audioStyle}；${analysis.audio}；配合「${effect.name}」做声音衔接`
}

// 从剧本中提炼一句简单、可听的短句：台词/旁白只允许陈述本镜真实发生的事，不杜撰情节或硬塞主题口号
const HUMAN_ACTION = /把|将|拿|放|推|拉|翻|合|打开|关上|走近|靠近|退|停|按住|扶|抬|移|摆|收|看|等|找|驻足|拾|提起|松开|按住/
const NARRATION_NOISE =
  /空间关系|位置分明|层次分明|清晰可辨|清晰呈现|视觉中心|间距清楚|位置未变|位置较前镜改变|留在原处|保持平稳间距|表面痕迹|提供支点|被确认|边缘与接缝|位于一侧|位于|停在|叠成前后两层|画面中可数出/

function spokenClause(text: string, requireHumanAction = false): string {
  const first = text.split(/[；;]/)[0] || ''
  return first.split(/[，,]/).map(s => s.trim())
    .filter(s => s.length >= 4 && s.length <= 24 && !NARRATION_NOISE.test(s))
    .filter(s => !requireHumanAction || HUMAN_ACTION.test(s))
    .map(s => s
      .replace(/^一名[^，。；]*(?:的人物|人物)[，,]?/, '')
      .replace(/^(人物|她|他)[，,]?/, '')
      .replace(/^(将|把)/, '把')
      .replace(/[。！？]$/, '')
      .trim())
    .find(s => s.length >= 4 && s.length <= 24) || ''
}

function composeDialogue(
  arc: Arc,
  category: VideoCategoryProfile,
  hasCharacter: boolean,
  seed: number,
  index: number,
  focus: string,
  usedLines: Set<string>,
  beat?: ScriptBeat
): string {
  const effect = beat ? spokenClause(beat.effect, false) : ''
  let line = ''
  if (hasCharacter) {
    // 人物台词写潜台词，不照念动作、不背主题口号；长短句交替，留出人物没说破的部分
    const subtext: Record<Arc, string[]> = {
      opening: [
        '「一直都放在这儿？」',
        '「我还以为早就不在了。」',
        '「先别动它，让我看一眼。」',
        `「${focus}还在原处。」`,
      ],
      development: [
        '「你注意到没有，边角和从前不一样了。」',
        '「再偏一点，就对上了。」',
        '「好像还差一口气。」',
        `「${focus}的位置，我记错了。」`,
      ],
      climax: [
        '「原来在这里。」',
        '「幸好当时没扔。」',
        '「这一下，总算接上了。」',
        '「……我没想过会是这个样子。」',
      ],
      ending: [
        '「就这样吧。」',
        '「留着它，也挺好。」',
        '「明天再来看一眼。」',
        `「${focus}就交给这里了。」`,
      ],
    }
    const pool = [...subtext[arc], ...Object.values(subtext).flat(), ...category.dialogueLines[arc]]
      .filter(l => !usedLines.has(l) && !/关于|主题|故事|镜头|观众/.test(l))
    line = pool.length ? pick(pool, seed + index, index * 7 + 3) : '「……」'
  } else {
    // 无人物旁白：一句克制、自然的观察，不照抄整段画面描述，也不提「人物/往里走」
    const detail = effect || beat?.action || ''
    const detailClean = detail.replace(/人物|她|他|脚步|双手|面部|指尖/g, '').trim()
    // 位置/间距类套话不适合直接念成旁白，改用自然观察句
    const positional = /位于|停在|留在原处|位置|间距|相接|纵深处|一侧|边角与接缝|表面可见|保持原位|提供支点|清晰可辨|层次/.test(detailClean)
    // 位置类细节不适合直接织进抒情句，改用不含具体位置的意象句
    const safeDetail = positional ? '' : detailClean
    const themeLine = beat?.themeBeat && beat.themeBeat.length <= 30
      ? `${beat.themeBeat.replace(/[；。]$/, '')}。`
      : ''
    const consequenceLine = beat?.consequence && beat.consequence.length <= 28
      ? `${beat.consequence.replace(/[；。]$/, '')}。`
      : ''
    const literaryArc: Record<Arc, string[]> = {
      opening: [
        `光先落在${focus}上，四周还留着未醒的安静。`,
        `${focus}静静待着，像在等一个迟来的起头。`,
      ],
      development: [
        safeDetail ? `${safeDetail}，一点细微的变动牵动了整片安静。` : `变化沿着${focus}的边缘慢慢铺开，没有谁惊动它。`,
        `变化沿着${focus}的边缘慢慢铺开，没有谁惊动它。`,
      ],
      climax: [
        safeDetail ? `就在这一瞬，${safeDetail}。` : '所有沉默都收在这一下里，才有了这一瞬。',
        `所有沉默都收在${focus}上，才有了这一下。`,
      ],
      ending: [
        safeDetail ? `${safeDetail}，余下的部分交给光。` : '一切慢下来，光把这一刻的痕迹留在原处。',
        `一切慢下来，${focus}把这一刻的痕迹留在原处。`,
      ],
    }
    const candidates = positional
      ? [
          themeLine,
          consequenceLine,
          literaryArc[arc][(index + seed) % literaryArc[arc].length],
          NO_CHARACTER_NARRATION[arc][(index + seed) % NO_CHARACTER_NARRATION[arc].length],
        ]
      : [
          themeLine,
          safeDetail ? `${safeDetail}，余下的安静留在光里。` : '',
          ...literaryArc[arc],
          consequenceLine,
          safeDetail ? `${safeDetail}。` : '',
        ]
    const natural = candidates.find(s =>
      s && s.length <= 32 && !usedLines.has(s) && !/关于|主题|故事|镜头|观众|没有人物|NARRATION/.test(s)
    )
    line = natural || NO_CHARACTER_NARRATION[arc].filter(l => !usedLines.has(l))[0] || NO_CHARACTER_NARRATION[arc][0]
  }
  usedLines.add(line)
  return `${hasCharacter ? '台词' : '旁白'}：${line}`
}

export function buildGlobalVisual(
  params: GenerateParams,
  profile: StyleProfile,
  analysis: ThemeAnalysis,
  category: VideoCategoryProfile
): GlobalVisual {
  const { theme, mood, searchContext = '', hasCharacter = true } = params
  const character = hasCharacter
    ? `主角：${analysis.subjectLook}，身处「${theme}」的核心人物，形象、服装与随身道具跨镜严格统一`
    : '无人物：纯场景与物件影像，画面中不出现任何人物、人脸、手部或人形剪影'
  const negativePrompt = hasCharacter
    ? profile.negativePrompt
    : `${profile.negativePrompt}, 人物, 人, 人脸, 手部, 人形, 剪影人物, 观众`
  let scene = `主题为全片唯一核心——「${theme}」：核心对象「${analysis.coreObject}」与核心行为「${analysis.coreAction}」须贯穿每一镜，所有人物、场景与道具均围绕主题展开、保持因果与时空连贯；叙事空间：${analysis.setting}，${analysis.detail}；${profile.sceneHint}；光线基调为${analysis.lightingSpec.name}；影像服务于「${category.label}」——${category.structureHint}`
  if (analysis.specificContent) {
    scene += `；具体内容要求（优先级仅次于主题，须逐镜落实）：${analysis.specificContent}`
  }
  if (searchContext.trim()) {
    scene += `；背景参考：${searchContext.trim().slice(0, 120)}`
  }
  const moodText = mood ? mood.replace(/\s+/g, '，').slice(0, 60) : ''
  return {
    character,
    scene,
    colorTone: `${profile.colorTone}；${category.colorBias}；${analysis.color}${moodText ? `；情绪基调：${moodText}` : ''}`,
    lighting: `${formatLighting(analysis.lightingSpec)}；${category.lightingBias}；整体光位与色温跨镜一致`,
    styleKeywords: Array.from(new Set([...profile.keywords, ...category.searchTerms.slice(0, 1)])),
    negativePrompt,
    seed: Math.floor(100000 + Math.random() * 900000),
  }
}

export function createDraftStoryboard(
  params: GenerateParams,
  analysis: ThemeAnalysis,
  profile: StyleProfile,
  category: VideoCategoryProfile,
  scriptPlan?: ScriptPlan
): Storyboard {
  const {
    theme,
    duration,
    aspectRatio,
    videoCategory = '电影',
    hasCharacter = true,
    style,
    customStyle = '',
    mood = '',
    shotCountMode = 'auto',
    fixedCount = 8,
    randomMin = 8,
    randomMax = 30,
    searchContext = '',
    autoSearch = true,
    defaultNarration = true,
    qualityTier = 'standard',
    qualityMinutes = 3,
    selectedSuggestions = [],
    enrichSuggestions = false,
    suggestionPool,
    extraItems = [],
    specificContent = '',
  } = params

  const count = resolveShotCount(params)
  const gv = buildGlobalVisual(params, profile, analysis, category)
  const durations = distributeDuration(duration, count)
  const seed = gv.seed
  const now = Date.now()
  const recentEffects: string[] = []

  // 关键词不限名词：具象物件必须出现在脚本中；动作/情绪类关键词由剧本主线承接，不塞进物件槽位
  const selected = Array.from(new Set(selectedSuggestions.map(s => s.trim()).filter(Boolean)))
  const { objects: objectKeywords } = splitKeywords(selected)
  const pool = suggestionPool && suggestionPool.length ? suggestionPool : [analysis.coreObject]
  const baseElements = [analysis.coreObject, ...analysis.specificItems, ...objectKeywords, ...analysis.props]
  const neededExtras = Math.min(24, Math.max(0, (enrichSuggestions ? Math.ceil(count * 1.25) : count) - new Set(baseElements).size))
  const retrievedKeywords = Array.from(new Set([...pool, ...selected]))
  const associated = buildAssociatedElements(analysis, hasCharacter, neededExtras, seed, retrievedKeywords, baseElements)
  const extras = extraItems.length
    ? extraItems
    : getRelatedExtras(
      Array.from(new Set([...buildThemeSupplementPool(theme, analysis, hasCharacter), ...analysis.props, ...associated])),
      baseElements,
      neededExtras,
      seed,
      analysis.specificItems,
      analysis,
      hasCharacter,
      associated,
      retrievedKeywords
    )
  // 元素去重：剔除字面高度重叠的近义物件，避免「旧书箱 / 旧书箱盖」反复出镜
  const featuredItems: string[] = []
  ;[analysis.coreObject, ...analysis.specificItems, ...objectKeywords, ...extras].forEach(item => {
    if (isConcreteNoun(item) && !isNearDuplicate(item, featuredItems)) featuredItems.push(item)
  })
  // 将必须出现的具象物件均匀分配到不同镜头，保证每个至少出现一次
  const forcedPropByShot: Array<string | undefined> = Array.from({ length: count }, () => undefined)
  objectKeywords.forEach((item, k) => {
    const idx = Math.min(count - 1, Math.floor(((k + 0.5) * count) / Math.max(1, objectKeywords.length)))
    forcedPropByShot[idx] = item
  })
  analysis.specificItems.forEach((item, k) => {
    const idx = (Math.floor(count * 0.25) + k * 2 + 1) % count
    if (!forcedPropByShot[idx]) forcedPropByShot[idx] = item
  })
  extras.forEach((item, k) => {
    const idx = (Math.floor(count * 0.35) + k * 2) % count
    if (!forcedPropByShot[idx]) forcedPropByShot[idx] = item
  })

  // 先静默完成剧本规划，再生成简单易懂的画面简述，并让景别 / 运镜 / 光线主动适应画面
  const arcs = Array.from({ length: count }, (_, i) => arcOf(count === 1 ? 0 : i / (count - 1)))
  const plan = scriptPlan && scriptPlan.beats.length === count
    ? scriptPlan
    : buildScriptPlan(params, analysis, category, count, arcs, selected, [], durations)
  const usedSignatures = new Set<string>()
  const usedDescriptions = new Set<string>()
  const usedDialogue = new Set<string>()
  const usedLightNotes = new Set<string>()
  const recentSizes: ShotSize[] = []
  let prevMove: CameraMove | undefined

  const shots: Shot[] = Array.from({ length: count }, (_, i) => {
    const arc = arcs[i]
    const beat = plan.beats[i]
    // 画面简述：简单易懂地解释这一镜拍什么，三级联动中优先级最高
    const brief = buildShotBrief(beat, hasCharacter)
    const visualHint = `${brief}；${beat.action}；${beat.focus}；${beat.supporting}`
    // 景别主动迎合画面尺度，并避免与最近两镜连续重复
    const shotSize = adaptShotSizeToVisual(visualHint, arc, profile, category, recentSizes.slice(-2))
    recentSizes.push(shotSize)

    const editing = fitEditingEffect(arc, analysis, category, seed, i, recentEffects.slice(-3))
    recentEffects.push(editing.name)
    // 画面描述由剧本该镜事件拆解而来，只呈现镜框内具象可见内容，运镜 / 光线 / 景别各自独立成字段
    let description = composeShotVisual({
      shotSize, beat, usedSignatures, analysis,
    }).description
    if (usedDescriptions.has(descriptionKey(description))) {
      description = buildConcreteVisualDetailed({
        shotSize, arc, analysis, hasCharacter, seed, offset: i,
        usedSignatures, featuredItems, forcedProp: forcedPropByShot[i],
      }).description
    }
    usedDescriptions.add(descriptionKey(description))
    const visual = `${brief}；${description}`
    // 运镜与光线主动迎合最终画面并适配景别
    const cameraMove = adaptCameraMoveToVisual(visual, shotSize, arc, category, seed, i, prevMove)
    prevMove = cameraMove
    const lighting = adaptLightingToVisual(visual, analysis, arc, usedLightNotes)
    const dialogue = defaultNarration
      ? composeDialogue(arc, category, hasCharacter, seed, i, beat.focus || analysis.coreObject, usedDialogue, beat)
      : ''
    const shotBase = { brief, shotSize, cameraMove, description, lighting }

    return {
      id: `shot-${now}-${i}`,
      no: String(i + 1).padStart(2, '0'),
      duration: durations[i],
      brief,
      shotSize,
      cameraMove,
      description,
      lighting,
      audio: composeAudio(editing, analysis, arc, category, beat.focus || analysis.coreObject, i),
      dialogue,
      editingTip: formatEditingEffect(editing),
      prompt: buildPrompt(shotBase, gv, aspectRatio, {
        theme,
        specificContent,
        mood,
        selectedSuggestions: selected,
      }),
      promptSuggestion: buildPromptSuggestion(brief, shotSize, cameraMove, lighting, description),
      imageUrl: '',
      imageStatus: 'idle',
      imageError: '',
    }
  })

  return {
    meta: {
      theme,
      specificContent,
      duration,
      aspectRatio,
      videoCategory,
      hasCharacter,
      selectedSuggestions: selected,
      enrichSuggestions,
      style,
      customStyle,
      mood,
      shotCountMode,
      fixedCount,
      randomMin,
      randomMax,
      searchContext,
      autoSearch,
      defaultNarration,
      qualityTier,
      qualityMinutes,
    },
    globalVisual: gv,
    shots: alignDurations(shots, duration),
    createdAt: new Date().toISOString(),
  }
}

const POLISH_REPLACEMENTS: Array<[RegExp, string]> = [
  [/；；+/g, '；'],
  [/，会更/g, '，更'],
  [/，像/g, '，如'],
  [/画面中可数出明确的前中后三层物件/g, '前景、中景与后景各有明确物件'],
  [/成为最有力的见证/g, '并列占据画面中心'],
  [/位置被确认/g, '停稳在原处'],
  [/提供支点/g, '托住上方的一线阴影'],
  [/边角与接缝/g, '磨圆的边角'],
  [/间距清楚|位置明确/g, '隔着一段安静距离'],
  [/清晰可辨/g, '隐隐可辨'],
  [/成为叙事的/g, '成为这一刻的'],
]

// 逐轮打磨：措辞润色 → 剪辑建议复核 → 台词标点 → 具象画面自检（绝不混入运镜/光线/抽象评价）
export function refineStoryboard(
  sb: Storyboard,
  pass: number,
  analysis: ThemeAnalysis,
  scriptPlan?: ScriptPlan
): Storyboard {
  const profile = resolveStyleProfile(sb.meta.style, sb.meta.customStyle)
  const category = resolveVideoCategory(sb.meta.videoCategory)
  const promptContext: PromptContext = {
    theme: sb.meta.theme,
    specificContent: sb.meta.specificContent,
    mood: sb.meta.mood,
    selectedSuggestions: sb.meta.selectedSuggestions,
  }
  const recentSizes: ShotSize[] = []
  const usedLightNotes = new Set<string>()
  let prevMove: CameraMove | undefined
  const shots = sb.shots.map((s, i) => {
    const arc = arcOf(sb.shots.length === 1 ? 0 : i / (sb.shots.length - 1))
    let brief = s.brief || ''
    let description = s.description
    let shotSize = s.shotSize
    let cameraMove = s.cameraMove
    let lighting = s.lighting
    let editingTip = s.editingTip
    let dialogue = s.dialogue
    const beat = scriptPlan?.beats[i]
    const focus = beat?.focus || analysis.coreObject || '石阶'
    const supporting = beat?.supporting || analysis.props[1] || '金属栏杆'
    const sanityOpts = { shotSize, focus, supporting, hasCharacter: sb.meta.hasCharacter }

    if (pass >= 1) {
      POLISH_REPLACEMENTS.forEach(([re, rep]) => {
        description = description.replace(re, rep)
      })
      description = sanitizeVisualDescription(description, sanityOpts)
      brief = humanizeBrief(brief || deriveBriefFromVisual(description, sb.meta.hasCharacter), sb.meta.hasCharacter)
      const visual = `${brief}；${description}`
      // 简述与纠错后的描述共同决定景别、运镜与光线
      shotSize = adaptShotSizeToVisual(visual, arc, profile, category, recentSizes.slice(-2))
      if (shotSize !== s.shotSize) {
        description = sanitizeVisualDescription(description, { ...sanityOpts, shotSize })
      }
      cameraMove = adaptCameraMoveToVisual(visual, shotSize, arc, category, sb.globalVisual.seed, i + pass, prevMove)
      lighting = adaptLightingToVisual(visual, analysis, arc, usedLightNotes)
    }
    recentSizes.push(shotSize)
    prevMove = cameraMove

    if (pass >= 3) {
      if (!editingTip.includes('转场') && !editingTip.includes('特效')) {
        const effect = fitEditingEffect(
          arc,
          analysis,
          category,
          sb.globalVisual.seed,
          i + pass,
          sb.shots.slice(Math.max(0, i - 3), i).map(s => s.editingTip.split('（')[0])
        )
        editingTip = formatEditingEffect(effect)
      }
    }
    if (pass >= 4 && dialogue) {
      if (!/[。！？」]$/.test(dialogue)) dialogue = `${dialogue}。`
    }
    let visualRebuilt = false
    if (pass >= 5) {
      // 强制画面描述具体、合理、可生成对应画面，并保持用户选中建议
      if (!isValidConcreteVisual(description)) {
        description = beat
          ? composeShotVisual({ shotSize, beat, usedSignatures: new Set(), analysis }).description
          : buildConcreteVisualDetailed({
            shotSize,
            arc,
            analysis,
            hasCharacter: sb.meta.hasCharacter,
            seed: sb.globalVisual.seed,
            offset: i,
            usedSignatures: new Set(),
            featuredItems: Array.from(new Set([analysis.coreObject, ...analysis.specificItems, ...sb.meta.selectedSuggestions])),
            forcedProp: sb.meta.selectedSuggestions[i % Math.max(1, sb.meta.selectedSuggestions.length)],
          }).description
        visualRebuilt = true
      }
    }
    if (pass >= 7) {
      description = description.replace(/，。/g, '。').replace(/；；+/g, '；')
    }
    if (pass >= 9) {
      // 高轮次文学精修：消除机械套话，让画面描述更有呼吸感
      description = description
        .replace(/间距清楚/g, '隔着一段安静距离')
        .replace(/位置明确/g, '停在原处')
        .replace(/边角与接缝/g, '磨圆的边角')
        .replace(/清晰可辨/g, '隐隐可辨')
        .replace(/，。/g, '。')
    }
    if (visualRebuilt) {
      brief = humanizeBrief(
        beat ? buildShotBrief(beat, sb.meta.hasCharacter) : deriveBriefFromVisual(description, sb.meta.hasCharacter),
        sb.meta.hasCharacter
      )
      const visual = `${brief}；${description}`
      shotSize = adaptShotSizeToVisual(visual, arc, profile, category)
      cameraMove = adaptCameraMoveToVisual(visual, shotSize, arc, category, sb.globalVisual.seed, i + pass)
      lighting = adaptLightingToVisual(visual, analysis, arc, usedLightNotes)
    }

    return {
      ...s,
      brief,
      shotSize,
      cameraMove,
      lighting,
      description,
      editingTip,
      dialogue,
      promptSuggestion: pass >= 2
        ? buildPromptSuggestion(brief, shotSize, cameraMove, lighting, description)
        : s.promptSuggestion,
      prompt: (() => {
        const built = buildPrompt(
          { brief, shotSize, cameraMove, description, lighting },
          sb.globalVisual,
          sb.meta.aspectRatio,
          promptContext
        )
        if (pass >= 10 && promptRelevanceScore(built, brief, promptContext) < 4) {
          const anchor = sb.meta.specificContent.slice(0, 18) || analysis.coreObject || sb.meta.theme.slice(0, 18)
          return `单帧静止画面：${anchor}；${built}`.slice(0, 480)
        }
        return built
      })(),
    }
  })

  // 全脚本通读复核：消除任何重复或高度相似的描述，保障镜头丰富多样且顺序清晰
  if (pass >= 3) return deduplicateDescriptions({ ...sb, shots }, analysis, scriptPlan)
  return { ...sb, shots }
}

function descriptionKey(text: string): string {
  return text.replace(/[，。；、：\s]/g, '')
}

function deduplicateDescriptions(sb: Storyboard, analysis: ThemeAnalysis, scriptPlan?: ScriptPlan): Storyboard {
  const accepted: string[] = []
  const usedSignatures = new Set<string>()
  const usedLightNotes = new Set<string>()
  const profile = resolveStyleProfile(sb.meta.style, sb.meta.customStyle)
  const category = resolveVideoCategory(sb.meta.videoCategory)
  const promptContext: PromptContext = {
    theme: sb.meta.theme,
    specificContent: sb.meta.specificContent,
    mood: sb.meta.mood,
    selectedSuggestions: sb.meta.selectedSuggestions,
  }
  const maxSimilarity = (text: string) =>
    accepted.length ? Math.max(...accepted.map(prev => visualSimilarity(prev, text))) : 0

  const shots = sb.shots.map((s, i) => {
    const arc = arcOf(sb.shots.length === 1 ? 0 : i / (sb.shots.length - 1))
    const beat = scriptPlan?.beats[i]
    let description = s.description
    let best = { description, score: maxSimilarity(description) }

    // 与已定稿镜头高度相似时，按剧本该镜换取景变体重写，取区分度最高的候选
    if (best.score >= 0.62) {
      for (let attempt = 1; attempt <= 4; attempt++) {
        const candidate = beat
          ? composeShotVisual({
            shotSize: s.shotSize,
            beat: { ...beat, variant: (beat.variant || 0) + attempt * 2 },
            usedSignatures,
            analysis,
          }).description
          : buildConcreteVisualDetailed({
            shotSize: s.shotSize,
            arc,
            analysis,
            hasCharacter: sb.meta.hasCharacter,
            seed: sb.globalVisual.seed + passSeedOffset(i) + attempt * 31,
            offset: i + attempt,
            usedSignatures,
            featuredItems: sb.meta.selectedSuggestions,
            forcedProp: sb.meta.selectedSuggestions[i % Math.max(1, sb.meta.selectedSuggestions.length)],
          }).description
        const score = maxSimilarity(candidate)
        if (score < best.score) best = { description: candidate, score }
        if (score < 0.55) break
      }
      // 仍与前文雷同时，换取剧本动作句式变体并整镜重写，保证与剧本同源
      if (best.score >= 0.62 && beat) {
        for (let attempt = 1; attempt <= 3; attempt++) {
          const altBeat = refreshScriptBeat(beat, analysis, sb.meta, undefined, attempt * 2)
          const candidate = composeShotVisual({
            shotSize: s.shotSize,
            beat: { ...altBeat, variant: (altBeat.variant || 0) + attempt },
            usedSignatures,
            analysis,
          }).description
          const score = maxSimilarity(candidate)
          if (score < best.score) best = { description: candidate, score }
          if (score < 0.55) break
        }
      }
      description = best.description
    }
    accepted.push(description)

    let brief = beat
      ? buildShotBrief(beat, sb.meta.hasCharacter)
      : (s.brief || deriveBriefFromVisual(description, sb.meta.hasCharacter))
    let shotSize = sliceSizeForVisual(s.shotSize, `${brief}；${description}`, arc, profile, category)
    description = sanitizeVisualDescription(description, {
      shotSize,
      focus: beat?.focus || analysis.coreObject || analysis.props[0] || analysis.subject.slice(0, 6),
      supporting: beat?.supporting || analysis.props[1] || '金属栏杆',
      hasCharacter: sb.meta.hasCharacter,
    })
    brief = beat ? buildShotBrief(beat, sb.meta.hasCharacter) : deriveBriefFromVisual(description, sb.meta.hasCharacter)
    const visual = `${brief}；${description}`
    const cameraMove = adaptCameraMoveToVisual(visual, shotSize, arc, category, sb.globalVisual.seed, i + 6)
    const lighting = adaptLightingToVisual(visual, analysis, arc, usedLightNotes)
    return {
      ...s,
      brief,
      shotSize,
      cameraMove,
      lighting,
      description,
      promptSuggestion: buildPromptSuggestion(brief, shotSize, cameraMove, lighting, description),
      prompt: buildPrompt(
        { brief, shotSize, cameraMove, description, lighting },
        sb.globalVisual,
        sb.meta.aspectRatio,
        promptContext
      ),
    }
  })
  return { ...sb, shots }
}

function sliceSizeForVisual(
  base: ShotSize,
  visual: string,
  arc: Arc,
  profile: StyleProfile,
  category: VideoCategoryProfile
): ShotSize {
  const adapted = adaptShotSizeToVisual(visual, arc, profile, category)
  return adapted === base ? base : adapted
}

function passSeedOffset(i: number): number {
  return 970 + i * 13
}

export function prepareGeneration(params: GenerateParams) {
  const analysis = analyzeThemeDetailed(params.theme, params.mood, params.specificContent)
  const profile = resolveStyleProfile(params.style, params.customStyle)
  const category = resolveVideoCategory(params.videoCategory)
  return { analysis, profile, category }
}
