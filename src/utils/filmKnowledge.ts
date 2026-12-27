// 影视与影像创作核心知识库（由公开编剧、导演、剪辑、分镜与 AI 提示词工程共识蒸馏）
// 与纯提示词不同，本文件同时提供「程序可直接执行的诊断与修复规则」，让本地引擎也具备专业判断力。

import type { ShotSize, Storyboard } from '../types'
import type { ThemeAnalysis } from './cinematography'
import type { GenerateParams } from '../types'
import { keywordUsage } from './narrativeSpine'
import { concreteMetrics, concreteTexture, concretizeShot, type SpecificityContext } from './dramaticSpecificity'
import { meaninglessHits, narrationFitsShot, purgeMeaningless, shotObjectAnchors } from './meaningfulText'
import { composeEditingNote, composeSoundTrack, stabilizeLighting } from './productionDesign'
import { arcOf } from './storyboardEngine'
import { classifyKeywordAngle } from './suggestions'
import { resolveVideoCategory } from './videoCategories'
import {
  BAD_SPEECH,
  composeStoryboardDialogue,
  dialogueBudget,
  type DialogueInput,
  EMOTION_LABEL,
  normalizeSpeech,
  speechGroups,
  speechMotifs,
  speechRepeatsPicture,
  speechStems,
  speechSimilarity,
  stripDialoguePrefix,
} from './dialogueCraft'

export interface CoreConcept {
  id: string
  name: string
  rule: string
  layer: '结构' | '人物' | '场景' | '对白' | '类型' | '分镜' | '视听' | '剪辑' | 'AI提示词'
}

