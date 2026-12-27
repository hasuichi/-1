import type { AspectRatio, CameraMove, GlobalVisual, ShotSize, VideoCategory, VisualStyle } from '../types'
import {
  analyzeThemeDetailed,
  CAMERA_MOVES,
  formatLightingForArc,
  SHOT_SIZE_LIST,
  type Arc,
  type ThemeAnalysis,
} from './cinematography'
import { buildPrompt } from './prompt'
import { extractNounPhrases } from './wordClass'
import { resolveStyleProfile, type StyleProfile } from './styleProfiles'
import { resolveVideoCategory, type VideoCategoryProfile } from './videoCategories'
import { visualSimilarity } from './visualSanity'
import type { ScriptBeat } from './scriptPlanner'

// 把剧本书面语转成日常口语，去掉技术词与文学腔，只留「谁在用做什么、看到什么」
const BRIEF_PLAIN: Array<[RegExp, string]> = [
  [/一名[^，。；]*(?:的人物|人物)/g, '人物'],
  [/俯身|弯下腰|身体前倾/g, '低下身'],
  [/缓缓|慢慢|徐徐/g, '轻轻'],
  [/保持宽阔间距并静置不动/g, '安静地停着，彼此隔开'],
  [/间距收至最短|边缘几乎相接/g, '靠得很近'],
  [/留出大面积空白/g, '四周空着'],
  [/形成新的对照|形成明确呼应|位置关系随之改变|相对位置出现可辨变化/g, '位置变了'],
  [/留下可辨的痕迹|留下可见变化|留下痕迹/g, '留下印记'],
  [/位于画面一侧|位于远端/g, '在一旁'],
  [/映出一线冷光|泛起浅淡反光/g, '泛着微光'],
  [/空间关系完整可见|前后层次分明|层次清楚|位置分明|清晰可辨|位置明确|视觉中心|填满画面|前景与背景分明/g, ''],
  [/\{[^}]+\}/g, ''],
  [/；/g, '，'],
]

function plainLanguage(text: string, hasCharacter: boolean): string {
  let out = text
  for (const [re, rep] of BRIEF_PLAIN) out = out.replace(re, rep)
  if (!hasCharacter) out = out.replace(/^人物[，,]?/, '').replace(/人物|她|他|双手|面部|指尖|脚步/g, '')
  return out
    .replace(/[，,]{2,}/g, '，')
    .replace(/^[，,、\s]+|[，,、\s]+$/g, '')
    .replace(/^，|，$/g, '')
    .trim()
}

