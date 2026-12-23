import type { GlobalVisual, Shot, AspectRatio, CameraMove, ShotSize } from '../types'
import { analyzeThemeDetailed, CAMERA_MOVES, SHOT_SIZE_SPECS } from './cinematography'
import { visualSimilarity } from './visualSanity'

export const RATIO_MAP: Record<AspectRatio, string> = {
  '16:9': '16:9 横构图',
  '9:16': '9:16 竖构图',
  '1:1': '1:1 方构图',
  '4:3': '4:3 经典构图',
  '3:4': '3:4 竖构图',
  '21:9': '21:9 超宽银幕构图',
  '2:1': '2:1 宽银幕构图',
  '2.39:1': '2.39:1 影院宽银幕构图',
  '4:5': '4:5 竖版社媒构图',
  '5:4': '5:4 横版构图',
  '9:21': '9:21 全屏竖构图',
  '1:2': '1:2 长竖构图',
}

export const RATIO_SIZE: Record<AspectRatio, { width: number; height: number }> = {
  '16:9': { width: 1280, height: 720 },
  '9:16': { width: 720, height: 1280 },
  '1:1': { width: 1024, height: 1024 },
  '4:3': { width: 1024, height: 768 },
  '3:4': { width: 768, height: 1024 },
  '21:9': { width: 1344, height: 576 },
  '2:1': { width: 1280, height: 640 },
  '2.39:1': { width: 1280, height: 536 },
  '4:5': { width: 864, height: 1080 },
  '5:4': { width: 1080, height: 864 },
  '9:21': { width: 720, height: 1680 },
  '1:2': { width: 720, height: 1440 },
}

export interface PromptContext {
  theme?: string
  specificContent?: string
  coreObject?: string
  mood?: string
  selectedSuggestions?: string[]
}

// 元叙述、剧本逻辑、跨镜引用、台词与抽象评价不得进入单帧图像提示词
const NON_VISUAL =
  /承接|上镜|前镜|下一镜|跨镜|全片|贯穿|因果|时空|叙事|影像服务于|主题为全片唯一核心|须贯穿|须落实|背景参考|核心对象|核心行为|镜头语言|角色台词|旁白|剪辑|转场|观众|严格统一|发生变化|形成对比|推动|呼应主题|情绪逐步|留白表达|象征|隐喻|意味着|仿佛在诉说|不只是|不仅仅是|重要性|意义/

// 负向约束不进入正向提示词，统一由 negative_prompt 参数传递
const NEGATIVE_IN_POSITIVE = /不要|不得|禁止|避免|杜绝|不含|无人物|无文字|无水印|零人物|非写实/

const PERSON_CLAUSE = /人物|她|他|双手|面部|脚步|衣摆|发丝|指尖|瞳孔|腰部|膝盖|身影|人形|侧脸|手掌|眼睫/

function cleanClause(raw: string): string {
  return raw.replace(/^[，。；、\s]+|[，。；、\s]+$/g, '').trim()
}

function splitClauses(text: string): string[] {
  return text.split(/[；;。]/).map(cleanClause).filter(Boolean)
}

function bigrams(text: string): string[] {
  const cleaned = text.replace(/[^a-zA-Z0-9\u4e00-\u9fa5]/g, '').toLowerCase()
  const grams: string[] = []
  for (let i = 0; i < cleaned.length - 1; i++) grams.push(cleaned.slice(i, i + 2))
  return grams
}

function overlapCount(a: string, bGrams: Set<string>): number {
  return bigrams(a).filter(g => bGrams.has(g)).length
}

function anchorGramsOf(context?: PromptContext): Set<string> {
  const parts: string[] = []
  if (context?.theme) parts.push(context.theme)
  if (context?.specificContent) parts.push(context.specificContent)
  if (context?.coreObject) parts.push(context.coreObject)
  if (context?.mood) parts.push(context.mood)
  const analysis = context?.theme ? analyzeThemeDetailed(context.theme, context?.mood || '', context?.specificContent || '') : null
  if (analysis) {
    parts.push(analysis.coreObject, ...analysis.specificItems, ...analysis.props.slice(0, 4))
  }
  (context?.selectedSuggestions || []).slice(0, 6).forEach(s => parts.push(s))
  return new Set(parts.flatMap(bigrams))
}

