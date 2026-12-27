// 制作设计层：把「场景声音总谱、动作接动作剪辑、光源连续性」落实为逐镜可执行字段，
// 取代每镜雷同的机械音效前缀、随机轮换的剪辑特效与每镜独立挑光。

import type { ShotSize, CameraMove } from '../types'
import type { Arc } from './cinematography'
import type { VideoCategoryProfile } from './videoCategories'

export interface SoundContext {
  text: string
  arc: Arc
  setting: string
  shotSize: ShotSize
  index: number
  total: number
  hasDialogue: boolean
  nextHasDialogue: boolean
  category: VideoCategoryProfile
}

const ROOM_TONE: Array<[RegExp, string]> = [
  [/钟表|齿轮|指针|工作台/, '室内房间底噪与远处钟摆余响'],
  [/雨|积水|湿地|湿滑|屋檐/, '雨声与潮湿环境的连续底噪'],
  [/林|树|草|山|旷野|自然|花|叶/, '风穿枝叶与虫鸣的户外底噪'],
  [/厨房|锅|灶|汤|水汽|杯|餐/, '灶火与水汽的室内底噪'],
  [/站台|车|轨|街|巷|路口/, '空间风声与远处交通的连续底噪'],
  [/海|潮|水边|湖|河/, '水波拍岸与风声的连续底噪'],
  [/夜|街灯|霓虹|灯牌/, '夜间空旷环境底噪与远处人声'],
]

// 拟音优先由「动作」而不是静态材质决定，避免画面里提到金属却在做别的动作时错配音效
const ACTION_FOLEY: Array<[RegExp, string]> = [
  [/拧|旋|齿轮|转动|上弦/, '金属咬合与齿轮转动的细响'],
  [/推门|拉门|开门|关门|合上|门轴|抽屉/, '木件转动与合拢的低响'],
  [/翻|折|摊开|撕/, '纸页翻动与指腹摩擦的轻响'],
  [/倒|滴|溅|沸|舀|搅/, '液体流动与水面接触的细响'],
  [/走|奔跑|跑|脚步|追|退|转身/, '脚步节奏与衣料摩擦声'],
  [/拾|拿起|放下|搁|放回|提起|挪|摆|扣上/, '物件离面与落面的接触声'],
  [/敲|扣|按|拍|握|捏/, '指节与实物接触的短促实声'],
]

const MATERIAL_FOLEY: Array<[RegExp, string]> = [
  [/雨|积水|水|雪|冰|雾/, '水珠与湿面接触的细响'],
  [/纸|书|报|信封|笔记/, '纸页边缘摩擦的轻响'],
  [/金属|栏杆|铁|锁|钥|铜|镊子/, '金属边缘相碰的短促轻响'],
  [/木|门|桌|箱|椅|窗框|工作台/, '木件受力的低沉实声'],
  [/布|毛衣|衣|袖|帘|织物|围巾/, '织物展开与褶皱摩擦的窸窣声'],
  [/玻璃|窗|杯|瓶|瓷|碗|碟/, '器皿轻触的清脆声'],
]

const ACTION_VERB = /(拧开|打开|合上|关上|推开|拉住|拿起|放下|拾起|放回|翻过|按住|扶住|停住|转身|走近|退后|奔跑|抬起|松开|扣上|倒进|提起|挪开)/

