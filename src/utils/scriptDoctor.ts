// 剧本医生闭环：评审官（六维评分 + P0/P1/P2 证据链问题卡）→ 修复器（最小改动 + 保护强项）→ 复诊
// 与知识层自检不同，本层负责「判断当前成稿是否成立、该先修什么、改完是否真的更好」。

import type { GenerateParams, Storyboard, ShotSize } from '../types'
import type { ThemeAnalysis } from './cinematography'
import { speechSimilarity, stripDialoguePrefix } from './dialogueCraft'
import { concreteMetrics, concretizeShot, GENERIC_CRAFT, type SpecificityContext } from './dramaticSpecificity'
import { meaninglessHits, narrationFitsShot, purgeMeaningless } from './meaningfulText'
import { applyKnowledgeUpgrade } from './filmKnowledge'
import { composeEditingNote, composeSoundTrack } from './productionDesign'
import { concreteTexture } from './dramaticSpecificity'
import { alignDurations } from './durationAlign'
import { resolveVideoCategory } from './videoCategories'
import { arcOf } from './storyboardEngine'

export type Severity = 'P0' | 'P1' | 'P2'
export type Dimension = '逻辑' | '叙事' | '视觉' | '节奏' | '声音' | '对白可拍性' | '具体度'

export interface DoctorIssue {
  id: string
  severity: Severity
  dimension: Dimension
  shot: number
  evidence: string
  consequence: string
  fix: string
}

export interface DoctorReport {
  score: number
  dimensions: Record<Dimension, number>
  issues: DoctorIssue[]
  protectedAssets: string[]
  rounds: number
}

const LITERARY_OR_META =
  /像事情才刚起头|把整处空间轻轻托住|却都跟着换了分量|先前安稳的次序悄悄松了一寸|连最浅的痕都显得郑重|替这一刻作证|守着被改动过的形状|把四周的安静也一并收住|被安在近处|隔着一层安静的距离|尚未出现|尚未满足需要|与需求之间的距离|空缺清楚可见|而非口播承诺|还需要更可靠的证据|核心物件|核心对象|核心行为|须落实|→/
const STOPWORDS = new Set(['的', '了', '在', '是', '与', '和', '把', '被', '一', '个', '上', '下', '里', '中', '旁', '前', '后', '着', '向', '从', '到', '时', '这', '那', '仍', '正', '正要', '出现', '画面'])
const CLOSE_SIZES: ShotSize[] = ['近景', '特写', '大特写']

const WEIGHT: Record<Severity, number> = { P0: 3, P1: 1.2, P2: 0.4 }

export const DOCTOR_DIGEST =
  '剧本医生闭环：评审与修改分离，先按证据定级 P0/P1/P2（P0 阻断交付、P1 显著削弱、P2 局部问题），每镜标注戏剧任务与状态变化；' +
  '按「证据→问题→后果→最小改法→复查标准」出改法卡，只做足够小的改动并改完复查；' +
  '保护已成立的人物关系、主角目标、关键动机、主题锚点与原文台词，不为制造冲突追加狗血反转；' +
  '具体物密度：删去无法验证的抽象形容词与「可见对照/状态改变」万能句，每镜写出可拍的具体物、动作动词、空间参照与结束状态；' +
  '同问题连续两次无改善即换实现或停手，不无限循环自检；结构合规但叙事平淡视为失败。'

function bigrams(text: string): Set<string> {
  const clean = text.replace(/[^一-龥A-Za-z0-9]/g, '')
  const out = new Set<string>()
  for (let i = 0; i < clean.length - 1; i++) {
    const pair = clean.slice(i, i + 2)
    if (!STOPWORDS.has(pair[0]) && !STOPWORDS.has(pair[1])) out.add(pair)
  }
  return out
}

function overlaps(a: string, b: string): number {
  const x = bigrams(a)
  const y = bigrams(b)
  let n = 0
  x.forEach(g => { if (y.has(g)) n++ })
  return n
}

