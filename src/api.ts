import type {
  AspectRatio,
  GenerateParams,
  GenerationProgress,
  Shot,
  Storyboard,
} from './types'
import { generateImageUrl, type ImageEngineConfig } from './utils/imageGenerator'
import { alignDurations } from './utils/durationAlign'
import { distributeDuration } from './utils/durationDistribute'
import {
  arcOf,
  createDraftStoryboard,
  prepareGeneration,
  refineStoryboard,
  resolveShotCount,
} from './utils/storyboardEngine'
import { buildScriptPlan } from './utils/scriptPlanner'
import { normalizeThemeAnalysis } from './utils/narrativeLogic'
import { runScriptDoctor } from './utils/scriptDoctor'
import { parsePastedScript } from './utils/pastedScript'
import { createPastedStoryboard } from './utils/pastedStoryboard'
import { composePastedDialogue } from './utils/pastedNarration'
import { resolveStyleProfile } from './utils/styleProfiles'
import { resolveVideoCategory } from './utils/videoCategories'
import { runScriptPipeline, runStoryboardPipeline } from './utils/stagePipeline'
import { researchForScript, researchForStoryboard, researchSelectedKeywords } from './utils/scriptResearch'
import {
  buildAssociatedElements, buildThemeSupplementPool, expandFromSelectedKeywords,
  getRelatedExtras, isElementRelevant, splitKeywords, termBigrams,
} from './utils/suggestions'
import type { ThemeAnalysis } from './utils/cinematography'

// 随机补充关键词的最终关联度闸门：必须通过主题锚点与词性校验，且不得凭空塞入弱相关物件
function gateExtraItems(
  candidates: string[],
  baseElements: string[],
  analysis: ThemeAnalysis,
  hasCharacter: boolean,
  selected: string[],
  limit: number
): string[] {
  const anchorText = `${analysis.subject}${analysis.specificContent}${analysis.coreObject}${analysis.setting}${selected.join('')}${analysis.specificItems.join('')}`
  const anchorGrams = termBigrams(anchorText)
  const anchorChars = new Set(
    `${analysis.coreObject}${selected.join('')}`.replace(/[的与和及在一只个把被了是Of]+/g, '').split('')
      .filter(ch => /[一-龥]/.test(ch))
  )
  const out: string[] = []
  for (const raw of candidates) {
    if (typeof raw !== 'string' || !raw.trim()) continue
    const item = raw.trim()
    if (!isElementRelevant(item, analysis, hasCharacter, [...baseElements, ...out])) continue
    const grams = termBigrams(item)
    const sharedChars = [...item].filter(ch => anchorChars.has(ch)).length
    const anchored = [...grams].some(g => anchorGrams.has(g)) || analysis.props.includes(item) || sharedChars >= 2
    if (!anchored) continue
    if (!out.includes(item)) out.push(item)
    if (out.length >= limit) break
  }
  return out
}

export const MOCK_MODE = true                       // 改成 false 就切真实后端 /api/storyboard
export const API_BASE = '/api'
export const IMAGE_PROVIDER: 'pollinations' | 'custom' = 'pollinations' // 改成 'custom' 走 /api/image
export const IMAGE_COOLDOWN_MS = 3000               // 出图冷却时间（毫秒）

const sleep = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms))

// 标准质量 = 原「深度打磨 30 分钟」档（15 轮）；深度打磨上限提升至 120 分钟（60 轮）
export const STANDARD_QUALITY_MINUTES = 30
export const MAX_DEEP_QUALITY_MINUTES = 120
export const STANDARD_QUALITY_PASSES = 15

function qualityPasses(params: GenerateParams): number {
  if (params.qualityTier !== 'deep') return STANDARD_QUALITY_PASSES
  const minutes = Math.max(STANDARD_QUALITY_MINUTES, Math.min(MAX_DEEP_QUALITY_MINUTES, params.qualityMinutes || 45))
  return Math.max(STANDARD_QUALITY_PASSES + 3, Math.min(MAX_DEEP_QUALITY_MINUTES / 2, Math.ceil(minutes / 2)))
}

