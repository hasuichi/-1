import type { CameraMove, ShotSize, VisualStyle } from '../types'
import { extractNounPhrases, isConcreteNoun } from './wordClass'

export type Arc = 'opening' | 'development' | 'climax' | 'ending'
export type Pace = 'slow' | 'medium' | 'fast'

// ---------- 细化景别知识库（电影摄影 9 级标准） ----------
export interface ShotSizeSpec {
  en: string
  abbr: string
  frame: string
  usage: string
  fits: ShotSize[]
}

export const SHOT_SIZE_LIST: ShotSize[] = [
  '大远景', '远景', '全景', '中全景', '中景', '中近景', '近景', '特写', '大特写',
]

export const SHOT_SIZE_SPECS: Record<ShotSize, ShotSizeSpec> = {
  大远景: {
    en: 'Extreme Wide Shot', abbr: 'EWS',
    frame: '主体仅占画面高度 10% 以内，环境尺度绝对主导',
    usage: '建立地理空间、时间与世界观，常作开篇或转场空镜',
    fits: ['大远景', '远景', '全景'],
  },
  远景: {
    en: 'Wide Shot', abbr: 'WS',
    frame: '人物全身完整入画且占比约 1/5–1/3，周围环境开阔',
    usage: '交代人物与环境关系、行进方向与空间纵深',
    fits: ['大远景', '远景', '全景', '中全景'],
  },
  全景: {
    en: 'Full Shot', abbr: 'FS',
    frame: '人物从头到脚完整入画，头顶与脚下均留有呼吸空间',
    usage: '完整展示人物姿态、动作幅度与所处空间',
    fits: ['远景', '全景', '中全景', '中景'],
  },
  中全景: {
    en: 'Medium Full Shot', abbr: 'MFS',
    frame: '取景至人物膝盖附近，兼具动作空间与环境信息',
    usage: '动作戏、人物出场与行动调度，兼顾表情与身姿',
    fits: ['全景', '中全景', '中景', '中近景'],
  },
  中景: {
    en: 'Medium Shot', abbr: 'MS',
    frame: '取景至人物腰部以上，手势与姿态清晰可见',
    usage: '叙事主力景别，适配对话、互动与动作衔接',
    fits: ['全景', '中全景', '中景', '中近景', '近景'],
  },
  中近景: {
    en: 'Medium Close Shot', abbr: 'MCS',
    frame: '取景至人物胸部以上，肩线与手部动作完整保留',
    usage: '访谈、独白与情绪递进，兼顾神情与肢体语言',
    fits: ['中全景', '中景', '中近景', '近景', '特写'],
  },
  近景: {
    en: 'Close Shot', abbr: 'CS',
    frame: '取景至人物肩部以上，面部神情成为视觉中心',
    usage: '刻画情绪转折、台词重点与人物心理变化',
    fits: ['中景', '中近景', '近景', '特写'],
  },
  特写: {
    en: 'Close-Up', abbr: 'CU',
    frame: '聚焦面部或单一关键物体，画面被主体细节填满',
    usage: '强调关键道具、眼神与情绪峰值，制造记忆点',
    fits: ['中近景', '近景', '特写', '大特写'],
  },
  大特写: {
    en: 'Extreme Close-Up', abbr: 'ECU',
    frame: '极限放大瞳孔、指尖或物件纹理等单一局部',
    usage: '揭示细节线索、制造压迫感与感官冲击',
    fits: ['近景', '特写', '大特写'],
  },
}

// ---------- 细化运镜知识库 ----------
export interface CameraMoveSpec {
  en: string
  usage: string
  tension: number
  fits: ShotSize[]
  describe: string
}

export const CAMERA_MOVES: Record<CameraMove, CameraMoveSpec> = {
  固定机位: { en: 'locked-off static shot', usage: '建立空间、留白与构图对称', tension: 0.2, fits: ['大远景', '远景', '全景', '中全景', '中景', '中近景', '特写'], describe: '机位稳固，构图不发生位移，让画面信息自行沉淀' },
  缓推: { en: 'slow dolly-in', usage: '逐步聚焦主体、引导情绪投入', tension: 0.45, fits: ['中全景', '中景', '中近景', '近景', '特写', '大特写'], describe: '镜头匀速缓推，视线被温柔引向主体核心' },
  急推: { en: 'fast push-in', usage: '制造冲击、揭示关键线索', tension: 0.9, fits: ['中景', '中近景', '近景', '特写', '大特写'], describe: '镜头急速前推，瞬间压缩空间制造压迫与聚焦' },
  缓拉: { en: 'slow dolly-out', usage: '展露环境、情绪抽离与收束', tension: 0.35, fits: ['中景', '中全景', '全景', '远景', '大远景'], describe: '镜头平稳后撤，人物逐渐融入更辽阔的环境' },
  急拉: { en: 'whip pull-back', usage: '骤然揭示全局、制造反转', tension: 0.85, fits: ['中景', '中全景', '全景', '远景', '大远景'], describe: '镜头迅速拉远，意料之外的空间关系骤然展开' },
  横摇: { en: 'pan left/right', usage: '横向扫视环境、建立空间连续性', tension: 0.35, fits: ['大远景', '远景', '全景', '中全景', '中景'], describe: '相机以支点为轴水平摇动，依次揭示横向空间' },
  纵摇: { en: 'tilt up/down', usage: '表现高度、气势与视线转移', tension: 0.4, fits: ['大远景', '远景', '全景', '中全景', '中景'], describe: '相机垂直俯仰摇动，带出纵深与尺度感' },
  横移: { en: 'truck / lateral dolly', usage: '平行跟移、营造视差层次', tension: 0.45, fits: ['全景', '中全景', '中景', '中近景', '近景'], describe: '机位横向平移，前景与背景形成细腻视差' },
  轨道平移: { en: 'tracking dolly shot', usage: '稳定叙事推进、复杂空间穿行', tension: 0.5, fits: ['全景', '中全景', '中景', '中近景'], describe: '沿轨道平稳滑行，镜头在纵深中保持精准构图' },
  升降: { en: 'crane up/down', usage: '视角转换、情绪抬升或沉降', tension: 0.55, fits: ['大远景', '远景', '全景', '中全景', '中景'], describe: '摇臂带动机位升降，视线由平视转为俯瞰或仰视' },
  环绕: { en: 'orbit / arc shot', usage: '强调主体、营造仪式感与张力', tension: 0.7, fits: ['中全景', '中景', '中近景', '近景', '特写'], describe: '机位围绕主体作弧线运动，立体呈现人物与空间关系' },
  前跟: { en: 'leading follow', usage: '主观代入、与人物并肩前行', tension: 0.65, fits: ['中全景', '中景', '中近景', '近景'], describe: '镜头位于人物前方后退跟拍，正面捕捉神情与去路' },
  后跟: { en: 'trailing follow', usage: '跟随行动、制造未知与悬念', tension: 0.6, fits: ['全景', '中全景', '中景'], describe: '镜头紧随人物背后推进，观众与角色一同望向前方未知' },
  侧跟: { en: 'side tracking', usage: '清晰展示动作轨迹与速度', tension: 0.55, fits: ['全景', '中全景', '中景'], describe: '机位与人物平行移动，动作轮廓与节奏一目了然' },
  手持跟拍: { en: 'handheld follow', usage: '纪实临场感、紧张与不安', tension: 0.8, fits: ['中景', '中近景', '近景'], describe: '轻微呼吸感的手持晃动，赋予画面真实而紧迫的临场气息' },
  甩镜: { en: 'whip pan', usage: '高速转场、连接两个时空', tension: 0.95, fits: ['远景', '全景', '中全景', '中景'], describe: '极快横向甩动形成动态模糊，直接甩入下一镜头' },
  希区柯克变焦: { en: 'dolly zoom / vertigo', usage: '表现心理震荡与认知转折', tension: 0.95, fits: ['中景', '中近景', '近景', '特写'], describe: '推拉机位与变焦反向同步，主体不变而背景剧烈压缩或扩张' },
  航拍俯冲: { en: 'aerial dive / drone push', usage: '宏观建立、气势与空间纵深', tension: 0.75, fits: ['大远景', '远景', '全景'], describe: '无人机自高空俯冲而下，从宏大尺度直抵叙事现场' },
}

