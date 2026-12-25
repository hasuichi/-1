import type {
  AspectRatio,
  GenerateParams,
  GenerationProgress,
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
import { buildScriptPlan, buildScriptPlanAsync } from './utils/scriptPlanner'
import {
  applyModelStoryboard, buildModelStoryboardPrompt, parseModelStoryboard,
  requestStoryboardFromModel,
} from './utils/scriptModel'
import { researchForScript, researchForStoryboard, researchSelectedKeywords } from './utils/scriptResearch'
import {
  buildAssociatedElements, buildThemeSupplementPool, expandFromSelectedKeywords,
  getRelatedExtras, splitKeywords,
} from './utils/suggestions'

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

async function generateWithQuality(
  params: GenerateParams,
  onProgress?: (p: GenerationProgress) => void
): Promise<Storyboard> {
  const report = (stage: string, percent: number, detail?: string) =>
    onProgress?.({ stage, percent, detail })

  report('正在解析主题与构思剧本结构', 8)
  await sleep(280)
  const { analysis, profile, category } = prepareGeneration(params)
  // 剧本阶段联网：检索主题与具体内容的具象资料，支撑剧本构思
  const scriptResearchBase = await researchForScript(params, analysis, category, onProgress)
  const shotCount = resolveShotCount(params)
  const arcs = Array.from({ length: shotCount }, (_, i) => arcOf(shotCount === 1 ? 0 : i / (shotCount - 1)))
  const selected = Array.from(new Set((params.selectedSuggestions || []).map(s => s.trim()).filter(Boolean)))
  // 强制：已选关键词必须在剧本完成前联网核验词义与搭配，确保以正确词性进入剧本
  const keywordResearch = await researchSelectedKeywords(selected, onProgress)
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
  const extraItems = needed > 0
    ? getRelatedExtras(
      [...extraPool, ...trustedExtras], baseElements, Math.min(24, needed), seedBase,
      analysis.specificItems, analysis, hasCharacter, trustedExtras, retrievedKeywords
    )
    : []
  const scriptParams: GenerateParams = { ...params, extraItems }
  const model = params.scriptModel
  const modelReady = Boolean(model?.enabled && model.apiKey.trim() && model.model.trim())
  const useModelForScript = modelReady && model?.useForScript !== false
  const useModelForStoryboard = modelReady && Boolean(model?.useForStoryboard)
  const durations = distributeDuration(params.duration, shotCount)
  const research = { ...scriptResearch, nouns: Array.from(new Set([...scriptResearch.nouns, ...extraItems])) }
  const scriptPlan = useModelForScript && model
    ? await buildScriptPlanAsync(
      scriptParams, analysis, category, shotCount, arcs, selected, model,
      stage => report(stage, stage.includes('外接模型') ? 18 : 24),
      undefined, research, durations
    )
    : buildScriptPlan(scriptParams, analysis, category, shotCount, arcs, selected, research.nouns, durations)
  if (!scriptPlan || !scriptPlan.beats.length) throw new Error('剧本构建失败，无法拆解分镜')
  await sleep(320)

  // 分镜阶段联网：检索分类构图与画面细节资料，修正画面描述用词
  const storyboardResearch = await researchForStoryboard(params, analysis, category, onProgress)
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

  // 可选：由外接 AI 逐镜创作分镜脚本（画面简述/描述/台词旁白/音效/光线），失败时明确报错
  if (useModelForStoryboard && model) {
    const storyboardPrompt = buildModelStoryboardPrompt(sb, category, scriptPlan.beats, keywordResearch.usageNotes)
    let rows = null
    let lastError = ''
    for (let attempt = 0; attempt < 2; attempt++) {
      report(attempt === 0 ? '正在由外接模型创作分镜脚本' : '正在重试外接模型分镜创作', 56)
      try {
        const raw = await requestStoryboardFromModel(model, storyboardPrompt)
        rows = parseModelStoryboard(raw, sb.shots.length)
        if (rows) break
        lastError = '模型返回的镜头数或字段不完整'
      } catch (e) {
        lastError = e instanceof Error ? e.message : '分镜模型请求失败'
      }
    }
    if (!rows) throw new Error(`外接模型分镜创作失败：${lastError}（请检查接口地址、模型名称与 API Key）`)
    sb = applyModelStoryboard(sb, rows)
  }

  const passes = qualityPasses(params)
  for (let pass = 1; pass <= passes; pass++) {
    const label = params.qualityTier === 'deep'
      ? `深度打磨第 ${pass}/${passes} 轮（${params.qualityMinutes || 45} 分钟质量档）`
      : `标准质量 · 30 分钟打磨档 第 ${pass}/${passes} 轮`
    report(label, 58 + Math.round((pass / passes) * 36))
    await sleep(params.qualityTier === 'deep' ? 720 : 600)
    sb = refineStoryboard(sb, pass, analysis, scriptPlan)
  }

  report('正在对齐时长并校验脚本逻辑', 97)
  await sleep(160)
  sb = { ...sb, shots: alignDurations(sb.shots, sb.meta.duration) }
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
      return { ok: true, data: await generateWithQuality(params, onProgress) }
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
