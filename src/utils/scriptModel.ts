import type { GenerateParams, ScriptModelConfig } from '../types'
import type { Arc, ThemeAnalysis } from './cinematography'
import type { VideoCategoryProfile } from './videoCategories'
import { SCRIPT_RULES_TEXT, analyzeElementRoles, listAssumptions } from './scriptRules'
import { isElementRelevant, splitKeywords } from './suggestions'

export type { ScriptModelConfig } from '../types'

const STORAGE_KEY = 'storyboard_script_model_config_v1'

export const DEFAULT_SCRIPT_MODEL: ScriptModelConfig = {
  enabled: true,
  baseUrl: 'https://api.openai.com/v1',
  apiKey: '',
  model: 'gpt-4o-mini',
  temperature: 0.7,
  timeoutMs: 300000,
}

export function loadScriptModelConfig(): ScriptModelConfig {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return { ...DEFAULT_SCRIPT_MODEL }
    const parsed = JSON.parse(raw) as Partial<ScriptModelConfig>
    return {
      enabled: Boolean(parsed.enabled),
      baseUrl: typeof parsed.baseUrl === 'string' && parsed.baseUrl.trim() ? parsed.baseUrl.trim() : DEFAULT_SCRIPT_MODEL.baseUrl,
      apiKey: typeof parsed.apiKey === 'string' ? parsed.apiKey.trim() : '',
      model: typeof parsed.model === 'string' && parsed.model.trim() ? parsed.model.trim() : DEFAULT_SCRIPT_MODEL.model,
      temperature: typeof parsed.temperature === 'number' && parsed.temperature >= 0 && parsed.temperature <= 2
        ? parsed.temperature : DEFAULT_SCRIPT_MODEL.temperature,
      // 旧默认 60 秒自动升级到 300 秒；用户自定义的其他值保持不变
      timeoutMs: typeof parsed.timeoutMs === 'number' && parsed.timeoutMs >= 5000 && parsed.timeoutMs <= 300000
        ? (parsed.timeoutMs === 60000 ? 300000 : parsed.timeoutMs)
        : DEFAULT_SCRIPT_MODEL.timeoutMs,
    }
  } catch {
    return { ...DEFAULT_SCRIPT_MODEL }
  }
}

export function saveScriptModelConfig(config: ScriptModelConfig): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(config))
  } catch {
    // 存储不可用时忽略
  }
}

export interface ModelScriptBeat {
  focus?: string
  supporting?: string
  action?: string
  effect?: string
  cause?: string
}

export interface ModelScript {
  logline?: string
  acts?: Array<{ summary?: string }>
  beats?: ModelScriptBeat[]
}

function extractJsonBlock(raw: string): string {
  const trimmed = raw.trim()
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i)
  const body = fenced ? fenced[1].trim() : trimmed
  const start = body.indexOf('{')
  const end = body.lastIndexOf('}')
  if (start < 0 || end <= start) return ''
  return body.slice(start, end + 1)
}

export function parseModelScript(raw: string): ModelScript | null {
  const block = extractJsonBlock(raw)
  if (!block) return null
  try {
    const json = JSON.parse(block) as unknown
    if (!json || typeof json !== 'object') return null
    const obj = json as Record<string, unknown>
    return {
      logline: typeof obj.logline === 'string' ? obj.logline.trim() : undefined,
      acts: Array.isArray(obj.acts) ? obj.acts.map(a => ({
        summary: typeof (a as Record<string, unknown>)?.summary === 'string'
          ? String((a as Record<string, unknown>).summary).trim() : undefined,
      })) : undefined,
      beats: Array.isArray(obj.beats) ? obj.beats.map(b => {
        const item = (b && typeof b === 'object' ? b : {}) as Record<string, unknown>
        return {
          focus: typeof item.focus === 'string' ? item.focus.trim() : undefined,
          supporting: typeof item.supporting === 'string' ? item.supporting.trim() : undefined,
          action: typeof item.action === 'string' ? item.action.trim() : undefined,
          effect: typeof item.effect === 'string' ? item.effect.trim() : undefined,
          cause: typeof item.cause === 'string' ? item.cause.trim() : undefined,
        }
      }) : undefined,
    }
  } catch {
    return null
  }
}