export const CAMERA_MOVE_LIST = Object.keys(CAMERA_MOVES) as CameraMove[]

// ---------- 精准光线知识库 ----------
export interface LightingSpec {
  name: string
  direction: string
  quality: string
  colorTemp: string
  fill: string
  contrast: string
  en: string
}

export interface LightingScene {
  test: RegExp
  specs: LightingSpec[]
}

export const LIGHTING_SCENES: LightingScene[] = [
  {
    test: /雨|暴雨|湿|rain/i,
    specs: [
      { name: '雨夜侧逆光', direction: '侧后方 135° 低角度主光', quality: '硬光穿透雨幕形成光柱', colorTemp: '冷蓝 5600K 混霓虹品红', fill: '湿滑路面反射补光', contrast: '高对比，暗部保留霓虹色反光', en: 'rainy night side-backlight, wet specular reflections, volumetric rain streaks' },
      { name: '雨幕柔散射光', direction: '顶部漫射天光', quality: '柔和低反差', colorTemp: '阴冷灰蓝 6500K', fill: '积水镜面漫反射', contrast: '中低对比，层次湿润', en: 'overcast rain soft diffuse light, puddle reflections' },
    ],
  },
  {
    test: /夜|深夜|午夜|night/i,
    specs: [
      { name: '街灯单侧硬光', direction: '侧上方 45° 路灯光', quality: '点光源硬光，边缘清晰', colorTemp: '暖钠灯 3200K 对冷蓝夜色', fill: '建筑玻璃微弱反光', contrast: '强明暗切割，暗部深沉', en: 'night streetlamp side key light, warm sodium against cool blue shadows' },
      { name: '月色轮廓光', direction: '后上方逆光', quality: '柔中带硬的冷光', colorTemp: '清冷月白 7000K', fill: '环境微弱天光', contrast: '低调高对比，勾出轮廓', en: 'moonlit rim light, cool low-key night' },
    ],
  },
  {
    test: /雪|冰|冬|snow/i,
    specs: [
      { name: '雪面高反漫射光', direction: '大面积天空散射', quality: '柔和均匀', colorTemp: '冷白 6200K', fill: '积雪向上强反光提亮面部', contrast: '低对比，清透干净', en: 'snow bounce diffuse light, crisp cool high-key' },
      { name: '雪夜暖窗对比光', direction: '侧面暖窗光', quality: '暖硬光切入冷雪', colorTemp: '暖黄 2800K 对冷蓝 7000K', fill: '雪地冷反光', contrast: '冷暖强对比', en: 'warm window light against cool blue snow night' },
    ],
  },
  {
    test: /雾|烟|fog|mist/i,
    specs: [
      { name: '雾中体积逆光', direction: '逆光低角度', quality: '光束在雾中被散射成可见光柱', colorTemp: '冷灰 5800K', fill: '雾气均匀漫反射', contrast: '低对比，剪影层次分明', en: 'volumetric backlight through fog, visible light shafts' },
    ],
  },
  {
    test: /黄昏|夕阳|日落|落日|sunset|golden/i,
    specs: [
      { name: '黄金时刻侧逆光', direction: '低角度 15° 侧逆光', quality: '柔golden硬光带长影', colorTemp: '暖金 3200K', fill: '天空暖散射补光', contrast: '中高对比，暖调浓郁', en: 'golden hour low side-backlight, long shadows, warm rim glow' },
    ],
  },
  {
    test: /清晨|黎明|晨光|dawn|morning/i,
    specs: [
      { name: '晨光斜射柔光', direction: '低角度侧光', quality: '柔和通透', colorTemp: '清浅暖白 4800K', fill: '薄雾散射补光', contrast: '中低对比，空气感强', en: 'soft morning slant light, airy misty fill' },
    ],
  },
  {
    test: /霓虹|赛博|cyber|neon|全息/i,
    specs: [
      { name: '霓虹双色对撞光', direction: '左右各一侧点光源', quality: '高饱和硬光', colorTemp: '青 8000K 与品红对撞', fill: '湿面与金属反射补光', contrast: '极高对比，色彩分离', en: 'dual neon key lights cyan and magenta, wet reflective fill' },
    ],
  },
  {
    test: /海|浪|ocean|sea/i,
    specs: [
      { name: '海面镜面反光', direction: '侧逆天光', quality: '明亮带水波碎光', colorTemp: '海蓝 6000K 混暖阳', fill: '水面粼粼反光上打', contrast: '中高对比，自带动态光斑', en: 'sea specular glints, shimmering water bounce light' },
    ],
  },
  {
    test: /森林|树林|林|山|forest/i,
    specs: [
      { name: '林间光斑体积光', direction: '顶部树冠缝隙斜射', quality: '斑驳点状硬光', colorTemp: '暖绿 5200K', fill: '植被绿色漫反射', contrast: '中高对比，光斑与深影交错', en: 'dappled forest sunlight, god rays through canopy' },
    ],
  },
  {
    test: /沙漠|戈壁|废墟|desert/i,
    specs: [
      { name: '烈日顶侧硬光', direction: '高角度 65° 顶侧光', quality: '强烈硬光', colorTemp: '灼热暖白 5400K', fill: '沙地暖反光', contrast: '极高对比，影廓锋利', en: 'harsh desert midday key light, warm sand bounce' },
    ],
  },
  {
    test: /室内|房间|走廊|屋|room|indoor/i,
    specs: [
      { name: '窗光侧打柔光', direction: '侧方窗洞 45°', quality: '柔和带窗棂投影', colorTemp: '自然日光 5500K', fill: '墙面柔和回弹', contrast: '中对比，立体感强', en: 'soft window side key light, window-frame shadow pattern' },
    ],
  },
]

export const DEFAULT_LIGHTING: LightingSpec = {
  name: '电影级侧逆光',
  direction: '侧后方 135° 主光',
  quality: '柔和带方向性的体积光',
  colorTemp: '中性偏暖 4800K',
  fill: '环境柔光补暗部',
  contrast: '中高对比，主体轮廓清晰',
  en: 'cinematic side-backlight, soft volumetric key, balanced fill',
}

export function formatLighting(spec: LightingSpec): string {
  return `${spec.name}（${spec.direction} · ${spec.quality} · ${spec.colorTemp} · ${spec.fill} · ${spec.contrast}）`
}

// 保持主光方向、光质与色温跨镜统一，仅按叙事阶段微调光比与明暗层次
const ARC_LIGHTING_NOTE: Record<Arc, string> = {
  opening: '建置阶段光比平缓，层次舒展，确立全片光线基调',
  development: '推进阶段光比略增，明暗过渡随情节收紧',
  climax: '高潮阶段对比强化，主光更聚、暗部更深，突出戏剧张力',
  ending: '收束阶段光比回落，明暗渐柔，留有余韵',
}