// 最后一道兜底：任何环节异常时仍产出可用的结构化分镜，绝不出现「无法生成」
function emergencyStoryboard(params: GenerateParams): Storyboard {
  const shotCount = Math.max(3, Math.min(80, Math.floor(params.duration / 2) || 3))
  const durations = distributeDuration(params.duration, shotCount)
  const keywords = (params.selectedSuggestions || []).filter(Boolean)
  const seed = params.generationSeed || Date.now()
  const shots: Shot[] = Array.from({ length: shotCount }, (_, i) => {
    const keyword = keywords[i % Math.max(1, keywords.length)] || params.theme
    const brief = `围绕「${params.theme}」展开的第 ${i + 1} 个画面，重点呈现${keyword}`
    return {
      id: `${seed}-${i + 1}`,
      no: String(i + 1).padStart(2, '0'),
      duration: durations[i] || Math.max(2, Math.floor(params.duration / shotCount)),
      brief,
      shotSize: (['全景', '中景', '近景', '特写'] as const)[i % 4],
      cameraMove: i % 3 === 0 ? '固定机位' : i % 3 === 1 ? '缓推' : '横移',
      description: `${params.theme}场景中的${keyword}，以可见动作与前后层次承接上下镜`,
      lighting: params.mood ? `贴合「${params.mood}」氛围的自然光` : '自然光，明暗层次清晰',
      audio: '',
      dialogue: '',
      editingTip: i === shotCount - 1 ? '渐隐收束' : '自然切换',
      prompt: `${params.theme}，${keyword}，${params.style}视觉风格，${params.aspectRatio}画幅`,
      promptSuggestion: brief,
      imageUrl: '',
      imageStatus: 'idle',
      imageError: '',
    }
  })
  return {
    meta: {
      theme: params.theme,
      specificContent: params.specificContent || '',
      duration: params.duration,
      aspectRatio: params.aspectRatio,
      videoCategory: params.videoCategory || '电影',
      hasCharacter: params.hasCharacter !== false,
      selectedSuggestions: keywords,
      enrichSuggestions: Boolean(params.enrichSuggestions),
      style: params.style,
      customStyle: params.customStyle || '',
      mood: params.mood || '',
      shotCountMode: params.shotCountMode || 'auto',
      fixedCount: params.fixedCount || 8,
      randomMin: params.randomMin || 8,
      randomMax: params.randomMax || 30,
      searchContext: params.searchContext || '',
      autoSearch: params.autoSearch !== false,
      defaultNarration: params.defaultNarration !== false,
      qualityTier: params.qualityTier || 'standard',
      qualityMinutes: params.qualityMinutes || 30,
    },
    globalVisual: {
      character: params.hasCharacter !== false ? `贴合「${params.theme}」的人物造型与服饰` : '无人物，以环境与物件承载叙事',
      scene: `围绕「${params.theme}」的统一空间与前后景层次`,
      colorTone: params.mood ? `契合「${params.mood}」的主色调` : '统一克制的电影感色调',
      lighting: '主光方向与影调全片一致',
      styleKeywords: [params.style, params.customStyle || ''].filter(Boolean) as string[],
      negativePrompt: '画面崩坏、文字乱码、多余肢体、主题无关物件',
      seed,
    },
    shots,
    createdAt: new Date().toISOString(),
  }
}

async function generateWithQuality(
  params: GenerateParams,
  onProgress?: (p: GenerationProgress) => void
): Promise<Storyboard> {
  try {
    return await generateWithQualityCore(params, onProgress)
  } catch (e) {
    console.warn('分镜生成主链路异常，已自动降级为兜底方案：', e)
    onProgress?.({ stage: '生成链路异常，已自动切换兜底分镜方案', percent: 98 })
    return emergencyStoryboard(params)
  }
}