const ARC_NAME: Record<Arc, string> = {
  opening: '建置（开篇：点明主题与场景，确立核心对象与行动起点）',
  development: '推进（发展：围绕主题层层加码，出现具体线索与阻碍，因果递进）',
  climax: '高潮（转折：核心冲突在核心对象处正面交汇，发生关键动作）',
  ending: '收束（结局：动作落定，留下具体可见的结果与痕迹，回扣主题）',
}

// 文学与美学专业准则：以具体物象承载情绪，用光影、材质、留白与节奏塑造画面质感
const LITERARY_CRAFT = `文学与影像美学准则：
1. 以物载情：不写「悲伤、温暖、压抑」等抽象标签，改以物件的距离、姿态、材质磨损、光斑位置与停顿长度来暗示，让观众自己读出意味。
2. 感官层次：每镜可安排一处可入画的感官细节（纸页翘起的弧度、木纹在侧光里的起伏、玻璃上浅浅的水痕、金属边沿一线冷光），但须与剧情推进有关，不为华丽而堆砌。
3. 留白与对照：开篇留出空间与余地，发展靠细节位移累积张力，高潮以一处小而确定的动作收束，结尾用呼应或留白回扣主题；前后镜在疏密、明暗、远近上形成节奏对照。
4. 克制与可信：人物动机来自处境而非巧合，不突然得知不该知道的信息；无人物时不出现人物痕迹，以空间、光线、声音与时间推动变化。
5. 文字质感：句式长短随镜头时长与弧线变化，短镜一句到底，长镜可有主次两层；避免排比口号、强行煽情、玄虚比喻与结尾说教。`

const SYSTEM_PROMPT = `你是一名专业分镜剧本作家。你的任务是先写出一份严谨、具体、可拍摄且具备文学质感的中文分镜剧本，供下游拆解为逐镜画面描述。
${LITERARY_CRAFT}
必须严格遵守以下程序剧本生成规则：
${SCRIPT_RULES_TEXT}
硬性要求：
1. 主题是全片唯一核心，每一幕、每一镜都必须围绕主题展开，不得偏题、不得引入与主题无关的事物或支线。
2. 按「初始状态 → 触发事件 → 变化 → 结果 → 新的变化 → 结尾」推进，上一镜的物件/状态变化要在下一镜得到承接，不得无故切换场景、时间或情绪。
3. 只写具体、可入画的内容：人物具体的姿态与动作、物件的位置与状态变化、材质与纹理等可见细节。用细节表现情绪，禁止空泛抒情、抽象评价、口号、强行煽情与结尾说教。
4. 每条 action 与 effect 都只描述镜框内可见的具象内容，严禁出现「运镜、镜头、机位、光线、逆光、侧光、布光、色调、影调、转场、特效、剪辑、旁白、台词、情绪、氛围、节奏、美感、专业、贴合、象征、隐喻、让观众感到」等词。
5. focus 与 supporting 必须是 2–8 字的具象物件名称，来自给定的物件池或主题/具体内容中明确出现的事物；相邻镜头不得使用相同 focus，同一动作句式不得重复。
6. 固定建筑、路面、台阶、栏杆、路灯杆、招牌等不可被推、挪、倾倒或握住；水面、积水、雪地只可写涟漪、波纹、倒影，不得写压痕、接缝或刻痕。
7. 每镜字数必须与给定单镜时长匹配：3 秒及以内的短镜只写 1 个简短动作（action 14–40 字、effect 10–28 字）；4–7 秒写动作与可见结果；8 秒以上可补一处细节。内容过多时删减次要部分，不加快叙述硬塞。
8. 若输入信息不足，采用已列出假设补全，不把假设写成既定事实；无法自然融入的元素说明原因，不强行加入。
9. 严格只输出一个 JSON 对象，不要输出任何解释、注释或 markdown 之外的文字。JSON 结构：
{"logline":"一句话主线","acts":[{"summary":"幕梗概"},{"summary":"幕梗概"},{"summary":"幕梗概"},{"summary":"幕梗概"}],"beats":[{"focus":"物件","supporting":"物件","action":"具体动作","effect":"具体画面效果","cause":"与上一镜的因果承接"}]}
其中 acts 固定 4 项，beats 数量必须与要求的镜头数完全一致，顺序与给定幕别一一对应。`

