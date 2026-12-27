// 分阶段、有中间产物的剧本与分镜生成引擎。
// 每个阶段：3 策略候选 → Schema 校验 → 评分择优 → 6 项自评（<18 分带具体问题重写一次）→ 版本化落库。
// 长剧本按场次分批请求，每次只携带人物表 + 前情摘要，不把全部前文反复塞入。

import type { CameraMove, ScriptModelConfig, ShotSize, Storyboard } from '../types'
import type { ThemeAnalysis } from './cinematography'
import type { VideoCategoryProfile } from './videoCategories'
import type { GenerateParams } from '../types'
import type { Arc } from './cinematography'
import { chatCompletion } from '../llm/client'
import { humanizeBrief } from './shotBrief'
import { buildPrompt, type PromptContext } from './prompt'
import { buildPromptSuggestion } from './shotBrief'
import { sanitizeVisualDescription } from './visualSanity'
import { buildScriptPlan, type ScriptBeat, type ScriptPlan } from './scriptPlanner'
import { appendStageVersion, createStageRun } from './stageArchive'
import {
  SELF_REVIEW_TEMPERATURE, STAGE_TEMPERATURE, STRATEGIES, buildFormatFixPrompt, buildSelfReviewPrompt,
  buildStageSystemPrompt, buildStageUserPrompt, type StageContext, type StageName, type StrategyName,
} from './stageSpec'
import {
  needsRewrite, parseSelfReview, scoreCandidate, validateStageRaw, type ReviewResult,
} from './stageValidator'

export interface PipelineOptions {
  config: ScriptModelConfig
  onStage?: (stage: string) => void
  signal?: AbortSignal
  usageNotes?: string[]
}

interface Candidate {
  data: Record<string, unknown>
  strategy: StrategyName
  score: number
  review: ReviewResult | null
  issues: string[]
}

// 统一发送一次结构化请求：按 Schema 校验，解析失败把具体错误回传模型修正格式
async function requestStructured(
  stage: StageName,
  ctx: StageContext,
  options: PipelineOptions,
  override?: { system?: string; user?: string; temperature?: number }
): Promise<Record<string, unknown>> {
  const system = override?.system || buildStageSystemPrompt(stage, ctx)
  const user = override?.user || buildStageUserPrompt(stage, ctx)
  const temperature = override?.temperature ?? STAGE_TEMPERATURE[stage]
  let raw = await chatCompletion(
    options.config,
    [{ role: 'system', content: system }, { role: 'user', content: user }],
    { temperature, timeoutMs: options.config.timeoutMs, maxRetries: 1, signal: options.signal }
  )
  let check = validateStageRaw(stage, raw)
  if (!check.ok || !check.data) {
    // 第一次解析失败：将具体错误与原文回传模型修正，不盲目重试原 prompt
    const fix = buildFormatFixPrompt(stage, raw, check.errors.join('；'))
    raw = await chatCompletion(
      options.config,
      [{ role: 'system', content: fix.system }, { role: 'user', content: fix.user }],
      { temperature: Math.min(temperature, 0.4), timeoutMs: options.config.timeoutMs, maxRetries: 1, signal: options.signal }
    )
    check = validateStageRaw(stage, raw)
  }
  if (!check.ok || !check.data) {
    throw new Error(`${stage} 阶段 JSON Schema 校验失败：${check.errors.slice(0, 3).join('；')}`)
  }
  return check.data
}

// 自评：6 项各 1—5 分，总分 <18 返回具体问题，供重写时逐条反馈
async function reviewCandidate(
  stage: StageName,
  data: Record<string, unknown>,
  options: PipelineOptions,
  feedback?: string
): Promise<ReviewResult | null> {
  try {
    const prompt = buildSelfReviewPrompt(stage, data, feedback)
    const raw = await chatCompletion(
      options.config,
      [{ role: 'system', content: prompt.system }, { role: 'user', content: prompt.user }],
      { temperature: SELF_REVIEW_TEMPERATURE, timeoutMs: options.config.timeoutMs, maxRetries: 0, signal: options.signal }
    )
    return parseSelfReview(raw)
  } catch {
    return null
  }
}

