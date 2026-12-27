// 粘贴剧本直转分镜：逐镜画面严格取自粘贴原文，不叠加模板取景、文学补充或虚构物件；
// 景别 / 运镜 / 光线 / 声音 / 剪辑按原文内容适配，台词保留原文、旁白按原文衍生改写。

import type { CameraMove, Shot, ShotSize, Storyboard } from '../types'
import {
  EDITING_EFFECTS, formatEditingEffect, formatLighting,
  type Arc, type EditingEffect, type ThemeAnalysis,
} from './cinematography'
import { alignDurations } from './durationAlign'
import { distributeDuration } from './durationDistribute'
import type { ParsedScene, PastedScriptResult } from './pastedScript'
import { composePastedDialogue } from './pastedNarration'
import { buildPrompt } from './prompt'
import {
  adaptCameraMoveToVisual, adaptLightingToVisual, adaptShotSizeToVisual,
  buildPromptSuggestion, humanizeBrief,
} from './shotBrief'
import { arcOf, buildGlobalVisual } from './storyboardEngine'
import type { StyleProfile } from './styleProfiles'
import type { VideoCategoryProfile } from './videoCategories'

const FOLEY: Array<[RegExp, string]> = [
  [/雨|积水|水|雪|冰|雾/, '水珠与湿面接触的细响'],
  [/纸|书|报|信封|笔记/, '纸页翻动与边缘摩擦的轻响'],
  [/金属|栏杆|铁|锁|钥|铜|齿轮|指针/, '金属边缘相碰的短促轻响'],
  [/木|门|桌|箱|椅|窗框|工作台/, '木件挪动时的低沉摩擦声'],
  [/布|伞|衣|帘|毛衣|袖口/, '布料表面展开的窸窣声'],
  [/玻璃|窗|杯|瓶|瓷/, '玻璃器皿轻触的清脆声'],
]

function composePastedAudio(visual: string, category: VideoCategoryProfile, index: number): string {
  const foley = FOLEY.find(([re]) => re.test(visual))?.[1] || '现场环境声与本镜动作同步'
  const bed = index === 0 ? '现场底噪先入' : index % 2 === 0 ? '环境声随空间衔接' : '近处实声保持连续'
  return `${bed}；${foley}；${category.audioStyle || '同期声与氛围声保持统一'}`
}

function fitEffect(
  arc: Arc,
  pace: ThemeAnalysis['pace'],
  category: VideoCategoryProfile,
  seed: number,
  index: number,
  recent: string[]
): EditingEffect {
  const pool = EDITING_EFFECTS.filter(e => e.arcs.includes(arc) && e.paces.includes(pace))
  const candidates = pool.length ? pool : EDITING_EFFECTS.filter(e => e.arcs.includes(arc))
  const kindMatched = category.preferEditingKind === '均衡'
    ? candidates
    : candidates.filter(e => e.kind === category.preferEditingKind)
  const base = kindMatched.length ? kindMatched : candidates
  const fresh = base.filter(e => !recent.includes(e.name))
  const list = fresh.length ? fresh : base.length ? base : EDITING_EFFECTS
  const pick = Math.abs(Math.sin((seed + index * 37.13) * 12.9898) * 43758.5453)
  return list[Math.floor(pick) % list.length]
}

function deriveBrief(visual: string, hasCharacter: boolean): string {
  const clauses = visual.split(/[，,；;。]/).map(s => s.trim()).filter(s => s.length >= 4)
  const first = clauses[0] || visual
  let brief = humanizeBrief(first, hasCharacter)
  if (clauses[1] && brief.length + clauses[1].length <= 36) {
    brief = `${brief.replace(/[。；;，,]$/, '')}，${humanizeBrief(clauses[1], hasCharacter).replace(/[。；;，,]$/, '')}`
  }
  if (!brief || brief.length < 4) brief = humanizeBrief(visual.slice(0, 36), hasCharacter)
  return brief.replace(/[。；;，,]+$/, '') + '。'
}

export function createPastedStoryboard(
  parsed: PastedScriptResult,
  profile: StyleProfile,
  category: VideoCategoryProfile
): Storyboard {
  const p = parsed.effectiveParams
  const scenes: ParsedScene[] = parsed.scenes
  const analysis = parsed.analysis
  const hasCharacter = parsed.hasCharacter
  const gv = buildGlobalVisual(p, profile, analysis, category)
  const durations = distributeDuration(p.duration, scenes.length)
  const seed = gv.seed
  const now = Date.now()
  const dialogues = composePastedDialogue(scenes, p.defaultNarration !== false, seed)

  const recentEffects: string[] = []
  const recentSizes: ShotSize[] = []
  let prevMove: CameraMove | undefined
  const usedLightNotes = new Set<string>()

  const shots: Shot[] = scenes.map((scene, i) => {
    const arc = arcOf(scenes.length === 1 ? 0 : i / (scenes.length - 1))
    // 画面描述逐字来自粘贴原文，只做标点整理，绝不混入模板取景与虚构细节
    const description = scene.visual.replace(/[；;，,]{2,}/g, '，').replace(/^[，,、；;\s]+|[，,、；;\s]+$/g, '').trim()
    const brief = deriveBrief(description, hasCharacter)
    const visual = `${brief}；${description}`
    const shotSize = adaptShotSizeToVisual(visual, arc, profile, category, recentSizes.slice(-2))
    recentSizes.push(shotSize)
    const cameraMove = adaptCameraMoveToVisual(visual, shotSize, arc, category, seed, i, prevMove)
    prevMove = cameraMove
    const lighting = adaptLightingToVisual(visual, analysis, arc, usedLightNotes)
    const effect = fitEffect(arc, analysis.pace, category, seed, i, recentEffects.slice(-3))
    recentEffects.push(effect.name)
    const shotBase = { brief, shotSize, cameraMove, description, lighting }
    return {
      id: `shot-${now}-${i}`,
      no: String(i + 1).padStart(2, '0'),
      duration: durations[i],
      brief,
      shotSize,
      cameraMove,
      description,
      lighting,
      audio: composePastedAudio(description, category, i),
      dialogue: dialogues[i] || '',
      editingTip: formatEditingEffect(effect),
      prompt: buildPrompt(shotBase, gv, p.aspectRatio, {
        theme: parsed.theme,
        specificContent: '',
        mood: '',
        selectedSuggestions: [],
      }),
      promptSuggestion: buildPromptSuggestion(brief, shotSize, cameraMove, lighting, description),
      imageUrl: '',
      imageStatus: 'idle',
      imageError: '',
    }
  })

  return {
    meta: {
      theme: parsed.theme,
      specificContent: '',
      duration: p.duration,
      aspectRatio: p.aspectRatio,
      videoCategory: p.videoCategory || '电影',
      hasCharacter,
      selectedSuggestions: [],
      enrichSuggestions: false,
      style: p.style || '写实',
      customStyle: p.customStyle || '',
      mood: '',
      shotCountMode: 'fixed',
      fixedCount: scenes.length,
      randomMin: p.randomMin || 8,
      randomMax: p.randomMax || 30,
      searchContext: '',
      autoSearch: false,
      defaultNarration: p.defaultNarration !== false,
      qualityTier: p.qualityTier || 'standard',
      qualityMinutes: p.qualityMinutes || 30,
      pastedScript: p.pastedScript,
    },
    globalVisual: {
      ...gv,
      scene: `依据粘贴剧本：${scenes.map(s => s.visual).join('；').slice(0, 240)}`,
      lighting: formatLighting(analysis.lightingSpec),
    },
    shots: alignDurations(shots, p.duration),
    createdAt: new Date().toISOString(),
  }
}