// 覆盖本领域约 80% 高频共识概念的压缩索引：供提示词注入与本地规则检索共用
export const CORE_CONCEPTS: CoreConcept[] = [
  { id: 'beat', name: '节拍', rule: '动作与反应的最小交换，是结构的原子', layer: '结构' },
  { id: 'scene-turn', name: '场景价值翻转', rule: '场景首尾价值极性必须不同，否则只是交代信息的水场', layer: '结构' },
  { id: 'sequence', name: '序列', rule: '若干场景合成一次中等转折，逐级抬高冲击', layer: '结构' },
  { id: 'three-act', name: '三幕结构', rule: '建置 25% / 对抗 50% / 解决 25%，比例是锚点不是公式', layer: '结构' },
  { id: 'five-parts', name: '五部分设计', rule: '激励事件→进展纠葛→危机→高潮→结局，缺一不可', layer: '结构' },
  { id: 'inciting', name: '激励事件', rule: '前 25% 内打破平衡，迫使主角出手', layer: '结构' },
  { id: 'gap', name: '鸿沟与转折', rule: '预期结果与现实结果裂开一道缝，迫使人物以更大赌注再次行动', layer: '结构' },
  { id: 'crisis', name: '危机必备场景', rule: '静态时刻里必须做出全片关键抉择，情感高点', layer: '结构' },
  { id: 'climax', name: '高潮', rule: '由危机激发的不可撤回行动，不是台词宣告', layer: '结构' },
  { id: 'control-idea', name: '主控思想', rule: '价值加原因的一句话，由结局价值确立', layer: '结构' },
  { id: 'beat-sheet', name: '十五节拍表', rule: '开场画面→主题陈述→铺垫→催化剂→争论→进入二幕→B故事→游戏→中点→逼近→一无所有→暗夜→进入三幕→结局→终场镜像', layer: '结构' },
  { id: 'mirror', name: '终场镜像', rule: '结尾以开篇物件的不同状态呼应，证明变化', layer: '结构' },
  { id: 'open-closed', name: '大情节与小情节', rule: '大情节单一主角因果闭合；小情节内在冲突、开放式结局', layer: '结构' },
  { id: 'pacing-wave', name: '松紧交替', rule: '安稳积攒情绪、突发矛盾爆发，不可持续紧绷或长久平淡', layer: '结构' },
  { id: 'surface-desire', name: '表层欲望', rule: '肉眼可见的具体追求，驱动情节', layer: '人物' },
  { id: 'deep-need', name: '深层需求', rule: '潜意识渴求，常与表层欲望矛盾，决定人物真相', layer: '人物' },
  { id: 'choice-under-pressure', name: '压力下选择', rule: '人物真相只由高风险时刻的选择验证', layer: '人物' },
  { id: 'arc', name: '人物弧光', rule: '价值本性的翻转，须由对应事件触发，不能凭空改变', layer: '人物' },
  { id: 'four-forces', name: '四类对抗力量', rule: '他人、性格缺陷、环境世道、内心道德挣扎', layer: '人物' },
  { id: 'three-conflicts', name: '三层冲突', rule: '内心、人际、外部环境叠加构成剧情引擎', layer: '人物' },
  { id: 'goal-obstacle', name: '目标与阻力', rule: '谁发起、要什么、挡在前面的是什么；无阻力即「一顺」', layer: '场景' },
  { id: 'exposition', name: '信息织入', rule: '只为交代信息的场景应删去，把信息织入冲突场景', layer: '场景' },
  { id: 'subtext', name: '潜台词', rule: '嘴上说的与心里想的不一致，张力由此产生', layer: '对白' },
  { id: 'subtext-dodge', name: '潜台词绕开一半', rule: '先写角色真正想说的，再绕开一半出口；想说「别走」，说的是「你把伞落这儿了」', layer: '对白' },
  { id: 'visual-first', name: '以画面为先', rule: '能用画面讲就不用台词；对白是遗憾的第二选择', layer: '对白' },
  { id: 'dialogue-three', name: '对白三原则', rule: '简短精炼、贴合人设、暗藏深意；每句须推进冲突、暴露人物、制造悬念或埋设伏笔，否则删去', layer: '对白' },
  { id: 'voice-register', name: '人物语域', rule: '遮住名字仍能分辨谁在说话；口语短句、符合身份处境与前后关系，不写说明书和情绪标签', layer: '对白' },
  { id: 'vo-invisible', name: '旁白只补不可见', rule: '旁白讲「为什么、之后怎样」，对照画面删去一切重叠；强画面与关键时刻保持无词', layer: '对白' },
  { id: 'silence-beat', name: '留白与停顿', rule: '不为凑数逐镜配词，关键处用沉默与动作传递；长短交替，不连续堆叠台词', layer: '对白' },
  { id: 'speech-dedup', name: '台词语义去重', rule: '同一句法、同一套话母题全片至多一次；按语义而非字面比对，杜绝车轱辘话', layer: '对白' },
  { id: 'genre-contract', name: '类型契约', rule: '先满足类型惯例，再以变奏超越期待', layer: '类型' },
  { id: 'genre-mix', name: '混合类型', rule: '当代主流是类型模块组合（悬疑+情感、纪实+科普）', layer: '类型' },
  { id: 'one-shot-one-task', name: '一镜一任务', rule: '一镜只承载一个主要动作或一次信息变化，新增视觉重点即切镜', layer: '分镜' },
  { id: 'four-watch-questions', name: '分镜四问', rule: '看谁、做什么、什么空间关系、此刻最该注意什么', layer: '分镜' },
  { id: 'show-not-tell', name: '只写可见', rule: '写外化动作与物件，不写「他很害怕」等心理标签', layer: '分镜' },
  { id: 'continuity-card', name: '连续性与资产卡', rule: '固定角色/场景/道具描述与位置朝向，跨镜沿用同一称呼', layer: '分镜' },
  { id: 'shot-size-ews', name: '大远景/远景', rule: '交代宏观尺度与环境位置关系', layer: '视听' },
  { id: 'shot-size-fs', name: '全景', rule: '全身与完整环境，确立人物与空间关系', layer: '视听' },
  { id: 'shot-size-ms', name: '中景', rule: '膝以上，承载动作与互动的主干', layer: '视听' },
  { id: 'shot-size-cu', name: '近景/特写', rule: '放大表情、材质与决定性的细节重音', layer: '视听' },
  { id: 'angle-height', name: '机位高度', rule: '平视=平等；仰拍=威压分量；俯拍=交代环境、削弱主体', layer: '视听' },
  { id: 'composition', name: '构图注意力', rule: '三分法/居中对称/引导线/前后景层次/视线与运动空间牵引视线', layer: '视听' },
  { id: 'light-source', name: '光源有出处', rule: '主光、辅光、轮廓光；窗、灯、招牌等须有可见来源且跨镜稳定', layer: '视听' },
  { id: 'color-consistency', name: '色调一致', rule: '全场统一主辅色与色温，避免每镜换色', layer: '视听' },
  { id: 'camera-motivation', name: '运动要有理由', rule: '推近带向领悟，拉远揭示被藏信息，横移同行，固定给凝视', layer: '视听' },
  { id: 'zoom-vs-dolly', name: '变焦与位移', rule: '变焦只改取景，物理位移改透视，提示词须写清透视变化', layer: '视听' },
  { id: 'sound-three', name: '声音三层', rule: '对白、音乐、效果；声音缝合蒙太奇切碎的时间', layer: '视听' },
  { id: 'sound-bridge', name: '声音先入', rule: '画外声提前引出下一镜，用 J/L-cut 完成转场', layer: '视听' },
  { id: 'room-tone', name: '房间底噪与拟音对型', rule: '逐镜标环境与材质实声，拟音随戏、年代、景别调整，不把声音全留后期', layer: '视听' },
  { id: 'sound-perspective', name: '声音景深匹配', rule: '对白与实声的距离感随景别变化，特写收细局部拟音以示强调', layer: '视听' },
  { id: 'rule-180', name: '180 度轴线', rule: '摄影机留在动作轴线同侧，左右位置与视线稳定；有意越轴需可见调度', layer: '剪辑' },
  { id: 'neutral-reset', name: '中性镜头重建轴线', rule: '越轴须靠骑轴/全景空镜、机位运动或转身动势过渡，不能靠水平翻转掩盖', layer: '剪辑' },
  { id: 'rule-30', name: '30 度规则', rule: '相邻同主体机位夹角不小于 30 度，避免跳切', layer: '剪辑' },
  { id: 'eyeline', name: '视线匹配', rule: '看的人→所看之物→反应，建立空间因果', layer: '剪辑' },
  { id: 'match-action', name: '动作接动作', rule: '用动作的连贯接点掩盖剪切，保持运动方向、速度与道具状态', layer: '剪辑' },
  { id: 'action-handle', name: '动作余量与切点', rule: '每镜留起止余量，剪点落在动作中或接触瞬间，不切在膝腰腕踝等关节处', layer: '剪辑' },
  { id: 'exit-direction', name: '出画入画方向', rule: '左出画则下镜右入画或同向延续，无动机不反转运动方向', layer: '剪辑' },
  { id: 'executable-brief', name: '执行信息优先', rule: '画面描述写可拍的名词与动词，删去抽象形容、心理标签与文学抒情尾句', layer: '分镜' },
  { id: 'four-coverage', name: '四镜头覆盖', rule: '全景交代、中景进入、近景主体、特写抓细节', layer: '剪辑' },
  { id: 'murch-six', name: '默奇剪辑六法则', rule: '权重依次为：情感 > 故事 > 节奏 > 眼神 > 2D 轴线 > 3D 空间', layer: '剪辑' },
  { id: 'montage', name: '蒙太奇关系', rule: '镜头相接产生新意义，节奏由情绪和信息接收量决定', layer: '剪辑' },
  { id: 'frame-rate', name: '帧率与快门', rule: '24fps + 180°快门（约 1/48s）为电影质感锚点，快门决定拖影与动作干脆度', layer: '视听' },
  { id: 'prompt-3layer', name: '提示词三层', rule: '内容层（主体+动作+场景+道具）/ 风格层（光影+色调+画风）/ 技术层（景别+运镜+焦段）分开写', layer: 'AI提示词' },
  { id: 'prompt-order', name: '四要素时序', rule: '主体→场景→动作→镜头，动作按发生顺序逐件写', layer: 'AI提示词' },
  { id: 'prompt-skeleton', name: '形容词剥离自检', rule: '划掉全部形容词后，名词与动词仍能构成完整画面', layer: 'AI提示词' },
  { id: 'prompt-single-move', name: '单一运镜指令', rule: '每 10 秒最多 1 个主运镜，禁止「推近同时环绕再拉远」', layer: 'AI提示词' },
  { id: 'prompt-no-conflict', name: '无冲突指令', rule: '一镜内禁止同时要求「快速旋转」与「静止特写」等互斥目标', layer: 'AI提示词' },
  { id: 'subject-consistency', name: '主体一致性', rule: '角色卡/场景卡/道具表冻结，同一实体用同一称呼与描述，固定项与可变项分离', layer: 'AI提示词' },
  { id: 'negative-prompt', name: '负向约束', rule: '明确排除崩坏、文字乱码、多余肢体、主题无关物件', layer: 'AI提示词' },
  { id: 'change-scope', name: '变化幅度控制', rule: '每镜变化元素控制在 1–2 个，写明幅度、速度、方向', layer: 'AI提示词' },
]

