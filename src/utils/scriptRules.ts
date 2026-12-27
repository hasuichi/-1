import type { GenerateParams } from '../types'
import { PERSON_TRACE_PATTERN, type ThemeAnalysis } from './cinematography'
import { isConcreteNoun, isFixedObject, isLiquidOrSoftSurface } from './wordClass'
import { isNearDuplicate } from './suggestions'
import { visualSimilarity } from './visualSanity'
import type { ScriptPlan } from './scriptPlanner'

export const MAX_FIX_ROUNDS = 2
export const MAX_ISSUES_PER_ROUND = 3
export const MAX_CLARIFY_QUESTIONS = 3
export const MIN_THROUGHLINE_SENTENCES = 5
export const MAX_THROUGHLINE_SENTENCES = 8

export type ElementRoleKind = '推动变化' | '形成对比' | '表达情绪' | '提供线索' | '建立呼应' | '连接场景'

export interface ElementRole {
  element: string
  relation: string
  presentation: string
  role: ElementRoleKind
  position: string
  included: boolean
  reason?: string
}

export interface CausalStep {
  stage: string
  stateBefore: string
  change: string
  cause: string
  result: string
  nextImpact: string
}

export interface ScriptAuditIssue {
  location: string
  category: '主题表达' | '元素作用' | '事件因果' | '情绪变化' | '类型与时长' | '人物设置' | '前后矛盾' | '结尾呼应' | '多余内容'
  detail: string
  fixable: boolean
}

export interface ElementCoverage {
  shot: number
  element: string
  supporting: string
  repeat: boolean
  reason: string
}

export interface ScriptRuleAudit {
  inputSummary: string
  assumptions: string[]
  themeSentence: string
  coreQuestion: string
  themeBoundary: string
  elements: ElementRole[]
  elementPool: string[]
  elementCoverage: ElementCoverage[]
  throughline: string[]
  causality: CausalStep[]
  issues: ScriptAuditIssue[]
  rounds: number
  stoppedReason?: string
  conflicts: string[]
}

// 完整规则原文：供外接模型 SYSTEM_PROMPT 与程序自检共同遵循
export const SCRIPT_RULES_TEXT = `生成规则：
1. 主题优先。剧情、动作、声音、旁白、对白和结尾都必须服务于主题，不能只在结尾提到主题。
2. 元素必须参与叙事。每个已选元素至少承担一种作用，如推动变化、形成对比、表达情绪、提供线索、建立呼应或连接场景。无法自然融入时，说明原因，不强行加入。
3. 保持因果关系。按照「初始状态 → 触发事件 → 变化 → 结果 → 新的变化 → 结尾」推进。后一段应由前一段的结果引出，不能无故切换场景、时间或情绪。
4. 情绪逐步发展。根据情绪描述安排节奏、画面、声音和转场，并用具体细节表现，不直接告诉观众应该产生什么感受。
5. 严格控制时长。根据所选时长安排段落、动作和台词。内容过多时删减次要部分，不通过加快叙述硬塞。
6. 遵循剧本类型。按照所选类型确定结构、语言和节奏，不混入其他类型的典型情节。类型与主题或情绪冲突时，指出并提出调整建议。
7. 遵守人物设置：无人物时不出现人物、对白或人物反应，以空间、物品、自然、光线、声音、时间和动作构成叙事；有人物时人物数量尽量少，写清目标、处境、行动理由和情绪变化，人物不能突然知道不该知道的信息，也不能为了剧情强行行动。
8. 有深度但不说教。通过具体细节、矛盾、对照和变化表达主题，避免空泛口号、强行煽情及结尾直接解释道理。
9. 只作必要补充。信息不足时，最多提出 3 个关键问题；若要求直接生成，可用合理假设补全，并明确列出，不能把假设写成既定事实。
10. 不擅自增加关键设定。新人物、道具、能力或场景必须有必要，并说明其作用。
生成顺序：整理输入 → 解析主题 → 分析元素 → 建立主线（5—8 句，无人物时用「关键变化」代替「人物选择」）→ 梳理因果（当前状态、发生变化、变化原因、产生结果、对下一段的影响）→ 撰写剧本 → 检查剧本 → 修改（最多 2 轮，每轮只处理最重要的 3 个问题；无明显改进或失败超过 2 次即停止并说明原因，不自行持续优化审美或换结局）。
检查范围：主题表达、元素作用、事件因果、情绪变化、类型与时长、人物设置、前后矛盾、结尾呼应及多余内容。`