// 把书面分镜腔换成日常说法：先把术语/抽象词替换成具体物件与动作，再删构图套话与残句
const BRIEF_HUMAN_DICT: Array<[RegExp, string]> = [
  [/针织织物|针织衣料/g, '毛衣'],
  [/木质坐具|木质座椅|木制坐具/g, '木椅'],
  [/坐具|座椅/g, '椅子'],
  [/盛装器具|盛放器具|盛器/g, '杯子'],
  [/水平承托面|圆形承托面|承托面|支承面/g, '桌面'],
  [/静置于|静置在|静止于|静止在/g, '放在'],
  [/静置不动|静静停在原处|停稳在原处/g, '停着没动'],
  [/水汽|水蒸气/g, '热气'],
  [/被沿[^，。；]{0,6}边缘/g, '顺着边'],
  [/沿[^，。；]{0,6}边缘|沿边|顺着边缘/g, '在边上'],
  [/整齐的陈设里出现了一处极轻的偏移/g, '摆好的东西被挪了一点'],
  [/为了抹平偏移/g, '想把位置摆正'],
  [/另一件东西被牵动/g, '另一件也跟着动了'],
  [/偏移的源头终于被碰到/g, '终于找到了挪动的原因'],
  [/物件被重新安放，秩序换了定义/g, '东西重新摆好，位置跟开头不一样了'],
  [/置于开阔处/g, '放在空着的地方'],
  [/顺着这处[^，。；]{0,6}翻找/g, '顺着印子找'],
  [/被?(?:映出|照出)邻近的形状/g, '旁边亮了起来'],
  [/能印证旧事的东西/g, '能说明旧事的东西'],
  [/旧痕|浅痕/g, '旧印子'],
  [/与[^，。；]{1,10}之间留出匀称的空隙/g, '和旁边的隔开了点'],
  [/整齐的陈设|陈设/g, '摆好的东西'],
  [/极轻的偏移|偏移/g, '一点挪动'],
  [/一道细线|一道新痕|压在下面的旧痕/g, '一道印子'],
  [/物件/g, '东西'],
  [/缓缓升腾|轻轻升腾|慢慢升腾|升腾|袅袅升起/g, '冒出来'],
  [/缓缓散开|轻轻散开|慢慢散开|弥散|蔓延/g, '散开'],
  [/[^，。；]{0,6}(?:边缘外形|边缘轮廓|边线|轮廓|边缘)[^，。；]{0,4}(?:显出|呈现)(?:肌理|纹理|质感)/g, '边上能看出纹路'],
  [/在[^，。；]{0,8}(?:斜光|侧光|柔光|光照|逆光|光)[^，。；]*(?=，|。|；|$)/g, ''],
  [/显出肌理|显出纹理|呈现肌理|显出质感/g, '能看出纹路'],
  [/边缘外形|边缘轮廓|边线|轮廓|边缘/g, '边儿'],
  [/肌理|纹理|质感/g, '纹路'],
  [/形成前后两层|形成前后层次|叠成前后两层|前后两层|前后层次|层次分明/g, '一前一后'],
  [/与[^，。；]{1,10}形成[^，。；]{0,4}呼应|与[^，。；]{1,10}形成[^，。；]{0,4}对照/g, '和旁边的对着'],
  [/形成明确呼应|形成新的对照|形成明确对照|形成呼应|形成对照/g, ''],
  [/映出|倒映/g, '照出'],
  [/泛起一圈细纹|泛起细纹/g, '起了点波纹'],
  [/留白|空旷处/g, '空着的地方'],
  [/位于画面一侧|位于远端/g, '在一旁'],
  [/焦点|陪衬|母题|构图|景深|景别|光影|纵深|视觉中心|空间关系|位置关系|位置变化|材质层次|前后关系|位置被确认|位置明确|间距清楚|清晰可辨|层次清楚/g, ''],
]

// 纯构图套话残句：删掉后不留「在旁，、，位置变了」这类没头没尾的碎句
const BRIEF_EMPTY_CLAUSE = /^(?:在旁|旁边|一前一后|位置变了|停着没动|对着|和旁边的对着|空着的地方|边儿|四周空着|轻轻|慢慢|散开|冒出来|照出|泛着微光)$/
// 仅把「整句都是抽象术语」判为残句，不因为句子里出现「位置/关系」就丢弃整段叙事
const BRIEF_ABSTRACT_NOUN = /^(?:焦点|陪衬|母题|构图|景深|景别|光影|纵深|视觉中心|空间|位置|层次|关系|轮廓|肌理|偏移|陈设|秩序|源头|齐平|匀称|空隙|定义|牵动|抹平|一处|这道|另一件)(?:变了|清楚|明确|分明)?$/

function tidyBrief(text: string): string {
  return text
    .replace(/[。！？]+$/g, '')
    .replace(/轻轻慢慢|慢慢轻轻|轻轻轻轻/g, '轻轻')
    .split(/[，,；;、]/)
    .map(c => c.trim())
    .filter(c => c && c.length > 1 && !BRIEF_EMPTY_CLAUSE.test(c))
    .join('，')
    .replace(/[，,]{2,}/g, '，')
    .replace(/^[，,、\s]+|[，,、\s]+$/g, '')
    .trim()
}

