// 场景具体性引擎：把「可见对照 / 状态改变 / 差别一眼可见」等抽象万能句，
// 换成由主题与关键词本身派生的、镜头拍得到的具体物、具体动作、空间参照与结束状态。

import { extractNounPhrases, isConcreteNoun } from './wordClass'

// 规则达标但读起来「像 AI 写的」塑料句：不含可拍对象、动作或物理结果
export const GENERIC_CRAFT =
  /可见对照|可辨对照|状态改变|不合手|差别一眼可见|成为判断|实物依据|留在画面里|形成可见|形成对照|仍留在原来的位置|留在原来的位置|显出那一处|那一处不合|将就时|先前形成|前后一致|状态前后可对照|可见回应|可见变化|落在画面里|有所回落|静静停在原处|一前一后各自安稳|与相邻物件隔着一线距离|旁边的一点微小变动仍在延续|边缘的细纹在光里慢慢显出来|边缘顺着手势弯折|显出「[^」]+」的质地/

const GENERIC_GLOBAL = new RegExp(GENERIC_CRAFT.source, 'g')

// 意象质感库：仅当主题、关键词或道具中确实出现对应字时才启用，绝不凭空加设定
const TEXTURE: Array<[RegExp, string[]]> = [
  [/雨|积水|水痕|雪|湿/, [
    '积水映出的灯影被脚步搅散，水沿石缝退到一边',
    '屋檐滴下的水在地面排成一线，最后一滴停在台阶边缘',
    '袖口沾上的水珠顺着布纹滑落，在桌面洇出一小片深色',
  ]],
  [/霓虹|灯牌|街灯|路灯|招牌/, [
    '灯牌的红光落在湿路面上，车窗玻璃映出一道晃动的亮边',
    '灯管闪了一下，墙上的影子跟着断开又接上',
    '招牌的光扫过栏杆，金属边缘留下一道细亮的切线',
  ]],
  [/毛衣|羊毛|织物|布料|针织|围巾|衣|袖/, [
    '袖口的线头被指腹压平，衣料在衣架肩部留下一道浅折',
    '织物的罗纹被手指撑开又松开，折痕回到原来的位置',
    '衣摆掠过木凳边沿，绒毛在侧光里立起一小片',
  ]],
  [/怀表|钟|齿轮|指针|镊子|金属|螺丝/, [
    '齿轮的齿尖卡住又松开，指针在表盘上停了半格',
    '镊子夹住螺丝转了半圈，金属边缘蹭出一道细亮痕',
    '后盖的螺纹对齐后合拢，表蒙上留下一枚指印',
  ]],
  [/茶|咖啡|杯|汤|蒸汽|锅|瓷|水壶/, [
    '杯沿的热气贴着窗玻璃散开，杯底在桌面留下一圈水痕',
    '汤面的油花贴着碗边打转，勺柄斜靠在瓷沿上',
    '壶嘴的水线断在杯口，最后一滴落进液面散开',
  ]],
  [/木|椅|桌|凳|抽屉|门/, [
    '椅脚在地砖上刮出半寸浅痕，木纹里的旧漆翘起一小片',
    '抽屉拉到一半卡住，把手在木面上磕出一声短响',
    '门轴转到尽头停住，门缝在地面收成一道细线',
  ]],
  [/树|叶|花|草|露水|泥土|自然|苔/, [
    '叶背的露水滚到叶尖滴落，泥面上砸出一个小坑',
    '花瓣被风压低又弹回，枝条的影子在地面轻轻错开',
    '苔面被指尖按下去，松开后慢慢鼓回原状',
  ]],
  [/纸|书|信|笔记|报|墨/, [
    '纸角被压在书下翘起，折痕处的墨迹蹭到指腹',
    '信纸折过一道又摊平，边角的旧折痕仍留在原处',
    '书页翻到一半停住，纸边在指间翘成一道弧',
  ]],
  [/灯|台灯|窗|镜|玻璃/, [
    '窗框的影子横过桌面，正好截住摊开的那页纸',
    '镜面映出半截衣袖，边框的漆皮在角上翘起',
    '灯罩下的光收在桌面中央，杯子的影子向外拉长',
  ]],
]

export interface SpecificityContext {
  theme: string
  core: string
  focus: string
  supporting: string
  setting: string
  keywords: string[]
  seed: number
  hasCharacter: boolean
}