// 直接写明「观众应感到…」这类情绪说教词，须由具体画面与声音细节替代
export const EMOTION_PREACHING =
  /让观众感到|令观众|使观众|感受到|显得|充满(?:张力|感动|温暖|悲伤|压抑)|情绪与音效|煽情|催泪|震撼人心|发人深省|寓意着|告诉我们|说明道理|点明主旨/
export const TELLING_EMOTION =
  /情绪与音效同步推至高点|声场渐柔收束|情绪基调|情感递进|打动人心/

export function buildInputSummary(
  params: GenerateParams,
  analysis: ThemeAnalysis,
  categoryLabel: string,
  selected: string[]
): string {
  return [
    `1. 主题：${params.theme}（核心对象：${analysis.coreObject}；核心行为：${analysis.coreAction}）`,
    `2. 关键词：${selected.length ? selected.join('、') : '无'}`,
    `3. 时长：${params.duration} 秒`,
    `4. 人物设置：${params.hasCharacter === false ? '无人物' : '有人物（数量尽量少）'}`,
    `5. 剧本类型：${categoryLabel}`,
    `6. 情绪变化：${params.mood || '未指定，按主题自然推进'}`,
    `7. 具体内容：${params.specificContent || '未指定'}`,
  ].join('\n')
}

// 信息不足时列出明确假设（最多 3 条），绝不把假设写成既定事实
export function listAssumptions(params: GenerateParams, analysis: ThemeAnalysis, categoryLabel?: string): string[] {
  const out: string[] = []
  if (!params.specificContent?.trim()) {
    out.push(`假设：未指定具体内容，按主题「${analysis.coreObject}」与「${analysis.coreAction}」组织可见事件`)
  }
  if (!params.mood?.trim()) {
    out.push(`假设：未指定情绪描述，按${analysis.timeOfDay}·${analysis.weather}的环境基调自然推进`)
  }
  if (params.hasCharacter !== false && !params.specificContent?.trim()) {
    out.push(`假设：人物仅有 1 名，目标与行动围绕核心对象展开，按「${categoryLabel || '所选类型'}」节奏推进，不新增无关设定`)
  }
  return out.slice(0, MAX_CLARIFY_QUESTIONS)
}

export function parseThemeRules(analysis: ThemeAnalysis, params: GenerateParams): {
  themeSentence: string
  coreQuestion: string
  themeBoundary: string
} {
  const themeSentence = `「${params.theme}」讲述${analysis.coreObject}在${analysis.setting}中${analysis.coreAction}的具体过程。`
  const coreQuestion = `${analysis.coreObject}如何经由${analysis.coreAction}在${analysis.setting}中完成可见的变化，并留下与主题一致的结果？`
  const themeBoundary = `仅围绕${analysis.coreObject}、${analysis.coreAction}与${analysis.setting}展开；不引入与主题无关的人物、支线、能力或场景` +
    (params.specificContent ? `；具体内容要求为：${params.specificContent}` : '')
  return { themeSentence, coreQuestion, themeBoundary }
}

function roleForElement(item: string, analysis: ThemeAnalysis): ElementRoleKind {
  if (isLiquidOrSoftSurface(item) || /灯|光|雾|影|雪|雨|风/.test(item)) return '表达情绪'
  if (isFixedObject(item)) return '连接场景'
  if (item === analysis.coreObject) return '推动变化'
  if (analysis.specificItems.includes(item)) return '提供线索'
  return visualSimilarity(item, analysis.coreObject) >= 0.35 ? '形成对比' : '建立呼应'
}

// 逐条分析已选元素与主题的关系、具体表现、叙事作用及使用位置；无法自然融入时说明原因并不强行加入
export function analyzeElementRoles(
  selected: string[],
  analysis: ThemeAnalysis,
  params: GenerateParams,
  beatCount: number
): ElementRole[] {
  const hasCharacter = params.hasCharacter !== false
  const accepted: string[] = []
  return selected.map((item, i) => {
    const base: ElementRole = {
      element: item,
      relation: `与核心对象「${analysis.coreObject}」及核心行为「${analysis.coreAction}」同处${analysis.setting}`,
      presentation: `${item}的具体位置、边缘或与相邻物件的接触状态`,
      role: roleForElement(item, analysis),
      position: `第 ${Math.min(beatCount, Math.max(1, Math.floor(((i + 0.5) * beatCount) / Math.max(1, selected.length))))} 镜前后`,
      included: true,
    }
    if (!isConcreteNoun(item)) {
      return { ...base, included: false, reason: '属动作/情绪/氛围类叙事关键词，用于推动剧情与画面基调，不强行当作物件加入' }
    }
    if (!hasCharacter && PERSON_TRACE_PATTERN.test(item)) {
      return { ...base, included: false, reason: '当前为无人物设置，该元素含人物痕迹，与人物约束冲突，故不加入' }
    }
    if (isNearDuplicate(item, [analysis.coreObject, ...accepted])) {
      return { ...base, included: false, reason: '与已纳入的核心物件字面高度重叠，重复出现无叙事增益，故不加入' }
    }
    accepted.push(item)
    return base
  })
}