export function humanizeBrief(text: string, hasCharacter: boolean): string {
  let processed = text
  for (const [re, rep] of BRIEF_HUMAN_DICT) processed = processed.replace(re, rep)
  let out = tidyBrief(plainLanguage(processed, hasCharacter))
  // 若替换掉术语后仍是抽象分镜腔，从已口语化的文本抽取具象名词，给出自然且随镜头变化的兜底句
  if (out.length < 5 || BRIEF_ABSTRACT_NOUN.test(out)) {
    const nouns = extractNounPhrases(processed)
      .filter(n => !BRIEF_ABSTRACT_NOUN.test(n) && !/放回|回原处|开阔处|空着的地方|置于/.test(n) && !/^(?:回|放|按|挪|翻|推|收|贴|先)/.test(n))
      .slice(0, 2)
    const seed = Array.from(text).reduce((sum, ch) => sum + ch.charCodeAt(0), 0)
    const templates = [
      (a: string, b: string) => (b ? `${a}和${b}换了位置` : `${a}被轻轻挪了一下`),
      (a: string, b: string) => (b ? `${a}被挪到了${b}旁边` : `${a}被轻轻挪了一下`),
      (a: string, b: string) => (b ? `${a}和${b}之间空出了一块地方` : `${a}放在空着的地方`),
    ]
    const tpl = templates[seed % templates.length]
    out = nouns.length ? tpl(nouns[0], nouns[1] || '') : '画面里的东西位置变了'
  }
  if (out.length > 45) {
    const firstClause = out.split(/[，,]/)[0]
    out = firstClause.length >= 6 ? tidyBrief(firstClause) : tidyBrief(out.slice(0, 44))
  }
  out = out.replace(/，?一名[^，。；]*$/, '').replace(/^[，,、\s]+|[，,、\s]+$/g, '')
  return out ? `${out.replace(/[。！？，,、\s]+$/, '')}。` : ''
}

// 画面简述：用一句通俗易懂的话解释「这一镜看到了什么」，不含专业术语，优先级最高
export function buildShotBrief(beat: ScriptBeat, hasCharacter: boolean): string {
  const clauses = beat.action.split(/[，；]/).map(s => s.trim()).filter(Boolean)
    .filter(c => !/空间关系完整可见|前后层次分明|层次清楚|位置分明|清晰可辨|位置明确/.test(c))
    .filter(c => hasCharacter || !/人物|人脸|手部|人形|剪影/.test(c))
  const simplified = clauses.map(c => plainLanguage(c, hasCharacter)).filter(Boolean)
  const outcome = plainLanguage(beat.effect.split(/[；;]/)[0] || '', hasCharacter)
  let brief = simplified[0] || plainLanguage(beat.focus, hasCharacter)
  if (simplified[1] && brief.length + simplified[1].length <= 32) {
    brief = `${trimEndPunctuation(brief)}，${trimEndPunctuation(simplified[1])}`
  } else if (outcome && outcome.length <= 20 && brief.length + outcome.length <= 34 && !brief.includes(outcome)) {
    brief = `${trimEndPunctuation(brief)}，${trimEndPunctuation(outcome)}`
  }
  // 关键词句段同样转为大白话，保证关键词落实到最高优先级画面但不出现书面腔
  const cue = plainLanguage((beat.keywordCue || '').replace(/^(?:作为日常细节先行铺垫|在关键节点发挥叙事作用)[：:]/, '').split(/[；;]/)[0], hasCharacter)
  if (cue && cue.length <= 26 && !brief.includes(cue) && (hasCharacter || !/人物|她|他|双手|面部|脚步|指尖/.test(cue))) {
    const merged = `${trimEndPunctuation(brief)}，${trimEndPunctuation(cue)}`
    brief = merged.length <= 40 ? merged : brief
  }
  brief = humanizeBrief(brief, hasCharacter)
  if (!brief || brief.length < 5) brief = humanizeBrief(simplified[0] || beat.focus, hasCharacter)
  return brief
}

