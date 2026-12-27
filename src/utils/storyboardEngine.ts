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
  formatLighting,
  isValidConcreteVisual,
  type Arc,
  type ThemeAnalysis,
} from './cinematography'
import { composeStoryboardDialogue, type DialogueInput } from './dialogueCraft'
import { composeEditingNote, composeSoundTrack, stabilizeLighting } from './productionDesign'
import { buildAssociatedElements, buildThemeSupplementPool, getRelatedExtras, isNearDuplicate, splitKeywords } from './suggestions'
import { isConcreteNoun } from './wordClass'
import { sanitizeVisualDescription, visualSimilarity } from './visualSanity'
import { buildScriptPlan, composeShotVisual, refreshScriptBeat, type ScriptPlan } from './scriptPlanner'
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

export function buildGlobalVisual(
  params: GenerateParams,
  profile: StyleProfile,
  analysis: ThemeAnalysis,
  category: VideoCategoryProfile
): GlobalVisual {
  const { theme, mood, searchContext = '', hasCharacter = true } = params
  const character = hasCharacter
    ? `主角：${analysis.subjectLook}，形象、服装与随身道具跨镜严格统一`
    : '无人物：纯场景与物件影像，画面中不出现任何人物、人脸、手部或人形剪影'
  const negativePrompt = hasCharacter
    ? profile.negativePrompt
    : `${profile.negativePrompt}, 人物, 人, 人脸, 手部, 人形, 剪影人物, 观众`
  let scene = `「${theme}」发生在${analysis.setting}，画面以${analysis.coreObject}的具体变化推进；${analysis.detail}；${profile.sceneHint}；光线基调为${analysis.lightingSpec.name}；${category.label}叙事：${category.structureHint}`
  if (analysis.specificContent) {
    scene += `；具体内容：${analysis.specificContent}`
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
  // 去重兜底用的物件备选：仅在描述重复时按叙事位置替换，不强制每镜分配关键词
  const forcedPropByShot: Array<string | undefined> = Array.from({ length: count }, () => undefined)
  objectKeywords.forEach((item, k) => {
    const idx = Math.min(count - 1, Math.floor(((k + 0.5) * count) / Math.max(1, objectKeywords.length)))
    forcedPropByShot[idx] = item
  })

  // 先静默完成剧本规划，再生成简单易懂的画面简述，并让景别 / 运镜 / 光线主动适应画面
  const arcs = Array.from({ length: count }, (_, i) => arcOf(count === 1 ? 0 : i / (count - 1)))
  const plan = scriptPlan && scriptPlan.beats.length === count
    ? scriptPlan
    : buildScriptPlan(params, analysis, category, count, arcs, selected, [], durations)
  const usedSignatures = new Set<string>()
  const usedDescriptions = new Set<string>()
  const dialogueInputs: DialogueInput[] = []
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
    const lighting = stabilizeLighting(adaptLightingToVisual(visual, analysis, arc, usedLightNotes), gv.lighting)
    dialogueInputs.push({
      arc,
      index: i,
      total: count,
      hasCharacter,
      category,
      params,
      analysis,
      beat,
      brief,
      description,
      focus: beat.focus || analysis.coreObject,
      seed,
    })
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
      audio: '',
      dialogue: '',
      editingTip: '',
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

  const dialogues = composeStoryboardDialogue(dialogueInputs, defaultNarration)
  shots.forEach((shot, i) => {
    shot.dialogue = dialogues[i] || ''
    const beat = plan.beats[i]
    const prev = i > 0 ? shots[i - 1] : undefined
    const next = i < shots.length - 1 ? shots[i + 1] : undefined
    const text = `${beat?.action || ''}；${shot.description}`
    shot.audio = composeSoundTrack({
      text,
      arc: arcs[i],
      setting: analysis.setting,
      shotSize: shot.shotSize,
      index: i,
      total: shots.length,
      hasDialogue: Boolean(shot.dialogue),
      nextHasDialogue: Boolean(next?.dialogue),
      category,
    })
    shot.editingTip = composeEditingNote({
      arc: arcs[i],
      index: i,
      total: shots.length,
      size: shot.shotSize,
      move: shot.cameraMove,
      prevSize: prev?.shotSize,
      prevMove: prev?.cameraMove,
      prevText: prev ? `${plan.beats[i - 1]?.action || ''}；${prev.description}` : undefined,
      text,
      nextHasDialogue: Boolean(next?.dialogue),
    })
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
      lighting = stabilizeLighting(adaptLightingToVisual(visual, analysis, arc, usedLightNotes), sb.globalVisual.lighting)
    }
    recentSizes.push(shotSize)
    prevMove = cameraMove

    if (pass >= 3) {
      const prev = i > 0 ? sb.shots[i - 1] : undefined
      const next = i < sb.shots.length - 1 ? sb.shots[i + 1] : undefined
      editingTip = composeEditingNote({
        arc,
        index: i,
        total: sb.shots.length,
        size: shotSize,
        move: cameraMove,
        prevSize: prev?.shotSize,
        prevMove: prev?.cameraMove,
        prevText: prev?.description,
        text: description,
        nextHasDialogue: Boolean(next?.dialogue),
      })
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
            featuredItems: Array.from(new Set([analysis.coreObject, ...analysis.specificItems, ...analysis.props])),
            forcedProp: undefined,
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
      lighting = stabilizeLighting(adaptLightingToVisual(visual, analysis, arc, usedLightNotes), sb.globalVisual.lighting)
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
      // 叙事蓝图镜仅换取取景/细节变体，绝不回退到物件轮转模板
      if (best.score >= 0.62 && beat && !beat.spineDriven) {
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
    const lighting = stabilizeLighting(adaptLightingToVisual(visual, analysis, arc, usedLightNotes), sb.globalVisual.lighting)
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