// 粘贴已有剧本模式：以原文为唯一剧本依据，不执行主题联想、关键词检索与剧本重写
async function generateFromPastedScript(
  params: GenerateParams,
  onProgress?: (p: GenerationProgress) => void
): Promise<Storyboard> {
  const report = (stage: string, percent: number) => onProgress?.({ stage, percent })
  report('正在解析粘贴的已有剧本', 8)
  await sleep(180)
  const parsed = parsePastedScript(params.pastedScript || '', params)
  const p = parsed.effectiveParams
  report(`已按原文拆分为 ${parsed.scenes.length} 镜`, 18)
  const profile = resolveStyleProfile(p.style, p.customStyle)
  const category = resolveVideoCategory(p.videoCategory)
  let sb = createPastedStoryboard(parsed, profile, category)

  // 粘贴原文即唯一画面依据：只做标点整理与字段回填，绝不套用模板画面或改写原文台词/旁白
  const syncDialogue = (storyboard: Storyboard): Storyboard => {
    const lines = composePastedDialogue(parsed.scenes, p.defaultNarration !== false, storyboard.globalVisual.seed)
    return {
      ...storyboard,
      shots: storyboard.shots.map((s, i) => ({
        ...s,
        description: parsed.scenes[i]?.visual || s.description,
        dialogue: lines[i] || '',
      })),
    }
  }
  sb = syncDialogue(sb)

  const model = p.scriptModel
  if (model?.enabled && model.apiKey.trim() && model.model.trim() && model.useForStoryboard) {
    try {
      sb = await runStoryboardPipeline(sb, category, model, stage => report(stage, 56), undefined, [])
    } catch (e) {
      console.warn('外接分镜增强失败，已保留粘贴剧本的本地拆解：', e)
      report('外接分镜增强暂不可用，已保留本地分镜草稿', 56)
    }
    sb = syncDialogue(sb)
  }

  report('知识库自检与剧本医生复诊', 96)
  try {
    const doctor = runScriptDoctor(sb, p, parsed.analysis, true)
    sb = doctor.storyboard
    report(`剧本医生复诊 ${doctor.report.score} 分 · 修复 ${doctor.report.rounds} 轮`, 97)
  } catch {
    // 自检异常不影响已生成的分镜
  }
  report('正在对齐时长并校验脚本逻辑', 97)
  await sleep(160)
  try {
    sb = { ...sb, shots: alignDurations(sb.shots, sb.meta.duration) }
  } catch {
    // 时长对齐失败时沿用已生成的镜头时长
  }
  report('分镜脚本生成完成', 100)
  return { ...sb, meta: { ...sb.meta, pastedScript: p.pastedScript } }
}