const SIZE_CUES: Array<{ size: ShotSize; re: RegExp; weight: number }> = [
  { size: '大远景', re: /地平线|俯瞰|全貌|辽阔|整座|整片|城市|旷野|路径尽头/, weight: 3 },
  { size: '远景', re: /远处|中远处|开阔|纵深|街道|巷口|广场/, weight: 2 },
  { size: '全景', re: /从头到脚|全身|完整入画|完整空间|分布四周|整体空间|追逐|奔跑|快步/, weight: 3 },
  { size: '中全景', re: /膝盖|身旁|中层区域|并列为主体|追逐|奔跑|快步/, weight: 2 },
  { size: '中景', re: /俯身|停在|立于|靠近|查看|扶住|中等范围|居于中景/, weight: 2 },
  { size: '中近景', re: /胸口|肩线|紧贴身前|主体部分/, weight: 2 },
  { size: '近景', re: /肩部以上|面部|填满画面|视觉中心/, weight: 2 },
  { size: '特写', re: /手指|指尖|表面|边缘|纹路|倒影|水珠|接触|局部|接缝/, weight: 3 },
  { size: '大特写', re: /纤毫|颗粒|刻痕|极限放大|单一局部|一瞬/, weight: 2 },
]

// 景别主动迎合画面：根据简述与描述中的可见尺度线索选择景别
export function adaptShotSizeToVisual(
  visual: string,
  arc: Arc,
  profile: StyleProfile,
  category: VideoCategoryProfile,
  avoid?: ShotSize[]
): ShotSize {
  const both = profile.shotSizes.filter(s => category.shotSizes.includes(s))
  const candidates = both.length ? both : Array.from(new Set([...profile.shotSizes, ...category.shotSizes]))
  const pool = candidates.length ? candidates : SHOT_SIZE_LIST
  const arcBias: Record<Arc, ShotSize[]> = {
    opening: ['大远景', '远景', '全景'],
    development: ['中全景', '中景', '中近景'],
    climax: ['近景', '特写', '大特写'],
    ending: ['中景', '全景', '远景'],
  }
  const scored = pool.map(size => {
    const cue = SIZE_CUES.find(c => c.size === size)
    const score = (cue && cue.re.test(visual) ? cue.weight : 0) + (arcBias[arc].includes(size) ? 0.8 : 0)
    return { size, score }
  })
  scored.sort((a, b) => b.score - a.score)
  const nonRepeating = scored.find(x => !avoid?.includes(x.size))
  return (nonRepeating || scored[0]).size
}

const MOVE_CUES: Array<{ moves: CameraMove[]; re: RegExp; weight: number }> = [
  { moves: ['前跟', '后跟', '侧跟', '手持跟拍', '横移'], re: /追逐|奔跑|驶过|快步|经过|走入|移动|穿行/, weight: 4 },
  { moves: ['固定机位', '缓推', '缓拉', '横摇', '升降'], re: /静置|留在原位|停靠|空旷|安静|静止|驻足|平稳/, weight: 3 },
  { moves: ['缓推', '急推', '固定机位'], re: /聚焦|揭示|靠近|俯身|查看|接触/, weight: 2 },
  { moves: ['缓拉', '急拉', '固定机位', '横摇'], re: /归于|留白|远去|收束|回到安静/, weight: 2.5 },
]

// 镜头运动主动迎合画面与景别：运动方向与画面动作一致，且与最终景别适配
export function adaptCameraMoveToVisual(
  visual: string,
  shotSize: ShotSize,
  arc: Arc,
  category: VideoCategoryProfile,
  seed: number,
  offset: number,
  prevMove?: CameraMove
): CameraMove {
  const fitting = (Object.keys(CAMERA_MOVES) as CameraMove[])
    .filter(m => CAMERA_MOVES[m].fits.includes(shotSize))
  const hints = MOVE_CUES.filter(c => c.re.test(visual))
  const preferred = fitting.filter(m => category.cameraMoves.includes(m))
  // 当画面有明确运动线索时，允许跨分类引入与该景别适配的跟拍 / 横移，确保运镜迎合画面
  const motionHints = hints.filter(c => c.weight >= 4).flatMap(c => c.moves)
  const visualFitting = fitting.filter(m => motionHints.includes(m))
  const pool = visualFitting.length ? visualFitting : preferred.length ? preferred : fitting
  const close = shotSize === '特写' || shotSize === '大特写'
  const wide = shotSize === '大远景' || shotSize === '远景'
  const ranked = pool.map(m => {
    let score = 0
    hints.forEach(c => { if (c.moves.includes(m)) score += c.weight })
    if (motionHints.includes(m) && ['前跟', '后跟', '侧跟', '手持跟拍'].includes(m)) score += 0.5
    if (close && ['固定机位', '缓推', '缓拉'].includes(m)) score += 2
    if (wide && ['固定机位', '缓推', '横摇', '升降', '航拍俯冲'].includes(m)) score += 2
    if (arc === 'climax' && CAMERA_MOVES[m].tension >= 0.6) score += 1
    if (m === prevMove) score -= 4
    score += Math.abs(Math.sin((seed + offset * 37.13) * 12.9898)) * 0.2
    return { move: m, score }
  })
  ranked.sort((a, b) => b.score - a.score)
  return ranked[0].move
}