export function formatLightingForArc(spec: LightingSpec, arc: Arc): string {
  return `${formatLighting(spec)}；${ARC_LIGHTING_NOTE[arc]}`
}

// ---------- 剪辑建议：以特效添加与转场效果为主 ----------
export interface EditingEffect {
  name: string
  kind: '转场' | '特效'
  detail: string
  arcs: Arc[]
  paces: Pace[]
}

export const EDITING_EFFECTS: EditingEffect[] = [
  // 转场效果
  { name: '动作接动作匹配剪辑', kind: '转场', detail: '以人物转身/伸手动作作为剪辑点，动作跨镜连续不中断', arcs: ['development', 'climax'], paces: ['medium', 'fast'] },
  { name: '交叉叠化转场', kind: '转场', detail: '1.0–1.5s 交叉溶解，暗示时间流逝或空间转换', arcs: ['opening', 'development', 'ending'], paces: ['slow', 'medium'] },
  { name: '闪白转场', kind: '转场', detail: '2–3 帧高光闪白切入，模拟强光/意识闪回', arcs: ['climax'], paces: ['fast'] },
  { name: '黑场停顿转场', kind: '转场', detail: '0.5s 全黑留白后硬切，制造情绪断点与呼吸', arcs: ['ending', 'climax'], paces: ['slow', 'medium'] },
  { name: '遮罩擦除转场', kind: '转场', detail: '以门框/柱体/雨幕作天然遮罩划过镜头完成转场', arcs: ['development', 'climax'], paces: ['medium', 'fast'] },
  { name: '甩镜模糊转场', kind: '转场', detail: '高速横甩产生动态模糊，直接甩入下一镜同向运动', arcs: ['development', 'climax'], paces: ['fast'] },
  { name: 'J-cut 声音先入', kind: '转场', detail: '下一镜的环境声提前 0.5s 进入当前镜尾，平滑牵引情绪', arcs: ['opening', 'development', 'ending'], paces: ['slow', 'medium'] },
  { name: 'L-cut 声音延续', kind: '转场', detail: '当前镜对白延续至下一镜画面，保持叙事连贯', arcs: ['development', 'ending'], paces: ['slow', 'medium'] },
  { name: '光晕泄漏转场', kind: '转场', detail: '镜头光斑由画面一侧溢出充满全屏后切入新镜', arcs: ['opening', 'climax'], paces: ['medium', 'fast'] },
  { name: '景深焦点转场', kind: '转场', detail: '焦点由前景虚化推向背景，顺势切至背景为主体的新镜', arcs: ['development', 'ending'], paces: ['slow'] },
  { name: '粒子消散转场', kind: '转场', detail: '雨滴/尘埃/光点粒子放大覆盖画面完成软切', arcs: ['development', 'ending'], paces: ['slow', 'medium'] },
  { name: '色彩匹配转场', kind: '转场', detail: '前后镜保持同一主色块位置，色相无缝衔接', arcs: ['opening', 'ending'], paces: ['slow', 'medium'] },
  // 特效添加
  { name: '升格慢动作', kind: '特效', detail: '120fps 拍摄升格至 48fps 播放，放大关键瞬间张力', arcs: ['climax'], paces: ['fast'] },
  { name: '降格快放', kind: '特效', detail: '抽帧加速 2×，压缩冗长行动并强化节奏', arcs: ['development'], paces: ['fast'] },
  { name: '轻微手持抖动', kind: '特效', detail: '叠加 3% 幅度的低频机位抖动，提升临场纪实感', arcs: ['development', 'climax'], paces: ['medium', 'fast'] },
  { name: '运动模糊增强', kind: '特效', detail: '快门角度调至 270° 强化横向运动拖影', arcs: ['climax'], paces: ['fast'] },
  { name: '胶片颗粒与光晕', kind: '特效', detail: '叠加细腻 35mm 颗粒与轻微 bloom，柔化数字锐度', arcs: ['opening', 'ending'], paces: ['slow'] },
  { name: '镜头光斑 Bloom', kind: '特效', detail: '逆光处添加柔和光晕与轻微色散，提升梦幻质感', arcs: ['opening', 'climax'], paces: ['slow', 'medium'] },
  { name: '雨滴/尘埃粒子叠加', kind: '特效', detail: '前景添加景深虚化的漂浮粒子，增强空气透视', arcs: ['opening', 'development', 'ending'], paces: ['slow', 'medium'] },
  { name: '冷暖 LUT 分级', kind: '特效', detail: '暗部压青、高光提暖的电影级调色，统一全片色调', arcs: ['opening', 'development', 'ending'], paces: ['slow', 'medium'] },
  { name: '卡点 Hit Point 缩放', kind: '特效', detail: '随音乐重拍做 2% 微推缩放，强化节拍同步', arcs: ['climax'], paces: ['fast'] },
  { name: '局部景深虚化', kind: '特效', detail: '浅景深虚化前后景，将视线锁定主体眼神', arcs: ['development', 'ending'], paces: ['slow'] },
  { name: '轻微色差 Chromatic', kind: '特效', detail: '画面边缘叠加 1–2px 红青色差，制造镜头真实感', arcs: ['climax'], paces: ['fast'] },
  { name: '定格帧加淡出', kind: '特效', detail: '关键表情定格 0.6s 后缓慢淡出，收束情绪', arcs: ['ending'], paces: ['slow'] },
]

export function formatEditingEffect(e: EditingEffect): string {
  return `${e.name}（${e.kind}：${e.detail}）`
}

// ---------- 主题深度解析 ----------
export interface ThemeAnalysis {
  subject: string
  specificContent: string  // 具体内容要求，优先级仅次于主题
  specificItems: string[]  // 具体内容中抽取的具象事物，须在画面中体现
  themeAnchor: string      // 主题核心锚点（脚本唯一核心）
  coreObject: string       // 主题中最具象的核心场景/对象，须贯穿全片
  coreAction: string       // 主题核心行为，驱动四幕递进
  themeTokens: string[]    // 主题强相关具象词，用于画面相关性校验
  environment: string
  setting: string
  detail: string
  props: string[]          // 画面中可具象呈现的道具与物件
  subjectLook: string      // 有人物时的具体人物形象
  color: string
  lightingSpec: LightingSpec
  audio: string
  cameraBias: CameraMove[]
  pace: Pace
  timeOfDay: string
  weather: string
  terms: string[]          // 用于自动联网搜索的专业词汇
}

interface AnalysisRule {
  test: RegExp
  environment?: string
  detail?: string
  props?: string[]
  color?: string
  audio?: string
  cameraBias?: CameraMove[]
  pace?: Pace
  timeOfDay?: string
  weather?: string
  terms?: string[]
}

