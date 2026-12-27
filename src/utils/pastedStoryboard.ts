// 粘贴剧本直转分镜：逐镜画面严格取自粘贴原文，不叠加模板取景、文学补充或虚构物件；
// 景别 / 运镜 / 光线 / 声音 / 剪辑按原文内容适配，台词保留原文、旁白按原文衍生改写。

import type { CameraMove, Shot, ShotSize, Storyboard } from '../types'
import { formatLighting } from './cinematography'
import { alignDurations } from './durationAlign'
import { distributeDuration } from './durationDistribute'
import type { ParsedScene, PastedScriptResult } from './pastedScript'
import { composePastedDialogue } from './pastedNarration'
import { composeEditingNote, composeSoundTrack, stabilizeLighting } from './productionDesign'
import { buildPrompt } from './prompt'
import {
  adaptCameraMoveToVisual, adaptLightingToVisual, adaptShotSizeToVisual,
  buildPromptSuggestion, humanizeBrief,
} from './shotBrief'
import { arcOf, buildGlobalVisual } from './storyboardEngine'
import type { StyleProfile } from './styleProfiles'
import type { VideoCategoryProfile } from './videoCategories'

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
  const globalLighting = formatLighting(analysis.lightingSpec)
  const durations = distributeDuration(p.duration, scenes.length)
  const seed = gv.seed
  const now = Date.now()
  const dialogues = composePastedDialogue(scenes, p.defaultNarration !== false, seed)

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
    const lighting = stabilizeLighting(adaptLightingToVisual(visual, analysis, arc, usedLightNotes), globalLighting)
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
      audio: '',
      dialogue: dialogues[i] || '',
      editingTip: '',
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

  // 全局对白确定后再回填声音总谱与剪辑衔接，保证 J/L-cut 与动作接动作有前后镜依据
  shots.forEach((shot, i) => {
    const prev = i > 0 ? shots[i - 1] : undefined
    const next = i < shots.length - 1 ? shots[i + 1] : undefined
    const text = shot.description
    shot.audio = composeSoundTrack({
      text,
      arc: arcOf(scenes.length === 1 ? 0 : i / (scenes.length - 1)),
      setting: analysis.setting,
      shotSize: shot.shotSize,
      index: i,
      total: shots.length,
      hasDialogue: Boolean(shot.dialogue),
      nextHasDialogue: Boolean(next?.dialogue),
      category,
    })
    shot.editingTip = composeEditingNote({
      arc: arcOf(scenes.length === 1 ? 0 : i / (scenes.length - 1)),
      index: i,
      total: shots.length,
      size: shot.shotSize,
      move: shot.cameraMove,
      prevSize: prev?.shotSize,
      prevMove: prev?.cameraMove,
      prevText: prev?.description,
      text,
      nextHasDialogue: Boolean(next?.dialogue),
    })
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
      lighting: globalLighting,
    },
    shots: alignDurations(shots, p.duration),
    createdAt: new Date().toISOString(),
  }
}
