import type {
  AspectRatio,
  GenerateParams,
  GenerationProgress,
  Storyboard,
} from './types'
import { RATIO_SIZE } from './utils/prompt'
import { alignDurations } from './utils/durationAlign'
import { distributeDuration } from './utils/durationDistribute'
import {
  arcOf,
  createDraftStoryboard,
  prepareGeneration,
  refineStoryboard,
  resolveShotCount,
} from './utils/storyboardEngine'
import { buildScriptPlanAsync } from './utils/scriptPlanner'
import { researchForScript, researchForStoryboard } from './utils/scriptResearch'
import {
  buildAssociatedElements, buildThemeSupplementPool, expandFromSelectedKeywords,
  getRelatedExtras, splitKeywords,
} from './utils/suggestions'

export const MOCK_MODE = true                       // 改成 false 就切真实后端 /api/storyboard
export const API_BASE = '/api'
export const IMAGE_PROVIDER: 'pollinations' | 'custom' = 'pollinations' // 改成 'custom' 走 /api/image
export const IMAGE_COOLDOWN_MS = 3000               // 出图冷却时间（毫秒）

const sleep = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms))

function qualityPasses(params: GenerateParams): number {
  if (params.qualityTier !== 'deep') return 3
  return Math.max(4, Math.min(12, Math.ceil((params.qualityMinutes || 8) / 2)))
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
  const scriptResearch = await researchForScript(params, analysis, category, onProgress)
  // 先在内部生成有逻辑、符合主题的剧本（可选外接模型增强与多轮打磨），成功后才拆解；过程与结果不向用户展示
  const shotCount = resolveShotCount(params)
  const arcs = Array.from({ length: shotCount }, (_, i) => arcOf(shotCount === 1 ? 0 : i / (shotCount - 1)))
  const selected = Array.from(new Set((params.selectedSuggestions || []).map(s => s.trim()).filter(Boolean)))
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
  const scriptPlan = await buildScriptPlanAsync(
    scriptParams, analysis, category, shotCount, arcs, selected, params.scriptModel,
    stage => report(stage, stage.includes('外接模型') ? 18 : 24),
    undefined,
    { ...scriptResearch, nouns: Array.from(new Set([...scriptResearch.nouns, ...extraItems])) },
    distributeDuration(params.duration, shotCount)
  )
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

  const passes = qualityPasses(params)
  for (let pass = 1; pass <= passes; pass++) {
    const label = params.qualityTier === 'deep'
      ? `深度打磨第 ${pass}/${passes} 轮（${params.qualityMinutes || 8} 分钟质量档）`
      : `质量优化第 ${pass}/${passes} 轮`
    report(label, 58 + Math.round((pass / passes) * 36))
    await sleep(params.qualityTier === 'deep' ? 900 : 420)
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
}

export interface ImageResult {
  ok: boolean
  imageUrl?: string
  code?: string
  error?: string
}

export async function generateShotImage(params: GenerateImageParams): Promise<ImageResult> {
  if (IMAGE_PROVIDER === 'pollinations') {
    const { width, height } = RATIO_SIZE[params.aspectRatio]
    // 保留完整构图与画面约束，仅限制在 Pollinations 可稳定承载的 URL 长度内
    const prompt = params.prompt.slice(0, 900)
    const seed = (params.seed || 1) + (Number(params.no) || 0) * 13
    const imageUrl = `https://image.pollinations.ai/prompt/${encodeURIComponent(prompt)}?width=${width}&height=${height}&seed=${seed}&nologo=true&model=flux`
    return { ok: true, imageUrl }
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