// 光线主动迎合画面：保持主光跨镜统一，按画面元素轮换补光位/光比与反射层次，不机械重复同一说明
export function adaptLightingToVisual(
  visual: string,
  analysis: ThemeAnalysis,
  arc: Arc,
  usedNotes?: Set<string>
): string {
  const base = formatLightingForArc(analysis.lightingSpec, arc)
  const candidates: string[] = []
  if (/灯牌|霓虹|路灯|窗灯|亮着|灯箱/.test(visual)) candidates.push('画面局部光源形成明确明暗对比')
  if (/积水|倒影|水面|水洼|湿滑|雨/.test(visual)) candidates.push('积水表面映出物件轮廓与倒影层次')
  if (/薄雾|清晨|黄昏|夕阳|雾气/.test(visual)) candidates.push('散射光柔和铺开，前中后景层次分明')
  if (/雪|夜色|夜/.test(visual)) candidates.push('冷调环境光统一铺陈，主光方向保持稳定')
  const fresh = usedNotes ? candidates.filter(n => !usedNotes.has(n)) : candidates
  const chosen = fresh.slice(0, 2)
  chosen.forEach(n => usedNotes?.add(n))
  return chosen.length ? `${base}；${chosen.join('；')}` : base
}

const BRIEF_NOISE = /前景|中景|后景|空间关系完整可见|前后层次分明|层次清楚|位置分明|清晰可辨|位置明确|视觉中心|填满画面|构图|光位|色温|景别|运镜|镜头|音效|转场|特效|参数|比例/

function trimEndPunctuation(text: string): string {
  return text.replace(/[。！？；，、\s]+$/g, '').trim()
}

// 从画面描述反推简单易懂的一句话简述（兼容旧数据与用户直接改描述的情况）
export function deriveBriefFromVisual(description: string, hasCharacter: boolean): string {
  const clauses = description
    .split(/[；。]/)
    .map(s => s.trim())
    .filter(s => s && !BRIEF_NOISE.test(s))
  const first = clauses[0] || ''
  const second = clauses.find((c, i) => i > 0 && c.length <= 24 && !/^此处/.test(c)) || ''
  let brief = first
    ? (second ? `${trimEndPunctuation(first)}，${trimEndPunctuation(second)}` : trimEndPunctuation(first))
    : ''
  if (!brief || brief.length < 4) {
    const nouns = extractNounPhrases(description).slice(0, 3)
    brief = nouns.length ? nouns.join('与') : trimEndPunctuation(description.replace(/[；，。]/g, ' '))
  }
  if (hasCharacter) brief = brief.replace(/一名[^，。；]*(?:的人物|人物)/, '人物')
  else brief = brief.replace(/^人物/, '')
  if (brief.length > 46) brief = trimEndPunctuation(first || brief)
  return humanizeBrief(brief, hasCharacter)
}

function bigrams(text: string): Set<string> {
  const clean = text.replace(/[^\u4e00-\u9fa5a-zA-Z0-9]/g, '')
  const set = new Set<string>()
  for (let i = 0; i < clean.length - 1; i++) set.add(clean.slice(i, i + 2))
  return set
}