// 逐镜元素分布说明：记录每镜焦点与跨镜复用的叙事理由，不要求每镜塞入固定数量关键词
export function buildElementCoverage(
  plan: ScriptPlan,
  analysis: ThemeAnalysis
): { pool: string[]; coverage: ElementCoverage[] } {
  const pool = Array.from(new Set([
    analysis.coreObject,
    ...plan.beats.flatMap(b => [b.focus, b.supporting]),
  ])).filter(s => isConcreteNoun(s))
  const coverage: ElementCoverage[] = plan.beats.map((b, i) => {
    const prior = plan.beats.slice(0, i)
    const repeat = prior.some(prev => prev.focus === b.focus)
    const reason = !repeat ? '首次引入，承担本镜主要动作'
      : b.focus === analysis.coreObject ? '核心对象贯穿全片，随阶段呈现新状态'
        : i >= plan.beats.length - 2 ? '结尾回扣前文元素，形成呼应'
          : '同一元素在因果推进中再次出现，状态已变化'
    return { shot: i + 1, element: b.focus, supporting: b.supporting, repeat, reason }
  })
  return { pool, coverage }
}

// 建立 5—8 句主线：开篇状态、触发事件、发展、高潮或关键转折、结果、结尾如何回应主题
export function composeThroughline(plan: ScriptPlan, analysis: ThemeAnalysis, params: GenerateParams): string[] {
  const beats = plan.beats
  const n = beats.length
  const at = (ratio: number) => beats[Math.min(n - 1, Math.max(0, Math.floor(n * ratio)))]
  const opening = at(0)
  const trigger = at(0.2)
  const develop = at(0.45)
  const turn = at(0.7)
  const result = at(0.85)
  const ending = at(0.98)
  const actor = params.hasCharacter === false ? '关键变化' : '人物选择'
  const lines = [
    `开篇状态：${analysis.setting}中${analysis.coreObject}保持原位，${opening.focus}位于其近旁，${actor}尚未发生。`,
    `触发事件：${trigger.focus}的位置出现可辨变化，由此打破初始状态，引出围绕${analysis.coreAction}的推进。`,
    `发展：${develop.focus}与${develop.supporting}依次改变相对位置，${analysis.coreObject}始终作为画面中心参照。`,
    `高潮或关键转折：${turn.focus}与${analysis.coreObject}正面交汇，${turn.consequence}`,
    `结果：${result.focus}与${analysis.coreObject}的接触留下可见痕迹，${result.consequence}`,
    `结尾如何回应主题：${ending.focus}与${analysis.coreObject}归于平稳，${analysis.coreAction}的结果留在${analysis.setting}中，回扣「${params.theme}」。`,
  ]
  return lines.slice(0, MAX_THROUGHLINE_SENTENCES)
}

// 逐段梳理因果：当前状态、发生变化、变化原因、产生结果、对下一段的影响
export function buildCausality(plan: ScriptPlan, analysis: ThemeAnalysis): CausalStep[] {
  return plan.beats.map((beat, i) => {
    const next = plan.beats[i + 1]
    return {
      stage: `${beat.stage} · 第 ${i + 1} 镜`,
      stateBefore: i === 0 ? `${analysis.setting}中${analysis.coreObject}与${beat.focus}处于初始位置` : `承接上镜${plan.beats[i - 1].focus}的结果`,
      change: beat.action,
      cause: beat.cause,
      result: beat.consequence,
      nextImpact: next ? `由此引出以${next.focus}为主体的下一段` : '作为结尾回应主题，不再开启新事件',
    }
  })
}