const ANALYSIS_RULES: AnalysisRule[] = [
  { test: /雨|暴雨|rain/i, environment: '雨幕笼罩的街景', detail: '雨丝、积水涟漪与潮湿石面', props: ['撑开的深色雨伞', '路边的积水坑', '街角霓虹灯牌', '金属护栏'], color: '冷蓝湿调点缀霓虹', audio: '连绵雨声与踩水细响', cameraBias: ['侧跟', '手持跟拍', '横移'], pace: 'fast', weather: '雨夜', terms: ['雨夜摄影 布光', '雨景电影 运镜'] },
  { test: /夜|深夜|午夜|night/i, environment: '夜色中的城市', detail: '路灯灯罩与窗格轮廓', props: ['路灯杆', '玻璃窗格', '长椅', '停靠的车辆'], color: '深蓝低调与暖灯对比', audio: '远处车流低频轰鸣', cameraBias: ['缓推', '固定机位', '后跟'], timeOfDay: '夜晚', terms: ['夜景电影摄影', '夜间布光技巧'] },
  { test: /雪|冰|冬|snow/i, environment: '飘雪的冷冽空间', detail: '呼气白雾与积雪足迹', props: ['积雪石阶', '结霜栏杆', '一串深浅脚印'], color: '冷白灰调', audio: '踩雪细响与低沉风声', cameraBias: ['缓拉', '固定机位', '航拍俯冲'], pace: 'slow', weather: '雪', terms: ['雪景摄影 曝光', '雪地光线'] },
  { test: /雾|烟|fog/i, environment: '雾气弥漫的纵深空间', detail: '若隐若现的层次剪影', props: ['木质栈道', '石拱门', '远处塔尖', '低矮灌木'], color: '低饱和雾灰', audio: '空旷回响与闷隔音效', cameraBias: ['缓推', '纵摇', '轨道平移'], pace: 'slow', weather: '雾', terms: ['雾景 体积光', '大雾电影镜头'] },
  { test: /黄昏|夕阳|日落|sunset/i, environment: '黄昏余晖下的空间', detail: '石阶、屋檐与长椅的轮廓', props: ['长椅', '砖墙', '晾衣绳', '铁艺栏杆'], color: '暖金橙调', audio: '舒缓弦乐与晚风', cameraBias: ['缓拉', '固定机位', '环绕'], pace: 'slow', timeOfDay: '黄昏', terms: ['黄金时刻 摄影', 'golden hour cinematography'] },
  { test: /清晨|黎明|晨光|dawn/i, environment: '清晨薄雾中的场景', detail: '薄雾与窗台上的水珠', props: ['木窗台', '陶瓷杯', '石阶', '晾晒的布匹'], color: '清亮浅调', audio: '鸟鸣与清脆环境音', cameraBias: ['横摇', '缓拉'], pace: 'slow', timeOfDay: '清晨', terms: ['晨光 电影摄影'] },
  { test: /海|浪|沙滩|ocean|sea/i, environment: '开阔海岸', detail: '翻涌浪花与湿沙纹理', props: ['礁石', '搁浅木船', '贝壳', '防波堤'], color: '海蓝与沙金', audio: '海浪拍岸与海风', cameraBias: ['横摇', '航拍俯冲', '缓拉'], pace: 'slow', terms: ['海景 摄影构图', '海岸航拍'] },
  { test: /森林|树林|丛林|山|荒野|forest/i, environment: '层叠的自然地貌', detail: '交叠枝叶与纵深植被', props: ['粗壮树干', '青苔岩石', '倒木', '蕨类丛'], color: '自然草木绿', audio: '风穿树叶与鸟鸣', cameraBias: ['轨道平移', '升降', '横摇'], pace: 'slow', terms: ['森林 体积光摄影'] },
  { test: /沙漠|戈壁|废墟|desert/i, environment: '苍茫荒凉的地带', detail: '风蚀纹理与扬尘', props: ['残破石柱', '风蚀岩壁', '半埋木箱', '干枯灌木'], color: '赭黄干燥调', audio: '风沙呼啸', cameraBias: ['急拉', '固定机位', '航拍俯冲'], pace: 'slow', terms: ['沙漠 电影摄影'] },
  { test: /城|都市|街|巷|楼|city|street/i, environment: '高密度都市空间', detail: '霓虹招牌、车流与街巷纵深', props: ['招牌灯箱', '斑马线', '玻璃幕墙', '街边电话亭'], color: '冷暖霓虹对比', audio: '车流与人群嘈杂', cameraBias: ['侧跟', '手持跟拍', '轨道平移'], pace: 'medium', terms: ['城市街拍 运镜', '都市夜景构图'] },
  { test: /追逐|逃跑|奔跑|飞驰|追击|chase/i, environment: '不断移动的紧张现场', detail: '飞速掠过的街景与急促脚步', props: ['翻倒的摊位', '飞散的纸箱', '金属栅栏', '急刹的车辆'], color: '高对比动感色调', audio: '急促鼓点、喘息与风声', cameraBias: ['后跟', '侧跟', '手持跟拍', '甩镜'], pace: 'fast', terms: ['追逐戏 摄影机位', '动作片跟拍'] },
  { test: /打斗|战斗|对决|冲突|fight/i, environment: '对抗激烈的现场', detail: '飞溅尘屑与冲击轨迹', props: ['碎裂木椅', '散落金属管', '翻倒桌子', '飞溅尘埃'], color: '强烈对比色', audio: '撞击声与金属交锋', cameraBias: ['手持跟拍', '环绕', '急推', '甩镜'], pace: 'fast', terms: ['动作片 剪辑节奏', '打斗场面调度'] },
  { test: /对话|交谈|重逢|告别|talk/i, environment: '安静私密的空间', detail: '细腻表情与手部微动作', props: ['木桌', '两把椅子', '冒热气的茶杯', '窗边窗帘'], color: '柔和近景色调', audio: '清晰人声与低吟配乐', cameraBias: ['缓推', '固定机位', '环绕'], pace: 'slow', terms: ['对话戏 机位调度', '过肩镜头'] },
  { test: /悬疑|谜|侦探|秘密|mystery/i, environment: '线索暗藏的空间', detail: '半掩的门、阴影与关键道具', props: ['半掩的木门', '泛黄信封', '旧钥匙', '桌面台灯'], color: '低调冷色', audio: '心跳声与悬疑低频', cameraBias: ['缓推', '希区柯克变焦', '横摇'], pace: 'slow', terms: ['悬疑片 布光', '希区柯克变焦'] },
  { test: /史诗|宏大|远征|宇宙|星|epic/i, environment: '宏大辽阔的世界观', detail: '恢弘建筑与地貌全景', props: ['高耸石柱', '绵延山脊', '巨型拱门', '成群旗帜'], color: '厚重史诗色调', audio: '管弦乐渐强与轰鸣', cameraBias: ['航拍俯冲', '急拉', '升降'], pace: 'slow', terms: ['史诗镜头 航拍', '宏大场景构图'] },
  { test: /赛博|机械|未来|全息|cyber/i, environment: '未来感科技空间', detail: '全息屏、管线与金属护栏', props: ['全息显示屏', '金属管线', '发光灯带', '玻璃舱门'], color: '青紫霓虹高对比', audio: '合成器电子乐与电流声', cameraBias: ['轨道平移', '环绕', '缓推'], pace: 'fast', terms: ['赛博朋克 视觉美学', '霓虹布光'] },
]

const MOOD_RULES: AnalysisRule[] = [
  { test: /紧张|压抑|焦虑|惊悚/i, color: '低饱和冷暗调', pace: 'fast', cameraBias: ['手持跟拍', '急推'], terms: ['惊悚片 光影设计'] },
  { test: /温柔|治愈|宁静|温暖/i, color: '柔和暖调', pace: 'slow', cameraBias: ['缓推', '固定机位'], terms: ['柔光 人像摄影'] },
  { test: /史诗|恢弘|壮阔/i, color: '厚重高对比史诗色调', pace: 'slow', cameraBias: ['航拍俯冲', '升降'] },
  { test: /欢快|明亮|活泼/i, color: '明快高饱和色调', pace: 'fast', cameraBias: ['侧跟', '环绕'] },
]

function pickLighting(input: string, seed: number): LightingSpec {
  for (const scene of LIGHTING_SCENES) {
    if (scene.test.test(input)) {
      return scene.specs[Math.abs(seed) % scene.specs.length]
    }
  }
  return DEFAULT_LIGHTING
}

