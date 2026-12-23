import { useState } from 'react'
import type { CameraMove, Shot, ShotSize, Storyboard } from '../types'
import { CAMERA_MOVE_LIST, SHOT_SIZE_LIST, SHOT_SIZE_SPECS } from '../utils/cinematography'
import { deriveBriefFromVisual, syncShotVisuals, type VisualChange, type VisualLinkFields } from '../utils/shotBrief'

interface Props {
  shot: Shot
  storyboard: Storyboard
  onSave: (patch: Partial<Shot>) => void
  onClose: () => void
}

export default function ShotEditor({ shot, storyboard, onSave, onClose }: Props) {
  const { meta, globalVisual } = storyboard
  const totalDuration = meta.duration
  const [duration, setDuration] = useState(shot.duration)
  const [shotSize, setShotSize] = useState<ShotSize>(shot.shotSize)
  const [cameraMove, setCameraMove] = useState<CameraMove>(shot.cameraMove)
  const [brief, setBrief] = useState(shot.brief || deriveBriefFromVisual(shot.description, meta.hasCharacter))
  const [description, setDescription] = useState(shot.description)
  const [lighting, setLighting] = useState(shot.lighting)
  const [audio, setAudio] = useState(shot.audio)
  const [dialogue, setDialogue] = useState(shot.dialogue)
  const [editingTip, setEditingTip] = useState(shot.editingTip)
  const [prompt, setPrompt] = useState(shot.prompt)
  const [promptSuggestion, setPromptSuggestion] = useState(shot.promptSuggestion)
  const [promptEditedManually, setPromptEditedManually] = useState(false)

  const ctx = {
    theme: meta.theme,
    mood: meta.mood,
    specificContent: meta.specificContent,
    videoCategory: meta.videoCategory,
    style: meta.style,
    customStyle: meta.customStyle,
    hasCharacter: meta.hasCharacter,
  }

  // 三级联动：简述 > 描述 > 提示词，并让景别 / 运镜 / 光线主动迎合画面
  const sync = (change: VisualChange, overrides: Partial<VisualLinkFields>) => {
    const next = syncShotVisuals(
      { brief, description, shotSize, cameraMove, lighting, prompt, promptSuggestion, ...overrides },
      change,
      globalVisual,
      meta.aspectRatio,
      ctx,
      globalVisual.seed
    )
    setBrief(next.brief)
    setDescription(next.description)
    setShotSize(next.shotSize)
    setCameraMove(next.cameraMove)
    setLighting(next.lighting)
    setPrompt(next.prompt)
    setPromptSuggestion(next.promptSuggestion)
    setPromptEditedManually(false)
    return next
  }

  const projectedTotal = totalDuration - shot.duration + (Number.isFinite(duration) ? duration : 0)
  const mismatch = projectedTotal !== totalDuration

  const inputClass =
    'w-full rounded-xl bg-bg/70 border border-border px-3 py-2 text-sm text-slate-100 placeholder:text-muted/60 focus:outline-none focus:border-primary/60 focus:ring-2 focus:ring-primary/20 resize-y leading-relaxed'

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm p-0 sm:p-4">
      <div className="w-full max-w-2xl max-h-[94vh] flex flex-col rounded-t-2xl sm:rounded-2xl bg-card border border-border shadow-2xl">
        <div className="flex items-center justify-between px-5 py-4 border-b border-border">
          <h2 className="font-semibold text-base">编辑镜 {shot.no}</h2>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-lg bg-black/30 border border-border text-muted hover:text-white"
          >
            ✕
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
          {mismatch && (
            <div className="rounded-xl border border-amber-400/40 bg-amber-400/10 px-3 py-2 text-xs text-amber-200">
              时长一致性提示：保存后各镜合计 {projectedTotal}s，与目标 {totalDuration}s 不一致
            </div>
          )}

          <div className="rounded-xl border border-emerald-400/30 bg-emerald-400/[0.06] px-3 py-2 text-xs text-emerald-100 leading-relaxed">
            画面简述优先级最高，画面描述次之，提示词最低；修改简述或描述后会自动联动画面描述、提示词，以及景别、运镜与光线。
          </div>

          <div className="grid grid-cols-3 gap-3">
            <label className="block">
              <span className="block text-xs text-muted mb-1.5">时长（秒）</span>
              <input
                type="number"
                min={2}
                value={duration}
                onChange={e => {
                  const v = parseInt(e.target.value, 10)
                  setDuration(Number.isFinite(v) && v >= 2 ? v : 2)
                }}
                className={inputClass}
              />
            </label>
            <label className="block">
              <span className="block text-xs text-muted mb-1.5">景别</span>
              <select
                value={shotSize}
                onChange={e => {
                  const v = e.target.value as ShotSize
                  setShotSize(v)
                  sync('shotSize', { shotSize: v })
                }}
                className={inputClass}
              >
                {SHOT_SIZE_LIST.map(s => (
                  <option key={s} value={s}>
                    {s} · {SHOT_SIZE_SPECS[s].abbr}
                  </option>
                ))}
              </select>
            </label>
            <label className="block">
              <span className="block text-xs text-muted mb-1.5">运镜</span>
              <select
                value={cameraMove}
                onChange={e => {
                  const v = e.target.value as CameraMove
                  setCameraMove(v)
                  sync('cameraMove', { cameraMove: v })
                }}
                className={inputClass}
              >
                {CAMERA_MOVE_LIST.map(m => <option key={m} value={m}>{m}</option>)}
              </select>
            </label>
          </div>

          <label className="block">
            <span className="block text-xs text-emerald-200 mb-1.5">画面简述（简单易懂 · 最高优先级）</span>
            <textarea
              rows={2}
              value={brief}
              onChange={e => setBrief(e.target.value)}
              onBlur={() => sync('brief', { brief })}
              className={`${inputClass} border-emerald-400/30`}
            />
          </label>
          <label className="block">
            <span className="block text-xs text-muted mb-1.5">画面描述（具象内容 · 次优先级）</span>
            <textarea
              rows={3}
              value={description}
              onChange={e => setDescription(e.target.value)}
              onBlur={() => sync('description', { description })}
              className={inputClass}
            />
          </label>
          <label className="block">
            <span className="block text-xs text-muted mb-1.5">光线</span>
            <input
              type="text"
              value={lighting}
              onChange={e => setLighting(e.target.value)}
              onBlur={() => sync('lighting', { lighting })}
              className={inputClass}
            />
          </label>
          <label className="block">
            <span className="block text-xs text-muted mb-1.5">音效 / 配乐</span>
            <textarea rows={2} value={audio} onChange={e => setAudio(e.target.value)} className={inputClass} />
          </label>
          <label className="block">
            <span className="block text-xs text-muted mb-1.5">台词 / 旁白</span>
            <textarea rows={2} value={dialogue} onChange={e => setDialogue(e.target.value)} className={inputClass} />
          </label>
          <label className="block">
            <span className="block text-xs text-muted mb-1.5">剪辑建议</span>
            <input type="text" value={editingTip} onChange={e => setEditingTip(e.target.value)} className={inputClass} />
          </label>
          <label className="block">
            <span className="block text-xs text-muted mb-1.5">提示词建议（一行）</span>
            <input type="text" value={promptSuggestion} onChange={e => setPromptSuggestion(e.target.value)} className={inputClass} />
          </label>
          <label className="block">
            <span className="block text-xs text-muted mb-1.5">画面生成 AI 提示词 Prompt</span>
            <textarea
              rows={5}
              value={prompt}
              onChange={e => {
                setPrompt(e.target.value)
                setPromptEditedManually(true)
              }}
              className={`${inputClass} border-primary/30 text-blue-100 font-mono text-xs`}
            />
          </label>
        </div>

        <div className="flex justify-end gap-2 px-5 py-4 border-t border-border">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl bg-black/30 border border-border px-4 py-2.5 text-sm text-slate-200"
          >
            取消
          </button>
          <button
            type="button"
            onClick={() => {
              const visualChanged =
                brief !== (shot.brief || deriveBriefFromVisual(shot.description, meta.hasCharacter)) ||
                description !== shot.description ||
                shotSize !== shot.shotSize ||
                cameraMove !== shot.cameraMove ||
                lighting !== shot.lighting
              const final = visualChanged
                ? sync('none', {})
                : { brief, description, shotSize, cameraMove, lighting, prompt, promptSuggestion }
              onSave({
                duration: Math.max(2, duration),
                brief: final.brief,
                shotSize: final.shotSize,
                cameraMove: final.cameraMove,
                description: final.description,
                lighting: final.lighting,
                audio,
                dialogue,
                editingTip,
                prompt: promptEditedManually ? prompt : final.prompt,
                promptSuggestion: final.promptSuggestion,
              })
              onClose()
            }}
            className="btn-gradient rounded-xl px-5 py-2.5 text-sm"
          >
            保存
          </button>
        </div>
      </div>
    </div>
  )
}