export const KNOWLEDGE_DIGEST = CORE_CONCEPTS.map(c => `${c.name}：${c.rule}`).join('；')

// 本地可执行的诊断与修复规则：让程序在不调用外接模型时也能按专业知识自检改错
export interface KnowledgeIssue {
  shot: number
  rule: string
  detail: string
  fixed: boolean
}

const JARGON_BRIEF = /焦点|陪衬|母题|构图|景深|景别|光影|纵深|视觉中心|层次清楚|位置明确|清晰可辨|间距清楚|叙事|张力|氛围感|情绪价值/
const MULTI_ACTION = /^[^\n]*，[^\n]*，[^\n]*，[^\n]*，/
const WIDE_SIZES: ShotSize[] = ['大远景', '远景', '全景', '中全景']
const CLOSE_SIZES: ShotSize[] = ['近景', '特写', '大特写']

function tidyText(text: string): string {
  return text.replace(/[，。；、\s]+$/, '').replace(/，{2,}/g, '，').trim()
}

function splitClauses(text: string): string[] {
  return text.split(/[；;]/).map(s => s.trim()).filter(Boolean)
}

// 相关性锚点：主题核心 + 主题词 + 具体内容词 + 全部已选关键词
function relevanceAnchors(params: GenerateParams, analysis: ThemeAnalysis): string[] {
  return Array.from(new Set([
    analysis.coreObject,
    params.theme.trim(),
    analysis.coreObject,
    ...analysis.themeTokens,
    ...analysis.specificItems,
    ...(params.specificContent ? extractAnchorNouns(params.specificContent) : []),
    ...(params.selectedSuggestions || []),
  ])).map(s => s.trim()).filter(s => s.length >= 2)
}

function extractAnchorNouns(text: string): string[] {
  return text.split(/[，。；、,.;\s的与和及在把被向从为]+/).filter(s => s.length >= 2 && s.length <= 8)
}

// 按词性把关键词转成可入画、且不违和的具体句段
function visibleKeywordClause(term: string, shot: Storyboard['shots'][number], analysis: ThemeAnalysis, hasCharacter: boolean): string {
  void classifyKeywordAngle(term)
  const supporting = shotObjectAnchors({ brief: shot.brief, description: shot.description })[0] || analysis.coreObject
  return keywordUsage(term, analysis.coreObject, supporting, analysis, hasCharacter, Number(shot.no) || 0, '自然落在画面中')
}