// 主题核心解析：从主题中抽取具象主体、场景与行为，作为全片逻辑锚点
const OBJECT_PATTERNS: Array<{ test: RegExp; object: string }> = [
  { test: /咖啡馆|咖啡厅|cafe/i, object: '咖啡馆' },
  { test: /教室|课堂|校园|学校/, object: '教室' },
  { test: /厨房|餐厅|食堂/, object: '厨房' },
  { test: /书房|图书馆|书店/, object: '书架与书桌' },
  { test: /医院|诊所|病房/, object: '医院走廊' },
  { test: /车站|站台|火车站|地铁/, object: '车站站台' },
  { test: /码头|港口|船/, object: '码头' },
  { test: /集市|菜市场|商铺|店铺/, object: '街边店铺' },
  { test: /舞台|剧场|演出/, object: '舞台' },
  { test: /天台|屋顶/, object: '天台' },
  { test: /老巷|胡同|小巷|古街/, object: '老巷' },
  { test: /手艺人|工匠|作坊|陶艺|木作|裁缝/, object: '手工作坊' },
  { test: /宇宙|星|太空|飞船|星球/, object: '星舰舷窗与星野' },
  { test: /城堡|宫殿|古堡/, object: '城堡' },
  { test: /办公室|会议室|公司/, object: '办公空间' },
  { test: /花园|庭院|公园/, object: '庭院' },
  { test: /海|沙滩|海岸/, object: '海岸' },
  { test: /森林|树林|山/, object: '山林' },
  { test: /沙漠|戈壁|废墟/, object: '荒漠' },
  { test: /夜|雨|雪|雾|城|街|巷|楼/, object: '' },
]

const ACTION_PATTERNS: Array<{ test: RegExp; action: string }> = [
  { test: /追逐|逃跑|奔跑|追击|chase/i, action: '追逐' },
  { test: /重逢|相见|相遇/, action: '重逢' },
  { test: /告别|离别|分别|离开/, action: '告别' },
  { test: /告白|表白|求婚/, action: '告白' },
  { test: /寻找|寻觅|搜寻|寻人/, action: '寻找' },
  { test: /解谜|悬疑|侦探|调查|揭秘/, action: '探查真相' },
  { test: /打斗|战斗|对决|冲突/, action: '对抗' },
  { test: /对话|交谈|谈心/, action: '交谈' },
  { test: /远征|冒险|探索|旅行/, action: '远行' },
  { test: /守护|保护|营救/, action: '守护' },
  { test: /等待|守候/, action: '等待' },
  { test: /制作|手作|烹饪|建造|修复/, action: '专注制作' },
  { test: /庆祝|欢聚|聚会/, action: '欢聚' },
  { test: /翻书|翻页|阅读|读书/, action: '翻书' },
  { test: /书写|写字|记录|抄写/, action: '书写' },
  { test: /修理|修复|调配|组装/, action: '修理' },
  { test: /整理|收拾|归位|排列/, action: '整理' },
  { test: /拍摄|取景|凝视|观察/, action: '观察' },
  { test: /清扫|擦拭|打扫/, action: '清扫' },
  { test: /开启|打开|合上|关上/, action: '开启' },
]

// 主题文本中的有效双字片段：排除纯虚词组合，用于过滤规则物件池里的泛化项
function meaningfulBigrams(text: string): string[] {
  const clean = text.replace(/[^\u4e00-\u9fa5]/g, '')
  const stop = /的|了|着|过|在|与|和|或|及|并|而|里|中|上|下|前|后|一|个|段|场|次|这|那|是|有|为|把|被|让|从|到|向|往/
  const grams = new Set<string>()
  for (let i = 0; i < clean.length - 1; i++) {
    const g = clean.slice(i, i + 2)
    if (!stop.test(g)) grams.add(g)
  }
  return Array.from(grams)
}

function extractThemeCore(theme: string, fallbackProps: string[], themeNouns: string[] = []): {
  themeAnchor: string; coreObject: string; coreAction: string; themeTokens: string[]
} {
  const tokens: string[] = []
  let coreObject = ''
  // 主题原文中明确写出的具象名词优先于规则推断，避免未命中规则时误用泛化物件作核心
  const nounFromTheme = themeNouns.find(n => isConcreteNoun(n))
  if (nounFromTheme) {
    coreObject = nounFromTheme
    tokens.push(nounFromTheme)
  } else {
    for (const p of OBJECT_PATTERNS) {
      if (p.test.test(theme)) {
        if (p.object) { coreObject = p.object; tokens.push(p.object) }
        break
      }
    }
  }
  if (!coreObject) coreObject = fallbackProps[0] || theme.slice(0, 6) || '画面主体'
  let coreAction = ''
  for (const a of ACTION_PATTERNS) {
    if (a.test.test(theme)) { coreAction = a.action; tokens.push(a.action); break }
  }
  if (!coreAction) {
    const tail = theme.split(coreObject).pop() || ''
    const verb = tail.match(/[\u4e00-\u9fa5]{2,4}/)?.[0] || ''
    coreAction = verb && !/^(中的|里的|与|和|清晨|黄昏|深夜|午后|场景)/.test(verb) ? verb : '位置变化'
  }
  // 抽取主题中的具象名词片段作为强相关词
  const nounMatches = theme.match(/[\u4e00-\u9fa5]{2,4}/g) || []
  nounMatches.forEach(n => { if (n.length >= 2) tokens.push(n) })
  const themeAnchor = theme.replace(/\s+/g, '').slice(0, 24)
  return {
    themeAnchor,
    coreObject,
    coreAction,
    themeTokens: Array.from(new Set(tokens)).slice(0, 12),
  }
}

export function extractSpecificItems(text: string): string[] {
  return extractNounPhrases(text)
}