async function generateWithQualityCore(
  params: GenerateParams,
  onProgress?: (p: GenerationProgress) => void
): Promise<Storyboard> {
  if (params.pastedScript?.trim()) return generateFromPastedScript(params, onProgress)
  const report = (stage: string, percent: number, detail?: string) =>
    onProgress?.({ stage, percent, detail })

  report('正在解析主题与构思剧本结构', 8)
  await sleep(280)
  const prepared = prepareGeneration(params)
  const profile = prepared.profile
  const category = prepared.category
  // 先纠正主题分析中的核心物件/动作/场景，避免整句广告语成为贯穿全片的「物件」
  const analysis = normalizeThemeAnalysis(prepared.analysis, params, params.selectedSuggestions || [])
  // 剧本阶段联网：检索主题与具体内容的具象资料，支撑剧本构思
  let scriptResearchBase = { context: '', nouns: [] as string[] }
  try {
    scriptResearchBase = await researchForScript(params, analysis, category, onProgress)
  } catch {
    report('剧本参考资料联网暂不可用，已改用本地主题分析', 14)
  }
  const shotCount = resolveShotCount(params)
  const arcs = Array.from({ length: shotCount }, (_, i) => arcOf(shotCount === 1 ? 0 : i / (shotCount - 1)))
  const selected = Array.from(new Set((params.selectedSuggestions || []).map(s => s.trim()).filter(Boolean)))
  // 强制：已选关键词必须在剧本完成前联网核验词义与搭配；联网不可达时降级本地词义规则，不中断生成
  let keywordResearch: import('./utils/scriptResearch').KeywordResearch = {
    context: '', usageNotes: [], checked: selected, offlineFallback: false,
  }
  try {
    keywordResearch = await researchSelectedKeywords(selected, onProgress)
    if (keywordResearch.offlineFallback) {
      report('联网关键词核验暂不可用，已启用本地词义规则继续生成', 20)
    }
  } catch {
    report('联网关键词核验暂不可用，已启用本地词义规则继续生成', 20)
  }
  const scriptResearch = {
    context: [scriptResearchBase.context, keywordResearch.context].filter(Boolean).join('；').slice(0, 480),
    nouns: Array.from(new Set([...scriptResearchBase.nouns, ...keywordResearch.checked])),
    usageNotes: keywordResearch.usageNotes,
  }
  // 先在内部生成有逻辑、符合主题的剧本（可选外接模型增强与多轮打磨），成功后才拆解；过程与结果不向用户展示
  // 随机补充元素在剧本阶段前确定，均匀进入剧本事件而非后期硬塞，避免元素反复与无意义堆叠
  const seedBase = `${params.theme}|${params.specificContent || ''}|${shotCount}|${params.generationSeed || 0}`
    .split('').reduce((h, ch) => Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0, 2166136261)
  const { objects: objectKeywords } = splitKeywords(selected)
  const baseElements = Array.from(new Set([
    analysis.coreObject, ...analysis.specificItems, ...objectKeywords, ...analysis.props,
  ]))
  const hasCharacter = params.hasCharacter !== false
  // 已检索过的关键词（含联网词池、已选词与剧本检索名词）：随机补充绝不与它们相同
  const retrievedKeywords = Array.from(new Set([
    ...(params.suggestionPool || []), ...selected, ...scriptResearch.nouns,
  ]))
  const extraPool = Array.from(new Set([
    ...buildThemeSupplementPool(params.theme, analysis, hasCharacter),
    ...analysis.props,
  ]))
  // 保证平均每个分镜至少对应一个元素：只补充能被主题锚点验证的具象物件，不足时允许逻辑复用而不凑数
  const targetElements = params.enrichSuggestions
    ? Math.max(shotCount, Math.ceil(shotCount * 1.25))
    : shotCount
  const needed = Math.max(0, targetElements - baseElements.length)
  // 从已选关键词的角度出发扩展全新配套物件，与主题关联物件共同组成随机补充候选
  const expanded = expandFromSelectedKeywords(
    selected, analysis, hasCharacter, Math.min(24, needed), seedBase, retrievedKeywords, baseElements
  )
  const associated = buildAssociatedElements(
    analysis, hasCharacter, Math.min(24, needed), seedBase, retrievedKeywords, [...baseElements, ...expanded]
  )
  const trustedExtras = Array.from(new Set([...expanded, ...associated]))
  const extraCandidates = needed > 0
    ? getRelatedExtras(
      [...extraPool, ...trustedExtras], baseElements, Math.min(24, needed), seedBase,
      analysis.specificItems, analysis, hasCharacter, trustedExtras, retrievedKeywords
    )
    : []
  const extraItems = gateExtraItems(extraCandidates, baseElements, analysis, hasCharacter, selected, Math.min(2, needed))
  const scriptParams: GenerateParams = { ...params, extraItems }
  const model = params.scriptModel
  const modelReady = Boolean(model?.enabled && model.apiKey.trim() && model.model.trim())
  const useModelForScript = modelReady && model?.useForScript !== false
  const useModelForStoryboard = modelReady && Boolean(model?.useForStoryboard)
  const durations = distributeDuration(params.duration, shotCount)
  const research = {
    ...scriptResearch,
    nouns: Array.from(new Set([...scriptResearch.nouns.filter(n => n && typeof n === 'string'), ...extraItems])),
  }
  // 剧本链路：分阶段产出立意、人物、大纲与逐场剧本；外接模型失败时自动降级本地剧本引擎
  let scriptPlan = buildScriptPlan(scriptParams, analysis, category, shotCount, arcs, selected, research.nouns, durations)
  if (useModelForScript && model) {
    try {
      scriptPlan = await runScriptPipeline(
        scriptParams, analysis, category, shotCount, arcs, selected, model,
        stage => report(stage, 18), undefined, keywordResearch.usageNotes, durations
      )
    } catch (e) {
      console.warn('外接分阶段剧本生成失败，已降级本地剧本引擎：', e)
      report('外接剧本模型暂不可用，已自动切换本地剧本引擎继续生成', 18)
      scriptPlan = buildScriptPlan(scriptParams, analysis, category, shotCount, arcs, selected, research.nouns, durations)
    }
  }
  if (!scriptPlan || !scriptPlan.beats.length) throw new Error('剧本构建失败，无法拆解分镜')
  await sleep(320)

  // 分镜阶段联网：检索分类构图与画面细节资料，修正画面描述用词
  let storyboardResearch = { context: '', nouns: [] as string[] }
  try {
    storyboardResearch = await researchForStoryboard(params, analysis, category, onProgress)
  } catch {
    report('画面参考资料联网暂不可用，已按本地构图规则继续', 42)
  }
  const searchContext = [
    params.searchContext?.trim() || '',
    scriptResearch.context,
    storyboardResearch.context,
  ].filter(Boolean).join('；').slice(0, 600)
  const suggestionPool = Array.from(new Set([
    ...(params.suggestionPool || []),
    ...scriptResearch.nouns,
    ...storyboardResearch.nouns,
  ]))
  const effectiveParams: GenerateParams = { ...scriptParams, searchContext, suggestionPool }

  report('正在将剧本拆解为分镜脚本', 52)
  await sleep(260)
  let sb = createDraftStoryboard(effectiveParams, analysis, profile, category, scriptPlan)

  // 分镜链路：先出视听设计说明，再逐场拆分镜表；外接模型失败时保留本地分镜草稿
  if (useModelForStoryboard && model) {
    try {
      sb = await runStoryboardPipeline(
        sb, category, model, stage => report(stage, 56), undefined, keywordResearch.usageNotes
      )
    } catch (e) {
      console.warn('外接分阶段分镜生成失败，已保留本地分镜草稿：', e)
      report('外接分镜模型暂不可用，已保留本地分镜草稿继续生成', 56)
    }
  }

  const passes = qualityPasses(params)
  for (let pass = 1; pass <= passes; pass++) {
    const label = params.qualityTier === 'deep'
      ? `深度打磨第 ${pass}/${passes} 轮（${params.qualityMinutes || 45} 分钟质量档）`
      : `标准质量 · 30 分钟打磨档 第 ${pass}/${passes} 轮`
    report(label, 58 + Math.round((pass / passes) * 36))
    await sleep(params.qualityTier === 'deep' ? 720 : 600)
    try {
      sb = refineStoryboard(sb, pass, analysis, scriptPlan)
    } catch {
      // 单轮打磨异常不影响其余轮次与最终输出
    }
  }

  report('知识库自检与剧本医生复诊', 96)
  try {
    const doctor = runScriptDoctor(sb, effectiveParams, analysis)
    sb = doctor.storyboard
    report(`剧本医生复诊 ${doctor.report.score} 分 · 修复 ${doctor.report.rounds} 轮`, 97)
  } catch {
    // 自检异常不影响已生成的分镜
  }

  report('正在对齐时长并校验脚本逻辑', 97)
  await sleep(160)
  try {
    sb = { ...sb, shots: alignDurations(sb.shots, sb.meta.duration) }
  } catch {
    // 时长对齐失败时沿用已生成的镜头时长
  }
  report('分镜脚本生成完成', 100)
  return sb
}