// 清除「把毛衣放回毛衣旁」「它跟前」「一名穿轻便」等自指、代词与截断病句
function cleanWritingArtifacts(
  shot: Storyboard['shots'][number],
  core: string,
  hasCharacter: boolean
): boolean {
  const fix = (raw: string, isBrief: boolean): string => {
    let out = raw
    if (isBrief) {
      out = out.replace(/一名[^，。；]*(?:的人物|人物)/g, '人物').replace(/，?一名[^，。；]*$/, '')
    }
    if (!hasCharacter) out = out.replace(/人物|一名[^，。；]*(?:的人物|人物)|她|他|双手|面部|指尖|脚步/g, '')
    if (core.length >= 2) {
      out = out
        .replace(new RegExp(`(把|将)${core}([^，；。]{0,8})(?:放回|挪到|带到|移到)${core}(?:旁|近旁|跟前|一侧)?`, 'g'), `$1${core}$2放稳`)
        .replace(new RegExp(`${core}([^，；。]{0,8})与${core}依次安置`, 'g'), `${core}$1安置停稳`)
        .replace(new RegExp(`${core}轻轻放回${core}旁`, 'g'), `${core}轻轻放稳`)
        .replace(/放回它旁|送到它跟前|它处于|它停在/g, m => m.replace('它', core))
    }
    return out
      .replace(/(前|上|中|下|旁|里|内|外)(里)/g, '$1')
      .replace(/[，,]{2,}|；；+/g, '，')
      .replace(/^[，,、；;\s]+|[，,、；;\s]+$/g, '')
      .trim()
  }
  const brief = fix(shot.brief, true)
  const description = fix(shot.description, false)
  if (brief === shot.brief && description === shot.description) return false
  shot.brief = brief ? (brief.endsWith('。') ? brief : `${brief}。`) : `${core}在画面中清楚可见。`
  shot.description = description || shot.description
  return true
}

function composeStructuredPrompt(shot: Storyboard['shots'][number], sb: Storyboard, params: GenerateParams, core: string, mainTone: string): void {
  const briefCore = shot.brief.replace(/。$/, '')
  const extraClauses = splitClauses(shot.description).filter(c => c && !briefCore.includes(c.slice(0, 10)))
  const content = `${params.theme}中的${core}；${briefCore}${extraClauses.length ? `；${extraClauses[0]}` : ''}`
  const style = `${params.style}${params.customStyle ? `·${params.customStyle}` : ''}；${mainTone}；${shot.lighting}`
  const tech = `${shot.shotSize}；${shot.cameraMove}；${params.aspectRatio}画幅；24fps 电影感`
  const negative = `避免：${sb.globalVisual.negativePrompt}`
  shot.prompt = `画面内容：${content}。视觉风格：${style}。镜头技术：${tech}。${negative}`
  shot.promptSuggestion = `${briefCore}（${shot.shotSize}·${shot.cameraMove}·${shot.lighting}）`
}

// 对白 / 旁白全片通读自检：必要性、语义去重、声画不重述、语域与留白
function auditDialogueTrack(
  shots: Storyboard['shots'],
  sb: Storyboard,
  params: GenerateParams
): KnowledgeIssue[] {
  const issues: KnowledgeIssue[] = []
  const hasCharacter = sb.meta.hasCharacter !== false
  const budget = dialogueBudget(sb.meta.videoCategory, shots.length, hasCharacter)
  const motifCap = shots.length > 10 ? 3 : 2
  const motifs = new Map<string, number>()
  const stems = new Set<string>()
  const groups = new Set<string>()
  const accepted: string[] = []
  let spoken = 0
  let streak = 0
  const allowOpeningVoice = !hasCharacter && /纪录片|教程科普|宣传片|短视频|Vlog|广告/.test(sb.meta.videoCategory)

  shots.forEach((shot, i) => {
    const raw = (shot.dialogue || '').trim()
    if (!raw) { streak = 0; return }
    const prefix = /^台词\s*[：:]/.test(raw) ? '台词' : /^旁白\s*[：:]/.test(raw) ? '旁白' : ''
    const body = stripDialoguePrefix(raw)
    const reject = (rule: string, detail: string) => {
      issues.push({ shot: i + 1, rule, detail, fixed: true })
      shot.dialogue = ''
      streak = 0
    }
    if (!body) { reject('留白与停顿', `第 ${i + 1} 镜对白为空壳`); return }
    if (i === 0 && shots.length >= 3 && !allowOpeningVoice) {
      reject('定场建立/以画面为先', '第 1 镜应先建立空间与动作，不在起幅硬塞人物开口')
      return
    }
    if (spoken >= budget) { reject('留白与停顿', `第 ${i + 1} 镜超出全片开口密度上限，改为静默`); return }
    if (streak >= 3) { reject('留白与停顿', `第 ${i + 1} 镜连续开口过多，留出停顿`); return }
    if (!hasCharacter && prefix === '台词') { reject('画外音契约', `第 ${i + 1} 镜无人物却写了台词`); return }
    if (BAD_SPEECH.test(body) || EMOTION_LABEL.test(body)) {
      reject('以画面为先/潜台词', `第 ${i + 1} 镜对白含解释说教或情绪标签`)
      return
    }
    if (meaninglessHits(body).length) {
      reject('执行信息优先', `第 ${i + 1} 镜旁白/台词含无意义空转词`)
      return
    }
    if (prefix === '旁白') {
      const fit = narrationFitsShot(body, {
        brief: purgeMeaningless(shot.brief) || shot.brief,
        description: purgeMeaningless(shot.description) || shot.description,
      })
      if (!fit.ok) {
        reject('旁白只补不可见/画面证据链', `第 ${i + 1} 镜旁白${fit.reason}，改为无词`)
        return
      }
    }
    if (speechRepeatsPicture(body, shot.brief) || speechRepeatsPicture(body, shot.description)) {
      reject('旁白只补不可见', `第 ${i + 1} 镜对白照念画面，已改为无词`)
      return
    }
    const norm = normalizeSpeech(body)
    if (accepted.some(prev =>
      normalizeSpeech(prev) === norm ||
      speechSimilarity(prev, body) >= 0.65 ||
      (norm.length >= 5 && normalizeSpeech(prev).length >= 5 && norm.slice(0, 4) === normalizeSpeech(prev).slice(0, 4)) ||
      (norm.length >= 6 && normalizeSpeech(prev).length >= 6 && norm.slice(-4) === normalizeSpeech(prev).slice(-4))
    )) {
      reject('台词语义去重', `第 ${i + 1} 镜对白与前文语义重复，已删去`)
      return
    }
    const newMotifs = speechMotifs(body)
    if (newMotifs.some(m => (motifs.get(m) || 0) >= motifCap)) {
      reject('避免套话重复', `第 ${i + 1} 镜重复出现套话词，已删去`)
      return
    }
    const newStems = prefix === '台词' && norm.length <= 12 ? speechStems(norm) : []
    if (newStems.length && newStems.some(stem => stems.has(stem))) {
      reject('台词语义去重', `第 ${i + 1} 镜复用同一核心动作，已删去`)
      return
    }
    const newGroups = speechGroups(body)
    if (newGroups.some(group => groups.has(group))) {
      reject('台词语义去重', `第 ${i + 1} 镜与前文表达同一语义母题，已删去`)
      return
    }
    if (!prefix) shot.dialogue = `${hasCharacter ? '台词' : '旁白'}：${body}`
    accepted.push(body)
    newMotifs.forEach(m => motifs.set(m, (motifs.get(m) || 0) + 1))
    newStems.forEach(stem => stems.add(stem))
    newGroups.forEach(group => groups.add(group))
    spoken++
    streak++
  })
  void params
  return issues
}

