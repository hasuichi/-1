import { useCallback, useEffect, useRef, useState } from 'react'
import type { GenerateParams, GenerationProgress, Shot, Storyboard } from '../types'
import { generateShotImage, generateStoryboard, IMAGE_COOLDOWN_MS } from '../api'
import DurationBar from '../components/DurationBar'
import GlobalVisualPanel from '../components/GlobalVisualPanel'
import ShotCard from '../components/ShotCard'
import ShotEditor from '../components/ShotEditor'
import { useToast } from '../components/Toast'
import { toCSV, toJSON, toMarkdown, downloadText } from '../utils/exporter'
import { downloadImages } from '../utils/downloadImages'
import { copyText } from '../utils/clipboard'
import { searchWeb, resultsToContext } from '../utils/search'
import { buildPrompt } from '../utils/prompt'

interface Props {
  storyboard: Storyboard
  onStoryboardChange: (sb: Storyboard) => void
  onBack: () => void
  regenerateParams?: GenerateParams | null
  onRegenerated?: (sb: Storyboard) => void
}

type ExportFormat = 'md' | 'csv' | 'json'
type ExportAction = 'download' | 'copy'

const FORMAT_LABEL: Record<ExportFormat, string> = {
  md: 'Markdown',
  csv: 'CSV',
  json: 'JSON',
}

const sleep = (ms: number) => new Promise<void>(r => setTimeout(r, ms))

function preloadImage(url: string, timeoutMs = 25000): Promise<boolean> {
  return new Promise(resolve => {
    const img = new Image()
    let settled = false
    const finish = (ok: boolean) => {
      if (settled) return
      settled = true
      window.clearTimeout(timer)
      img.onload = null
      img.onerror = null
      resolve(ok)
    }
    const timer = window.setTimeout(() => finish(false), timeoutMs)
    img.onload = () => finish(true)
    img.onerror = () => finish(false)
    img.src = url
  })
}

