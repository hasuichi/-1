// 粘贴剧本模式的旁白衍生改写：只从粘贴原文的事实（时间、地点、物件、动作、前后因果）改写，
// 不调用通用文学台词库、不新增原文没有的物件与情节；原文已有台词/旁白则逐字保留。

import type { ParsedScene } from './pastedScript'
import {
  BAD_SPEECH, EMOTION_LABEL, normalizeSpeech, speechGroups, speechMotifs,
  speechRepeatsPicture, speechSimilarity, stripDialoguePrefix,
} from './dialogueCraft'
import { extractNounPhrases, isConcreteNoun } from './wordClass'
import { meaninglessHits, UNSUPPORTED_NARRATION } from './meaningfulText'

const TIME_WORD = /(清晨|黎明|午后|黄昏|傍晚|夜里|夜晚|深夜|雨夜|次日|第二天|三天后|多年后|多年以后|春天|夏天|秋天|冬天)/
const LEAD_SUBJECT =
  /^(?:(?:一名|一位)[^，,]{0,8}?(?:人物|男子|女子|老人|孩子|青年|匠|店员|钟表匠)|人物|主角|他|她|他们|男人|女人|男子|女子|老人|孩子|青年)[，,]?/
const CHANGE_WORD = /终于|才|忽然|突然|随后|接着|已经|第一次|停下|停住|离开|打开|合上|亮起|熄灭|松开|拿起|放下|推开|改变|变化|露出|发现|掉|落|响起/

function tidy(raw: string): string {
  return (raw || '').replace(/[，,、；;\s]+$/g, '').trim()
}

function deterministic(seed: number, offset: number): number {
  return Math.abs(Math.sin((seed + offset * 37.13) * 12.9898) * 43758.5453)
}

function clausesOf(visual: string): string[] {
  return visual.split(/[，,；;。]/).map(tidy).filter(c => c.length >= 4)
}

function shorten(text: string, max: number): string {
  if (text.length <= max) return text
  const piece = text.split(/[，,]/)[0].trim()
  return piece.length >= 4 && piece.length <= max ? piece : text.slice(0, max - 1).replace(/[，,、]$/, '')
}

// 受控改写：去掉主语、把字句换被字句、删去纯修饰叠词，保持原文事实不变而句式不同
function rephrase(raw: string): string {
  let out = tidy(raw)
    .replace(LEAD_SUBJECT, '')
    // 把字句整体转被字句：连同施动者一起吞掉，避免「工作台上放着老钟表匠把…」残句
    .replace(/^(?:[^，,]{0,8}?)把([^，,]{2,14}?)(放在|放到|放进|拿起|放下|推开|合上|拧开|打开|收起|交给|插进|扣上|挪到|移到|折好)(.{0,10})$/, '$1被$2$3')
    .replace(/^(?![^，,]*(?:把|被))(.{2,10}?)靠在(.{2,10}?)(旁|边)$/, '$2$3搁着$1')
    .replace(/^(?![^，,]*(?:把|被))(.{2,10}?)放在(.{2,10}?)(上|里|旁)$/, '$2$3放着$1')
    .replace(/轻轻|缓缓|慢慢|静静|微微|仔细地|慢慢地|轻轻地/g, '')
    .replace(/^[，,、；;：:\s]+|[，,、；;\s]+$/g, '')
  return tidy(out)
}

function sourceNouns(visual: string): string[] {
  return extractNounPhrases(visual)
    .filter(n => n.length >= 2 && n.length <= 6 && isConcreteNoun(n))
}

function isGrounded(candidate: string, visual: string, nouns: string[]): boolean {
  const body = stripDialoguePrefix(candidate)
  if (body.length < 4 || body.length > 30) return false
  if (BAD_SPEECH.test(body) || EMOTION_LABEL.test(body)) return false
  // 允许复用原文物件名与经改写的短句，禁止整句照念（连续 14 字以上重合或原句直接包含改写句）
  if (body === visual || visual.includes(body) || speechRepeatsPicture(body, visual, 14)) return false
  // 旁白至少锚定原文中的一个具体名词或时间词，杜绝脱离粘贴内容另起话题
  const time = visual.match(TIME_WORD)?.[0]
  return nouns.some(n => body.includes(n)) || Boolean(time && body.includes(time))
}

