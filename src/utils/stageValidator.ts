// 阶段产物的 JSON Schema 校验、黑名单检查、候选评分与自评解析。
// 不引入新框架，按 STAGE_SCHEMAS 做可执行的结构化检查。

import {
  BLACKLIST_PLOTS, BLACKLIST_WORDS, REVIEW_ITEMS, REVIEW_PASS_SCORE,
  STAGE_SCHEMAS, type JsonSchema, type StageName,
} from './stageSpec'

export interface ValidationResult {
  ok: boolean
  errors: string[]
}

function checkValue(value: unknown, schema: JsonSchema['properties'][string], path: string, errors: string[]): void {
  if (value === undefined || value === null) {
    errors.push(`${path} 缺失`)
    return
  }
  if (schema.enum && !schema.enum.includes(String(value))) {
    errors.push(`${path} 必须是 ${schema.enum.join('/')} 之一`)
    return
  }
  if (schema.type === 'string') {
    if (typeof value !== 'string') errors.push(`${path} 必须是字符串`)
    else if (schema.minLength && value.trim().length < schema.minLength) {
      errors.push(`${path} 至少需要 ${schema.minLength} 字`)
    }
    return
  }
  if (schema.type === 'number') {
    if (typeof value !== 'number' || !Number.isFinite(value)) errors.push(`${path} 必须是数字`)
    return
  }
  if (schema.type === 'boolean') {
    if (typeof value !== 'boolean') errors.push(`${path} 必须是布尔值`)
    return
  }
  if (schema.type === 'array') {
    if (!Array.isArray(value)) { errors.push(`${path} 必须是数组`); return }
    if (schema.minItems && value.length < schema.minItems) errors.push(`${path} 至少需要 ${schema.minItems} 项`)
    const itemSchema = schema.items
    if (itemSchema) {
      value.forEach((item, idx) => {
        const p = `${path}[${idx}]`
        if (!item || typeof item !== 'object') { errors.push(`${p} 必须是对象`); return }
        const obj = item as Record<string, unknown>
        const required = (itemSchema as { required?: string[] }).required || []
        const props = (itemSchema as { properties?: Record<string, { type: string; enum?: string[] }> }).properties || {}
        required.forEach(k => { if (obj[k] === undefined || obj[k] === '') errors.push(`${p}.${k} 缺失`) })
        Object.entries(props).forEach(([k, spec]) => {
          if (obj[k] === undefined) return
          const want = spec.type
          const got = Array.isArray(obj[k]) ? 'array' : typeof obj[k]
          if (got !== want) errors.push(`${p}.${k} 必须是 ${want}`)
          if (spec.enum && !spec.enum.includes(String(obj[k]))) errors.push(`${p}.${k} 取值不在白名单内`)
        })
      })
    }
    return
  }
  if (schema.type === 'object' && (typeof value !== 'object' || Array.isArray(value))) {
    errors.push(`${path} 必须是对象`)
  }
}

export function findBlacklist(text: string): string[] {
  return [
    ...BLACKLIST_WORDS.filter(w => text.includes(w)).map(w => `禁用词句「${w}」`),
    ...BLACKLIST_PLOTS.filter(p => text.includes(p)).map(p => `禁用情节「${p}」`),
  ]
}