function stddev(nums: number[]): number {
  if (nums.length < 2) return 0
  const mean = nums.reduce((a, b) => a + b, 0) / nums.length
  return Math.sqrt(nums.reduce((a, b) => a + (b - mean) ** 2, 0) / nums.length)
}

function protectedAssetsOf(params: GenerateParams, preserveSource: boolean): string[] {
  const items = [
    '首镜定场建立', '末镜状态闭合', '全片光源主方向一致',
  ]
  if (preserveSource) items.push('粘贴原文画面逐字保留', '原文台词与旁白逐字保留')
  else {
    if (params.theme.trim()) items.push(`主题锚点「${params.theme.trim()}」`)
    ;(params.selectedSuggestions || []).filter(Boolean).forEach(k => items.push(`关键词「${k}」实质落位`))
  }
  return items
}

// 评审官：只读诊断，不修改任何镜头字段
export function diagnoseStoryboard(
  sb: Storyboard,
  params: GenerateParams,
  preserveSource = false
): DoctorReport {
  const issues: DoctorIssue[] = []
  const shots = sb.shots
  const total = shots.length
  const add = (id: string, severity: Severity, dimension: Dimension, shot: number, evidence: string, consequence: string, fix: string) => {
    issues.push({ id, severity, dimension, shot, evidence: evidence.slice(0, 90), consequence, fix })
  }
  const mainLight = sb.globalVisual.lighting.split('；')[0]?.trim().slice(0, 10) || ''

  shots.forEach((shot, i) => {
    const tag = `第 ${i + 1} 镜`
    const text = `${shot.brief}${shot.description}`
    if (mainLight && shot.lighting.split('；')[0]?.trim().slice(0, 10) !== mainLight) {
      add('L01', 'P0', '声音', i + 1, `${tag}主光「${shot.lighting.split('；')[0]}」与全片不一致`, '跳光破坏同场空间连续性', '冻结主光方向，仅保留可见光源的局部变化')
    }
    if (shot.audio.split('；').filter(Boolean).length < 3) {
      add('S01', 'P0', '声音', i + 1, `${tag}声音栏不足三层`, '无法执行同期声、拟音与衔接', '补房间底噪、材质拟音与声画衔接')
    }
    if (!shot.editingTip || shot.editingTip.length < 12) {
      add('E01', 'P1', '逻辑', i + 1, `${tag}缺少明确剪辑理由`, '切点无因果依据，镜头可随意互换', '按连戏规则补定场/30°/动作接动作/视线匹配')
    }
    if (LITERARY_OR_META.test(text)) {
      add('C02', 'P0', '对白可拍性', i + 1, `${tag}画面含不可拍抽象句或技术标签`, '摄影机与 AI 生图无法复现', '删去抒情尾句与元叙述，只留可见动作与物件')
    }
    // 粘贴原文受保护，不按通用具体度标准评判
    if (!preserveSource) {
      if (GENERIC_CRAFT.test(shot.description)) {
        const m = shot.description.match(GENERIC_CRAFT)?.[0] || ''
        add('D01', 'P1', '具体度', i + 1, `${tag}含抽象万能句「${m}」`, '无具体物与物理结果，读起来像 AI 塑料句', '换成由主题与道具派生的具体动作、接触点与结束状态')
      }
      const metrics = concreteMetrics(shot.description)
      if (metrics.nouns < 2) {
        add('D02', 'P2', '具体度', i + 1, `${tag}具象名词不足两处`, '主体与空间参照不清，无法按图复现', '补本题已有的具体物件与参照位置')
      }
      const junk = meaninglessHits(`${shot.brief}${shot.description}`)
      if (junk.length) {
        add('D03', 'P1', '具体度', i + 1, `${tag}含无意义空转词「${junk[0]}」`, '元叙述与抽象标签占满画面栏，读起来空泛不可拍', '剪除空转分句，只留具体物件与动作')
      }
      const body = stripDialoguePrefix(shot.dialogue)
      if (body && (shot.dialogue.startsWith('旁白') || !sb.meta.hasCharacter)) {
        const fit = narrationFitsShot(body, {
          brief: purgeMeaningless(shot.brief) || shot.brief,
          description: purgeMeaningless(shot.description) || shot.description,
        })
        if (!fit.ok) {
          add('C03', 'P1', '对白可拍性', i + 1, `${tag}旁白${fit.reason}`, '声音与画面脱节，破坏可信度', '按本镜具体物件改写旁白或改为留白')
        }
      }
    }
    if (i === 0 && CLOSE_SIZES.includes(shot.shotSize)) {
      add('V01', 'P1', '视觉', i + 1, `${tag}以${shot.shotSize}开场`, '未先交代空间关系即切入细节', '首镜改为全景建立空间')
    }
    if (i >= 2 && shots[i - 1].shotSize === shot.shotSize && shots[i - 2].shotSize === shot.shotSize) {
      add('V02', 'P1', '视觉', i + 1, `第 ${i - 1}–${i + 1} 镜连续同一景别「${shot.shotSize}」`, '视觉层次停滞、易显跳切', '换景别或插入反应/细节镜头隔开')
    }
    if (i > 0) {
      const prev = shots[i - 1]
      const shared = overlaps(`${prev.brief}${prev.description}`, text)
      const hasReason = /定场|30°|动作接动作|出画入画|视线匹配|对白衔接|因果衔接/.test(shot.editingTip)
      if (shared === 0 && !hasReason && total >= 4) {
        add('L02', 'P0', '逻辑', i + 1, `${tag}与上镜无共同可见锚点且无衔接说明`, '因果链断裂，观众无法建立空间或动作承接', '补可见结果承接与剪辑理由')
      }
    }
  })

  // 全片级诊断
  if (total >= 3 && overlaps(shots[0].description, shots[total - 1].description) > 18) {
    add('N01', 'P2', '叙事', total, '首尾画面高度重合', '场景价值未发生翻转，故事原地打转', '交由人工或外接模型复核结尾新状态，不自动改写末镜以保护结局方向')
  }
  if (!preserveSource) {
    const selected = Array.from(new Set((params.selectedSuggestions || []).map(s => s.trim()).filter(Boolean)))
    const corpus = shots.map(s => `${s.brief}${s.description}${s.dialogue}`).join('')
    const missing = selected.filter(k => !corpus.includes(k))
    if (missing.length) {
      add('N02', 'P1', '叙事', 0, `已选关键词「${missing.join('、')}」未在任何镜头实质出现`, '用户输入被悬空，主题承诺未兑现', '按词性把缺词外化为可见物证、动作或环境细节')
    }
  }
  if (total >= 4) {
    const sigma = stddev(shots.map(s => s.duration))
    if (sigma < 0.6) {
      add('R01', 'P2', '节奏', 0, `全片时长标准差仅 ${sigma.toFixed(2)}s`, '节奏平均，缺少呼吸点与重音', '按景别与叙事阶段重新分配时长并保持总长不变')
    }
  }
  const spoken = shots.map(s => stripDialoguePrefix(s.dialogue)).filter(Boolean)
  // J/L-cut 只适用于相邻对白/反应；非相邻旁白不强行凑问题数量
  const adjacentSpeech = shots.some((s, i) => s.dialogue && i < total - 1 && shots[i + 1].dialogue)
  if (adjacentSpeech && !shots.some(s => /J-cut|L-cut/.test(s.audio))) {
    add('S02', 'P1', '声音', 0, `相邻镜头连续开口但无 J/L-cut`, '音画同帧硬切，对话显生硬', '在一处对白前后标注声音先入或延续')
  }
  const lines = spoken.map(s => s.replace(/[「」]/g, ''))
  for (let i = 0; i < lines.length; i++) {
    for (let j = i + 1; j < lines.length; j++) {
      if (speechSimilarity(lines[i], lines[j]) >= 0.45) {
        add('C01', 'P1', '对白可拍性', 0, `对白「${lines[i].slice(0, 18)}」与「${lines[j].slice(0, 18)}」语义重复`, '车轱辘话稀释信息量', '删去后一句，保留静默或具体动作')
        i = lines.length
        break
      }
    }
  }

  const dims: Record<Dimension, number> = {
    逻辑: 10, 叙事: 10, 视觉: 10, 节奏: 10, 声音: 10, 对白可拍性: 10, 具体度: 10,
  }
  issues.forEach(issue => { dims[issue.dimension] = Math.max(0, dims[issue.dimension] - WEIGHT[issue.severity]) })
  const dimensionCount = Object.keys(dims).length
  const score = Math.round(Object.values(dims).reduce((a, b) => a + b, 0) / dimensionCount * 10) / 10
  return { score, dimensions: dims, issues, protectedAssets: protectedAssetsOf(params, preserveSource), rounds: 0 }
}