// 中文视觉词 → 英文关键词对照：为 T5/CLIP 文本编码器补充高信号英文锚点，只做关键词串联，不生成语法句
const VISUAL_EN: Array<[string, string]> = [
  ['旧书店', 'old bookstore'], ['书店', 'bookstore'], ['书架', 'bookshelf'], ['旧书', 'old books'],
  ['书页', 'book pages'], ['摊开', 'open'], ['台灯', 'desk lamp'], ['油灯', 'oil lamp'], ['灯笼', 'lantern'],
  ['霓虹灯牌', 'neon sign'], ['霓虹', 'neon glow'], ['雨夜', 'rainy night'], ['细雨', 'light rain'],
  ['积水', 'rain puddle'], ['倒影', 'reflection'], ['巷口', 'alley entrance'], ['小巷', 'narrow alley'],
  ['出租车', 'taxi'], ['街道', 'street'], ['路面', 'pavement'], ['屋顶', 'rooftop'], ['天台', 'rooftop'],
  ['窗台', 'windowsill'], ['窗边', 'by the window'], ['窗户', 'window'], ['木桌', 'wooden table'],
  ['木门', 'wooden door'], ['门框', 'doorframe'], ['石阶', 'stone steps'], ['楼梯', 'staircase'],
  ['走廊', 'corridor'], ['墙壁', 'wall'], ['地板', 'floor'], ['天花板', 'ceiling'],
  ['灰尘', 'dust motes'], ['尘埃', 'dust'], ['光斑', 'light spots'], ['光束', 'light beam'],
  ['晨光', 'morning light'], ['夕阳', 'sunset light'], ['黄昏', 'dusk'], ['月光', 'moonlight'],
  ['烛光', 'candlelight'], ['暖光', 'warm light'], ['冷光', 'cool light'], ['逆光', 'backlight'],
  ['剪影', 'silhouette'], ['影子', 'shadow'], ['阴影', 'shadow'], ['格纹', 'patterned'],
  ['玻璃', 'glass'], ['金属', 'metal'], ['木质', 'wooden'], ['纸张', 'paper'], ['布料', 'fabric'],
  ['丝绸', 'silk'], ['陶瓷', 'ceramic'], ['铁锈', 'rust'], ['苔藓', 'moss'],
  ['咖啡', 'coffee'], ['茶杯', 'teacup'], ['杯子', 'cup'], ['唱片', 'vinyl record'], ['唱片机', 'record player'],
  ['相机', 'camera'], ['胶片', 'film'], ['信纸', 'letter paper'], ['信封', 'envelope'], ['钥匙', 'key'],
  ['时钟', 'clock'], ['挂钟', 'wall clock'], ['钟表', 'clock'], ['镜面', 'mirror'], ['镜子', 'mirror'],
  ['列车', 'train'], ['站台', 'platform'], ['车厢', 'train carriage'], ['码头', 'pier'], ['海面', 'sea surface'],
  ['海边', 'seaside'], ['森林', 'forest'], ['树林', 'woods'], ['树枝', 'branches'], ['树叶', 'leaves'],
  ['山峦', 'mountains'], ['远山', 'distant mountains'], ['云层', 'clouds'], ['天空', 'sky'],
  ['薄雾', 'thin mist'], ['雨滴', 'raindrops'], ['雪花', 'snowflakes'], ['积雪', 'snow'],
  ['花朵', 'flowers'], ['盆栽', 'potted plant'], ['绿植', 'greenery'], ['猫', 'cat'], ['狗', 'dog'],
  ['静物', 'still life'], ['特写', 'close-up'], ['全景', 'wide shot'], ['中景', 'medium shot'],
  ['写实质感', 'photorealistic'], ['电影感', 'cinematic'], ['胶片颗粒', 'film grain'],
  ['高对比', 'high contrast'], ['低饱和', 'muted colors'], ['暖色调', 'warm tone'], ['冷色调', 'cool tone'],
  ['柔和', 'soft'], ['昏暗', 'dim'], ['明亮', 'bright'], ['安静', 'quiet'], ['空旷', 'empty space'],
]