// 旧版文学抒情尾句与机械音效/剪辑模板特征：不得进入制作分镜
const LITERARY_TAIL =
  /像事情才刚起头|把整处空间轻轻托住|却都跟着换了分量|先前安稳的次序悄悄松了一寸|连最浅的痕都显得郑重|中间那点空隙比先前更沉|替这一刻作证|守着被改动过的形状|把漫长日子都压进了这一方平面|把四周的安静也一并收住|像替这一刻停了半秒|被安在近处|隔着一层安静的距离|尚未出现|尚未满足需要|与需求之间的距离|空缺清楚可见|需求被明确摆到台面上/
const GENERIC_AUDIO = /现场环境声与本镜动作同步|近处实声保持连续|环境声随空间衔接|现场底噪先入/

// 制作设计自检：光源跨镜稳定、声音三层与拟音对型、J/L-cut、动作接动作、画面只保留可拍信息
function auditProductionDesign(
  shots: Storyboard['shots'],
  sb: Storyboard,
  preserveSource: boolean
): KnowledgeIssue[] {
  const issues: KnowledgeIssue[] = []
  const category = resolveVideoCategory(sb.meta.videoCategory)
  const mainLight = sb.globalVisual.lighting || '与场景一致的主光方向'
  const mainKey = mainLight.split('；')[0]?.trim().slice(0, 10) || ''

  shots.forEach((shot, i) => {
    const arc = arcOf(shots.length === 1 ? 0 : i / (shots.length - 1))
    const prev = i > 0 ? shots[i - 1] : undefined
    const next = i < shots.length - 1 ? shots[i + 1] : undefined
    const text = `${shot.brief}${shot.description}`

    // 1. 光源出处与方向跨镜冻结：主光一旦确定，只允许可见光源带来的局部变化
    const lightKey = shot.lighting.split('；')[0]?.trim().slice(0, 10) || ''
    if (lightKey && lightKey !== mainKey) {
      shot.lighting = stabilizeLighting(shot.lighting, mainLight)
      issues.push({ shot: i + 1, rule: '光源有出处/跨镜稳定', detail: `第 ${i + 1} 镜主光方向与全片不一致，已统一`, fixed: true })
    }

    // 2. 文学抒情尾句剥离：分镜描述只写镜框内可拍的动作与物件（粘贴原文不改写）
    if (!preserveSource && LITERARY_TAIL.test(shot.description)) {
      const kept = splitClauses(shot.description).filter(c => !LITERARY_TAIL.test(c)).join('；')
      if (kept.length >= 8) {
        shot.description = kept
        issues.push({ shot: i + 1, rule: '执行信息优先', detail: `第 ${i + 1} 镜含文学抒情尾句，已删去`, fixed: true })
      }
    }

    // 3. 声音总谱：房间底噪 + 材质拟音 + J/L-cut 或声画同步，逐镜可执行
    if (!shot.audio.split('；').filter(Boolean).slice(0, 3).every(Boolean) || GENERIC_AUDIO.test(shot.audio)) {
      shot.audio = composeSoundTrack({
        text,
        arc,
        setting: sb.meta.theme || '',
        shotSize: shot.shotSize,
        index: i,
        total: shots.length,
        hasDialogue: Boolean(shot.dialogue),
        nextHasDialogue: Boolean(next?.dialogue),
        category,
      })
      issues.push({ shot: i + 1, rule: '房间底噪与拟音对型/声音先入', detail: `第 ${i + 1} 镜声音栏缺少底噪、拟音或声画衔接，已补全`, fixed: true })
    }

    // 4. 剪辑衔接：定场、30° 换角、动作接动作、视线匹配与对白 J/L-cut
    if (shot.editingTip.length < 12 || /无动机叠化|随机转场/.test(shot.editingTip)) {
      shot.editingTip = composeEditingNote({
        arc,
        index: i,
        total: shots.length,
        size: shot.shotSize,
        move: shot.cameraMove,
        prevSize: prev?.shotSize,
        prevMove: prev?.cameraMove,
        prevText: prev ? `${prev.brief}${prev.description}` : undefined,
        text,
        nextHasDialogue: Boolean(next?.dialogue),
      })
      issues.push({ shot: i + 1, rule: '动作接动作/30 度规则', detail: `第 ${i + 1} 镜剪辑衔接信息不足，已按连戏规则补全`, fixed: true })
    }
  })
  return issues
}