// 按阶段 schema 与黑名单校验原始 JSON 文本
export function validateStageRaw(stage: StageName, raw: string): ValidationResult & { data?: Record<string, unknown> } {
  const cleaned = extractJson(raw)
  if (!cleaned) return { ok: false, errors: ['未找到可解析的 JSON 对象'] }
  let parsed: unknown
  try {
    parsed = JSON.parse(cleaned)
  } catch (e) {
    return { ok: false, errors: [`JSON 语法错误：${e instanceof Error ? e.message : '无法解析'}`] }
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { ok: false, errors: ['根节点必须是 JSON 对象'] }
  }
  const obj = parsed as Record<string, unknown>
  const schema = STAGE_SCHEMAS[stage]
  const errors: string[] = []
  schema.required.forEach(k => { if (obj[k] === undefined || obj[k] === '') errors.push(`缺少必填字段 ${k}`) })
  Object.entries(schema.properties).forEach(([k, spec]) => {
    if (obj[k] !== undefined) checkValue(obj[k], spec, k, errors)
  })
  errors.push(...findBlacklist(JSON.stringify(obj)))
  // 特定阶段的结构性检查：禁水场、分镜八字段齐全、景别不重复、时长不雷同
  if (stage === 'outline' && Array.isArray(obj.scenes)) {
    obj.scenes.forEach((s, i) => {
      const o = (s || {}) as Record<string, unknown>
      if (typeof o.situationChange !== 'string' || o.situationChange.trim().length < 6) {
        errors.push(`第 ${i + 1} 场缺少有效的局面变化（疑似水场）`)
      }
    })
  }
  if (stage === 'storyboard' && Array.isArray(obj.shots)) {
    const requiredShotFields = ['shotNo', 'shotSize', 'angle', 'cameraMove', 'visualContent', 'duration', 'sound', 'transition', 'whyThisCamera', 'brief']
    const sizes = new Set<string>()
    const durations = new Set<number>()
    obj.shots.forEach((s, i) => {
      const o = (s || {}) as Record<string, unknown>
      requiredShotFields.forEach(k => {
        if (o[k] === undefined || o[k] === '') errors.push(`第 ${i + 1} 镜缺少字段 ${k}`)
      })
      sizes.add(String(o.shotSize || ''))
      durations.add(Number(o.duration || 0))
    })
    if (obj.shots.length >= 3 && sizes.size === 1) errors.push('整场镜头景别完全相同，违反景别递进或对比要求')
    if (obj.shots.length >= 3 && durations.size === 1) errors.push('整场镜头时长完全雷同，违反长短交替要求')
  }
  return { ok: errors.length === 0, errors, data: errors.length === 0 ? obj : undefined }
}

export function extractJson(raw: string): string {
  const trimmed = raw.trim()
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i)
  const body = fenced ? fenced[1].trim() : trimmed
  const start = body.indexOf('{')
  const end = body.lastIndexOf('}')
  return start >= 0 && end > start ? body.slice(start, end + 1) : ''
}

export interface ReviewResult {
  scores: number[]
  total: number
  issues: string[]
}

export function parseSelfReview(raw: string): ReviewResult | null {
  const block = extractJson(raw)
  if (!block) return null
  try {
    const obj = JSON.parse(block) as { scores?: unknown; total?: unknown; issues?: unknown }
    if (!Array.isArray(obj.scores) || obj.scores.length !== REVIEW_ITEMS.length) return null
    const scores = obj.scores.map(Number)
    if (scores.some(n => !Number.isFinite(n) || n < 1 || n > 5)) return null
    const total = scores.reduce((a, b) => a + b, 0)
    const issues = Array.isArray(obj.issues)
      ? obj.issues.filter((s): s is string => typeof s === 'string' && s.trim().length > 0).map(s => s.trim())
      : []
    return { scores, total, issues }
  } catch {
    return null
  }
}

export function needsRewrite(review: ReviewResult | null): boolean {
  return !review || review.total < REVIEW_PASS_SCORE
}

// 多候选评分：结构完整度、具体性、多样性、黑名单扣分、自评分加权
export function scoreCandidate(stage: StageName, data: Record<string, unknown>, review?: ReviewResult | null): number {
  const text = JSON.stringify(data)
  const lengthScore = Math.min(20, Math.round(text.length / 40))
  const reviewScore = review ? review.total * 3 : 0
  const geo = findBlacklist(text).length
  const diversity = stage === 'outline' && Array.isArray(data.scenes)
    ? new Set(data.scenes.map(s => String((s as Record<string, unknown>)?.location || ''))).size * 4 : 0
  const shotDiversity = stage === 'storyboard' && Array.isArray(data.shots)
    ? new Set(data.shots.map(s => String((s as Record<string, unknown>)?.shotSize || ''))).size * 5 : 0
  return Math.max(0, lengthScore + reviewScore + diversity + shotDiversity - geo * 12)
}