// 类型与主题/情绪冲突检测：指出冲突并给出调整建议，不擅自混入其他类型情节
export function detectCategoryConflicts(
  params: GenerateParams,
  analysis: ThemeAnalysis,
  categoryLabel: string
): string[] {
  const conflicts: string[] = []
  const mood = params.mood || ''
  if (categoryLabel === '广告' && /悲伤|沉重|压抑|悬疑|惊悚/.test(mood)) {
    conflicts.push(`类型「广告」与情绪「${mood}」倾向冲突，建议改用「剧情短片」或调整情绪为明亮、克制。`)
  }
  if (categoryLabel === '短视频' && params.duration >= 120 && /安静|克制|缓慢/.test(mood)) {
    conflicts.push(`「短视频」类型与 ${params.duration} 秒的缓慢节奏不匹配，建议缩短时长或改用「剧情短片」。`,)
  }
  if (categoryLabel === '教程科普' && /虚构|古风|武侠|赛博/.test(params.theme)) {
    conflicts.push(`「教程科普」与主题「${params.theme}」的叙事气质冲突，建议改用「宣传片」或「纪录片」。`,)
  }
  if (categoryLabel === '纪录片' && /赛博|全息|悬浮/.test(`${params.theme}${analysis.detail}`)) {
    conflicts.push('「纪录片」与虚构科幻设定冲突，建议改用「预告片」或「剧情短片」。')
  }
  return conflicts
}

// 检查剧本，返回按重要性排序的问题清单（每轮最多处理 3 个）
export function auditScriptPlan(
  plan: ScriptPlan,
  analysis: ThemeAnalysis,
  params: GenerateParams,
  categoryLabel: string,
  acceptedElements: ElementRole[]
): ScriptAuditIssue[] {
  const issues: ScriptAuditIssue[] = []
  const beats = plan.beats
  const hasCharacter = params.hasCharacter !== false
  const allText = beats.map(b => `${b.action}${b.effect}${b.themeBeat}`).join('；')

  // 主题表达
  beats.forEach((b, i) => {
    if (!`${b.action}${b.effect}${b.themeBeat}`.includes(analysis.coreObject)) {
      issues.push({ location: `第 ${i + 1} 镜`, category: '主题表达', detail: `未落实核心对象「${analysis.coreObject}」`, fixable: true })
    }
  })
  // 元素作用
  acceptedElements.filter(e => e.included).forEach(e => {
    if (!allText.includes(e.element)) {
      issues.push({ location: e.position, category: '元素作用', detail: `已选元素「${e.element}」未实际参与叙事`, fixable: true })
    }
  })
  // 事件因果
  beats.forEach((b, i) => {
    if (i > 0 && !b.cause.includes(beats[i - 1].focus)) {
      issues.push({ location: `第 ${i + 1} 镜`, category: '事件因果', detail: '未承接上一镜结果，因果断裂', fixable: true })
    }
  })
  // 情绪变化：只写可见细节，不说教
  if (EMOTION_PREACHING.test(allText) || TELLING_EMOTION.test(allText)) {
    issues.push({ location: '全片', category: '情绪变化', detail: '出现直接告知感受或说教措辞，须改为具体细节', fixable: true })
  }
  // 类型与时长
  const shortCount = beats.filter(b => b.duration <= 3).length
  const longAction = beats.some(b => b.duration <= 3 && b.action.length > 46)
  if (longAction) {
    issues.push({ location: `短镜（共 ${shortCount} 镜）`, category: '类型与时长', detail: '短镜动作过长，须删减次要部分而非加快叙述', fixable: true })
  }
  detectCategoryConflicts(params, analysis, categoryLabel).forEach(detail => {
    issues.push({ location: `${categoryLabel} · ${params.duration}s`, category: '类型与时长', detail, fixable: false })
  })
  // 人物设置
  if (!hasCharacter && PERSON_TRACE_PATTERN.test(allText)) {
    issues.push({ location: '全片', category: '人物设置', detail: '无人物模式出现人物或身体痕迹', fixable: true })
  }
  // 前后矛盾与多余内容
  beats.forEach((b, i) => {
    if (i > 0 && visualSimilarity(b.action, beats[i - 1].action) >= 0.72) {
      issues.push({ location: `第 ${i + 1} 镜`, category: '多余内容', detail: '与上一镜动作高度重复，无新增信息', fixable: true })
    }
  })
  // 结尾呼应
  const last = beats[beats.length - 1]
  if (last && !`${last.action}${last.effect}${last.themeBeat}`.includes(analysis.coreObject)) {
    issues.push({ location: '结尾', category: '结尾呼应', detail: '结尾未回扣核心对象与主题', fixable: true })
  }
  return issues.slice(0, MAX_ISSUES_PER_ROUND)
}