// 单一阶段完整执行：3 候选择优 → 自评 → 不达标时带具体问题重写一次并复评
async function runStage(
  stage: StageName,
  ctx: StageContext,
  options: PipelineOptions,
  runId: string,
  label: string
): Promise<{ best: Candidate; rewritten: boolean; version: number }> {
  options.onStage?.(`${label}：生成 3 个策略候选并择优`)
  const candidates: Candidate[] = []
  for (const strategy of STRATEGIES) {
    try {
      const data = await requestStructured(stage, { ...ctx, strategy: strategy.name }, options)
      candidates.push({ data, strategy: strategy.name, score: scoreCandidate(stage, data), review: null, issues: [] })
    } catch {
      // 单个策略失败（限流/超时/格式异常）不中断整阶段，其余候选继续
    }
  }
  if (!candidates.length) {
    throw new Error(`${label}：3 个策略候选均未成功`)
  }
  let best = candidates.sort((a, b) => b.score - a.score)[0]

  const firstReview = await reviewCandidate(stage, best.data, options)
  best.review = firstReview
  best.issues = firstReview?.issues || []
  best.score = scoreCandidate(stage, best.data, firstReview)
  let rewritten = false

  if (needsRewrite(firstReview)) {
    options.onStage?.(`${label}：自评 ${firstReview?.total ?? 0}/30 未达标，带具体问题重写一次`)
    const feedback = [
      ...(firstReview?.issues || []),
      ...(ctx.feedback ? [ctx.feedback] : []),
    ].join('；') || '按全部硬性规范逐条复核并改写'
    try {
      const fixed = await requestStructured(stage, { ...ctx, strategy: best.strategy, feedback }, options)
      const secondReview = await reviewCandidate(stage, fixed, options, feedback)
      const fixedScore = scoreCandidate(stage, fixed, secondReview)
      rewritten = true
      appendStageVersion(runId, {
        stage, strategy: best.strategy, temperature: STAGE_TEMPERATURE[stage],
        reviewedScore: firstReview?.total ?? null, rewritten: false, payload: best.data,
      })
      best = {
        data: fixed, strategy: best.strategy, score: fixedScore,
        review: secondReview, issues: secondReview?.issues || [],
      }
    } catch {
      // 重写失败时保留已通过 Schema 校验的最佳候选
    }
  }
  const version = appendStageVersion(runId, {
    stage, strategy: best.strategy, temperature: STAGE_TEMPERATURE[stage],
    reviewedScore: best.review?.total ?? null, rewritten, payload: best.data,
  })
  return { best, rewritten, version: version.version }
}

function str(v: unknown, fallback = ''): string {
  return typeof v === 'string' ? v.trim() : fallback
}

function arr(v: unknown): Array<Record<string, unknown>> {
  return Array.isArray(v) ? v.filter((x): x is Record<string, unknown> => Boolean(x && typeof x === 'object')) : []
}

function baseContext(params: GenerateParams, options: PipelineOptions): StageContext {
  return {
    theme: params.theme,
    specificContent: params.specificContent,
    mood: params.mood,
    category: (params.videoCategory || '电影') as StageContext['category'],
    hasCharacter: params.hasCharacter !== false,
    selectedKeywords: params.selectedSuggestions || [],
    usageNotes: options.usageNotes || [],
    totalDuration: params.duration,
    sceneCount: 4,
    shotCount: 4,
    strategy: '写实',
  }
}

// 把分阶段产物映射成现有 ScriptPlan 结构，保证 createDraftStoryboard 与后续规则打磨无需改动
function toScriptPlan(
  data: {
    logline?: Record<string, unknown>
    characters?: Record<string, unknown>
    outline?: Record<string, unknown>
    script?: Record<string, unknown>
  },
  params: GenerateParams,
  analysis: ThemeAnalysis,
  category: VideoCategoryProfile,
  count: number,
  arcs: Arc[],
  selected: string[],
  durations: number[]
): ScriptPlan {
  const local = buildScriptPlan(params, analysis, category, count, arcs, selected, [], durations)
  const logline = str(data.logline?.logline, local.logline)
  const outlineScenes = arr(data.outline?.scenes)
  const scriptScenes = arr(data.script?.scenes)
  const characters = arr(data.characters?.characters)
  const characterTable = characters.map(c => `${str(c.name)}：表层欲望 ${str(c.surfaceDesire)}；深层需求 ${str(c.deepNeed)}；致命弱点 ${str(c.fatalFlaw)}；说话方式 ${str(c.speechStyle)}`).join('；')

  // 用逐场剧本的动作与对白覆盖本地 beats，保留程序校准的时长、焦点与物件池约束
  const beats: ScriptBeat[] = local.beats.map((beat, i) => {
    const scene = scriptScenes[Math.min(scriptScenes.length - 1, Math.floor((i / count) * Math.max(1, scriptScenes.length)))]
    const outline = outlineScenes[Math.min(outlineScenes.length - 1, Math.floor((i / count) * Math.max(1, outlineScenes.length)))]
    const action = str(scene?.action)
    if (!action) return beat
    const setup = str(scene?.setupTrace)
    const payoff = str(scene?.payoffTrace)
    const change = str(outline?.situationChange)
    return {
      ...beat,
      action: action.slice(0, 180),
      effect: (change || payoff || beat.effect).slice(0, 140),
      cause: (setup || str(outline?.whoWantsWhat) || beat.cause).slice(0, 140),
      goal: str(outline?.whoWantsWhat, beat.goal).slice(0, 120),
      consequence: (change || payoff || beat.consequence).slice(0, 140),
      themeBeat: (characterTable ? `${characterTable}｜` : '') + (str(data.characters?.choiceMoment) || beat.themeBeat),
      duration: durations[i] || beat.duration,
    }
  })
  return {
    ...local,
    logline,
    throughline: `${str(data.characters?.conflictCore, local.throughline)}；${str(data.characters?.choiceMoment)}`,
    source: 'model',
    beats,
  }
}