export default function StoryboardPage({
  storyboard, onStoryboardChange, onBack, regenerateParams, onRegenerated,
}: Props) {
  const { showToast } = useToast()
  const sbRef = useRef(storyboard)
  sbRef.current = storyboard

  const [regenerating, setRegenerating] = useState(false)
  const [regenProgress, setRegenProgress] = useState<GenerationProgress | null>(null)
  const [batchRunning, setBatchRunning] = useState(false)
  const [batchProgress, setBatchProgress] = useState<{ done: number; total: number } | null>(null)
  const batchAbortRef = useRef(false)
  const searchControllersRef = useRef<AbortController[]>([])
  const [exportOpen, setExportOpen] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)
  const cooldownUntilRef = useRef(0)
  const [cooldownSeconds, setCooldownSeconds] = useState(0)
  const cooling = cooldownSeconds > 0

  useEffect(() => {
    return () => {
      batchAbortRef.current = true
      searchControllersRef.current.forEach(c => c.abort())
    }
  }, [])

  useEffect(() => {
    if (!cooling) return
    const timer = window.setInterval(() => {
      const left = Math.ceil((cooldownUntilRef.current - Date.now()) / 1000)
      if (left <= 0) {
        cooldownUntilRef.current = 0
        setCooldownSeconds(0)
      } else {
        setCooldownSeconds(left)
      }
    }, 250)
    return () => window.clearInterval(timer)
  }, [cooling])

  const startCooldown = useCallback(() => {
    cooldownUntilRef.current = Date.now() + IMAGE_COOLDOWN_MS
    setCooldownSeconds(Math.ceil(IMAGE_COOLDOWN_MS / 1000))
  }, [])

  const waitCooldown = useCallback(async () => {
    const remain = cooldownUntilRef.current - Date.now()
    if (remain > 0) await sleep(remain)
  }, [])

  const commit = useCallback(
    (next: Storyboard) => {
      sbRef.current = next
      onStoryboardChange(next)
    },
    [onStoryboardChange]
  )

  const applyShotById = useCallback(
    (id: string, patch: Partial<Shot>) => {
      const cur = sbRef.current
      const shots = cur.shots.map(s => (s.id === id ? { ...s, ...patch } : s))
      commit({ ...cur, shots })
    },
    [commit]
  )

  const updateShot = useCallback(
    (id: string, patch: Partial<Shot>) => {
      applyShotById(id, patch)
    },
    [applyShotById]
  )

  const generateShotAt = useCallback(
    async (id: string): Promise<void> => {
      if (Date.now() < cooldownUntilRef.current) {
        showToast('生成功能冷却中，请稍候')
        return
      }
      const cur = sbRef.current
      const shot = cur.shots.find(s => s.id === id)
      if (!shot || shot.imageStatus === 'loading') return

      const prompt = shot.prompt.trim()
      if (!prompt) {
        applyShotById(id, { imageStatus: 'error', imageError: '提示词为空，请先填写' })
        showToast('提示词为空，请先填写')
        return
      }

      let requested = false
      applyShotById(id, { imageStatus: 'loading', imageError: '' })
      try {
        requested = true
        const res = await generateShotImage({
          prompt,
          aspectRatio: cur.meta.aspectRatio,
          seed: cur.globalVisual.seed,
          no: shot.no,
          theme: cur.meta.theme,
        }, cur.globalVisual)

        if (res.ok && res.imageUrl) {
          const ok = await preloadImage(res.imageUrl)
          if (ok) {
            applyShotById(id, { imageUrl: res.imageUrl, imageStatus: 'done', imageError: '' })
          } else {
            applyShotById(id, { imageStatus: 'error', imageError: '画面加载超时或失败，请重试' })
          }
        } else if (res.code === 'NO_IMAGE_KEY') {
          applyShotById(id, { imageStatus: 'needkey', imageError: res.error || '' })
        } else {
          applyShotById(id, { imageStatus: 'error', imageError: res.error || '画面生成失败' })
        }
      } finally {
        if (requested) startCooldown()
      }
    },
    [applyShotById, showToast, startCooldown]
  )

  const retryShot = useCallback(
    (id: string) => {
      void generateShotAt(id)
    },
    [generateShotAt]
  )

  const handleImageError = useCallback(
    (id: string) => {
      const cur = sbRef.current
      const shot = cur.shots.find(s => s.id === id)
      if (!shot || shot.imageStatus === 'error') return
      applyShotById(id, { imageStatus: 'error', imageError: '图片加载失败，请重试' })
    },
    [applyShotById]
  )

  const moveShot = useCallback(
    (id: string, dir: -1 | 1) => {
      const cur = sbRef.current
      const index = cur.shots.findIndex(s => s.id === id)
      const target = index + dir
      if (index < 0 || target < 0 || target >= cur.shots.length) return
      const shots = cur.shots.slice()
      const [moved] = shots.splice(index, 1)
      shots.splice(target, 0, moved)
      commit({
        ...cur,
        shots: shots.map((s, i) => ({ ...s, no: String(i + 1).padStart(2, '0') })),
      })
    },
    [commit]
  )

  const deleteShot = useCallback(
    (id: string) => {
      const cur = sbRef.current
      if (cur.shots.length <= 1) return
      const shots = cur.shots.filter(s => s.id !== id)
      commit({
        ...cur,
        shots: shots.map((s, i) => ({ ...s, no: String(i + 1).padStart(2, '0') })),
      })
    },
    [commit]
  )

  const handleSearchShot = useCallback(
    async (id: string) => {
      const cur = sbRef.current
      const shot = cur.shots.find(s => s.id === id)
      if (!shot) return
      const controller = new AbortController()
      searchControllersRef.current.push(controller)
      try {
        const list = await searchWeb(shot.description || cur.meta.theme, controller.signal)
        if (controller.signal.aborted) return
        if (!list.length) {
          showToast('未找到相关结果，继续生成')
          return
        }
        const ctx = resultsToContext(list).slice(0, 200)
        const nextCtx = [cur.meta.searchContext, ctx].filter(Boolean).join('；').slice(0, 600)
        const baseScene = cur.globalVisual.scene.split('；背景参考：')[0]
        const globalVisual = {
          ...cur.globalVisual,
          scene: `${baseScene}；背景参考：${nextCtx}`.slice(0, 500),
        }
        const keyword = list[0].title.slice(0, 24)
        const shots = cur.shots.map(s =>
          s.id === id
            ? {
                ...s,
                prompt: buildPrompt(
                  { brief: s.brief, shotSize: s.shotSize, cameraMove: s.cameraMove, description: s.description, lighting: s.lighting },
                  globalVisual,
                  cur.meta.aspectRatio,
                  {
                    theme: cur.meta.theme,
                    specificContent: cur.meta.specificContent,
                    mood: cur.meta.mood,
                    selectedSuggestions: cur.meta.selectedSuggestions,
                  }
                ),
              }
            : s
        )
        commit({
          ...cur,
          meta: { ...cur.meta, searchContext: nextCtx },
          globalVisual: { ...globalVisual, styleKeywords: Array.from(new Set([...globalVisual.styleKeywords, keyword])) },
          shots,
        })
        showToast('已注入联网信息，可重新生成画面')
      } catch {
        if (!controller.signal.aborted) showToast('搜索失败，继续生成')
      }
    },
    [commit, showToast]
  )

  const handleGenerate = useCallback(
    (id: string) => {
      void generateShotAt(id)
    },
    [generateShotAt]
  )

  const handleSearch = useCallback(
    (id: string) => {
      void handleSearchShot(id)
    },
    [handleSearchShot]
  )

  const handleBatchGenerate = async () => {
    if (batchRunning) {
      batchAbortRef.current = true
      return
    }
    const ids = sbRef.current.shots.filter(s => !s.imageUrl).map(s => s.id)
    if (!ids.length) {
      showToast('所有镜头均已有画面')
      return
    }
    batchAbortRef.current = false
    setBatchRunning(true)
    setBatchProgress({ done: 0, total: ids.length })
    for (let i = 0; i < ids.length; i++) {
      if (batchAbortRef.current) break
      if (i > 0) await waitCooldown()
      if (batchAbortRef.current) break
      await generateShotAt(ids[i])
      setBatchProgress({ done: i + 1, total: ids.length })
    }
    const stopped = batchAbortRef.current
    setBatchRunning(false)
    setBatchProgress(null)
    showToast(stopped ? '已停止批量生成' : '批量生成完成')
  }

  const fileBase = `分镜-${Array.from(storyboard.meta.theme || '脚本')
    .slice(0, 20)
    .join('')
    .replace(/[\\/:*?"<>|]/g, '_')}`

  const handleExport = async (format: ExportFormat, action: ExportAction) => {
    const sb = sbRef.current
    const content = format === 'md' ? toMarkdown(sb) : format === 'csv' ? toCSV(sb) : toJSON(sb)
    if (action === 'download') {
      downloadText(`${fileBase}.${format}`, content)
      showToast(`已下载 ${FORMAT_LABEL[format]}`)
    } else {
      const ok = await copyText(content)
      showToast(ok ? `已复制 ${FORMAT_LABEL[format]}` : '复制失败，请重试')
    }
    setExportOpen(false)
  }

  const handleSaveImages = async () => {
    try {
      const count = await downloadImages(sbRef.current)
      if (count === 0) showToast('暂无可打包的图片')
      else showToast(`已打包 ${count} 张画面`)
    } catch {
      showToast('图片打包失败')
    }
  }

  // 沿用生成前的全部设置重新生成脚本，仅更换内部生成变体以获得新结果
  const handleRegenerate = async () => {
    if (regenerating || !regenerateParams) return
    batchAbortRef.current = true
    const params: GenerateParams = {
      ...regenerateParams,
      generationSeed: Math.floor(Math.random() * 1_000_000_000),
    }
    setRegenerating(true)
    setRegenProgress({ stage: '准备重新生成', percent: 0 })
    try {
      const res = await generateStoryboard(params, p => setRegenProgress(p))
      if (!res.ok || !res.data) {
        showToast(res.error || '重新生成失败，请重试')
        return
      }
      if (onRegenerated) onRegenerated(res.data)
      else onStoryboardChange(res.data)
      showToast('已按原设置重新生成脚本')
    } finally {
      setRegenerating(false)
      setRegenProgress(null)
    }
  }

  const { meta } = storyboard
  const editingShot = editingId ? storyboard.shots.find(s => s.id === editingId) : null

  return (
    <div className="max-w-2xl mx-auto px-4 pt-6 pb-52">
      <div className="flex items-center justify-between mb-5">
        <button
          type="button"
          onClick={onBack}
          className="rounded-xl bg-black/30 border border-border px-3.5 py-2 text-sm text-slate-200 hover:border-primary/50 transition-colors"
        >
          ← 返回编辑
        </button>
        <span className="text-xs text-muted">共 {storyboard.shots.length} 镜</span>
      </div>

      <section className="rounded-2xl bg-gradient-to-r from-primary/25 via-primary/15 to-primary-2/25 border border-primary/30 p-5 mb-4">
        <h1 className="text-xl sm:text-2xl font-bold leading-snug break-words">{meta.theme}</h1>
        <div className="mt-3 flex flex-wrap gap-2 text-xs text-blue-100/90">
          <span className="rounded-full bg-black/25 px-2.5 py-1">{meta.duration}s</span>
          <span className="rounded-full bg-black/25 px-2.5 py-1">{meta.aspectRatio}</span>
          {meta.videoCategory && <span className="rounded-full bg-white/15 px-2.5 py-1 font-semibold text-white">{meta.videoCategory}</span>}
          <span className="rounded-full bg-black/25 px-2.5 py-1">{meta.hasCharacter ? '有人物' : '无人物'}</span>
          <span className="rounded-full bg-black/25 px-2.5 py-1">{meta.style}</span>
          <span className="rounded-full bg-black/25 px-2.5 py-1">{meta.mood || '未设情绪'}</span>
          <span className="rounded-full bg-black/25 px-2.5 py-1">
            {meta.qualityTier === 'deep' ? `深度打磨 ${meta.qualityMinutes} 分钟档` : '标准质量 · 30 分钟打磨档'}
          </span>
        </div>
        {meta.searchContext && (
          <div className="mt-3 text-[11px] text-blue-100/70 break-words">
            联网参考：{meta.searchContext.slice(0, 120)}
          </div>
        )}
      </section>

      <DurationBar shots={storyboard.shots} target={meta.duration} />

      <div className="mt-4">
        <GlobalVisualPanel gv={storyboard.globalVisual} />
      </div>

      <div className="mt-5 space-y-4">
        {storyboard.shots.map((shot, index) => (
          <ShotCard
            key={shot.id}
            shot={shot}
            index={index}
            total={storyboard.shots.length}
            onUpdate={updateShot}
            onGenerate={handleGenerate}
            onRetry={retryShot}
            onMove={moveShot}
            onDelete={deleteShot}
            onEdit={setEditingId}
            onSearch={handleSearch}
            onImageError={handleImageError}
            cooling={cooling}
          />
        ))}
      </div>

      {regenerating && regenProgress && (
        <div className="mt-4 rounded-xl border border-primary/30 bg-primary/10 px-4 py-3 space-y-2">
          <div className="flex items-center justify-between text-xs text-blue-100">
            <span>{regenProgress.stage}{regenProgress.detail ? ` · ${regenProgress.detail}` : ''}</span>
            <span>{regenProgress.percent}%</span>
          </div>
          <div className="h-2 rounded-full bg-bg/80 overflow-hidden">
            <div
              className="h-full bg-gradient-to-r from-primary to-primary-2 transition-all duration-300"
              style={{ width: `${regenProgress.percent}%` }}
            />
          </div>
        </div>
      )}

      <div
        className="fixed inset-x-0 bottom-0 z-30 border-t border-border bg-card/95 backdrop-blur"
        style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
      >
        <div className="max-w-2xl mx-auto px-4 py-3 flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void handleBatchGenerate()}
            disabled={cooling && !batchRunning}
            className="flex-1 min-w-0 btn-gradient rounded-xl py-3 px-2 text-xs sm:text-sm shadow-lg shadow-primary/20 hover:opacity-90 disabled:opacity-60 disabled:cursor-not-allowed transition-all"
          >
            {batchRunning && batchProgress
              ? `批量生成中 ${batchProgress.done}/${batchProgress.total} · 点击停止`
              : cooling
                ? `生成功能冷却中（${cooldownSeconds}s）`
                : '批量生成全部'}
          </button>

          <div className="relative shrink-0">
            <button
              type="button"
              onClick={() => setExportOpen(v => !v)}
              className="rounded-xl bg-black/30 border border-border px-3 sm:px-4 py-3 text-sm text-slate-200 hover:border-primary/50 transition-colors"
            >
              导出
            </button>
            {exportOpen && (
              <>
                <div className="fixed inset-0 z-30" onClick={() => setExportOpen(false)} />
                <div className="absolute bottom-full right-0 mb-2 z-40 w-44 rounded-xl bg-card border border-border shadow-2xl shadow-black/50 p-1.5">
                  {(['md', 'csv', 'json'] as ExportFormat[]).map(fmt => (
                    <div key={fmt} className="flex items-center gap-1 rounded-lg hover:bg-white/[0.04] px-1">
                      <button
                        type="button"
                        onClick={() => void handleExport(fmt, 'download')}
                        className="flex-1 text-left py-2 text-xs text-slate-100"
                      >
                        下载 {FORMAT_LABEL[fmt]}
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleExport(fmt, 'copy')}
                        className="px-2 py-2 text-xs text-primary hover:text-primary-2"
                      >
                        复制
                      </button>
                    </div>
                  ))}
                </div>
              </>
            )}
          </div>

          <button
            type="button"
            onClick={() => void handleSaveImages()}
            className="shrink-0 rounded-xl bg-black/30 border border-border px-3 sm:px-4 py-3 text-sm text-slate-200 hover:border-primary/50 transition-colors"
          >
            保存图片
          </button>

          <button
            type="button"
            onClick={() => void handleRegenerate()}
            disabled={regenerating || !regenerateParams}
            title="不改变生成前的设置，按原参数重新生成一份分镜脚本"
            className="shrink-0 rounded-xl bg-primary/15 border border-primary/40 px-3 sm:px-4 py-3 text-sm text-blue-200 hover:bg-primary/25 disabled:opacity-60 disabled:cursor-not-allowed transition-colors"
          >
            {regenerating ? `重新生成中 ${regenProgress?.percent ?? 0}%` : '↻ 重新生成'}
          </button>
        </div>
      </div>

      {editingShot && (
        <ShotEditor
          shot={editingShot}
          storyboard={storyboard}
          onSave={patch => {
            updateShot(editingShot.id, patch)
            showToast('已保存镜头修改')
          }}
          onClose={() => setEditingId(null)}
        />
      )}
    </div>
  )
}