export interface StoryboardResult {
  ok: boolean
  data?: Storyboard
  error?: string
}

export async function generateStoryboard(
  params: GenerateParams,
  onProgress?: (p: GenerationProgress) => void
): Promise<StoryboardResult> {
  if (MOCK_MODE) {
    try {
      const data = params.pastedScript?.trim()
        ? await generateFromPastedScript(params, onProgress)
        : await generateWithQuality(params, onProgress)
      return { ok: true, data }
    } catch (e) {
      return { ok: false, error: e instanceof Error ? e.message : '分镜生成失败' }
    }
  }

  onProgress?.({ stage: '正在请求分镜生成服务', percent: 30 })
  try {
    const res = await fetch(`${API_BASE}/storyboard`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
    })
    const json = await res.json()
    if (!res.ok || !json.ok || !json.data) {
      return { ok: false, error: json.error || '分镜生成失败' }
    }
    const data = json.data as Storyboard
    onProgress?.({ stage: '分镜脚本生成完成', percent: 100 })
    return {
      ok: true,
      data: { ...data, shots: alignDurations(data.shots, params.duration) },
    }
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : '网络请求失败' }
  }
}

export interface GenerateImageParams {
  prompt: string
  aspectRatio: AspectRatio
  seed: number
  no: string
  theme: string
  negativePrompt?: string
  imageEngine?: ImageEngineConfig
}

export interface ImageResult {
  ok: boolean
  imageUrl?: string
  code?: string
  error?: string
  engine?: string
}

export async function generateShotImage(params: GenerateImageParams, gv?: import('./types').GlobalVisual): Promise<ImageResult> {
  if (IMAGE_PROVIDER === 'pollinations') {
    if (!gv) return { ok: false, error: '缺少全局视觉设定，无法生成负向提示词' }
    return generateImageUrl(params, gv, params.imageEngine)
  }

  try {
    const res = await fetch(`${API_BASE}/image`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
    })
    const json = await res.json()
    if (json.code === 'NO_IMAGE_KEY') {
      return { ok: false, code: 'NO_IMAGE_KEY', error: json.error || '未配置图像 API Key' }
    }
    if (!res.ok || !json.ok || !json.imageUrl) {
      return { ok: false, error: json.error || '画面生成失败' }
    }
    return { ok: true, imageUrl: json.imageUrl }
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : '网络请求失败' }
  }
}
