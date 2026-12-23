import type { GlobalVisual, Shot, AspectRatio, CameraMove, ShotSize } from '../types'
import { CAMERA_MOVES, SHOT_SIZE_SPECS } from './cinematography'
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

// 元叙述/剧本逻辑类表述不应进入静态图像生成提示词，否则模型会画出「说明文字」或混叠多镜内容
const META_CLAUSE =
  /承接|上镜|前镜|下一镜|跨镜|全片|贯穿|因果|时空|叙事|影像服务于|主题为全片唯一核心|须贯穿|须落实|背景参考|核心对象「|核心行为「|镜头语言|角色台词|旁白|剪辑|转场|观众|严格统一/

function cleanClause(raw: string): string {
  return raw.replace(/^[，。；、\s]+|[，。；、\s]+$/g, '').trim()
}

function splitClauses(text: string): string[] {
  return text.split(/[；;]/).map(cleanClause).filter(Boolean)
}

const PERSON_CLAUSE = /人物|她|他|双手|面部|脚步|衣摆|发丝|指尖|瞳孔|腰部|膝盖|身影|人形/

// 画面简述优先级最高；画面描述只补充不重复、非元叙述的静态可见细节，消除两者冲突
function mergeVisualForPrompt(brief?: string, description = '', noCharacter = false): string {
  const filterClause = (c: string) =>
    c.length >= 4 &&
    !META_CLAUSE.test(c) &&
    !(noCharacter && PERSON_CLAUSE.test(c))
  const b = cleanClause(brief || '')
  const d = cleanClause(description || '')
  if (!b) return splitClauses(d).filter(filterClause).join('；')
  if (!d) return b
  const bClauses = splitClauses(b)
  const extra = splitClauses(d).filter(c =>
    filterClause(c) && !bClauses.some(bc => visualSimilarity(c, bc) >= 0.55)
  )
  return [b, ...extra.slice(0, 2)].join('；')
}

// 从全局视觉设定中只提取可直接入画的要素，剔除规则说明与元指令
function extractSceneAnchor(scene: string): string {
  const picked = splitClauses(scene)
    .filter(c => /^(叙事空间：|具体内容要求)/.test(c))
    .map(c => c.replace(/^(叙事空间：|具体内容要求（[^）]*）[：:]?\s*)/, ''))
  return picked.join('，').slice(0, 96)
}

function extractSubject(character: string): string {
  if (character.startsWith('无人物')) return '无人物，纯场景与物件，不出现任何人物、人脸、手部或人形剪影'
  const head = character.split(/[，,]/).map(cleanClause).filter(c => !META_CLAUSE.test(c))
  return head[0] || cleanClause(character).slice(0, 70)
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

export function buildPrompt(
  shot: Pick<Shot, 'shotSize' | 'cameraMove' | 'description'> & { brief?: string; lighting?: string },
  gv: GlobalVisual,
  aspectRatio: AspectRatio
): string {
  const noCharacter = gv.character.startsWith('无人物')
  const visual = mergeVisualForPrompt(shot.brief, shot.description, noCharacter)
  const sizeSpec = SHOT_SIZE_SPECS[shot.shotSize as ShotSize]
  const frameText = sizeSpec ? sizeSpec.frame.replace(/人物/g, '主体') : ''
  const scene = extractSceneAnchor(gv.scene)
  const subject = extractSubject(gv.character)
  const color = splitClauses(gv.colorTone).filter(c => !META_CLAUSE.test(c)).join('，').slice(0, 72)
  const lighting = splitClauses(shot.lighting || gv.lighting).filter(c => !META_CLAUSE.test(c)).join('，').slice(0, 72)
  const styles = gv.styleKeywords.slice(0, 6).join('、')
  const framing = [
    sizeSpec ? `${shot.shotSize}（${sizeSpec.en} / ${sizeSpec.abbr}，${frameText}）` : shot.shotSize,
    MOVE_FRAME[shot.cameraMove] || CAMERA_MOVES[shot.cameraMove as CameraMove]?.en || '',
    RATIO_MAP[aspectRatio],
  ].filter(Boolean).join('，')

  const coreParts = [visual || scene || subject]
  // 环境与人物外貌只在核心画面尚未表达时补充，避免重复描述造成画面冲突
  if (scene && !coreParts.some(p => visualSimilarity(p, scene) >= 0.5)) coreParts.push(`环境：${scene}`)
  if (subject && !noCharacter && !coreParts.some(p => visualSimilarity(p, subject) >= 0.5)) {
    coreParts.push(`主体：${subject}`)
  }
  const main = [
    `单帧静止画面：${coreParts.join('；')}`,
    `构图：${framing}`,
    lighting ? `光线：${lighting}` : '',
    color ? `色彩：${color}` : '',
    styles ? `画风：${styles}` : '',
  ].filter(Boolean).join('；')
  const constraints = [
    noCharacter ? '画面中不得出现任何人物、人脸、手部或人形剪影' : '',
    '不要文字、水印、字幕、分镜边框或多格拼贴',
    `${gv.negativePrompt.slice(0, 90)}，只呈现一个静止瞬间，画面元素与位置关系严格一致`,
  ].filter(Boolean).join('；')
  // 主画面优先、约束兜底，确保 URL 截断时也不会丢失负面与静止单帧约束
  return `${main.slice(0, 560)}；${constraints}`
}
