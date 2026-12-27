// 粘贴已有剧本模式：直接把用户粘贴的剧本文本转换为分镜脚本，
// 不生成新剧本，也不受主题、关键词、情绪基调、有无人物等输入模块约束。

import type { GenerateParams } from '../types'
import { analyzeThemeDetailed, type Arc, type ThemeAnalysis } from './cinematography'
import { arcOf } from './storyboardEngine'
import { distributeDuration } from './durationDistribute'
import type { ScriptBeat, ScriptPlan } from './scriptPlanner'
import { extractNounPhrases, isConcreteNoun } from './wordClass'

export interface ParsedScene {
  visual: string
  dialogue: string
  narration?: string
}

export interface PastedScriptResult {
  theme: string
  analysis: ThemeAnalysis
  hasCharacter: boolean
  scenes: ParsedScene[]
  plan: ScriptPlan
  effectiveParams: GenerateParams
}

const HEADER =
  /^\s*(?:第\s*[0-9一二三四五六七八九十]+\s*[镜场幕段]|镜头\s*\d+|场景\s*\d+|镜号\s*\d+|SHOT\s*\d+|[0-9]+\s*[.、)）:：])\s*[:：.、\-]?\s*(.*)$/i
const BULLET = /^\s*[-*•·]\s+(.+)$/
const TABLE_ROW = /^\s*\|?\s*\d+\s*\|(.+?)\|?\s*$/
const TIME_TAG = /\[?\d{1,2}:\d{2}(?:\s*[-~–]\s*\d{1,2}:\d{2})?\]?|（\s*\d+(?:\.\d+)?\s*秒\s*）|\(\s*\d+(?:\.\d+)?\s*s\s*\)/gi
const TECH_PREFIX = /^(?:全景|中全景|远景|大远景|中景|中近景|近景|特写|大特写|固定机位|缓推|缓拉|急推|急拉|横移|横摇|纵摇|升降|环绕|跟拍|前跟|后跟|侧跟|手持跟拍|航拍俯冲)\s*[：:，,、\-]\s*/
const QUOTED_DIALOGUE = /[「“"]([^」”"]{2,140})[」”"]/g
const LABELED_DIALOGUE = /(台词|对白|旁白|人物对白)\s*[：:]\s*(.+?)(?=[；;。]|$)/g

function tidyText(raw: string): string {
  return (raw || '')
    .replace(/^[#>\s*]+/, '')
    .replace(/\*\*/g, '')
    .replace(TIME_TAG, ' ')
    .replace(TECH_PREFIX, '')
    .replace(/^[（(]?\s*(?:全景|中景|近景|特写|远景|固定机位|缓推|缓拉|横移|跟拍)[^）)]{0,12}[）)]/, '')
    .replace(/\s+/g, ' ')
    .replace(/[，,]{2,}/g, '，')
    .replace(/^[，,、；;：:\s]+|[，,、；;：:\s]+$/g, '')
    .trim()
}

function splitRawScenes(raw: string): { blocks: string[]; hasMarkers: boolean } {
  const lines = raw.replace(/\r\n?/g, '\n').split('\n')
  const blocks: string[] = []
  let current: string[] = []
  let hasMarkers = false

  for (const line of lines) {
    const trimmed = line.trim()
    if (!trimmed) {
      if (current.length) {
        blocks.push(current.join(' '))
        current = []
      }
      continue
    }
    // 跳过表格表头行，避免「镜号 / 画面内容 / 台词」被当成一镜画面
    if (trimmed.startsWith('|') && /镜号|画面内容|台词|景别|时长/.test(trimmed) && !/\d/.test(trimmed)) {
      continue
    }
    const table = trimmed.match(TABLE_ROW)
    if (table) {
      hasMarkers = true
      if (current.length) blocks.push(current.join(' '))
      current = []
      const cells = table[1].split('|').map(tidyText).filter(Boolean)
        .filter(cell => !/^(?:全景|中全景|远景|大远景|中景|中近景|近景|特写|大特写|固定机位|缓推|缓拉|急推|急拉|横移|横摇|纵摇|升降|环绕|跟拍|前跟|后跟|侧跟|手持跟拍|航拍俯冲|\d+(?:\.\d+)?\s*s?)$/i.test(cell))
      blocks.push(cells.join('；'))
      continue
    }
    const header = trimmed.match(HEADER)
    if (header) {
      hasMarkers = true
      if (current.length) blocks.push(current.join(' '))
      current = header[1] ? [header[1]] : []
      continue
    }
    const bullet = trimmed.match(BULLET)
    if (bullet && !hasMarkers) {
      if (current.length) blocks.push(current.join(' '))
      current = [bullet[1]]
      continue
    }
    current.push(trimmed.replace(/^[-*•·]\s*/, ''))
  }
  if (current.length) blocks.push(current.join(' '))
  return { blocks: blocks.map(tidyText).filter(Boolean), hasMarkers }
}

function extractDialogueAndVisual(raw: string): ParsedScene {
  const quotes: string[] = []
  const labeled: string[] = []
  const narration: string[] = []
  let visual = raw.replace(QUOTED_DIALOGUE, (_m, text: string) => {
    quotes.push(text.trim())
    return ' '
  })
  visual = visual.replace(LABELED_DIALOGUE, (_m, label: string, text: string) => {
    const content = text.trim()
    if (/旁白/.test(label)) narration.push(content)
    else labeled.push(content)
    return ' '
  })
  visual = tidyText(visual)
  const dialogue = [...quotes, ...labeled].filter(Boolean).join('；')
  return { visual, dialogue, narration: narration.filter(Boolean).join('；') || undefined }
}

function parseScenes(raw: string): ParsedScene[] {
  const { blocks, hasMarkers } = splitRawScenes(raw)
  let rawScenes = blocks.map(extractDialogueAndVisual).filter(s => s.visual.length >= 2)
  if (!hasMarkers || rawScenes.length < 2) {
    const paragraphs = raw.replace(/\r\n?/g, '\n').split(/\n\s*\n/)
      .map(tidyText).filter(Boolean)
      .map(extractDialogueAndVisual).filter(s => s.visual.length >= 2)
    if (paragraphs.length >= 2) rawScenes = paragraphs
  }
  if (rawScenes.length < 2) {
    const sentences = raw.replace(/\r\n?/g, '\n')
      .split(/(?<=[。！？!?])/)
      .map(tidyText).filter(Boolean)
      .map(extractDialogueAndVisual).filter(s => s.visual.length >= 2)
    const grouped: ParsedScene[] = []
    for (let i = 0; i < sentences.length; i += 2) {
      const pair = sentences.slice(i, i + 2)
      grouped.push({
        visual: pair.map(p => p.visual).join(' '),
        dialogue: pair.map(p => p.dialogue).filter(Boolean).join('；'),
        narration: pair.map(p => p.narration).filter(Boolean).join('；') || undefined,
      })
    }
    if (grouped.length >= 2) rawScenes = grouped
  }
  return rawScenes
}

function joinSpeech(items: Array<string | undefined>): string | undefined {
  return items.filter(Boolean).join('；') || undefined
}

// 原文拆句：仅在已有标点处切分，绝不凭空补写画面内容
function splittableClauses(visual: string): string[] {
  const semi = visual.split(/[；;。]/).map(tidyText)
    .filter(c => c.length >= 6 && !/^(?:全景|中景|近景|特写|远景|固定机位|缓推|缓拉)$/.test(c))
  if (semi.length >= 2) return semi
  const comma = visual.split(/[，,]/).map(tidyText).filter(c => c.length >= 4)
  return comma.length >= 2 ? comma : []
}

function fitSceneCount(scenes: ParsedScene[], target: number): ParsedScene[] {
  if (scenes.length === target) return scenes
  if (scenes.length > target) {
    // 压缩镜数时按原顺序合并相邻内容，完整保留全部画面分句与全部台词/旁白，不丢弃任何原文
    return Array.from({ length: target }, (_, i) => {
      const from = Math.floor((i * scenes.length) / target)
      const to = Math.max(from + 1, Math.floor(((i + 1) * scenes.length) / target))
      const group = scenes.slice(from, to)
      return {
        visual: group.map(s => s.visual).join('；'),
        dialogue: joinSpeech(group.map(s => s.dialogue)) || '',
        narration: joinSpeech(group.map(s => s.narration)),
      }
    })
  }
  // 场景少于目标镜头数时，只按原文已有分句拆分；拆不动就保持原镜数，绝不复制或杜撰
  const out: ParsedScene[] = []
  const base = Math.floor(target / scenes.length)
  const extra = target % scenes.length
  scenes.forEach((scene, idx) => {
    const take = base + (idx < extra ? 1 : 0)
    if (take <= 1) {
      out.push(scene)
      return
    }
    const usable = splittableClauses(scene.visual)
    if (usable.length < take) {
      out.push(scene)
      return
    }
    for (let k = 0; k < take; k++) {
      out.push({
        visual: usable[k],
        dialogue: k === 0 ? scene.dialogue : '',
        narration: k === 0 ? scene.narration : undefined,
      })
    }
  })
  return out
}

function rankNouns(text: string): string[] {
  const counts = new Map<string, number>()
  for (const noun of extractNounPhrases(text)) {
    if (noun.length > 6 || !isConcreteNoun(noun)) continue
    counts.set(noun, (counts.get(noun) || 0) + 1)
  }
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || b[0].length - a[0].length)
    .map(([word]) => word)
    .slice(0, 14)
}

function stageOf(ratio: number): ScriptBeat['stage'] {
  if (ratio < 0.2) return 'establish'
  if (ratio < 0.45) return 'approach'
  if (ratio < 0.7) return 'engage'
  if (ratio < 0.88) return 'confront'
  return 'settle'
}

export function parsePastedScript(raw: string, params: GenerateParams): PastedScriptResult {
  const scenes = parseScenes(raw)
  if (!scenes.length) throw new Error('粘贴的剧本内容为空或无法识别，请至少填写一段可拍摄的画面描述')

  // 镜数完全由粘贴剧本决定：自动=按原文段落/镜号一一对应；手动=仅在原文已有分句处拆或按序合并
  const maxAllowed = Math.max(2, Math.min(80, Math.floor(params.duration / 2)))
  const requested = params.shotCountMode === 'fixed'
    ? Math.max(2, Math.min(80, Math.round(params.fixedCount || scenes.length)))
    : scenes.length
  const expandable = scenes.reduce((sum, s) => sum + Math.max(1, splittableClauses(s.visual).length), 0)
  const target = Math.max(1, Math.min(maxAllowed, requested, expandable))
  const fitted = fitSceneCount(scenes, target)

  const fullText = fitted.map(s => s.visual).join(' ')
  const topNouns = rankNouns(fullText)
  const firstVisual = fitted[0].visual.replace(/^[-*•·]\s*/, '')
  const theme = (firstVisual.split(/[，,。；;]/)[0] || firstVisual).slice(0, 18) || '粘贴剧本'
  const base = analyzeThemeDetailed(theme, '', fullText.slice(0, 300))
  const core = topNouns[0] || base.coreObject || theme.slice(0, 6)
  const props = topNouns.filter(n => n !== core)
  const hasCharacter = /(?:人物|主角|他|她|他们|男人|女人|男子|女子|老人|孩子|青年|手|脸|唇|眼|走|跑|说|拿起|放下|推开|坐下|站起|微笑|回头|转身|披上|穿上)/.test(fullText)
  const settingNoun = props.find(n => /店|屋|房|街|路|室|台|场|园|林|院|厅|巷|桥|站/.test(n))
  const setting = base.setting && !/围绕|实体空间/.test(base.setting)
    ? base.setting
    : settingNoun || '剧本所呈现的空间'

  const analysis: ThemeAnalysis = {
    ...base,
    subject: hasCharacter ? '剧本中的人物' : base.subject,
    specificContent: '',
    specificItems: props.slice(0, 6),
    themeAnchor: core,
    coreObject: core,
    coreAction: base.coreAction && !/位置变化|发生变化/.test(base.coreAction) ? base.coreAction : '按剧本推进',
    themeTokens: Array.from(new Set([core, ...props.slice(0, 6)])),
    setting,
    detail: fitted[0].visual.slice(0, 90),
    props: Array.from(new Set([core, ...props])),
  }

  const durations = distributeDuration(params.duration, fitted.length)
  const beats: ScriptBeat[] = fitted.map((scene, i) => {
    const ratio = fitted.length === 1 ? 0.5 : i / (fitted.length - 1)
    const arc: Arc = arcOf(ratio)
    const nouns = rankNouns(scene.visual)
    const focus = nouns.find(n => n !== core) || core
    const supporting = nouns.find(n => n !== focus) || props.find(n => n !== focus) || core
    const action = scene.visual
    const effect = ''
    const prev = i > 0 ? fitted[i - 1] : undefined
    return {
      index: i,
      arc,
      stage: stageOf(ratio),
      duration: durations[i],
      scene: setting,
      subject: hasCharacter ? base.subjectLook : '',
      focus,
      supporting: supporting === focus ? core : supporting,
      action,
      effect,
      cause: prev ? `承接上一镜：${prev.visual.slice(0, 40)}` : `剧本开篇：${scene.visual.slice(0, 40)}`,
      goal: action.slice(0, 46),
      consequence: '',
      themeBeat: '',
      keywordCue: undefined,
      spineDriven: true,
      variant: 0,
    }
  })

  const plan: ScriptPlan = {
    logline: `依据粘贴剧本直接拆分为 ${fitted.length} 镜：${theme}`,
    throughline: fitted.map((s, i) => `第 ${i + 1} 镜：${s.visual.slice(0, 48)}`).join('；'),
    source: 'local',
    acts: (['opening', 'development', 'climax', 'ending'] as Arc[]).map(arc => {
      const idx = Math.min(fitted.length - 1, Math.floor((beats.findIndex(b => b.arc === arc) + 1) * fitted.length / 4))
      return { arc, summary: fitted[Math.max(0, idx)]?.visual.slice(0, 90) || theme }
    }),
    beats,
  }

  const effectiveParams: GenerateParams = {
    ...params,
    theme,
    specificContent: '',
    selectedSuggestions: [],
    enrichSuggestions: false,
    suggestionPool: [],
    extraItems: [],
    searchContext: '',
    autoSearch: false,
    mood: '',
    hasCharacter,
    shotCountMode: 'fixed',
    fixedCount: fitted.length,
    // 已有剧本即最终剧本，禁用外接剧本改写；仅保留用户显式开启的分镜增强
    scriptModel: params.scriptModel
      ? { ...params.scriptModel, useForScript: false }
      : undefined,
    pastedScript: raw,
  }
  return { theme, analysis, hasCharacter, scenes: fitted, plan, effectiveParams }
}
