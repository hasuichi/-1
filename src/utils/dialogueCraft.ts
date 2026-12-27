// 对白与旁白工艺引擎：依据影视对白/旁白共识（潜台词、语域区分、声画不重述、留白节制）
// 核心原则：不是每镜都要开口；每句必须承担冲突、信息或不可见补足；语义去重而非字面去重。

import type { GenerateParams } from '../types'
import type { Arc, ThemeAnalysis } from './cinematography'
import type { ScriptBeat } from './scriptPlanner'
import type { VideoCategory, VideoCategoryProfile } from './videoCategories'

export interface DialogueInput {
  arc: Arc
  index: number
  total: number
  hasCharacter: boolean
  category: VideoCategoryProfile
  params: GenerateParams
  analysis: ThemeAnalysis
  beat?: ScriptBeat
  brief: string
  description: string
  focus: string
  seed: number
}

// 说明性、说教性与情绪直说的对白一律不得出现
export const BAD_SPEECH =
  /因为.*所以|这就是|所谓|明白|道理|意义在于|主题是|要懂得|告诉我们|总结一下|记住|一定要|应该学会|让观众|镜头|画面|观众|这个故事|其实都|终于明白|才明白|不难看出|由此可知|说明了一切|证明了/
export const EMOTION_LABEL =
  /我很|感到|心里一沉|很生气|很开心|很难过|害怕|紧张|激动|感动|心里一|觉得.*(温暖|美好|重要|珍贵)|太(美|好|棒)了/

// 高频文学套话词：全片同一母题最多出现一次，避免「安静 / 光里 / 原处 / 余温」反复刷屏
export const CLICHE_MOTIFS = [
  '安静', '沉默', '光里', '原处', '这一刻', '慢慢', '余温', '答案', '痕迹',
  '余下', '所有', '终于', '位置', '边缘', '原地', '回响', '注脚', '重量', '故事',
]

// 核心动作词干：短台词在同一全片中应各自承担不同动作，避免「不用收了 / 先别收起来」式近义反复
const ACTION_STEMS = [
  '收', '留', '放', '动', '走', '停', '看', '试', '等', '拿', '开', '关',
  '修', '找', '拉', '推', '抬', '提', '交', '给', '问', '说', '听', '回头', '摸',
]

export function speechStems(line: string): string[] {
  const body = stripDialoguePrefix(line)
  return ACTION_STEMS.filter(stem => body.includes(stem))
}

// 语义母题组：同一组内的旁白全片至多一次，杜绝「退路断了 / 选择不多」这类换个词说同一件事
const SEMANTIC_GROUPS: Array<[string, RegExp]> = [
  ['no-return', /退路|选择已经不多|第二次机会|补不回来/],
  ['cause', /原因在|偏差|差异|看不见的那一步|顺序一直是反的/],
  ['record', /记录从这里开始|记录里就有|沿用至今|在那之前|此后|再没人动过|先前一直没/],
  ['time-shift', /三天后|入夜前|隔了一季|天亮以后|同一天，傍晚/],
  ['dont-touch', /先别动|别急着动|先别收|先放着|不用收|别收起来|留着吧|先留着|别弄丢|别管/],
  ['defer', /明天再说|改天再说|先这样吧|我再看一眼|再等/],
  ['recall', /你记得比我清楚|你早就知道|一直都是这样|我还以为/],
]

export function speechGroups(line: string): string[] {
  const body = stripDialoguePrefix(line)
  return SEMANTIC_GROUPS.filter(([, re]) => re.test(body)).map(([id]) => id)
}

export function stripDialoguePrefix(line: string): string {
  return line.replace(/^(?:台词|旁白|对白)\s*[：:]\s*/, '').trim()
}