// 修复器：只改诊断点名的最小范围；粘贴模式绝不改动原文画面、简述与台词
function repairResiduals(
  sb: Storyboard,
  report: DoctorReport,
  params: GenerateParams,
  analysis: ThemeAnalysis,
  preserveSource: boolean
): Storyboard {
  const shots = sb.shots.map(s => ({ ...s }))
  const category = resolveVideoCategory(sb.meta.videoCategory)
  const ids = new Set(report.issues.map(i => i.id))
  const mainLight = sb.globalVisual.lighting || ''

  shots.forEach((shot, i) => {
    if (ids.has('L01') && shot.lighting.split('；')[0]?.trim().slice(0, 10) !== mainLight.split('；')[0]?.trim().slice(0, 10)) {
      shot.lighting = mainLight
    }
    const next = i < shots.length - 1 ? shots[i + 1] : undefined
    if (ids.has('S02') && shot.dialogue && next?.dialogue && !/J-cut|L-cut/.test(shot.audio)) {
      shot.audio = composeSoundTrack({
        text: shot.description,
        arc: arcOf(shots.length === 1 ? 0 : i / (shots.length - 1)),
        setting: sb.meta.theme || '',
        shotSize: shot.shotSize,
        index: i,
        total: shots.length,
        hasDialogue: Boolean(shot.dialogue),
        nextHasDialogue: true,
        category,
      })
    }
  })

  if (preserveSource) return { ...sb, shots }

  shots.forEach((shot, i) => {
    if (ids.has('D03')) {
      const clean = purgeMeaningless(shot.description)
      if (clean) shot.description = clean
      const cleanBrief = purgeMeaningless(shot.brief)
      if (cleanBrief) shot.brief = `${cleanBrief.replace(/[。；;]+$/, '')}。`
    }
    if (ids.has('C03')) shot.dialogue = ''
    if (ids.has('D01') || ids.has('D02')) {
      const ctx: SpecificityContext = {
        theme: `${params.theme} ${(params.selectedSuggestions || []).join(' ')}`,
        core: analysis.coreObject,
        focus: analysis.coreObject,
        supporting: analysis.props[i % Math.max(1, analysis.props.length)] || '',
        setting: analysis.setting,
        keywords: [...(params.selectedSuggestions || []), ...analysis.props],
        seed: sb.globalVisual.seed + i * 17,
        hasCharacter: sb.meta.hasCharacter !== false,
      }
      shot.description = concretizeShot(shot.description, ctx)
    }
    if (ids.has('L02') || ids.has('E01')) {
      const prev = i > 0 ? shots[i - 1] : undefined
      const next = i < shots.length - 1 ? shots[i + 1] : undefined
      shot.editingTip = composeEditingNote({
        arc: arcOf(shots.length === 1 ? 0 : i / (shots.length - 1)),
        index: i,
        total: shots.length,
        size: shot.shotSize,
        move: shot.cameraMove,
        prevSize: prev?.shotSize,
        prevMove: prev?.cameraMove,
        prevText: prev?.description,
        text: shot.description,
        nextHasDialogue: Boolean(next?.dialogue),
      })
    }
    if (ids.has('V01') && i === 0) shot.shotSize = '全景'
    if (ids.has('V02') && i >= 2 && shots[i - 1].shotSize === shot.shotSize && shots[i - 2].shotSize === shot.shotSize) {
      shot.shotSize = CLOSE_SIZES.includes(shot.shotSize) ? '中景' : '近景'
    }
  })

  // 时长微调：在不改变总时长的前提下打破完全平均的节奏
  if (ids.has('R01') && shots.length >= 4) {
    const longest = shots.reduce((best, s, i) => s.duration > shots[best].duration ? i : best, 0)
    const shortest = shots.reduce((best, s, i) => s.duration < shots[best].duration ? i : best, 0)
    if (longest !== shortest && shots[longest].duration > 2 && Math.abs(longest - shortest) > 1) {
      shots[longest].duration -= 1
      shots[shortest].duration += 1
    }
  }
  void params
  return { ...sb, shots: alignDurations(shots, sb.meta.duration) }
}