// 台词/旁白回填：用户开启配音时，若外接模型或本地选镜留下过多空镜，按已有台词语义去重后补足
function backfillDialogue(
  shots: Storyboard['shots'],
  sb: Storyboard,
  params: GenerateParams,
  analysis: ThemeAnalysis
): KnowledgeIssue[] {
  const issues: KnowledgeIssue[] = []
  if (params.defaultNarration === false || shots.length < 2) return issues
  const target = Math.max(2, Math.ceil(shots.length * 0.75))
  if (shots.filter(s => s.dialogue).length >= target) return issues
  const category = resolveVideoCategory(sb.meta.videoCategory)
  const hasCharacter = sb.meta.hasCharacter !== false
  const inputs: DialogueInput[] = shots.map((shot, i) => ({
    arc: arcOf(shots.length === 1 ? 0 : i / (shots.length - 1)),
    index: i,
    total: shots.length,
    hasCharacter,
    category,
    params,
    analysis,
    brief: shot.brief,
    description: shot.description,
    focus: analysis.coreObject,
    seed: sb.globalVisual.seed,
  }))
  const lines = composeStoryboardDialogue(inputs, true, shots.map(s => s.dialogue))
  shots.forEach((shot, i) => {
    if (shot.dialogue || !lines[i]) return
    shot.dialogue = lines[i]
    issues.push({ shot: i + 1, rule: '留白与停顿/旁白覆盖', detail: `第 ${i + 1} 镜按本镜画面补齐旁白或台词`, fixed: true })
  })
  return issues
}