function englishCaption(text: string): string {
  let rest = text
  const picked: string[] = []
  let covered = 0
  for (const [zh, en] of VISUAL_EN) {
    if (rest.includes(zh)) {
      picked.push(en)
      covered += zh.length
      rest = rest.split(zh).join(' ')
      if (picked.length >= 8) break
    }
  }
  const total = text.replace(/[\s，。；、：,.'"！？]/g, '').length
  if (picked.length < 2 || total === 0 || covered / total < 0.28) return ''
  return Array.from(new Set(picked)).slice(0, 8).join(', ')
}

// 以画面简述为最高优先级；画面描述仅补充与简述/主题锚点相关、可直接入画的静态细节
function mergeVisualForPrompt(
  brief?: string,
  description = '',
  noCharacter = false,
  context?: PromptContext
): string {
  const anchorSet = anchorGramsOf(context)
  const filterClause = (c: string, anchors: Set<string>) =>
    c.length >= 4 &&
    c.length <= 96 &&
    !NON_VISUAL.test(c) &&
    !NEGATIVE_IN_POSITIVE.test(c) &&
    !(noCharacter && PERSON_CLAUSE.test(c)) &&
    (anchors.size === 0 || overlapCount(c, anchors) > 0 || /[0-9]|毫米|厘米|厘米|度|光|影|纹理|材质|反光|质感|边缘|轮廓|角度|位置/.test(c))

  const b = cleanClause(brief || '')
  const d = cleanClause(description || '')
  if (!b && !d) return ''
  const bClauses = splitClauses(b)
  const bGrams = new Set(bClauses.flatMap(bigrams))
  const combinedAnchors = new Set([...bGrams, ...anchorSet])
  const extra = splitClauses(d).filter(c =>
    filterClause(c, combinedAnchors) && !bClauses.some(bc => visualSimilarity(c, bc) >= 0.58)
  )
  let visual = [b, ...extra.slice(0, 2)].filter(Boolean).join('；')
  if (!visual) visual = splitClauses(d).filter(c => filterClause(c, anchorSet)).slice(0, 3).join('；')
  // 主题/具体内容锚点强制落位：杜绝提示词与输入主题脱节
  if (context && anchorSet.size > 0 && overlapCount(visual, anchorSet) === 0) {
    const analysis = context.theme ? analyzeThemeDetailed(context.theme, context.mood || '', context.specificContent || '') : null
    const primary = analysis?.specificItems[0] || analysis?.coreObject || context.coreObject || context.theme || ''
    if (primary) visual = `画面核心：${primary.slice(0, 24)}；${visual}`
  }
  return visual
}

// 从全局视觉设定中只提取可直接入画的叙事空间，剔除规则说明与元指令
function extractSceneAnchor(scene: string): string {
  const picked = splitClauses(scene)
    .filter(c => /^(叙事空间：|具体内容要求)/.test(c))
    .map(c => c.replace(/^(叙事空间|具体内容要求(?:（[^）]*）)?)[：:]\s*/, ''))
  return picked.join('，').slice(0, 72)
}

function extractSubject(character: string): string {
  if (character.startsWith('无人物')) return '纯场景与物件'
  const head = character.split(/[，,]/).map(cleanClause).filter(c => !NON_VISUAL.test(c))
  return head[0] || cleanClause(character).slice(0, 56)
}

// 单帧静态画面只表达运镜带来的构图/透视结果，不给图像模型下达「推拉摇移」动作指令
const MOVE_FRAME: Record<CameraMove, string> = {
  固定机位: '稳定平视构图，构图不发生位移',
  缓推: '主体居中且占比突出，视线聚焦',
  急推: '主体占据画面主要区域，空间被明显压缩',
  缓拉: '主体占比收敛，四周环境与纵深充分展开',
  急拉: '环境骤然开阔，主体置于空间深处',
  横摇: '横向展开的空间层次，前后景依次排布',
  纵摇: '上下纵深明显，高低层次清晰',
  横移: '横向视差层次，前景与背景分明',
  轨道平移: '平稳横向构图，纵深关系清晰',
  升降: '明显的俯仰视角与空间高度差',
  环绕: '略带弧度的立体透视，主体与周边关系分明',
  前跟: '正面临场视角，前景与背景纵深分明',
  后跟: '身后视角，视线沿纵深投向远方',
  侧跟: '侧面轮廓清晰，动作轨迹与空间平行展开',
  手持跟拍: '轻微手持纪实感，临场而真实',
  甩镜: '强烈横向动感模糊与速度感',
  希区柯克变焦: '主体不变而背景透视剧烈压缩或扩张',
  航拍俯冲: '高空俯视的宏大尺度，空间纵深强烈',
}

// 无人物模式下景别说明必须换成纯物件构图，避免「面部神情/瞳孔/指尖」把人物带进画面
const OBJECT_FRAME: Record<ShotSize, string> = {
  大远景: '主体仅占画面高度 10% 以内，环境尺度绝对主导',
  远景: '主体完整入画且占比约 1/5–1/3，周围环境开阔',
  全景: '主体完整入画，四周留有呼吸空间',
  中全景: '主体与周边物件共同入画，兼具动作空间与环境信息',
  中景: '主体占据画面中部，细节与周围关系清晰可见',
  中近景: '主体占比明显，纹理与边缘细节充分呈现',
  近景: '主体占据画面主要区域，细节成为视觉中心',
  特写: '聚焦单一关键物件，画面被主体细节填满',
  大特写: '极限放大物件纹理或单一局部',
}

export function buildPrompt(
  shot: Pick<Shot, 'shotSize' | 'cameraMove' | 'description'> & { brief?: string; lighting?: string },
  gv: GlobalVisual,
  aspectRatio: AspectRatio,
  context?: PromptContext
): string {
  const noCharacter = gv.character.startsWith('无人物')
  const visual = mergeVisualForPrompt(shot.brief, shot.description, noCharacter, context)
  const sizeSpec = SHOT_SIZE_SPECS[shot.shotSize as ShotSize]
  const frameText = sizeSpec
    ? (noCharacter ? OBJECT_FRAME[shot.shotSize as ShotSize] : sizeSpec.frame)
    : ''
  const scene = extractSceneAnchor(gv.scene)
  const subject = extractSubject(gv.character)
  const color = splitClauses(gv.colorTone)
    .filter(c => !NON_VISUAL.test(c) && !NEGATIVE_IN_POSITIVE.test(c))
    .join('，')
    .replace(/肤色与材质真实可信/g, '材质真实可信')
    .slice(0, 56)
  const lighting = splitClauses(shot.lighting || gv.lighting).filter(c => !NON_VISUAL.test(c) && !NEGATIVE_IN_POSITIVE.test(c)).join('，').slice(0, 56)
  const styles = gv.styleKeywords.slice(0, 5).join(', ')
  const framing = [
    sizeSpec ? `${shot.shotSize}（${sizeSpec.en} / ${sizeSpec.abbr}，${frameText}）` : shot.shotSize,
    MOVE_FRAME[shot.cameraMove] || CAMERA_MOVES[shot.cameraMove as CameraMove]?.en || '',
    RATIO_MAP[aspectRatio],
  ].filter(Boolean).join('，')

  const coreParts = [visual || scene || subject]
  // 环境与人物外貌只在核心画面尚未表达时补充，避免长设定稀释本镜主体
  if (scene && visual.length < 42 && !coreParts.some(p => visualSimilarity(p, scene) >= 0.45)) {
    coreParts.push(`环境：${scene}`)
  }
  if (subject && !noCharacter && visual.length < 36 && !coreParts.some(p => visualSimilarity(p, subject) >= 0.45)) {
    coreParts.push(`主体：${subject}`)
  }
  const enHint = englishCaption(visual)
  const main = [
    `单帧静止画面：${coreParts.join('；')}`,
    enHint ? `English key elements: ${enHint}` : '',
    `构图：${framing}`,
    lighting ? `光线：${lighting}` : '',
    color ? `色彩：${color}` : '',
    styles ? `画风：${styles}` : '',
  ].filter(Boolean).join('；')
  // 只保留正向画面描述；负向约束由 imageGenerator 的 negative_prompt 单独传递
  return main.slice(0, 480)
}

// 提示词相关度自检：主题锚点与本镜简述必须同时落位，且不得混入元叙述或负向词
export function promptRelevanceScore(
  prompt: string,
  brief: string,
  context?: PromptContext
): number {
  if (!prompt.trim()) return 0
  let score = 1
  const anchorSet = anchorGramsOf(context)
  if (anchorSet.size > 0 && overlapCount(prompt, anchorSet) > 0) score += 1
  if (brief.trim() && overlapCount(prompt, new Set(bigrams(brief))) >= 2) score += 1
  if (!NON_VISUAL.test(prompt)) score += 1
  if (!NEGATIVE_IN_POSITIVE.test(prompt)) score += 1
  return score
}