// 完整闭环：最多 2 轮，复诊分数无实质提升即停手，避免越改越坏
export function runScriptDoctor(
  sb: Storyboard,
  params: GenerateParams,
  analysis: ThemeAnalysis,
  preserveSource = false
): { storyboard: Storyboard; report: DoctorReport } {
  let current = sb
  let report = diagnoseStoryboard(current, params, preserveSource)
  let prevScore = report.score
  for (let round = 1; round <= 2; round++) {
    const actionable = report.issues.filter(i => i.severity === 'P0' || i.severity === 'P1' || i.id === 'R01')
    if (!actionable.length) break
    const upgraded = applyKnowledgeUpgrade(current, params, analysis, preserveSource)
    const candidate = repairResiduals(upgraded.storyboard, report, params, analysis, preserveSource)
    const next = diagnoseStoryboard(candidate, params, preserveSource)
    // 停手条件：复诊未提升即回退本次改动，绝不越修越坏
    if (next.score <= prevScore) break
    current = candidate
    report = { ...next, rounds: round }
    prevScore = next.score
  }
  // 交付前卫生闸门：复诊回退也不得让无意义词与失据旁白回到成稿
  if (!preserveSource) {
    const hasCharacter = current.meta.hasCharacter !== false
    current = {
      ...current,
      shots: current.shots.map((shot, i) => {
        const cleanDesc = purgeMeaningless(shot.description)
        const desc = cleanDesc || concreteTexture({
          theme: `${params.theme} ${(params.selectedSuggestions || []).join(' ')}`,
          core: analysis.coreObject,
          focus: analysis.coreObject,
          supporting: analysis.props[i % Math.max(1, analysis.props.length)] || '',
          setting: analysis.setting,
          keywords: [...(params.selectedSuggestions || []), ...analysis.props],
          seed: current.globalVisual.seed + i * 23 + 3,
          hasCharacter,
        }, i)
        const cleanBrief = purgeMeaningless(shot.brief)
        const brief = cleanBrief || desc.split(/[；;，,]/)[0].slice(0, 40)
        const body = stripDialoguePrefix(shot.dialogue)
        const fit = /^旁白/.test(shot.dialogue)
          ? narrationFitsShot(body, { brief, description: desc })
          : { ok: !meaninglessHits(body).length, reason: '' }
        return {
          ...shot,
          brief: `${brief.replace(/[。；;]+$/, '')}。`,
          description: desc,
          dialogue: shot.dialogue && fit.ok ? shot.dialogue : '',
        }
      }),
    }
  }
  return { storyboard: current, report }
}