export function normalizeSpeech(line: string): string {
  return stripDialoguePrefix(line).replace(/[「」“”"'.。！？、，,；;：:\s…—\-（）()]/g, '')
}

export function speechGrams(line: string): Set<string> {
  const text = normalizeSpeech(line)
  const out = new Set<string>()
  for (let i = 0; i < text.length - 1; i++) out.add(text.slice(i, i + 2))
  return out
}

export function speechSimilarity(a: string, b: string): number {
  const ga = speechGrams(a)
  const gb = speechGrams(b)
  if (!ga.size || !gb.size) return 0
  let shared = 0
  ga.forEach(g => { if (gb.has(g)) shared++ })
  return shared / Math.min(ga.size, gb.size)
}

// 判定台词/旁白是否照念画面：默认 6 字以上连续重合视为复述；原文衍生旁白可放宽到 9 字（允许共用物件名）
export function speechRepeatsPicture(line: string, picture: string, minOverlap = 6): boolean {
  const a = normalizeSpeech(line)
  const b = normalizeSpeech(picture)
  if (a.length < minOverlap || b.length < minOverlap) return false
  for (let len = Math.min(12, a.length); len >= minOverlap; len--) {
    for (let i = 0; i <= a.length - len; i++) {
      if (b.includes(a.slice(i, i + len))) return true
    }
  }
  return false
}

export function speechMotifs(line: string): string[] {
  const text = stripDialoguePrefix(line)
  return CLICHE_MOTIFS.filter(m => text.includes(m))
}

// 依分类与有无人物决定全片开口密度：留白是默认状态，不为凑数硬写
export function dialogueBudget(category: VideoCategory, total: number, hasCharacter: boolean): number {
  if (total <= 0) return 0
  const ratio: Record<VideoCategory, number> = {
    电影: hasCharacter ? 0.8 : 0.62,
    剧情短片: hasCharacter ? 0.82 : 0.65,
    广告: hasCharacter ? 0.8 : 0.68,
    纪录片: hasCharacter ? 0.78 : 0.7,
    宣传片: hasCharacter ? 0.78 : 0.65,
    短视频: hasCharacter ? 0.85 : 0.72,
    音乐MV: hasCharacter ? 0.55 : 0.45,
    预告片: hasCharacter ? 0.6 : 0.45,
    教程科普: hasCharacter ? 0.85 : 0.75,
    Vlog: hasCharacter ? 0.82 : 0.68,
  }
  const raw = Math.round(total * (ratio[category] ?? 0.68))
  const min = total >= 4 ? (hasCharacter ? 4 : 3) : total >= 2 ? 1 : 0
  return Math.max(min, Math.min(total, raw))
}

type VoiceKey = 'drama' | 'action' | 'commercial' | 'documentary' | 'promo' | 'shortvideo' | 'explainer' | 'vlog' | 'mv' | 'trailer'

function voiceOf(category: VideoCategory, chase: boolean): VoiceKey {
  if (chase) return 'action'
  switch (category) {
    case '广告': return 'commercial'
    case '纪录片': return 'documentary'
    case '宣传片': return 'promo'
    case '短视频': return 'shortvideo'
    case '教程科普': return 'explainer'
    case 'Vlog': return 'vlog'
    case '音乐MV': return 'mv'
    case '预告片': return 'trailer'
    default: return 'drama'
  }
}

// 人物短句库：按语域与叙事阶段分层，全部为口语战术/回避/试探，不含情绪标签与主题口号
const DIALOGUE_BANK: Record<VoiceKey, Record<Arc, string[]>> = {
  drama: {
    opening: ['「先放着吧。」', '「一直都是这样？」', '「你来得比我早。」', '「我还以为找不到了。」', '「别急着动{obj}。」', '「{obj}还在。」'],
    development: ['「不对，再往回一点。」', '「你记得比我清楚。」', '「先别收起来。」', '「这事改天再说。」', '「不是这个顺序。」', '「{obj}先留着。」', '「我照原来的法子试过。」', '「别弄丢了。」'],
    climax: ['「等一下。」', '「我自己来。」', '「别动。」', '「够了。」', '「你早就知道？」', '「先别问。」', '「就到这一步。」'],
    ending: ['「先这样吧。」', '「明天再说。」', '「不用收了。」', '「留着吧。」', '「你先走。」', '「我再看一眼。」'],
  },
  action: {
    opening: ['「这边。」', '「别停。」', '「跟紧。」', '「还有多远。」'],
    development: ['「别回头。」', '「快，往左。」', '「抓紧。」', '「把灯关了。」', '「别出声。」', '「这条路不通。」'],
    climax: ['「你先走。」', '「来不及了。」', '「退后。」', '「别管我。」', '「门没锁。」'],
    ending: ['「先别动。」', '「总算停下来了。」', '「还能走吗。」', '「就这样吧。」'],
  },
  commercial: {
    opening: ['「先摸一下这儿。」', '「比想得轻。」', '「这个顺手。」', '「看这处收边。」'],
    development: ['「再试一回。」', '「这个顺手。」', '「边上是收好的。」', '「用起来不费劲。」', '「和我原先那件不一样。」'],
    climax: ['「就它了。」', '「这一下合适了。」', '「差别就在这儿。」'],
    ending: ['「留着吧。」', '「这个我常用。」', '「照常拿就行。」'],
  },
  documentary: {
    opening: ['「当时就在这儿。」', '「最早是从这边开始的。」', '「老辈人一直这么做。」'],
    development: ['「这道是手工留下的。」', '「我们核过两遍。」', '「后来改过一回。」', '「那时候每天都这样。」'],
    climax: ['「这一处是关键。」', '「当天没人在场。」', '「材料是从本地取的。」'],
    ending: ['「记录只到这一步。」', '「后面的还在接着做。」', '「剩下的交给后来的人。」'],
  },
  promo: {
    opening: ['「从这里开始。」', '「都准备好了。」', '「今天先看这一处。」'],
    development: ['「这批可以交了。」', '「再核一遍。」', '「从这边看更清楚。」', '「按老规矩来。」'],
    climax: ['「这一步不能省。」', '「慢一点，稳当些。」', '「就照这个标准。」'],
    ending: ['「今天就到这一步。」', '「下一批照着来。」', '「继续往前走。」'],
  },
  shortvideo: {
    opening: ['「等一下，看这儿。」', '「先别划走。」', '「看这个差别。」'],
    development: ['「这一步别跳。」', '「刚才差点就错了。」', '「再看一眼这里。」', '「换个方向试试。」'],
    climax: ['「好了，就这样。」', '「这下对了。」', '「就是这个。」'],
    ending: ['「再来一次。」', '「下回试试这个。」', '「先收着吧。」'],
  },
  explainer: {
    opening: ['「先看这一步。」', '「从头说起。」', '「今天只讲这一处。」'],
    development: ['「这里容易漏掉。」', '「顺序不能反。」', '「看清楚这个差别。」', '「这一步慢一点。」'],
    climax: ['「这一步到这里。」', '「对了，就是这里。」', '「两处合起来看。」'],
    ending: ['「好了，可以试了。」', '「照这个再做一遍。」', '「今天就到这儿。」'],
  },
  vlog: {
    opening: ['「今天先看这一处。」', '「我来早了。」', '「先随便走走。」'],
    development: ['「跟我走一趟。」', '「这个留着慢慢看。」', '「比我想的多一点。」', '「顺手带一件。」'],
    climax: ['「这一处我最喜欢。」', '「刚好赶上。」', '「停一下看看。」'],
    ending: ['「今天先这样。」', '「就到这儿吧。」', '「下回再来。」'],
  },
  mv: {
    opening: ['「……还在吗。」', '「再等一下。」'],
    development: ['「别走太快。」', '「再靠近一点。」'],
    climax: ['「别停。」', '「就这一下。」'],
    ending: ['「先这样吧。」', '「明天见。」'],
  },
  trailer: {
    opening: ['「你确定要打开？」', '「别回头。」'],
    development: ['「不是这么结束的。」', '「谁动过这里。」'],
    climax: ['「已经来不及了。」', '「不能再等了。」'],
    ending: ['「还没完。」', '「等天亮。」'],
  },
}

// 无人物旁白：只补画面给不出的历史、时间、成因、代价与后果，不描述可见内容
type NarrationKind =
  | 'history' | 'time' | 'causeCraft' | 'causeObserve' | 'stakes' | 'aftermath'
  | 'factCraft' | 'factCook' | 'factObserve' | 'factAd' | 'factLife'

const NARRATION_BANK: Record<NarrationKind, {
  lines: string[]
  categories?: VideoCategory[]
  cue?: RegExp
}> = {
  history: {
    lines: [
      '这里先前一直没被人动过。',
      '最早的记录里就有它。',
      '这法子沿用了很多年。',
      '在那之前，没人留意过这里。',
    ],
    categories: ['电影', '剧情短片', '纪录片', '音乐MV', '预告片', '宣传片'],
  },
  time: {
    lines: ['三天后。', '入夜前。', '隔了一季。', '天亮以后。', '同一天，傍晚。'],
    categories: ['电影', '剧情短片', '纪录片', '预告片', 'Vlog', '短视频', '宣传片'],
  },
  causeCraft: {
    lines: [
      '起初没人留意这处偏差。',
      '问题出在看不见的那一步。',
      '这一步之前，顺序一直是反的。',
    ],
    categories: ['电影', '剧情短片', '纪录片', '教程科普', '预告片', '宣传片'],
    cue: /工序|工艺|手工|制作|修|织|缝|木|金属|表|衣|装配|打磨|编织|材料|汤|菜|煮|炒|炖|做法|食材|厨|喝/,
  },
  causeObserve: {
    lines: [
      '后来才知道，原因在更早之前。',
      '起初没人留意这处差异。',
      '同样的情形，早些时候也出现过。',
    ],
    categories: ['电影', '剧情短片', '纪录片', '教程科普', '预告片', '宣传片'],
  },
  stakes: {
    lines: [
      '再晚一点，就补不回来了。',
      '这一下没有第二次机会。',
      '余下的选择已经不多。',
      '退路在这之前就断了。',
    ],
    categories: ['电影', '剧情短片', '预告片', '短视频'],
  },
  aftermath: {
    lines: [
      '此后，这里再没变过。',
      '从那天起，再没人动过它。',
    ],
    categories: ['电影', '剧情短片', '预告片', '音乐MV'],
  },
  factCraft: {
    lines: [
      '这一工序前后要核三遍。',
      '材料取自当地。',
      '同样的做法沿用至今。',
      '这一步不能省。',
      '顺序错了，结果就不同。',
    ],
    categories: ['纪录片', '教程科普'],
    cue: /工序|工艺|手工|制作|修|织|缝|木|金属|表|衣|装配|打磨|编织|材料|陶|纸/,
  },
  factCook: {
    lines: [
      '火候差一点，味道就不同。',
      '食材下锅前要先备齐。',
      '这一步不能省。',
      '顺序错了，口感就不一样。',
      '水和食材的比例要稳住。',
    ],
    categories: ['纪录片', '教程科普', 'Vlog', '短视频'],
    cue: /汤|菜|饭|面|煮|炒|炖|蒸|烘焙|咖啡|茶|做法|食谱|味道|食材|厨|喝/,
  },
  factObserve: {
    lines: [
      '记录从这里开始。',
      '同一处，隔天再看时已经不同。',
      '这样的变化并非偶然。',
      '先看它出现的条件。',
    ],
    categories: ['纪录片', '教程科普'],
  },
  factAd: {
    lines: [
      '差别在看不见的地方。',
      '这一处改过很多次。',
      '用过之后才分得出。',
      '同样的东西，做法不同。',
      '看不见的地方，反而最费工夫。',
      '手感要上手才知道。',
      '里层的收边做了两遍。',
    ],
    categories: ['广告'],
  },
  factLife: {
    lines: [
      '这一天比平时起得早。',
      '这个点来的人不多。',
      '这一处我特意绕了回来。',
    ],
    categories: ['Vlog', '短视频', '宣传片'],
  },
}

function deterministic(seed: number, offset: number): number {
  return Math.abs(Math.sin((seed + offset * 37.13) * 12.9898) * 43758.5453)
}

function shuffled<T>(arr: T[], seed: number, offset: number): T[] {
  return arr
    .map((item, i) => ({ item, key: deterministic(seed, offset * 17 + i * 31) }))
    .sort((a, b) => a.key - b.key)
    .map(x => x.item)
}

function fillObject(template: string, input: DialogueInput): string {
  const obj = input.focus && input.focus.length <= 8
    ? input.focus
    : input.analysis.coreObject || input.analysis.subject.slice(0, 6)
  return template.replace(/\{obj\}/g, obj)
}

interface SpeechMemory {
  lines: string[]
  motifs: Map<string, number>
  stems: Set<string>
  groups: Set<string>
}

function createSpeechMemory(): SpeechMemory {
  return { lines: [], motifs: new Map(), stems: new Set(), groups: new Set() }
}

function motifCap(total: number): number {
  return total > 10 ? 3 : 2
}

function acceptable(
  candidate: string,
  prefix: '台词' | '旁白',
  input: DialogueInput,
  memory: SpeechMemory,
  total: number,
  relaxed = false
): boolean {
  const line = candidate.trim()
  if (!line || line.length < 3 || line.length > 30) return false
  if (BAD_SPEECH.test(line) || EMOTION_LABEL.test(line)) return false
  if (/关于|主题|故事|镜头|观众|没有人物|NARRATION|\{[^}]+\}/.test(line)) return false
  if (prefix === '旁白' && !input.hasCharacter && /人物|她|他|双手|脚步|面部|指尖/.test(line)) return false
  if (speechRepeatsPicture(line, input.brief) || speechRepeatsPicture(line, input.description)) return false
  const norm = normalizeSpeech(line)
  if (memory.lines.some(prev =>
    prev === norm ||
    speechSimilarity(prev, norm) >= (relaxed ? 0.65 : 0.55) ||
    (!relaxed && norm.length >= 5 && prev.length >= 5 && norm.slice(0, 4) === prev.slice(0, 4)) ||
    (!relaxed && norm.length >= 6 && prev.length >= 6 && norm.slice(-4) === prev.slice(-4))
  )) return false
  const cap = motifCap(total)
  for (const motif of speechMotifs(line)) {
    if ((memory.motifs.get(motif) || 0) >= cap) return false
  }
  // 短台词不得复用同一核心动作词干，保证每句承担不同的戏剧动作
  if (!relaxed && prefix === '台词' && norm.length <= 12) {
    const stems = speechStems(norm)
    if (stems.length && stems.some(stem => memory.stems.has(stem))) return false
  }
  if (!relaxed && speechGroups(line).some(group => memory.groups.has(group))) return false
  return true
}

function remember(memory: SpeechMemory, line: string): void {
  memory.lines.push(normalizeSpeech(line))
  speechMotifs(line).forEach(m => memory.motifs.set(m, (memory.motifs.get(m) || 0) + 1))
  speechStems(line).forEach(stem => memory.stems.add(stem))
  speechGroups(line).forEach(group => memory.groups.add(group))
}

function speakPriority(input: DialogueInput): number {
  let score = 0
  if (input.arc === 'climax') score += 3
  else if (input.arc === 'ending') score += 1.6
  else if (input.arc === 'opening') score += 0.3
  else score += 0.5
  const stage = input.beat?.stage
  if (stage === 'confront') score += 2
  else if (stage === 'settle') score += 1
  else if (stage === 'approach') score += 0.5
  if (!input.hasCharacter && input.category.label === '纪录片') score += 0.6
  score += deterministic(input.seed, input.index * 11 + 5) * 1.2
  return score
}

// 选出真正需要开口的镜号，保障留白、不连续堆叠、关键节点优先
export function selectSpeakingShots(inputs: DialogueInput[], enabled: boolean): Set<number> {
  const chosen = new Set<number>()
  if (!enabled || !inputs.length) return chosen
  const first = inputs[0]
  const categoryKey = first.params.videoCategory || '电影'
  const budget = dialogueBudget(categoryKey, inputs.length, first.hasCharacter)
  const maxConsecutive = categoryKey === '音乐MV' || categoryKey === '预告片' ? 1 : 2
  // 首镜留给定场建立：先让观众看清空间与动作，不在起幅硬塞开口
  const ranked = inputs
    .map((input, i) => ({ i, score: speakPriority(input) }))
    .filter(x => !(x.i === 0 && inputs.length >= 3))
    .sort((a, b) => b.score - a.score)
  for (const { i } of ranked) {
    if (chosen.size >= budget) break
    let streak = 0
    for (let k = i - 1; k >= 0 && chosen.has(k); k--) streak++
    for (let k = i + 1; k < inputs.length && chosen.has(k); k++) streak++
    if (streak >= maxConsecutive) continue
    chosen.add(i)
  }
  return chosen
}

// 物件锚定补句：库内短句用尽时，只依本镜具体物件生成不同动作的短句，不重复也不说教
const GROUNDED_DIALOGUE = [
  '「{obj}搁这边。」', '「我先看{obj}。」', '「{obj}换一头试试。」', '「{obj}还差半寸。」',
  '「{obj}递给我。」', '「先从{obj}下手。」', '「{obj}别碰反了。」', '「{obj}压住就行。」',
  '「{obj}再来一遍。」', '「{obj}这一处对了。」', '「{obj}先别合上。」', '「{obj}转过来。」',
]
const GROUNDED_NARRATION = [
  '轮到{obj}，顺序跟着变了。', '{obj}挡住了下一步。', '这一下落到{obj}上。',
  '{obj}转过半圈，后面的动作才接得上。', '先看清{obj}，再往后走。', '{obj}的那一面还没露出来。',
  '再往里一点，{obj}才让开。', '动手之前，{obj}仍停在半途。',
]

function groundedFallback(input: DialogueInput, prefix: '台词' | '旁白', memory: SpeechMemory, relaxed: boolean): string {
  const pool = prefix === '台词' ? GROUNDED_DIALOGUE : GROUNDED_NARRATION
  for (const template of shuffled(pool, input.seed, input.index * 23 + 11)) {
    const candidate = prefix === '台词' ? `「${fillObject(template.slice(1, -1), input)}」` : fillObject(template, input)
    if (acceptable(candidate, prefix, input, memory, input.total, relaxed)) {
      remember(memory, candidate)
      return `${prefix}：${candidate}`
    }
  }
  return ''
}

function generateLine(input: DialogueInput, prefix: '台词' | '旁白', memory: SpeechMemory, relaxed = false): string {
  if (prefix === '台词') {
    const chase = /(?:追逐|追赶|追杀|逃亡|逃跑)/.test(
      `${input.params.theme} ${input.params.specificContent || ''} ${input.beat?.action || ''}`
    )
    const voice = voiceOf(input.params.videoCategory || '电影', chase)
    const bank = DIALOGUE_BANK[voice]
    // 优先只用本叙事阶段的短句，避免「总算停下来了」落在开场；不足时才向相邻阶段借句
    const nearby: Arc[] = input.arc === 'opening' ? ['development']
      : input.arc === 'ending' ? ['climax']
        : input.arc === 'climax' ? ['development', 'ending']
          : ['opening', 'climax']
    const pool = shuffled(
      [...bank[input.arc], ...nearby.flatMap(a => bank[a])],
      input.seed,
      input.index * 13 + 3
    )
    for (const template of pool) {
      const spoken = fillObject(template.replace(/^「|」$/g, ''), input)
      const candidate = `「${spoken}」`
      if (acceptable(candidate, prefix, input, memory, input.total, relaxed)) {
        remember(memory, candidate)
        return `${prefix}：${candidate}`
      }
    }
    return groundedFallback(input, prefix, memory, relaxed)
  }

  const categoryKey = input.params.videoCategory || '电影'
  const topic = `${input.params.theme} ${input.params.specificContent || ''}`
  const allowedKinds = (Object.keys(NARRATION_BANK) as NarrationKind[]).filter(kind => {
    const entry = NARRATION_BANK[kind]
    return (!entry.categories || entry.categories.includes(categoryKey)) &&
      (!entry.cue || entry.cue.test(topic))
  })
  const kindByArc: Record<Arc, NarrationKind[]> = {
    opening: ['factCraft', 'factCook', 'factObserve', 'factAd', 'factLife', 'history', 'time'],
    development: ['factCraft', 'factCook', 'factObserve', 'factAd', 'factLife', 'causeCraft', 'causeObserve', 'time'],
    climax: ['factCraft', 'factCook', 'factObserve', 'factAd', 'factLife', 'stakes', 'causeCraft', 'causeObserve'],
    ending: ['aftermath', 'time', 'factCraft', 'factCook', 'factObserve', 'factAd', 'factLife'],
  }
  const prioritized = [
    ...kindByArc[input.arc].filter(k => allowedKinds.includes(k)),
    ...allowedKinds.filter(k => !kindByArc[input.arc].includes(k)),
  ]
  // 按题材与阶段优先级逐类打乱，保留「先事实、再补白」的顺序，避免科普/广告开场误用泛化观察句
  const candidates = prioritized.flatMap((kind, k) =>
    shuffled(NARRATION_BANK[kind].lines, input.seed, input.index * 19 + k * 31 + 7)
      .map(line => ({ kind, line }))
  )
  for (const { line } of shuffled(candidates, input.seed, input.index * 19 + 7)) {
    const candidate = line
    if (acceptable(candidate, prefix, input, memory, input.total, relaxed)) {
      remember(memory, candidate)
      return `${prefix}：${candidate}`
    }
  }
  return groundedFallback(input, prefix, memory, relaxed)
}

export function composeStoryboardDialogue(
  inputs: DialogueInput[],
  enabled: boolean,
  existingLines: string[] = []
): string[] {
  const result: string[] = inputs.map(() => '')
  if (!enabled || !inputs.length) return result
  const speaking = selectSpeakingShots(inputs, enabled)
  const memory = createSpeechMemory()
  existingLines.filter(Boolean).forEach(line => remember(memory, stripDialoguePrefix(line)))
  // 按戏剧权重顺序落句，保证高潮 / 关键转折先拿到不重复的好句
  const ordered = Array.from(speaking).sort((a, b) => speakPriority(inputs[b]) - speakPriority(inputs[a]))
  for (const i of ordered) {
    const input = inputs[i]
    const line = generateLine(input, input.hasCharacter ? '台词' : '旁白', memory)
    if (line) result[i] = line
  }
  // 补句：预算内仍空缺的镜，仅放宽词干/语义母题约束，仍严格禁止照念画面、说教与近重复
  for (const i of ordered) {
    if (result[i]) continue
    const input = inputs[i]
    const line = generateLine(input, input.hasCharacter ? '台词' : '旁白', memory, true)
    if (line) result[i] = line
  }
  return result
}