export function analyzeThemeDetailed(theme: string, mood = '', specificContent = ''): ThemeAnalysis {
  const cleanSpecific = specificContent.replace(/\s+/g, ' ').trim().slice(0, 160)
  const input = `${theme} ${mood} ${cleanSpecific}`
  const result: ThemeAnalysis = {
    subject: theme.slice(0, 30),
    specificContent: cleanSpecific,
    specificItems: extractSpecificItems(cleanSpecific),
    themeAnchor: '',
    coreObject: '',
    coreAction: '',
    themeTokens: [],
    environment: '',
    setting: '',
    detail: '',
    props: [],
    subjectLook: '',
    color: '',
    lightingSpec: DEFAULT_LIGHTING,
    audio: '',
    cameraBias: [],
    pace: 'medium',
    timeOfDay: '日间',
    weather: '晴',
    terms: [theme.slice(0, 24)],
  }
  const apply = (r: AnalysisRule) => {
    if (r.environment && !result.environment) result.environment = r.environment
    if (r.detail && !result.detail) result.detail = r.detail
    if (r.props) result.props.push(...r.props)
    if (r.color && !result.color) result.color = r.color
    if (r.audio && !result.audio) result.audio = r.audio
    if (r.cameraBias) result.cameraBias.push(...r.cameraBias)
    if (r.pace && r.pace !== 'medium') result.pace = r.pace
    if (r.timeOfDay) result.timeOfDay = r.timeOfDay
    if (r.weather) result.weather = r.weather
    if (r.terms) result.terms.push(...r.terms)
  }
  ANALYSIS_RULES.forEach(r => { if (r.test.test(input)) apply(r) })
  MOOD_RULES.forEach(r => { if (r.test.test(mood)) apply(r) })

  // 规则物件池只保留与主题/具体内容有文字关联的项，剔除「旧木箱、斑马线」等泛化凑数物件
  const themeText = `${theme} ${cleanSpecific}`
  const themeBigrams = meaningfulBigrams(themeText)
  const themeNouns = extractNounPhrases(theme)
  const specificNouns = extractNounPhrases(cleanSpecific)
  const allNouns = Array.from(new Set([...themeNouns, ...specificNouns]))
  result.props = result.props.filter(p =>
    themeText.includes(p) || themeBigrams.some(g => p.includes(g))
  )
  if (!result.environment) result.environment = themeNouns.length
    ? `围绕${themeNouns[0]}的实体空间` : '与主题相关的具体场景'
  if (!result.detail) result.detail = allNouns.length
    ? `${allNouns.slice(0, 3).join('、')}的轮廓` : '主题物件的轮廓与表面细节'
  if (!result.props.length) result.props = allNouns.slice(0, 4)
  result.props = Array.from(new Set(result.props))
  const traditional = /古|汉|唐|宋|武侠|江湖|书院|宫|禅|国风/.test(input)
  const looks = traditional
    ? ['一名身着素色长衫、束发的人物', '一名穿交领布衣、腰系布带的人物', '一名披深色斗篷、发簪束发的人物']
    : ['一名穿深色风衣、斜挎布包的人物', '一名穿浅色衬衫、短发的人物', '一名穿素色夹克、佩戴围巾的人物', '一名穿轻便外套、双手自然垂落的人物']
  result.subjectLook = looks[Math.abs(theme.length) % looks.length]
  if (!result.color) result.color = '统一协调的主辅色调'
  if (!result.audio) result.audio = '贴合场景的环境底噪与配乐'
  const weatherCore = result.weather.replace(/夜$/, '').trim()
  const envHasWeather =
    result.weather !== '晴' &&
    (result.environment.includes(result.weather) || (weatherCore.length > 0 && result.environment.includes(weatherCore)))
  const prefixes: string[] = []
  if (result.timeOfDay && !result.environment.includes(result.timeOfDay)) prefixes.push(result.timeOfDay)
  if (result.weather !== '晴' && !envHasWeather) prefixes.push(result.weather)
  result.setting = prefixes.length ? `${prefixes.join('·')}的${result.environment}` : result.environment
  result.lightingSpec = pickLighting(input, theme.length)
  result.terms = Array.from(new Set(result.terms)).slice(0, 8)
  const core = extractThemeCore(theme, result.props, themeNouns)
  result.themeAnchor = core.themeAnchor
  result.coreObject = core.coreObject
  result.coreAction = core.coreAction
  result.themeTokens = Array.from(new Set([...result.specificItems, ...core.themeTokens]))
  // 主题核心对象居首，具体内容要求次之，保证画面描述紧扣主题并落实具体生成要求
  result.props = Array.from(new Set([core.coreObject, ...result.specificItems, ...result.props]))
  return result
}

// ---------- 默认旁白库（有文学性、按叙事阶段推进） ----------
const NARRATION_LINES: Record<Arc, string[]> = {
  opening: [
    '有些故事，早在第一缕光落下之前，就已经开始呼吸。',
    '关于{theme}，一切都要从这{setting}说起。',
    '当视线穿过{setting}，{theme}的轮廓，才慢慢清晰起来。',
    '我们总以为自己记得开始，其实记得的，只是那一刻的空气。',
  ],
  development: [
    '脚步向前，{detail}在身后退成模糊的背景。',
    '没有人知道下一秒会遇见什么，只有{theme}仍在继续。',
    '她放慢呼吸，让{setting}的每一处细节都落进眼里。',
    '线索一点点浮出水面，像{setting}里被光唤醒的尘埃。',
    '这一刻的选择，悄悄改写了{theme}之后的方向。',
  ],
  climax: [
    '所有铺垫，都为了这一瞬间的抵达。',
    '就在{setting}之间，{theme}终于露出了它最真实的模样。',
    '别再后退了——答案，就在眼前。',
    '风声、心跳与光，在同一秒里撞在了一起。',
  ],
  ending: [
    '当喧哗退去，{setting}重新安静下来。',
    '关于{theme}的故事，并没有结束，只是换了一种方式留下。',
    '回望来路，那些细节早已替我们写好了答案。',
    '光线慢慢收拢，而此刻的余温，会停留很久。',
  ],
}

export function buildNarration(
  arc: Arc,
  analysis: ThemeAnalysis,
  index: number,
  seed: number
): string {
  const pool = NARRATION_LINES[arc]
  const line = pool[Math.abs(seed + index * 7) % pool.length]
  return line
    .replace(/\{theme\}/g, analysis.subject)
    .replace(/\{setting\}/g, analysis.setting)
    .replace(/\{detail\}/g, analysis.detail)
}

// ---------- 无人物专用旁白（画面无人物，仅以景物与物件叙事） ----------
export const NO_CHARACTER_NARRATION: Record<Arc, string[]> = {
  opening: [
    '光先落下来，画面安静地铺开。',
    '一切从这件静物开始。',
    '此刻还没有声响，只有物件各自的位置。',
  ],
  development: [
    '一处细微的变动，牵动了旁边的另一件。',
    '画面里没有谁开口，变化却已经发生。',
    '视线顺着物件的边缘，慢慢移到下一处。',
  ],
  climax: [
    '两件东西靠得从未这样近。',
    '停顿只持续了一瞬，结果已经落定。',
    '所有安静的铺垫，都汇在这一下里。',
  ],
  ending: [
    '声响退去，物件仍停在原处。',
    '留下的痕迹，比开始更清楚。',
    '画面慢慢空下来，余下的部分交给光。',
  ],
}

// ---------- 纯具象画面内容库 ----------
// 画面描述只回答「镜框里具体有什么」；运镜、光线、景别、剪辑各自独立显示
// 每个景别 / 叙事阶段提供多套变体，配合双物件与 featured 建议项，保证全脚本镜头丰富不重复
const FRAMING_WITH_CHARACTER: Record<ShotSize, string[]> = {
  大远景: [
    '{setting}铺满画面，地平线与天际线横贯视野，{subject}仅为远景中一个极小的人形，{detail}散落其间',
    '辽阔的{setting}占据绝大部分画幅，{subject}位于远处的路径尽头，{prop}作为近处尺度参照',
    '从高处俯瞰{setting}的完整轮廓，{subject}与{prop}在开阔空间中形成明确的大小对照',
  ],
  远景: [
    '{setting}完整展开，{subject}立于画面中约占五分之一高度，{detail}位于中远处，地面与天空开阔',
    '{subject}沿{setting}的边缘行进，{prop}与{detail}在其身后依次排开，前后留有充足空间',
    '开阔的{setting}中，{subject}处于三分线附近，{prop}靠近前景，{detail}在中景层次分明',
  ],
  全景: [
    '{subject}从头到脚完整入画，立于{setting}之中，{prop}与{detail}分布在其周围',
    '{subject}全身立于{setting}中央偏左，{prop}在右侧前景，{detail}沿地面延伸向远处',
    '完整的{setting}包裹着{subject}全身，{prop}与{prop2}分列前后，脚下的地面清晰可见',
  ],
  中全景: [
    '{subject}自头部取至膝盖，{prop}处于身旁，{setting}与{detail}构成其身后完整空间',
    '画面取至{subject}膝部，{prop2}位于前景一角，{subject}身后是{setting}与{detail}的连续结构',
    '{subject}立于{prop}旁，膝盖以上完整入画，{detail}在其侧后方，{setting}铺展为背景',
  ],
  中景: [
    '{subject}自头部取至腰部，{prop}位于画面一侧，{detail}在其侧后方，{setting}铺陈于背景',
    '画面聚焦{subject}腰部以上，{prop2}摆在近处桌面或台面，{detail}从侧后方进入画框',
    '{subject}侧身处于中景，{prop}在其手持范围内，{setting}的局部结构与{detail}构成背景',
  ],
  中近景: [
    '{subject}自头部取至胸部，肩线与双手完整入画，{detail}位于身侧，背景可见{setting}的局部物件',
    '画面取至{subject}胸口，{prop}紧贴身前，{prop2}留在背景中，{setting}的纹理清晰可辨',
    '{subject}的肩部与双手占据中近景主体，{detail}在画面一侧，身后可见{setting}的具体陈设',
  ],
  近景: [
    '{subject}肩部以上填满画面，面部五官与手部清晰可辨，背景仅保留{setting}的局部结构',
    '{subject}的脸部与肩线占据画面中心，{prop}的一角贴近前景，背景是{detail}的模糊轮廓',
    '画面集中于{subject}肩部以上，{detail}与{prop2}作为背景细节，主体轮廓清晰独立',
  ],
  特写: [
    '{subject}的面部或手部占据整个画框，{detail}的纹理与边缘清晰可见',
    '画面仅留{subject}的手部与{prop}接触的局部，指节与物件表面质感分明',
    '{subject}眼眉与鬓角的局部填满画面，{detail}作为近旁细节一同入框',
  ],
  大特写: [
    '画面仅剩{subject}的指尖、眼角或瞳孔等单一局部，{detail}的表面纹理纤毫毕现',
    '极限放大{subject}手指与{prop}边缘接触的一瞬，表面纹路与颗粒清晰可辨',
    '画面收束于{subject}的瞳孔与睫毛局部，{detail}的细部在景深边缘隐约可见',
  ],
}