export function composeSoundTrack(ctx: SoundContext): string {
  const room = ROOM_TONE.find(([re]) => re.test(ctx.setting))?.[1]
    || ROOM_TONE.find(([re]) => re.test(ctx.text))?.[1]
    || '与现场空间一致的环境底噪'
  let foley = ACTION_FOLEY.find(([re]) => re.test(ctx.text))?.[1]
    || MATERIAL_FOLEY.find(([re]) => re.test(ctx.text))?.[1]
    || (ctx.hasDialogue ? '同期人声与近处衣物细响' : '本镜动作对应的材质实声')
  // 声音景深随景别收放：特写突出近处实声，远景让环境底噪占主导
  if (['特写', '大特写'].includes(ctx.shotSize) && !ctx.hasDialogue) foley = `近景对型：${foley}`
  let transition: string
  if (ctx.nextHasDialogue && ctx.index < ctx.total - 1) {
    transition = 'J-cut：下一镜人声提前约 0.5 秒进入本镜尾'
  } else if (ctx.hasDialogue && (ctx.arc === 'development' || ctx.arc === 'ending')) {
    transition = 'L-cut：上一镜人声延续约 0.5 秒覆盖本镜起幅'
  } else if (ctx.arc === 'climax' && ['近景', '特写', '大特写'].includes(ctx.shotSize)) {
    transition = '近景实声突出，其余声部短暂收细以留重音'
  } else if (ctx.index === ctx.total - 1) {
    transition = '声场渐收：环境底噪延续至画面结束后自然淡出'
  } else {
    transition = '声画同步：实声起点与本镜动作接触点对齐'
  }
  return `${room}；${foley}；${transition}；${ctx.category.audioStyle}`
}

export interface EditContext {
  arc: Arc
  index: number
  total: number
  size: ShotSize
  move: CameraMove
  prevSize?: ShotSize
  prevMove?: CameraMove
  prevText?: string
  text: string
  nextHasDialogue: boolean
}

export function composeEditingNote(ctx: EditContext): string {
  const verb = ctx.text.match(ACTION_VERB)?.[0] || ''
  const prevVerb = (ctx.prevText || '').match(ACTION_VERB)?.[0] || ''
  if (ctx.index === 0) {
    return `定场建立（${ctx.size}）：先交代空间与主体位置，保留动作完整起止，为后续 180° 轴线与视线匹配留出依据`
  }
  if (ctx.prevSize === ctx.size) {
    return `机位换角度（${ctx.size}）：同景别相接易显跳切，本镜以${ctx.move}改变机位至少 30°，或插入反应/物件细节隔开`
  }
  if (verb && verb === prevVerb) {
    return `动作接动作：以「${verb}」的中段或接触瞬间为剪点跨镜延续，保持方向、速度与道具状态一致`
  }
  if (/(出画|入画|奔跑|追|驶过|穿过|左转|右转)/.test(`${ctx.prevText || ''}${ctx.text}`)) {
    return `出画入画方向：延续上镜运动方向，人物左出画则本镜右入画；保持速度、力道与轴线同侧，不在无动机处反转`
  }
  if (ctx.arc === 'climax' && ['近景', '特写', '大特写'].includes(ctx.size)) {
    return `节奏重音：在动作接触瞬间切入${ctx.size}，前一镜留足动作余量，关键处保留半秒静默`
  }
  if (ctx.prevSize && ['大远景', '远景', '全景', '中全景'].includes(ctx.prevSize) &&
    ['近景', '特写', '大特写'].includes(ctx.size)) {
    return `视线匹配：上镜视线或运动指向本镜细节，大跨度景别直接硬切，不做无动机叠化`
  }
  if (ctx.nextHasDialogue) {
    return `对白衔接：以${ctx.move}承接本镜动作，下一镜人声先入；避免音画同帧硬切`
  }
  return `因果衔接：承接上镜可见结果，剪点落在动作进行中，${ctx.move}与上镜运动方式保持一致`
}

// 光源出处与方向跨镜冻结：只允许可见光源产生的局部明暗随画面变化，避免每镜换一套主光
export function stabilizeLighting(adapted: string, globalLighting: string): string {
  const main = globalLighting.split('；')[0]?.trim() || adapted.split('；')[0]?.trim()
  const visualNotes = adapted.split('；').slice(1).map(s => s.trim()).filter(Boolean)
  const unique = Array.from(new Set(visualNotes))
  return [main, ...unique].filter(Boolean).join('；')
}