const STATIC_SCENE = /路灯|街角|窗户|栏杆|地面|积水|墙面|石阶|灯牌|招牌|树木|门框|桌面|椅子|书箱|塑料布|雨幕|雾气|天空|地平线/
const MOTION_ACTION = /驶过|奔跑|追逐|移动|推开|关上|拿起|放下|转身|伸手|倾倒|跌落/

// 画面简述优先级最高：简述变化时，描述以简述为准并保留与之相容的具象细节
export function syncBriefToDescription(brief: string, description: string): string {
  const core = trimEndPunctuation(brief)
  if (!core) return description
  const keys = bigrams(core)
  const clauses = description
    .split(/[；。]/)
    .map(s => s.trim())
    .filter(s => s && s !== core)
  const related = clauses.filter(s => {
    const grams = bigrams(s)
    for (const g of grams) if (keys.has(g)) return true
    return false
  }).slice(0, 3)
  // 简述未提到的静态环境细节可补充，动作类细节在简述冲突时一律以简述为准
  const neutral = related.length < 3
    ? clauses.find(s => !related.includes(s) && STATIC_SCENE.test(s) && !MOTION_ACTION.test(s))
    : undefined
  const kept = neutral ? [...related, neutral].slice(0, 3) : related
  return kept.length ? `${core}；${kept.join('；')}` : core
}

export function buildPromptSuggestion(
  brief: string,
  shotSize: ShotSize,
  cameraMove: CameraMove,
  lighting: string,
  description: string
): string {
  const lead = trimEndPunctuation(brief || description)
  const clauses = description.split(/[；;。]/).map(s => s.trim()).filter(Boolean)
  const extra = clauses.filter(c => visualSimilarity(c, lead) < 0.65).slice(0, 2).join('；')
  const light = lighting.split(/[（；;]/)[0].trim()
  const base = `${lead}｜${shotSize}·${cameraMove}·${light}`
  return extra ? `${base}｜${extra}` : base
}

export type VisualChange = 'brief' | 'description' | 'shotSize' | 'cameraMove' | 'lighting' | 'prompt' | 'none'

export interface VisualLinkContext {
  theme: string
  mood?: string
  specificContent?: string
  videoCategory?: VideoCategory
  style?: VisualStyle
  customStyle?: string
  hasCharacter?: boolean
}

export interface VisualLinkFields {
  brief: string
  description: string
  shotSize: ShotSize
  cameraMove: CameraMove
  lighting: string
  prompt: string
  promptSuggestion: string
}

// 三级联动：画面简述 > 画面描述 > 画面提示词；景别 / 运镜 / 光线主动迎合画面
export function syncShotVisuals(
  current: VisualLinkFields,
  change: VisualChange,
  gv: GlobalVisual,
  aspectRatio: AspectRatio,
  ctx: VisualLinkContext,
  seed: number
): VisualLinkFields {
  let { brief, description, shotSize, cameraMove, lighting } = current
  const analysis = analyzeThemeDetailed(ctx.theme, ctx.mood, ctx.specificContent)
  const profile = resolveStyleProfile(ctx.style || '写实', ctx.customStyle)
  const category = resolveVideoCategory(ctx.videoCategory)

  if (change === 'brief') {
    description = syncBriefToDescription(brief, description)
  }
  if (change === 'description' && !brief.trim()) {
    brief = deriveBriefFromVisual(description, ctx.hasCharacter !== false)
  }
  if (change === 'brief' || change === 'description') {
    const visual = `${brief}；${description}`
    shotSize = adaptShotSizeToVisual(visual, 'development', profile, category)
    cameraMove = adaptCameraMoveToVisual(visual, shotSize, 'development', category, seed, 0)
    lighting = adaptLightingToVisual(visual, analysis, 'development')
  }
  return {
    brief,
    description,
    shotSize,
    cameraMove,
    lighting,
    prompt: buildPrompt({ brief, description, shotSize, cameraMove, lighting }, gv, aspectRatio, {
      theme: ctx.theme,
      specificContent: ctx.specificContent,
      mood: ctx.mood,
    }),
    promptSuggestion: buildPromptSuggestion(brief, shotSize, cameraMove, lighting, description),
  }
}