const FRAMING_NO_CHARACTER: Record<ShotSize, string[]> = {
  大远景: [
    '{setting}铺满画面，地平线与天际线横贯视野，{detail}构成微小尺度参照，{prop}散落其间',
    '辽阔的{setting}占据绝大部分画幅，{prop}与{detail}位于远处，前景留出大片空旷地面',
    '从高处俯瞰{setting}的完整轮廓，{prop2}与{prop}分列两侧，纵深关系清晰可辨',
  ],
  远景: [
    '{setting}完整展开，{detail}与{prop}位于中远处，建筑与地物形成清晰的前后位置关系',
    '{setting}的开阔全貌入画，{prop}靠近前景，{detail}沿中景横向排开，层次分明',
    '远处是{setting}的连绵结构，{prop2}与{prop}构成近中景的尺度对照',
  ],
  全景: [
    '{setting}的整体空间完整入画，{prop}与{detail}居于画面中心，地面与上方空间均完整保留',
    '{setting}的完整范围一览无余，{prop}位于中景偏右，{prop2}在左侧前景，{detail}分布其间',
    '画面容纳{setting}全貌，{detail}横贯中部，{prop}与{prop2}形成前后呼应',
  ],
  中全景: [
    '画面取景{setting}的中层区域，{prop}与{detail}构成主体，前后物体的位置关系清晰',
    '取景至{setting}的中段，{prop2}立于前景，{prop}与{detail}依次向纵深排布',
    '{prop}与{prop2}并列成为中全景主体，{detail}在其后方，{setting}的结构勾勒出空间边界',
  ],
  中景: [
    '画面集中于{prop}与{detail}的中等范围，周围可见{setting}的局部结构与物件',
    '{prop}居于中景中心，{prop2}位于一侧前景，{detail}在其后方，{setting}的局部清晰可辨',
    '画面聚焦{prop2}与{prop}的组合关系，{detail}从边缘进入画框，背景是{setting}的局部',
  ],
  中近景: [
    '画面聚焦{prop}的主体部分，{detail}紧邻其旁，{setting}的材质与形状清晰可辨',
    '{prop}填满中近景主体，{prop2}斜靠其侧，{detail}的纹理与边缘一同入框',
    '画面集中于{prop2}与{detail}的相邻关系，{setting}的局部结构在其后方展开',
  ],
  近景: [
    '画面被{prop}填满，{detail}的表面纹理与边缘形状占据视觉中心',
    '{prop}与{prop2}在近景中紧密相邻，{detail}的局部细节清晰呈现',
    '近景聚焦{prop2}的表面起伏，{detail}与{prop}的一角留在画面边缘',
  ],
  特写: [
    '画面集中于{detail}或{prop}的局部，表面纹理、边缘与形状清晰呈现',
    '画面收束于{prop}与{prop2}相接的细节，{detail}的质地纤毫可辨',
    '特写聚焦{detail}的一处局部，{prop}的边缘作为陪衬进入画框',
  ],
  大特写: [
    '画面极限放大{detail}的单一细节，如表面刻痕、纤维或颗粒，质感纤毫毕现',
    '极限放大{prop}表面的纹路与接缝，{detail}的细部在边缘若隐若现',
    '画面仅剩{prop2}的一处微小局部，其材质颗粒与边缘轮廓清晰可数',
  ],
}

const ARC_VISUAL_CONTENT: Record<Arc, { char: string[]; nochar: string[] }> = {
  opening: {
    char: [
      '{subject}位于画面三分线处，双脚一前一后，正朝{setting}深处迈步，随身物品与衣褶清晰可辨',
      '{subject}停在{prop}旁，一手轻搭其上，另一手自然垂落，头微微转向{setting}的纵深方向',
      '{subject}从画面一侧走入，{prop}在前景掠过，{detail}在其身后排布，动作从容连贯',
    ],
    nochar: [
      '{setting}的入口与通道清晰可见，{prop}静置在前景，画面中可数出明确的前中后三层物件',
      '{prop}与{prop2}沿{setting}的路径依次摆放，{detail}位于中景，空间秩序分明',
      '{setting}的边界与{detail}完整呈现，{prop}留在近处，画面留出大片空白区域',
    ],
  },
  development: {
    char: [
      '{subject}侧身停在{prop}旁，一只手搭在其表面，另一只手握着随身物件，头微微转向{detail}',
      '{subject}俯身靠近{prop2}，双手细致摆弄手中的物件，{detail}在其侧后方清晰可见',
      '{subject}沿{setting}缓步移动，经过{prop}时略微侧身，衣角与随身物件随动作轻摆',
    ],
    nochar: [
      '{prop}与{detail}按空间顺序前后排布，{setting}中的陈设与使用痕迹清晰可数',
      '{prop2}被移开一段距离，露出下方{detail}的纹理，{prop}静置在旁，位置关系明确',
      '{setting}中段的{prop}与{prop2}形成并列，{detail}在其后方，陈设层次清楚',
    ],
  },
  climax: {
    char: [
      '{subject}身体前倾、双臂抬起，正面朝向{prop}，衣摆与发丝随动作扬起，{detail}紧邻身侧',
      '{subject}快步上前一把抓住{prop2}，肩背挺直，{detail}与{prop}在近旁形成紧密对照',
      '{subject}转过身正对{setting}深处，双手握紧{prop}，{detail}位于脚边，姿态果断',
    ],
    nochar: [
      '{prop}与{detail}挨得比之前更近，周围的光线在这一处收拢',
      '{prop2}微微移位，{detail}紧邻其侧，{prop}留在近处衬着这一刻',
      '{prop}与{prop2}并肩停在{setting}中段，{detail}落在它们之间，像刚经历了一次靠近',
    ],
  },
  ending: {
    char: [
      '{subject}在{setting}中放缓脚步并驻足，双手收拢于身前，背对画面或侧身安静站立',
      '{subject}将{prop}轻轻放回原位，手部停留片刻后收回，{detail}留在身侧，姿态松弛',
      '{subject}靠在{prop2}旁，双手插于衣袋，侧脸朝向{setting}远端，画面归于安静',
    ],
    nochar: [
      '{setting}归于空旷，{prop}与{detail}留在原位，画面留出大片空白地面与天空',
      '{prop2}静置在{setting}中央，{detail}在其一侧，{prop}退至边缘，空间疏朗',
      '画面中仅余{prop}与{detail}前后相望，{setting}的地面与远处结构完整留白',
    ],
  },
}