function pick<T>(list: T[], seed: number, offset: number): T {
  const r = Math.abs(Math.sin((seed + offset * 37.13) * 12.9898) * 43758.5453)
  return list[Math.floor(r) % list.length]
}

// 由题目实际词语生成一条可拍的物理细节，不引入题目没有的物件
export function concreteTexture(ctx: SpecificityContext, offset = 0): string {
  const pool = `${ctx.theme} ${ctx.keywords.join(' ')} ${ctx.core} ${ctx.focus} ${ctx.supporting} ${ctx.setting}`
  const matched = TEXTURE.find(([re]) => re.test(pool))
  if (matched) return pick(matched[1], ctx.seed, offset)

  const subject = isConcreteNoun(ctx.focus) ? ctx.focus : (isConcreteNoun(ctx.core) ? ctx.core : '')
  const reference = isConcreteNoun(ctx.supporting) && ctx.supporting !== subject
    ? ctx.supporting : ''
  if (subject && reference) {
    return pick([
      `${subject}贴着${reference}的边沿停住，接触处压出一道浅印`,
      `${subject}被挪开半寸，${reference}原来遮住的一角露了出来`,
      `${subject}与${reference}并排搁在${ctx.setting || '原处'}，两端留出一指宽的空隙`,
    ], ctx.seed, offset)
  }
  if (subject) {
    return pick([
      `${subject}被推到靠近窗光的一侧，底下的影子跟着移开`,
      `${subject}在${ctx.setting || '原处'}转过半圈，原先朝外的那一面转到眼前`,
      `${subject}停在原处，边缘留着被手碰过的一道浅痕`,
    ], ctx.seed, offset)
  }
  return `${ctx.setting || '现场'}的陈设各自停在原处，一处接触点留下可见的浅印`
}

// 只裁掉分句末尾连续的抽象尾巴，绝不抠句中词，也不丢主动作
function trimGenericTail(clause: string): string {
  const parts = clause.split(/[，,]/)
  while (parts.length > 1 && GENERIC_CRAFT.test(parts[parts.length - 1])) parts.pop()
  return parts.join('，').replace(/[，,]+$/, '').trim()
}

// 逐分句清理塑料句：真动作保留并裁去抽象尾巴，纯抽象分句整体替换为本题派生的完整可拍细节
export function concretizeShot(description: string, ctx: SpecificityContext): string {
  const clauses = description.split('；').map(s => s.trim()).filter(Boolean)
  const out: string[] = []
  let dropped = 0
  for (const clause of clauses) {
    if (!GENERIC_CRAFT.test(clause)) {
      out.push(clause)
      continue
    }
    const trimmed = trimGenericTail(clause)
    if (trimmed.length >= 8 && concreteMetrics(trimmed).verbs >= 1 && !GENERIC_CRAFT.test(trimmed)) {
      out.push(trimmed)
    } else {
      dropped++
    }
  }
  // 兜底：至少保留原镜一条实质分句，绝不把主动作清空
  if (!out.length && clauses.length) {
    out.push(trimGenericTail(clauses[0]) || clauses[0])
    dropped = Math.max(0, dropped - 1)
  }
  if (dropped === 0 && concreteMetrics(out.join('；')).nouns >= 2) return out.join('；')
  const count = Math.max(1, Math.min(2, dropped))
  const additions: string[] = []
  for (let k = 0; k < count; k++) {
    const texture = concreteTexture(ctx, k + dropped)
    if (!out.includes(texture) && !additions.includes(texture)) additions.push(texture)
  }
  return [...out, ...additions].join('；')
}

// 可量化具体度：具象名词数 + 可拍动作动词 + 塑料句惩罚
export function concreteMetrics(description: string): { nouns: number; verbs: number; generic: number; score: number } {
  const nouns = extractNounPhrases(description).filter(n => n.length >= 2 && isConcreteNoun(n)).length
  const verbs = (description.match(/(?:拿起|放下|推开|拉住|合上|拧开|按住|挪|放|推|拉|翻|折|滴|落|停|转|刮|压|撑|倒|走近|退开|绕开|掀|夹|扫过|蹭出|搅散|露出|卡住|松开|剪断|扣上|打开)/g) || []).length
  const generic = (description.match(GENERIC_GLOBAL) || []).length
  let score = 10
  if (generic > 0) score -= Math.min(5, generic * 2.2)
  if (nouns < 2) score -= 1.5
  if (verbs < 1) score -= 1.2
  return { nouns, verbs, generic, score: Math.round(Math.max(0, score) * 10) / 10 }
}