export function buildModelPrompt(
  params: GenerateParams,
  analysis: ThemeAnalysis,
  category: VideoCategoryProfile,
  count: number,
  arcs: Arc[],
  selected: string[],
  research?: { context: string; nouns: string[] },
  durations?: number[]
): string {
  const hasCharacter = params.hasCharacter ?? true
  const { objects: objectKeywords, narratives: narrativeKeywords } = splitKeywords(selected)
  const lines = [
    `主题（全片唯一核心）：${analysis.subject}`,
    `核心对象：${analysis.coreObject}`,
    `核心行为：${analysis.coreAction}`,
    `叙事空间：${analysis.setting}；场景细节：${analysis.detail}`,
    `视频分类：${category.label}（${category.structureHint}）`,
    `画面主体：${hasCharacter ? `有人物，人物形象为「${analysis.subjectLook}」，人物与道具须跨镜统一` : '无人物，全程只出现具体景物与物件，不得出现任何人物、人脸、手部或人形痕迹'}`,
    `可用具象物件池：${Array.from(new Set([
      analysis.coreObject, ...analysis.specificItems, ...objectKeywords, ...(params.extraItems || []),
      ...[...(research?.nouns || []), ...analysis.props]
        .filter(item => isElementRelevant(item, analysis, hasCharacter)),
    ])).slice(0, 30).join('、')}`,
    params.specificContent ? `具体内容要求（优先级仅次于主题，必须逐镜落实）：${params.specificContent}` : '',
    narrativeKeywords.length
      ? `叙事关键词（动作/情绪/氛围/关系，不得当作物件名或人物对白口号）：${narrativeKeywords.join('、')}；正确体现方式：动作类化为具体可见行为，情绪/氛围类化为间距、留白、停驻与材质细节而非直接写标签，场景类化为可见空间位置，关系类化为前后镜的距离与呼应变化`
      : '',
    selected.length
      ? `关键词及其叙事作用（无法自然融入者不得强行加入）：${analyzeElementRoles(selected, analysis, params, count)
        .map(r => r.included ? `${r.element}（${r.role} · ${r.position}）` : `${r.element}（不加入：${r.reason}）`).join('；')}`
      : '',
    listAssumptions(params, analysis, category.label).length
      ? `合理假设（不得写成既定事实）：${listAssumptions(params, analysis, category.label).join('；')}` : '',
    research?.context ? `联网检索参考资料（仅作真实性参考，不得偏离主题）：${research.context}` : '',
    `文学与美学要求：${LITERARY_CRAFT}`,
    '',
    `四幕结构：${(['opening', 'development', 'climax', 'ending'] as Arc[]).map((a, i) => `${i + 1}. ${ARC_NAME[a]}`).join('；')}`,
    `共 ${count} 镜，逐镜幕别：${arcs.join(' → ')}`,
    durations && durations.length === count
      ? `逐镜单镜时长（秒）：${durations.join('、')}；总时长 ${durations.reduce((a, b) => a + b, 0)} 秒，短镜动作必须更简洁，长镜才补充细节`
      : '',
    '',
    '请输出严格 JSON：acts 为 4 项；beats 恰好 ' + count + ' 项，每项含 focus、supporting、action、effect、cause；action 与 effect 只写具象可见内容，前后因果连贯并紧扣主题；相邻镜不得重复 focus 或动作句式；固定建筑与路面不可被推挪或倾倒，水面不可出现压痕与接缝。',
  ]
  return lines.filter(Boolean).join('\n')
}

export async function requestScriptFromModel(
  config: ScriptModelConfig,
  userPrompt: string,
  signal?: AbortSignal
): Promise<string> {
  const base = config.baseUrl.replace(/\/+$/, '')
  const endpoint = /\/chat\/completions$/.test(base) ? base : `${base}/chat/completions`
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), config.timeoutMs)
  const onAbort = () => controller.abort()
  signal?.addEventListener('abort', onAbort)
  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(config.apiKey ? { Authorization: `Bearer ${config.apiKey}` } : {}),
      },
      body: JSON.stringify({
        model: config.model,
        temperature: config.temperature,
        messages: [
          { role: 'system', content: SYSTEM_PROMPT },
          { role: 'user', content: userPrompt },
        ],
      }),
      signal: controller.signal,
    })
    if (!res.ok) throw new Error(`剧本模型返回 ${res.status}`)
    const json = await res.json() as {
      choices?: Array<{ message?: { content?: string } }>
    }
    const content = json?.choices?.[0]?.message?.content
    if (!content || typeof content !== 'string') throw new Error('剧本模型未返回内容')
    return content
  } finally {
    clearTimeout(timer)
    signal?.removeEventListener('abort', onAbort)
  }
}