// 剧本链路：立意 → 人物与冲突 → 分场大纲 → 每批 1—3 场逐场展开
export async function runScriptPipeline(
  params: GenerateParams,
  analysis: ThemeAnalysis,
  category: VideoCategoryProfile,
  count: number,
  arcs: Arc[],
  selected: string[],
  modelConfig: ScriptModelConfig,
  onStage?: (stage: string) => void,
  signal?: AbortSignal,
  usageNotes: string[] = [],
  durations: number[] = []
): Promise<ScriptPlan> {
  const options: PipelineOptions = { config: modelConfig, onStage, signal, usageNotes }
  const runId = createStageRun(params.theme).runId
  const ctx = {
    ...baseContext(params, options),
    selectedKeywords: selected,
    shotCount: count,
    sceneCount: Math.max(2, Math.min(6, Math.round(count / 3))),
  }

  const logline = (await runStage('logline', ctx, options, runId, '阶段一 立意与梗概')).best.data
  ctx.stageSummary = str(logline.logline)
  const characters = (await runStage('characters', ctx, options, runId, '阶段二 人物与冲突')).best.data
  const characterTable = arr(characters.characters)
    .map(c => `${str(c.name)}：表层欲望「${str(c.surfaceDesire)}」／深层需求「${str(c.deepNeed)}」／致命弱点「${str(c.fatalFlaw)}」／说话方式「${str(c.speechStyle)}」`)
    .join('；')
  ctx.characterTable = characterTable
  ctx.stageSummary = `${str(logline.logline)}；冲突核心：${str(characters.conflictCore)}；选择时刻：${str(characters.choiceMoment)}`
  const outline = (await runStage('outline', ctx, options, runId, '阶段三 分场大纲')).best.data
  const scenes = arr(outline.scenes)
  ctx.outlineSummary = scenes.map(s => `第 ${str(s.sceneNo)} 场 ${str(s.sceneTitle)}：${str(s.whoWantsWhat)}；阻碍 ${str(s.obstacle)}；结局变化 ${str(s.situationChange)}`).join('\n')

  // 阶段四：一次只展开 1—3 场，每次只携带人物表 + 当前场次大纲
  const scriptScenes: Array<Record<string, unknown>> = []
  for (let i = 0; i < scenes.length; i += 3) {
    const batch = scenes.slice(i, i + 3)
    onStage?.(`阶段四 逐场展开剧本：第 ${i + 1}–${i + batch.length} 场`)
    const batchCtx: StageContext = {
      ...ctx,
      batchScenes: batch.map(s => `第 ${str(s.sceneNo)} 场 ${str(s.sceneTitle)}｜${str(s.location)} ${str(s.timeOfDay)}｜想做 ${str(s.whoWantsWhat)}｜阻碍 ${str(s.obstacle)}｜局面变化 ${str(s.situationChange)}`).join('\n'),
    }
    const result = (await runStage('script', batchCtx, options, runId, '阶段四 逐场剧本')).best.data
    scriptScenes.push(...arr(result.scenes))
  }
  return toScriptPlan({ logline, characters, outline, script: { scenes: scriptScenes } }, params, analysis, category, count, arcs, selected, durations)
}

const SHOT_SIZE_MAP: Record<string, ShotSize> = {
  远景: '远景', 全景: '全景', 中景: '中景', 近景: '近景', 特写: '特写', 大特写: '大特写',
}

