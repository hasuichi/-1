import type { GenerateParams, ScriptModelConfig, Storyboard } from '../types'
import type { Arc, ThemeAnalysis } from './cinematography'
import type { VideoCategoryProfile } from './videoCategories'
import { buildPromptSuggestion } from './shotBrief'
import { buildPrompt, type PromptContext } from './prompt'
import { sanitizeVisualDescription } from './visualSanity'
import { SCRIPT_RULES_TEXT, analyzeElementRoles, listAssumptions } from './scriptRules'
import {
  CINEMATIC_KNOWLEDGE, LITERARY_CRAFT, NARRATIVE_CRAFT, SCREENWRITER_PERSONA,
  SCRIPT_SELF_CHECK, buildCraftPrompt,
} from './scriptCraft'
import { isElementRelevant, splitKeywords } from './suggestions'

export type { ScriptModelConfig } from '../types'

const STORAGE_KEY = 'storyboard_script_model_config_v1'

export const DEFAULT_SCRIPT_MODEL: ScriptModelConfig = {
  enabled: true,
  useForScript: true,
  useForStoryboard: false,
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
      enabled: typeof parsed.enabled === 'boolean' ? parsed.enabled : true,
      // 旧配置默认沿用「外接模型写剧本」，分镜写作默认关闭由用户按需开启
      useForScript: typeof parsed.useForScript === 'boolean' ? parsed.useForScript : true,
      useForStoryboard: Boolean(parsed.useForStoryboard),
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

const SYSTEM_PROMPT = `${SCREENWRITER_PERSONA}

${NARRATIVE_CRAFT}

${LITERARY_CRAFT}

${CINEMATIC_KNOWLEDGE}

必须严格遵守以下程序剧本生成规则：
${SCRIPT_RULES_TEXT}

${SCRIPT_SELF_CHECK}
硬性要求：
1. 主题是全片唯一核心，每一幕、每一镜都必须围绕主题展开，不得偏题、不得引入与主题无关的事物或支线。
2. 按「初始状态 → 触发事件 → 变化 → 结果 → 新的变化 → 结尾」推进，上一镜的物件/状态变化要在下一镜得到承接，不得无故切换场景、时间或情绪。
3. 只写具体、可入画的内容：人物具体的姿态与动作、物件的位置与状态变化、材质与纹理等可见细节。用细节表现情绪，禁止空泛抒情、抽象评价、口号、强行煽情与结尾说教。
4. 每条 action 与 effect 都只描述镜框内可见的具象内容，严禁出现「运镜、镜头、机位、光线、逆光、侧光、布光、色调、影调、转场、特效、剪辑、旁白、台词、情绪、氛围、节奏、美感、专业、贴合、象征、隐喻、让观众感到」等词。
5. focus 与 supporting 必须是 2–8 字的具象物件名称，来自给定的物件池或主题/具体内容中明确出现的事物；相邻镜头不得使用相同 focus，同一动作句式不得重复。
6. 固定建筑、路面、台阶、栏杆、路灯杆、招牌等不可被推、挪、倾倒或握住；水面、积水、雪地只可写涟漪、波纹、倒影，不得写压痕、接缝或刻痕。
7. 每镜字数必须与给定单镜时长匹配：3 秒及以内的短镜只写 1 个简短动作（action 14–40 字、effect 10–28 字）；4–7 秒写动作与可见结果；8 秒以上可补一处细节。内容过多时删减次要部分，不加快叙述硬塞。
8. 若输入信息不足，采用已列出假设补全，不把假设写成既定事实；无法自然融入的元素说明原因，不强行加入。
9. 即使只提供 1 个关键词，也必须围绕主题与具体内容建立完整的「初始状态 → 意外触发 → 逐步升级 → 关键转折 → 结尾呼应」因果链，至少让 3 件不同物件依次承担线索、阻力、转机、见证等不同叙事作用，同一物件与同一动作句式不得反复换皮；剧本要有可感的内在命题，用物件状态的前后对照表达，不靠说教点明。
10. 关键词必须按其词性正确进入剧情：物件作具体动作的承受者或陪衬，动作词化为该镜真实发生的可见行为，情绪/氛围词化为间距、留白、停驻与材质细节，关系词化为前后镜的位置与状态对照；严禁把动作、情绪词当物件名摆放，也严禁空喊情绪标签。
11. 概念短语类关键词（如「XX的来历/种类/形状/味道/样子/做法/文化」）不得当作物件摆放，必须化为可见物证：来历化为旧海报、招牌年份或旧照片；种类化为两种做法的并排对照；形状与样子化为轮廓、层次与厚度的近景细节；味道与做法化为热气、酱汁、切面与配料等感官物证；文化内涵化为环境陈设与人物举止，严禁直接写「很美味」「很有文化」等抽象判断。
12. 地域文化、历史沿革、地标机构、人物作家、经典文学、节目衍生、技艺机理、审美价值与议题提问类关键词，一律以可见物证进入剧情，不得当作物件搬动或当口号喊出：城市职能与历史化为旧地图、路牌与远景轮廓；人物与作品化为书脊字样、节目单、旧海报上的印刷文字；方言风土与饮食物产化为手写街巷俗语、碗碟与热气；技艺机理化为摊开的旧图谱、备用配件与将触未触的手势分寸；审美价值化为留白、停顿与材质反光；「为什么要…/什么人适合…/怎么学…/谁…/什么时候…」等议题化为纸面笔记与可查的疑问痕迹，由后镜的事实细节作回答，不直接写问句台词。
13. 行为与生理概念类关键词（如「喝」相关的吃、饮、豪饮、嘴、舌头、牙、食道、消化系统、健康、生命、本能、能量、营养、干、渴、饥渴、含水量、怎么喝、喝什么好、为什么喝、动作、drink）不得把抽象词或器官当可搬动物件：动作词化为杯沿、唇边、水纹、喉间与打水/泡茶/端水/倒水的可见行为；器官与生理需求化为唇边水光、干痕、并排的温水与吃食等可见细节；议题提问化为纸面笔记与疑问痕迹，由后镜事实作答；水、茶、杯子、瓶子、壶、井、河水、海水、鱼、奶茶、热水才作为可入画物件。
14. 复合句主题（如「自然的生机勃勃和中华民族集体的骄傲与自豪」）须拆出各个语义重心分别落实，并寻找重心之间的交汇意象，不得整片只围绕其中一个词展开；自然与家国类概念词（生机、生命的意义、积极、乐观、骄傲、自豪、集体、生生不息、人与自然和谐相处、发现美的眼睛、纪录片、大地女神等）须化为自然笔记、物候细节、旧合影、纪念章与留白，不得当可搬动物件或喊口号；动物、植物、草地、森林、海洋、朝阳、春天等才作为可入画景物。
15. 广告、宣传与推荐类主题：按品牌、材质与成分、原料来源、款式与外观、功能与卖点、体验与触感、工艺与品控、打理便利、优势与创意意象组织镜头；用户自行添加的创意词（如牛奶广告的草原、泉水、喷泉、幼儿）不作相关度限制，须化为可见画面与卖点证据，不生硬堆砌、不空喊「优质/领先」等口号。
16. 严格只输出一个 JSON 对象，不要输出任何解释、注释或 markdown 之外的文字。JSON 结构：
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
      ? `叙事与概念关键词（动作/情绪/氛围/关系/来历·种类·形状·味道·文化/地域文化与历史/人物作家与经典作品/节目衍生/技艺机理/审美价值/身体器官与生理需求/议题提问，不得当作物件名或人物对白口号）：${narrativeKeywords.join('、')}；正确体现方式：动作类化为具体可见行为，情绪/氛围类化为间距、留白、停驻与材质细节，场景类化为可见空间位置，关系类化为前后镜距离与呼应变化，「XX的来历/种类/形状/味道/样子」类化为旧海报、并排陈列、轮廓层次、热气酱汁等可见物证；城市与历史化为旧地图、路牌与远景轮廓；人物作家与作品化为书脊字样、节目单、旧海报上的印刷文字；方言风土与饮食物产化为手写街巷俗语、碗碟与热气；技艺机理化为旧图谱、配件与手势分寸；审美价值化为留白与材质反光；饮用与进食动作化为杯沿、唇边、水纹、喉间与打水/泡茶/端水/倒水；器官与生理需求化为唇边水光、干痕与并排的温水吃食；议题提问化为纸面笔记与疑问痕迹，由后镜事实作答`
      : '',
    selected.length
      ? `关键词及其叙事作用（无法自然融入者不得强行加入）：${analyzeElementRoles(selected, analysis, params, count)
        .map(r => r.included ? `${r.element}（${r.role} · ${r.position}）` : `${r.element}（不加入：${r.reason}）`).join('；')}`
      : '',
    listAssumptions(params, analysis, category.label).length
      ? `合理假设（不得写成既定事实）：${listAssumptions(params, analysis, category.label).join('；')}` : '',
    research?.context ? `联网检索参考资料（仅作真实性参考，不得偏离主题）：${research.context}` : '',
    buildCraftPrompt(params.videoCategory || '电影', hasCharacter, count),
    `文学落笔要求：每个 action 写「一处具体动作 + 一个空间上可信的可见细节」，每个 effect 写这一动作留下的物质或光影痕迹；用留白与潜台词代替情绪词，长短句随镜头时长变化，结尾以细节呼应开篇。`,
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

// 第二阶段：把上一轮剧本交回外接模型逐镜打磨，强制输出修订后的完整 JSON
export function buildModelPolishPrompt(
  current: { logline: string; acts: Array<{ summary?: string }>; beats: Array<{
    focus: string; supporting: string; action: string; effect: string; cause: string
  }> },
  params: GenerateParams,
  analysis: ThemeAnalysis,
  category: VideoCategoryProfile,
  count: number,
  selected: string[],
  durations?: number[]
): string {
  const hasCharacter = params.hasCharacter !== false
  const { narratives } = splitKeywords(selected)
  return [
    '这是你上一轮写出的剧本草稿。现在以三十年资深编剧的身份逐镜打磨，直接输出修订后的完整 JSON，不要只给修改意见，不要输出 JSON 之外的文字。',
    `主题（唯一核心）：${analysis.subject}；核心对象：${analysis.coreObject}；核心行为：${analysis.coreAction}`,
    `叙事空间：${analysis.setting}；具体细节：${analysis.detail}`,
    params.specificContent ? `具体内容要求（优先级仅次于主题，必须逐镜落实）：${params.specificContent}` : '',
    `视频分类：${category.label}；人物设置：${hasCharacter ? `有人物「${analysis.subjectLook}」` : '无人物，不得出现任何人物痕迹'}`,
    selected.length ? `关键词（按词性正确运用，不得当作物件名或口号）：${selected.join('、')}` : '',
    narratives.length ? `其中非物件关键词（动作/情绪/氛围/关系/地域文化/人物作品/节目衍生/技艺机理/审美价值/身体器官与生理需求/议题提问）须化为具体可见行为、间距、留白、纸面物证或前后镜状态对照，不得当作物件搬动或口号喊出：${narratives.join('、')}` : '',
    `共 ${count} 镜${durations?.length === count ? `，逐镜时长：${durations.join('、')} 秒` : ''}；相邻镜不得复用相同 focus 或动作句式。`,
    '',
    '逐镜打磨清单（每镜都要核对并实际改写到位）：',
    '1. 主题锚定：每镜 action 与 effect 都能看到主题或具体内容的物证，无空转、无偏题。',
    '2. 因果硬链：本镜 cause 明确指出上一镜留下的哪一个具体结果引发本镜动作，不得无故切换场景、时间或情绪。',
    '3. 内涵与转折：全片要有可感的内在矛盾与关键转折，以物件状态的前后对照表达命题，不靠说教或结尾点题。',
    '4. 关键词正确运用：物件作动作承受者或陪衬；动作词化为真实可见行为；情绪/氛围词化为间距、留白、停驻与材质细节；关系词化为前后镜距离与呼应变化；地域文化/历史/地标化为旧地图、路牌与远景轮廓；人物作家/经典作品/节目衍生化为书脊字样、节目单与旧海报印刷文字；方言风土/饮食物产化为手写街巷俗语与碗碟热气；技艺机理化为旧图谱、配件与手势分寸；审美价值化为留白与材质反光；饮用与进食动作化为杯沿、唇边、水纹、喉间与打水/泡茶/端水/倒水；器官与生理需求化为唇边水光、干痕与并排的温水吃食；议题提问化为纸面笔记与疑问痕迹，由后镜事实作答，不喊口号。',
    '5. 无意义重复：全镜不得出现换皮重复的动作、句式、位置套话或同一物件反复摆放；至少让 3 件不同物件承担不同叙事作用。',
    '6. 文学性：白描、留白、以物载情，长短句随单镜时长变化；禁止「位置被确认」「清晰可辨」「间距清楚」「边角与接缝」等机械措辞。',
    '7. 物理与时长：固定建筑与路面不可被推挪或倾倒，水面只可写涟漪与倒影；短镜动作简洁，长镜才补一处细节。',
    '8. 严格只输出一个 JSON 对象，结构必须与草稿一致：{"logline":"...","acts":[{"summary":"..."}×4],"beats":[{"focus":"...","supporting":"...","action":"...","effect":"...","cause":"..."}×' + count + ']}',
    '',
    '上一轮剧本草稿：',
    JSON.stringify(current),
  ].filter(Boolean).join('\n')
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

// ---------- 分镜脚本外接 AI 创作：画面简述 / 画面描述 / 台词旁白 / 音效 / 光线 ----------
export interface ModelStoryboardShot {
  brief?: string
  description?: string
  dialogue?: string
  audio?: string
  lighting?: string
}

const STORYBOARD_SYSTEM_PROMPT = `你是三十年资深影视分镜师与对白指导，精通电影、广告、纪录片、宣传片与短视频的镜头语言、视听语法与表演潜台词。

${LITERARY_CRAFT}

${CINEMATIC_KNOWLEDGE}

专业写作准则（逐镜必须遵守）：
1. 画面简述（brief）：用一句通俗、日常、谁都能听懂的话说清「这一镜里有什么、正在发生什么」，不堆修饰、不写技术词、不写心理评价，20–45 字。它是全片最高优先级，画面描述、景别、运镜、光线与提示词都要服从它。
2. 画面描述（description）：只写镜框内可见的具象动作、物件状态与物理可信细节，动作与结果分句写清，长短句随单镜时长变化（3 秒及以内只写一个简短动作，长镜才补一处细节）。用白描与留白，禁止「位置被确认」「清晰可辨」「间距清楚」「边角与接缝」「提供支点」等机械套话，禁止「运镜、机位、镜头、光线、色调、转场、特效、旁白、氛围、情绪、美感、象征、隐喻」等元指令词。固定建筑、路面、台阶、栏杆不可被推挪或倾倒；水面只可写涟漪、波纹、倒影，不得写压痕、接缝或刻痕。
3. 台词与旁白（dialogue）：
   - 有人物时写角色真正会说出口的短句，须符合人物身份、处境与当下关系，带潜台词与停顿，可留没说破的部分；严禁照念画面动作、严禁背主题口号、严禁解释情绪或讲道理；同一人物前后语气连贯，不突然知道不该知道的信息。
   - 无人物时不写对白，旁白只补充画面无法直接表达的时间、因果或物证，写成有呼吸感的观察句，不重复画面、不写「位于一侧」「位置未变」等位置套话。
   - 广告、宣传与推荐类只把卖点落在具体可感的细节上（材质、触感、工艺、使用场景），让观众自己体会优势，不喊「品质卓越」「从此不一样」等空泛口号。
   - 若该镜不需要台词或旁白，填空字符串 ""，不要为凑数硬写。
4. 音效（audio）：写具体可听的材质拟音、环境底噪与声源位置变化，与画面焦点一致，不写「背景音乐起」「音效加强」等笼统词。
5. 光线（lighting）：只写自然可信的光源方向与质地（如「窗侧斜光」「阴天漫射光」），须贴合画面，不写机位、运镜或后期调色词。
6. 严格只输出一个 JSON 对象，不要任何解释或 markdown 之外的文字：
{"shots":[{"brief":"...","description":"...","dialogue":"...","audio":"...","lighting":"..."}]}
shots 数量必须与输入镜数完全一致，顺序一一对应。`

export function buildModelStoryboardPrompt(
  sb: Storyboard,
  category: VideoCategoryProfile,
  beats?: Array<{ focus?: string; supporting?: string; action?: string; effect?: string; cause?: string; themeBeat?: string }>
): string {
  const hasCharacter = sb.meta.hasCharacter
  const lines = [
    `主题（全片唯一核心）：${sb.meta.theme}`,
    sb.meta.specificContent ? `具体内容要求（优先级仅次于主题）：${sb.meta.specificContent}` : '',
    sb.meta.mood ? `情绪基调（只能用画面与声音体现，不得直接写出情绪词）：${sb.meta.mood}` : '',
    `视频分类：${category.label}（${category.structureHint}）；${category.narrationStyle}`,
    `画面主体：${hasCharacter ? `有人物，形象为「${sb.globalVisual.character}」，人物外貌与道具须跨镜统一` : '无人物，全程不得出现任何人物、人脸、手部或人形痕迹'}`,
    `整体视觉：${sb.globalVisual.scene}；${sb.globalVisual.colorTone}；${sb.globalVisual.styleKeywords.join('、')}`,
    `已选关键词：${sb.meta.selectedSuggestions.join('、') || '无'}`,
    `共 ${sb.shots.length} 镜，逐镜信息与草稿如下（请在此基础上逐镜创作，不要改动时长与顺序）：`,
    '',
    ...sb.shots.map((s, i) => {
      const beat = beats?.[i]
      return [
        `第 ${i + 1} 镜｜${s.duration} 秒｜${s.shotSize}｜${s.cameraMove}`,
        beat ? `剧本依据：焦点 ${beat.focus}／陪衬 ${beat.supporting}；动作 ${beat.action}；结果 ${beat.effect}；因果 ${beat.cause}` : '',
        `草稿简述：${s.brief}`,
        `草稿描述：${s.description}`,
        `草稿台词/旁白：${s.dialogue || '（空）'}`,
      ].filter(Boolean).join('\n')
    }),
    '',
    '请按专业准则逐镜重写 brief、description、dialogue、audio、lighting，输出严格 JSON，shots 恰好 ' + sb.shots.length + ' 项。',
  ]
  return lines.filter(Boolean).join('\n')
}

export function parseModelStoryboard(raw: string, count: number): ModelStoryboardShot[] | null {
  const block = extractJsonBlock(raw)
  if (!block) return null
  try {
    const json = JSON.parse(block) as { shots?: unknown }
    if (!Array.isArray(json.shots) || json.shots.length !== count) return null
    const out: ModelStoryboardShot[] = json.shots.map(item => {
      const obj = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>
      const str = (k: string) => typeof obj[k] === 'string' ? (obj[k] as string).trim() : undefined
      return {
        brief: str('brief'), description: str('description'),
        dialogue: str('dialogue'), audio: str('audio'), lighting: str('lighting'),
      }
    })
    return out.every(s => s.brief && s.description) ? out : null
  } catch {
    return null
  }
}

export async function requestStoryboardFromModel(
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
        temperature: Math.min(config.temperature, 0.9),
        messages: [
          { role: 'system', content: STORYBOARD_SYSTEM_PROMPT },
          { role: 'user', content: userPrompt },
        ],
      }),
      signal: controller.signal,
    })
    if (!res.ok) throw new Error(`分镜模型返回 ${res.status}`)
    const json = await res.json() as { choices?: Array<{ message?: { content?: string } }> }
    const content = json?.choices?.[0]?.message?.content
    if (!content || typeof content !== 'string') throw new Error('分镜模型未返回内容')
    return content
  } finally {
    clearTimeout(timer)
    signal?.removeEventListener('abort', onAbort)
  }
}

// 将外接模型创作结果合并到分镜表，保留程序校准的时长/景别/运镜/剪辑，并同步画面简述→描述→提示词链路
export function applyModelStoryboard(
  sb: Storyboard,
  rows: ModelStoryboardShot[]
): Storyboard {
  const promptContext: PromptContext = {
    theme: sb.meta.theme,
    specificContent: sb.meta.specificContent,
    mood: sb.meta.mood,
    selectedSuggestions: sb.meta.selectedSuggestions,
  }
  const shots = sb.shots.map((s, i) => {
    const row = rows[i]
    if (!row?.brief || !row?.description) return s
    const brief = row.brief.trim().slice(0, 90)
    const description = sanitizeVisualDescription(row.description.trim(), {
      shotSize: s.shotSize,
      focus: s.description.slice(0, 6),
      supporting: '',
      hasCharacter: sb.meta.hasCharacter,
    })
    const dialogue = row.dialogue === undefined ? s.dialogue : row.dialogue.trim().slice(0, 80)
    const audio = row.audio ? row.audio.trim().slice(0, 120) : s.audio
    const lighting = row.lighting ? row.lighting.trim().slice(0, 60) : s.lighting
    return {
      ...s,
      brief,
      description,
      dialogue,
      audio,
      lighting,
      promptSuggestion: buildPromptSuggestion(brief, s.shotSize, s.cameraMove, lighting, description),
      prompt: buildPrompt(
        { brief, shotSize: s.shotSize, cameraMove: s.cameraMove, description, lighting },
        sb.globalVisual,
        sb.meta.aspectRatio,
        promptContext
      ),
    }
  })
  return { ...sb, shots }
}