export interface ConcreteVisualPlan {
  shotSize: ShotSize
  arc: Arc
  analysis: ThemeAnalysis
  hasCharacter: boolean
  seed: number
  offset: number
  usedSignatures: Set<string>
  featuredItems?: string[]
  forcedProp?: string
}

// 主题锚点句：把全片核心对象与核心行为按叙事阶段织入每一镜，多套变体降低模板感
const THEME_BEAT: Record<Arc, string[]> = {
  opening: [
    '{core}静静待在{setting}里，{action}还没开始，光先落在了它旁边',
    '{core}留在原处，周围的陈设还没动，{action}只差一个起头',
    '{setting}里最先看到的是{core}，它的边缘沾着一点刚落下的光',
  ],
  development: [
    '{core}附近多了些细微变动，{action}顺着这些痕迹一点点往前走',
    '{action}慢慢绕着{core}展开，边上的物件也跟着换了位置',
    '{core}旁新露出的一处细节，把{action}带向了下一步',
  ],
  climax: [
    '{action}在{core}处收拢，周围的一切都像屏住了呼吸',
    '{core}被推到最紧的一瞬，{action}终于落到了它身上',
    '这一下过后，{core}与旁边物件的距离再也回不到最初',
  ],
  ending: [
    '{action}停了下来，{core}仍留在{setting}里，像什么都没发生过，又像什么都变了',
    '{core}回到安静的位置，{action}留下的浅浅印记还在光里',
    '{setting}慢慢空下来，只有{core}旁的痕迹替这一刻作证',
  ],
}

export const PERSON_TRACE_PATTERN = /人物|她|他|双手|面部|身体|肩部|脚步|衣摆|发丝|指尖|瞳孔|腰部|膝盖|胸部/

export function buildConcreteVisualDetailed(plan: ConcreteVisualPlan): { description: string; signature: string } {
  const { shotSize, arc, analysis, hasCharacter, seed, offset, usedSignatures, featuredItems = [] } = plan
  const framings = (hasCharacter ? FRAMING_WITH_CHARACTER : FRAMING_NO_CHARACTER)[shotSize]
  const contents = ARC_VISUAL_CONTENT[arc][hasCharacter ? 'char' : 'nochar']
  let objects = Array.from(new Set([...featuredItems, ...analysis.props]))
  let forcedProp = plan.forcedProp
  let detail = analysis.detail
  // 无人物模式：剔除含人物痕迹的事物与措辞，确保画面绝对不出现人物
  if (!hasCharacter) {
    objects = objects.filter(o => !PERSON_TRACE_PATTERN.test(o))
    if (forcedProp && PERSON_TRACE_PATTERN.test(forcedProp)) forcedProp = undefined
    detail = detail.replace(/急促脚步/g, '散落纸屑')
    if (PERSON_TRACE_PATTERN.test(detail)) detail = '地面纹理与散落物件'
  }
  if (!objects.length) objects = [analysis.coreObject].filter(Boolean)
  const hash = (o: number) => Math.floor(Math.abs(Math.sin((seed + o * 37.13) * 12.9898) * 43758.5453))

  let description = ''
  let signature = ''
  for (let attempt = 0; attempt < 80; attempt++) {
    const f = (hash(offset * 13 + 1) + attempt) % framings.length
    const c = (hash(offset * 13 + 2) + Math.floor(attempt / framings.length)) % contents.length
    const p1 = forcedProp ? -1 : (hash(offset * 13 + 3) + attempt * 3) % objects.length
    const p2 = (hash(offset * 13 + 4) + attempt * 5 + 1) % objects.length
    const beats = THEME_BEAT[arc]
    const b = (hash(offset * 13 + 6) + Math.floor(attempt / beats.length)) % beats.length
    const sig = `${f}|${c}|${p1}|${p2}|${b}|${forcedProp || ''}`
    if (usedSignatures.has(sig)) continue
    const prop = forcedProp || objects[p1]
    const prop2 = objects[p2] === prop ? objects[(p2 + 1) % objects.length] : objects[p2]
    const fill = (s: string) => s
      .replace(/\{setting\}/g, analysis.setting)
      .replace(/\{detail\}/g, detail)
      .replace(/\{core\}/g, analysis.coreObject)
      .replace(/\{action\}/g, analysis.coreAction)
      .replace(/\{prop2\}/g, prop2)
      .replace(/\{prop\}/g, prop)
      .replace(/\{subject\}/g, analysis.subjectLook)
    description = `${fill(framings[f])}；${fill(contents[c])}；${fill(beats[b])}`.replace(/；；+/g, '；')
    if (forcedProp && !description.includes(forcedProp)) {
      description = `${description}；${forcedProp}置于前景或中景的清晰位置`
    }
    signature = sig
    usedSignatures.add(sig)
    break
  }
  if (!description) {
    const fill = (s: string) => s
      .replace(/\{setting\}/g, analysis.setting)
      .replace(/\{detail\}/g, detail)
      .replace(/\{core\}/g, analysis.coreObject)
      .replace(/\{action\}/g, analysis.coreAction)
      .replace(/\{prop2\}/g, objects[1] || objects[0])
      .replace(/\{prop\}/g, forcedProp || objects[0])
      .replace(/\{subject\}/g, analysis.subjectLook)
    description = `${fill(framings[0])}；${fill(contents[0])}；${fill(THEME_BEAT[arc][0])}`.replace(/；；+/g, '；')
    if (forcedProp && !description.includes(forcedProp)) {
      description = `${description}；${forcedProp}置于前景或中景的清晰位置`
    }
    signature = 'fallback'
  }
  return { description, signature }
}

export function buildConcreteVisual(
  shotSize: ShotSize,
  arc: Arc,
  analysis: ThemeAnalysis,
  hasCharacter: boolean,
  seed: number,
  offset: number
): string {
  return buildConcreteVisualDetailed({
    shotSize, arc, analysis, hasCharacter, seed, offset,
    usedSignatures: new Set(),
  }).description
}

// 画面描述自检：只允许具象可视内容，不得混入运镜 / 光线 / 抽象评价
const NON_CONCRETE_PATTERN =
  /运镜|机位|镜头|拍摄|推镜|拉镜|摇镜|跟拍|环绕|俯冲|光位|色温|逆光|侧光|布光|补光|光影|光照|曝光|调色|色调|影调|转场|特效|剪辑|旁白|台词|叙事|情绪|氛围|张力|节奏|美感|专业|贴合|视线引导|视觉隐喻|象征|影像调性|\{[^}]+\}/

export function isValidConcreteVisual(text: string): boolean {
  return text.length >= 24 && !NON_CONCRETE_PATTERN.test(text)
}

export function resolveStyleLook(style: VisualStyle): string {
  return style === '国风' || style === '水墨' ? '传统长衫、束发' : '贴合场景的现代装束'
}