// 用知识库自检并修正分镜：一镜一任务、以画面为先、节奏与光线一致、提示词三层结构化
export function applyKnowledgeUpgrade(
  sb: Storyboard,
  params: GenerateParams,
  analysis: ThemeAnalysis,
  preserveSource = false
): { storyboard: Storyboard; issues: KnowledgeIssue[] } {
  const issues: KnowledgeIssue[] = []
  const shots = sb.shots.map(s => ({ ...s }))
  if (!shots.length) return { storyboard: sb, issues }
  issues.push(...auditProductionDesign(shots, sb, preserveSource))

  const core = analysis.coreObject || params.theme.slice(0, 6)
  const mainTone = sb.globalVisual.colorTone || '统一克制的电影感色调'
  const mainLight = sb.globalVisual.lighting || '主光方向与影调全片一致'
  const anchors = relevanceAnchors(params, analysis)
  const hasCharacter = sb.meta.hasCharacter !== false
  const selected = Array.from(new Set((params.selectedSuggestions || []).map(s => s.trim()).filter(Boolean)))
  const seenBriefs: string[] = []

  // 0. 无意义词汇净化：剪除元叙述与空转分句，先于旁白生成执行，让旁白只锚定画面里的真实物件
  if (!preserveSource) shots.forEach((shot, i) => {
    const ctx: SpecificityContext = {
      theme: `${params.theme} ${selected.join(' ')}`,
      core,
      focus: core,
      supporting: analysis.props[i % Math.max(1, analysis.props.length)] || '',
      setting: analysis.setting,
      keywords: [...selected, ...analysis.props],
      seed: sb.globalVisual.seed + i * 17,
      hasCharacter,
    }
    const cleanDesc = purgeMeaningless(shot.description)
    const texture = concreteTexture(ctx, i)
    const needsDetail = !cleanDesc || cleanDesc.length < 10 || concreteMetrics(cleanDesc).nouns < 2
    const nextDesc = needsDetail
      ? (cleanDesc ? `${cleanDesc}；${texture}` : texture)
      : cleanDesc
    if (nextDesc !== shot.description) {
      shot.description = nextDesc
      issues.push({ shot: i + 1, rule: '执行信息优先/清除无意义词', detail: `第 ${i + 1} 镜删去空转词并补足本题具体细节`, fixed: true })
    }
    const cleanBrief = purgeMeaningless(shot.brief)
    const fallbackBrief = splitClauses(shot.description)[0]?.slice(0, 40)
      || `${core}摆在${analysis.props[i % Math.max(1, analysis.props.length)] || '桌面'}旁`
    const nextBrief = cleanBrief && cleanBrief.length >= 6 ? cleanBrief : fallbackBrief
    if (`${tidyText(nextBrief)}。` !== shot.brief) {
      shot.brief = `${tidyText(nextBrief)}。`
      issues.push({ shot: i + 1, rule: '执行信息优先/简述净化', detail: `第 ${i + 1} 镜简述删去抽象空转词`, fixed: true })
    }
  })

  // 1. 对白 / 旁白全片通读自检与必要回填（粘贴剧本模式跳过，保留原文台词与原文衍生）
  if (!preserveSource) {
    issues.push(...backfillDialogue(shots, sb, params, analysis))
    issues.push(...auditDialogueTrack(shots, sb, params))
  }

  shots.forEach((shot, i) => {

    // 2. 画面简述：可懂的人话，禁止术语与超长堆叠
    if (!preserveSource && (JARGON_BRIEF.test(shot.brief) || shot.brief.length > 46)) {
      const cleaned = shot.brief
        .replace(/焦点|陪衬|母题|景深|景别|纵深|视觉中心|层次清楚|位置明确|清晰可辨|间距清楚|叙事|张力/g, '')
        .replace(/[，,、]{2,}/g, '，')
        .replace(/^[，,、\s]+|[，,、\s]+$/g, '')
      const fallback = `${core}在这一镜里出现可见变化`
      const next = tidyText(cleaned.length >= 6 ? cleaned.slice(0, 44) : fallback) + '。'
      issues.push({ shot: i + 1, rule: '分镜四问/只写可见', detail: `第 ${i + 1} 镜简述含术语或过长`, fixed: true })
      shot.brief = next
    }

    // 2.5 简述去重：相邻或全片不得出现同句复述；不用「它」硬替换名词，避免「放回它旁」病句
    const briefKey = shot.brief.replace(/[，。；、\s]/g, '').slice(0, 14)
    if (!preserveSource && seenBriefs.some(prev => prev === briefKey || (prev.length >= 8 && briefKey.includes(prev.slice(0, 8))))) {
      // 只取描述中完整的第一个分句，绝不按字数硬截断出残句
      const alt = splitClauses(shot.description)
        .map(c => c.split(/[，,]/)[0].trim())
        .find(c => c.length >= 8 && c.length <= 40 && !shot.brief.includes(c.slice(0, 8)) && !JARGON_BRIEF.test(c) &&
          !/自头部|从头到脚|取至腰部|入画|居中|画面中心|前景|后景|镜头|景别|→|[：:]/.test(c) &&
          (c.includes(core) || selected.some(k => c.includes(k))))
      if (alt) {
        issues.push({ shot: i + 1, rule: '一镜一任务/避免重复', detail: `第 ${i + 1} 镜简述复述前文，已改用本镜独有的动作`, fixed: true })
        shot.brief = `${tidyText(alt)}。`
      }
    }
    seenBriefs.push(briefKey)

    // 3. 一镜一任务：画面描述超过 4 个逗号分句时，只保留前 2 个核心分句
    const clauses = splitClauses(shot.description)
    if (!preserveSource && (MULTI_ACTION.test(shot.description) || clauses.length > 2)) {
      const trimmed = clauses.slice(0, 2).join('；')
      if (trimmed.length >= 8) {
        issues.push({ shot: i + 1, rule: '一镜一任务', detail: `第 ${i + 1} 镜描述承载过多动作节点`, fixed: true })
        shot.description = trimmed
      }
    }

    // 3.5 绝对相关性：每一镜的简述与描述都必须包含主题核心或已选关键词的可见锚点
    const shotText = `${shot.brief}${shot.description}${shot.dialogue}`
    if (!preserveSource && anchors.length && !anchors.some(a => shotText.includes(a))) {
      const anchor = selected.length ? selected[i % selected.length] : core
      const clause = visibleKeywordClause(anchor, shot, analysis, hasCharacter) || `${anchor}在画面中保持可辨`
      issues.push({ shot: i + 1, rule: '主题/关键词绝对相关', detail: `第 ${i + 1} 镜与主题及关键词完全无关，已锚定「${anchor}」`, fixed: true })
      const tail = clause.split(/[，,]/)[0].trim()
      shot.brief = `${tidyText(shot.brief.replace(/。$/, ''))}，${tail.length >= 4 && tail.length <= 24 ? tail : `${anchor}在画面中清楚可见`}。`
      shot.description = `${tidyText(shot.description)}；${clause}`
    }

    // 3.6 关键词词性自检：抽象/动作/概念词不得被当成可搬动物件（禁止「把柔软抵在…」这类错误）
    const nonObject = preserveSource ? [] : selected.filter(t => classifyKeywordAngle(t) !== 'object')
    for (const term of nonObject) {
      const bad = new RegExp(`(?:把|将|抵在|移到|挪到|放回|按住|轻轻挪)[^；，。]{0,6}${term}`)
      if (bad.test(shot.description)) {
        const clause = visibleKeywordClause(term, shot, analysis, hasCharacter)
        issues.push({ shot: i + 1, rule: '关键词词性正确', detail: `第 ${i + 1} 镜把「${term}」误作物件搬动，已改为可见外化`, fixed: true })
        shot.description = shot.description.replace(bad, clause)
      }
    }

    // 3.7 写作病句自检：禁止自指搬动、代词病句、人物形象混入简述与截断残句
    if (cleanWritingArtifacts(shot, core, hasCharacter)) {
      issues.push({ shot: i + 1, rule: '只写可见/自然写作', detail: `第 ${i + 1} 镜修正自指或残句`, fixed: true })
    }

    // 4. 光线一致性：统一主光描述，避免同场每镜换一套光
    const lightMention = /自然光|侧光|逆光|柔光|硬光|顶光|暖光|冷光|昏暗|明亮|窗光|灯牌/.test(shot.lighting)
    if (!lightMention || shot.lighting.length > 28) {
      issues.push({ shot: i + 1, rule: '光源有出处/色调一致', detail: `第 ${i + 1} 镜光线描述失焦`, fixed: true })
      shot.lighting = mainLight
    }

    // 5. 节奏：开篇建立空间、收尾回扣主题；景别避免连续三镜雷同
    if (i === 0 && CLOSE_SIZES.includes(shot.shotSize)) {
      shot.shotSize = '全景'
      issues.push({ shot: 1, rule: '四镜头覆盖/定场镜头', detail: '开篇应先用全景建立空间关系', fixed: true })
    }
    if (i >= 2 && shots[i - 1].shotSize === shot.shotSize && shots[i - 2].shotSize === shot.shotSize) {
      const alt = WIDE_SIZES.includes(shot.shotSize) ? '中景' : '全景'
      shot.shotSize = alt
      issues.push({ shot: i + 1, rule: '30 度规则/景别递进', detail: `第 ${i + 1} 镜连续三镜景别相同`, fixed: true })
    }
    if (i >= 2 && shots[i - 1].cameraMove === shot.cameraMove && shots[i - 2].cameraMove === shot.cameraMove) {
      shot.cameraMove = '固定机位'
      issues.push({ shot: i + 1, rule: '运动要有理由', detail: `第 ${i + 1} 镜连续三镜运镜雷同`, fixed: true })
    }

    // 6. 提示词三层结构化：内容骨架与风格/技术分离，固定项与可变项分明，去除简述与描述重复
    composeStructuredPrompt(shot, sb, params, core, mainTone)
  })

  // 7. 关键词全局落位保障：每个已选关键词至少在 1 镜承担实质可见作用（粘贴剧本模式跳过）
  if (!preserveSource) selected.forEach((term, k) => {
    const present = shots.some(s => `${s.brief}${s.description}${s.dialogue}`.includes(term))
    if (present) return
    const angle = classifyKeywordAngle(term)
    const idx = angle === 'action' || angle === 'relation'
      ? Math.min(shots.length - 1, Math.floor(shots.length * 0.72))
      : angle === 'concept'
        ? Math.min(shots.length - 1, Math.floor(shots.length * 0.5))
        : (k + 1) % shots.length
    const shot = shots[idx]
    const clause = visibleKeywordClause(term, shot, analysis, hasCharacter) || `${term}在画面中清楚可见`
    issues.push({ shot: idx + 1, rule: '关键词实质落位', detail: `关键词「${term}」未在剧本中出现，已嵌入第 ${idx + 1} 镜`, fixed: true })
    shot.description = `${tidyText(shot.description)}；${clause}`
    const shortClause = clause.split(/[，,]/)[0].trim()
    shot.brief = `${tidyText(shot.brief.replace(/。$/, ''))}，${shortClause.length <= 24 ? shortClause : `${core}在画面中清楚可见`}。`
    composeStructuredPrompt(shot, sb, params, core, mainTone)
  })

  // 8. 场景具体性收尾：放在关键词落位之后，连后补的关键词句一并裁去抽象尾巴
  if (!preserveSource) shots.forEach((shot, i) => {
    if (concreteMetrics(shot.description).generic === 0) return
    const ctx: SpecificityContext = {
      theme: `${params.theme} ${selected.join(' ')}`,
      core,
      focus: core,
      supporting: analysis.props[i % Math.max(1, analysis.props.length)] || '',
      setting: analysis.setting,
      keywords: [...selected, ...analysis.props],
      seed: sb.globalVisual.seed + i * 17,
      hasCharacter,
    }
    shot.description = concretizeShot(shot.description, ctx)
    composeStructuredPrompt(shot, sb, params, core, mainTone)
    issues.push({ shot: i + 1, rule: '执行信息优先/具体物密度', detail: `第 ${i + 1} 镜抽象万能句已换为具体物理细节`, fixed: true })
  })

  // 9. 交付前终审：关键词落位、取景骨架与具体性替换都可能带回空转词，最后再净化一次并同步提示词
  const usedClauses = new Set<string>()
  if (!preserveSource) shots.forEach((shot, i) => {
    const ctx: SpecificityContext = {
      theme: `${params.theme} ${selected.join(' ')}`,
      core,
      focus: core,
      supporting: analysis.props[i % Math.max(1, analysis.props.length)] || '',
      setting: analysis.setting,
      keywords: [...selected, ...analysis.props],
      seed: sb.globalVisual.seed + i * 17 + 9,
      hasCharacter,
    }
    const uniqueClauses = purgeMeaningless(shot.description)
      .split(/[；;，,]/)
      .map(c => c.trim())
      .filter(c => c.length >= 6 && !usedClauses.has(c))
    let finalDesc = Array.from(new Set(uniqueClauses)).join('，')
    if (!finalDesc && shot.description) {
      const first = shot.description.split(/[；;]/)[0].trim()
      finalDesc = purgeMeaningless(first)
    }
    const texture = concreteTexture(ctx, i + 11)
    const nextDesc = !finalDesc || finalDesc.length < 10 || concreteMetrics(finalDesc).nouns < 2 || usedClauses.has(finalDesc)
      ? (finalDesc && !usedClauses.has(finalDesc) ? `${finalDesc}；${texture}` : texture)
      : finalDesc
    splitClauses(nextDesc).forEach(c => usedClauses.add(c))
    splitClauses(nextDesc).flatMap(c => c.split(/[，,]/)).forEach(c => { if (c.trim().length >= 10) usedClauses.add(c.trim()) })
    const finalBrief = purgeMeaningless(shot.brief)
    const nextBrief = finalBrief && finalBrief.length >= 6
      ? finalBrief
      : (splitClauses(nextDesc)[0]?.slice(0, 40) || core)
    if (nextDesc !== shot.description || `${tidyText(nextBrief)}。` !== shot.brief) {
      shot.description = nextDesc
      shot.brief = `${tidyText(nextBrief)}。`
      composeStructuredPrompt(shot, sb, params, core, mainTone)
      issues.push({ shot: i + 1, rule: '交付前终审/清除无意义词', detail: `第 ${i + 1} 镜移除后补的空转词与取景套话`, fixed: true })
    }
  })

  return { storyboard: { ...sb, shots }, issues }
}