const CAMERA_MOVE_MAP: Record<string, CameraMove> = {
  固定: '固定机位', 推: '缓推', 拉: '缓拉', 摇: '横摇', 移: '横移',
  跟: '前跟', 升降: '升降', 手持: '手持跟拍',
}

// 分镜链路：视听设计说明 → 一次只拆一场分镜表
export async function runStoryboardPipeline(
  sb: Storyboard,
  _category: VideoCategoryProfile,
  modelConfig: ScriptModelConfig,
  onStage?: (stage: string) => void,
  signal?: AbortSignal,
  usageNotes: string[] = []
): Promise<Storyboard> {
  const options: PipelineOptions = { config: modelConfig, onStage, signal, usageNotes }
  const runId = createStageRun(sb.meta.theme).runId
  const ctx: StageContext = {
    theme: sb.meta.theme,
    specificContent: sb.meta.specificContent,
    mood: sb.meta.mood,
    category: sb.meta.videoCategory,
    hasCharacter: sb.meta.hasCharacter,
    selectedKeywords: sb.meta.selectedSuggestions,
    usageNotes,
    totalDuration: sb.meta.duration,
    sceneCount: Math.max(2, Math.min(6, Math.round(sb.shots.length / 3))),
    shotCount: sb.shots.length,
    strategy: '写实',
  }
  const design = (await runStage('visualDesign', ctx, options, runId, '阶段五 视听设计说明')).best.data
  ctx.visualDesign = [
    `整体影调：${str(design.overallTone)}`,
    `色彩基调：${str(design.colorPalette)}`,
    `节奏策略：${str(design.pacingStrategy)}`,
    `声音设计：${str(design.soundDesign)}`,
    str(design.cameraPrinciples) ? `机位原则：${str(design.cameraPrinciples)}` : '',
  ].filter(Boolean).join('\n')

  // 按场分批：每场一次请求，每场只携带人物表 + 当前场大纲与前情摘要
  const sceneCount = ctx.sceneCount
  const rows: Array<Record<string, unknown>> = []
  for (let s = 0; s < sceneCount; s++) {
    const from = Math.floor((s * sb.shots.length) / sceneCount)
    const to = Math.floor(((s + 1) * sb.shots.length) / sceneCount)
    const shotsInScene = Math.max(1, to - from)
    const prev = s > 0 ? `前情摘要：${str(rows[rows.length - 1]?.visualContent || sb.shots[from - 1]?.brief)}` : ''
    const sceneCtx: StageContext = {
      ...ctx,
      shotsInScene,
      outlineSummary: `第 ${s + 1} 场（对应全片第 ${from + 1}–${to} 镜）；${prev}`,
    }
    onStage?.(`阶段六 逐场拆分镜表：第 ${s + 1}/${sceneCount} 场`)
    const result = (await runStage('storyboard', sceneCtx, options, runId, '阶段六 逐场分镜表')).best.data
    rows.push(...arr(result.shots))
  }

  const promptContext: PromptContext = {
    theme: sb.meta.theme,
    specificContent: sb.meta.specificContent,
    mood: sb.meta.mood,
    selectedSuggestions: sb.meta.selectedSuggestions,
  }
  const shots = sb.shots.map((shot, i) => {
    const row = rows[i]
    if (!row) return shot
    const brief = humanizeBrief(str(row.brief, str(row.visualContent)), sb.meta.hasCharacter) || shot.brief
    const description = sanitizeVisualDescription(str(row.description, str(row.visualContent)), {
      shotSize: shot.shotSize,
      focus: shot.description.slice(0, 6),
      supporting: '',
      hasCharacter: sb.meta.hasCharacter,
    })
    const size = SHOT_SIZE_MAP[str(row.shotSize)] || shot.shotSize
    const move = CAMERA_MOVE_MAP[str(row.cameraMove)] || shot.cameraMove
    const dialogue = sb.meta.hasCharacter ? str(row.dialogue, str(row.sound)) : ''
    const audio = str(row.audio, str(row.sound)) || shot.audio
    const lighting = str(row.lighting) || shot.lighting
    return {
      ...shot,
      brief,
      description,
      dialogue,
      audio,
      lighting,
      shotSize: size,
      cameraMove: move,
      editingTip: str(row.transition, shot.editingTip),
      promptSuggestion: buildPromptSuggestion(brief, size, move, lighting, description),
      prompt: buildPrompt({ brief, shotSize: size, cameraMove: move, description, lighting }, sb.globalVisual, sb.meta.aspectRatio, promptContext),
    }
  })
  return { ...sb, shots }
}