// 依据粘贴内容衍生旁白：原文台词保留，空白镜仅在确有信息增量处补克制旁白
export function composePastedDialogue(scenes: ParsedScene[], enabled: boolean, seed = 1): string[] {
  const result = scenes.map(scene => {
    if (!enabled) return ''
    if (scene.narration) return `旁白：${scene.narration}`
    if (scene.dialogue) return `台词：${scene.dialogue}`
    return ''
  })
  if (!enabled || !scenes.length) return result

  const hasOriginalSpeech = result.some(Boolean)
  const empty = scenes.map((_, i) => i).filter(i => !result[i])
  if (!empty.length) return result
  const budget = Math.max(1, Math.min(empty.length, Math.round(scenes.length * (hasOriginalSpeech ? 0.55 : 0.7))))

  // 优先在转折、新信息与结尾处补旁白，不逐镜铺满
  const ranked = empty.map(i => {
    const scene = scenes[i]
    const prevNouns = i > 0 ? new Set(sourceNouns(scenes[i - 1].visual)) : new Set<string>()
    const newNoun = sourceNouns(scene.visual).some(n => !prevNouns.has(n)) ? 1.2 : 0
    const turn = CHANGE_WORD.test(scene.visual) ? 1.5 : 0
    const edge = i === 0 || i === scenes.length - 1 ? 1.1 : 0
    return { i, score: turn + newNoun + edge + deterministic(seed, i * 13 + 5) }
  }).sort((a, b) => b.score - a.score)

  const chosen: number[] = []
  for (const { i } of ranked) {
    if (chosen.length >= budget) break
    if (chosen.some(c => Math.abs(c - i) === 1)) continue
    chosen.push(i)
  }

  const accepted: string[] = []
  const usedGroups = new Set<string>()
  const usedMotifs = new Map<string, number>()
  const motifCap = scenes.length > 14 ? 2 : 1

  for (const i of chosen.sort((a, b) => a - b)) {
    const scene = scenes[i]
    const visual = scene.visual
    const nouns = sourceNouns(visual)
    const curClauses = clausesOf(visual)
    const prevClauses = i > 0 ? clausesOf(scenes[i - 1].visual) : []
    const curr = rephrase(curClauses[0] || visual)
    const prev = prevClauses.length ? rephrase(prevClauses[prevClauses.length - 1]) : ''
    const time = visual.match(TIME_WORD)?.[0] || ''
    // 全部由原文分句改写而来，不设「XX 的变化」之类跨题材通用套句
    const frames: string[] = []
    const prevShort = shorten(prev, 12)
    const prevComplete = /(?:了|起来|开|上|进|到|住|下|过|着|停|落|亮|断|散)$/.test(prevShort)
    if (prevComplete && curr && prev !== curr) frames.push(`${prevShort}之后，${shorten(curr, 14)}。`)
    if (curr) frames.push(`${time ? `${time}时，` : ''}${shorten(curr, 18)}。`)
    if (curr) frames.push(`${rephrase(shorten(curr, 18))}。`)
    if (prev && curr && prev !== curr) frames.push(`${shorten(rephrase(prev), 12)}之后，${shorten(rephrase(curr), 16)}。`)

    const offset = seed + i * 29
    const ordered = frames
      .map((text, k) => ({ text, key: deterministic(offset, k * 17 + 3) }))
      .sort((a, b) => a.key - b.key)
      .map(x => x.text)

    for (const frame of ordered) {
      const body = frame.replace(/[。！？]$/, '')
      if (!isGrounded(body, visual, nouns)) continue
      if (meaninglessHits(body).length || UNSUPPORTED_NARRATION.test(body)) continue
      const norm = normalizeSpeech(body)
      if (accepted.some(prevLine =>
        normalizeSpeech(prevLine) === norm || speechSimilarity(prevLine, body) >= 0.45 ||
        norm.slice(0, 3) === normalizeSpeech(prevLine).slice(0, 3)
      )) continue
      const groups = speechGroups(body)
      if (groups.some(g => usedGroups.has(g))) continue
      const motifs = speechMotifs(body)
      if (motifs.some(m => (usedMotifs.get(m) || 0) >= motifCap)) continue
      accepted.push(body)
      groups.forEach(g => usedGroups.add(g))
      motifs.forEach(m => usedMotifs.set(m, (usedMotifs.get(m) || 0) + 1))
      result[i] = `旁白：${frame}`
      break
    }
  }
  return result
}
