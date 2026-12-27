import { memo } from 'react'
import type { CameraMove, Shot, ShotSize } from '../types'
import { CAMERA_MOVES, SHOT_SIZE_SPECS } from '../utils/cinematography'
import { copyText } from '../utils/clipboard'
import { useToast } from './Toast'

interface Props {
  shot: Shot
  index: number
  total: number
  onUpdate: (id: string, patch: Partial<Shot>) => void
  onGenerate: (id: string) => void
  onRetry: (id: string) => void
  onMove: (id: string, dir: -1 | 1) => void
  onDelete: (id: string) => void
  onEdit: (id: string) => void
  onSearch: (id: string) => void
  onImageError: (id: string) => void
  cooling: boolean
}

function ReadonlyField({ label, value, highlight, emphasis, emptyText = '（无）' }: { label: string; value: string; highlight?: boolean; emphasis?: boolean; emptyText?: string }) {
  return (
    <div>
      <div className="text-xs text-muted mb-1">{label}</div>
      <div
        className={`rounded-xl border px-3 py-2 text-sm leading-relaxed break-words whitespace-pre-wrap ${
          highlight
            ? 'border-primary/30 bg-primary/[0.06] text-blue-100 font-mono text-xs'
            : emphasis
              ? 'border-emerald-400/30 bg-emerald-400/[0.06] text-emerald-50'
              : 'border-border/70 bg-bg/40 text-slate-100'
        }`}
      >
        {value || <span className="text-muted/60">{emptyText}</span>}
      </div>
    </div>
  )
}

function buildCopyAll(shot: Shot): string {
  const sizeSpec = SHOT_SIZE_SPECS[shot.shotSize as ShotSize]
  const moveSpec = CAMERA_MOVES[shot.cameraMove as CameraMove]
  return [
    `镜号：${shot.no}`,
    `时长：${shot.duration}s`,
    `画面简述（最高优先级）：${shot.brief}`,
    `画面描述（具象内容）：${shot.description}`,
    `景别：${shot.shotSize}${sizeSpec ? `（${sizeSpec.en} / ${sizeSpec.abbr}：${sizeSpec.frame}）` : ''}`,
    `镜头运动：${shot.cameraMove}${moveSpec ? `（${moveSpec.en}：${moveSpec.usage}）` : ''}`,
    `光线：${shot.lighting}`,
    `台词/旁白：${shot.dialogue}`,
    `音效：${shot.audio}`,
    `剪辑建议：${shot.editingTip}`,
    `提示词建议：${shot.promptSuggestion}`,
    `画面提示词：${shot.prompt}`,
  ].join('\n')
}

function ShotCardInner({
  shot,
  index,
  total,
  onGenerate,
  onRetry,
  onMove,
  onDelete,
  onEdit,
  onSearch,
  onImageError,
  cooling,
}: Props) {
  const { showToast } = useToast()
  const loading = shot.imageStatus === 'loading'
  const hasOldImage = Boolean(shot.imageUrl)
  const isError = shot.imageStatus === 'error'

  const handleCopy = async (text: string) => {
    const ok = await copyText(text)
    showToast(ok ? '已复制' : '复制失败，请重试')
  }

  const actionBtn =
    'rounded-lg bg-black/30 border border-border px-2.5 py-1.5 text-xs text-muted hover:text-white hover:border-primary/50 disabled:opacity-35 disabled:cursor-not-allowed transition-colors'

  return (
    <article className="shot-card-cv rounded-2xl bg-card border border-border p-4 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <span className="btn-gradient text-xs px-3 py-1 rounded-full tracking-wide">镜 {shot.no}</span>
          <span className="text-xs text-muted">{shot.duration}s</span>
        </div>
        <div className="flex items-center gap-1.5">
          <button type="button" onClick={() => onEdit(shot.id)} title="编辑" className={actionBtn}>
            ✎ 编辑
          </button>
          <button type="button" onClick={() => onMove(shot.id, -1)} disabled={index === 0} title="上移" className={actionBtn}>
            ↑
          </button>
          <button type="button" onClick={() => onMove(shot.id, 1)} disabled={index === total - 1} title="下移" className={actionBtn}>
            ↓
          </button>
          <button type="button" onClick={() => onDelete(shot.id)} disabled={total <= 1} title="删除" className={actionBtn}>
            ✕
          </button>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {[
          `${shot.shotSize} · ${SHOT_SIZE_SPECS[shot.shotSize as ShotSize]?.abbr || ''}`,
          shot.cameraMove,
          shot.lighting.split('（')[0],
        ].map((tag, i) => (
          <span
            key={i}
            className="text-xs px-2.5 py-1 rounded-full bg-sky-400/10 border border-sky-400/25 text-sky-200"
          >
            {tag}
          </span>
        ))}
      </div>

      <div className="space-y-3">
        <ReadonlyField label="画面简述（简单易懂 · 最高优先级）" value={shot.brief} emphasis />
        <ReadonlyField label="画面描述（镜框内具象内容）" value={shot.description} />
        <ReadonlyField
          label={`景别 · ${SHOT_SIZE_SPECS[shot.shotSize as ShotSize]?.en || ''}`}
          value={`${shot.shotSize}（${SHOT_SIZE_SPECS[shot.shotSize as ShotSize]?.abbr || ''}）：${SHOT_SIZE_SPECS[shot.shotSize as ShotSize]?.frame || ''}｜${SHOT_SIZE_SPECS[shot.shotSize as ShotSize]?.usage || ''}`}
        />
        <ReadonlyField
          label={`镜头运动 · ${CAMERA_MOVES[shot.cameraMove as CameraMove]?.en || ''}`}
          value={`${shot.cameraMove}：${CAMERA_MOVES[shot.cameraMove as CameraMove]?.describe || ''}｜适用：${CAMERA_MOVES[shot.cameraMove as CameraMove]?.usage || ''}`}
        />
        <ReadonlyField label="光线" value={shot.lighting} />
        <ReadonlyField label="音效" value={shot.audio} />
        <ReadonlyField label="台词/旁白" value={shot.dialogue} emptyText="（留白）" />
        <ReadonlyField label="剪辑建议" value={shot.editingTip} />
        <ReadonlyField label="提示词建议" value={shot.promptSuggestion} />
        <ReadonlyField label="画面生成 AI 提示词" value={shot.prompt} highlight />
      </div>

      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => void handleCopy(buildCopyAll(shot))}
          className="rounded-xl bg-black/30 border border-border px-3 py-2 text-xs text-slate-200 hover:border-primary/50 transition-colors"
        >
          📋 复制全部内容
        </button>
        <button
          type="button"
          onClick={() => void handleCopy(shot.prompt)}
          className="rounded-xl bg-black/30 border border-border px-3 py-2 text-xs text-slate-200 hover:border-primary/50 transition-colors"
        >
          📋 复制提示词
        </button>
        <button
          type="button"
          onClick={() => onSearch(shot.id)}
          className="rounded-xl bg-black/30 border border-border px-3 py-2 text-xs text-slate-200 hover:border-primary/50 transition-colors"
        >
          🔍 搜索
        </button>
      </div>

      <div className="rounded-xl overflow-hidden border border-border bg-bg/40">
        {cooling && !loading ? (
          hasOldImage ? (
            <div className="relative">
              <img
                src={shot.imageUrl}
                alt={`镜 ${shot.no} 画面`}
                loading="lazy"
                className="w-full h-auto block object-contain"
              />
              <div className="absolute inset-0 bg-black/60 flex items-center justify-center">
                <span className="text-sm font-semibold text-amber-200 bg-black/50 border border-amber-400/40 rounded-xl px-4 py-2">
                  生成功能冷却中
                </span>
              </div>
            </div>
          ) : (
            <div className="flex flex-col items-center justify-center gap-2 py-10 px-4 text-center border-2 border-dashed border-amber-400/40 rounded-xl">
              <span className="text-sm font-semibold text-amber-200">生成功能冷却中</span>
              <span className="text-xs text-muted">请稍候再试，避免触发服务限流</span>
            </div>
          )
        ) : loading ? (
          hasOldImage ? (
            <div className="relative">
              <img
                src={shot.imageUrl}
                alt={`镜 ${shot.no} 旧画面`}
                loading="lazy"
                className="w-full h-auto block object-contain"
              />
              <div className="absolute inset-0 bg-black/55 flex flex-col items-center justify-center gap-2.5">
                <span className="w-7 h-7 rounded-full border-2 border-white/30 border-t-white animate-spin" />
                <span className="text-sm text-white">重新生成中...</span>
              </div>
              <span className="absolute bottom-2 right-2 text-[11px] text-white/80 bg-black/50 rounded px-2 py-0.5">
                新图加载后替换
              </span>
            </div>
          ) : (
            <div className="flex flex-col items-center justify-center gap-3 py-10 border-2 border-dashed border-primary/40 rounded-xl">
              <span className="w-7 h-7 rounded-full border-2 border-primary/30 border-t-primary animate-spin" />
              <span className="text-sm text-muted">画面生成中...</span>
            </div>
          )
        ) : isError ? (
          hasOldImage ? (
            <div>
              <img
                src={shot.imageUrl}
                alt={`镜 ${shot.no} 画面`}
                loading="lazy"
                onError={() => onImageError(shot.id)}
                className="w-full h-auto block object-contain"
              />
              <div className="m-2 rounded-xl border-2 border-dashed border-red-400/40 px-3 py-2.5 flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs text-red-300 break-words">
                  <span className="font-semibold">生成失败：</span>{shot.imageError || '未知错误'}
                </div>
                <button
                  type="button"
                  onClick={() => onRetry(shot.id)}
                  className="rounded-lg bg-red-400/15 border border-red-400/40 px-2.5 py-1 text-xs text-red-200"
                >
                  重试
                </button>
              </div>
            </div>
          ) : (
            <div className="flex flex-col items-center justify-center gap-2 py-10 px-4 text-center border-2 border-dashed border-red-400/40 rounded-xl">
              <span className="text-sm font-semibold text-red-300">生成失败</span>
              <span className="text-xs text-red-200/80 break-words">{shot.imageError || '未知错误'}</span>
              <button
                type="button"
                onClick={() => onRetry(shot.id)}
                className="mt-1 rounded-lg bg-red-400/15 border border-red-400/40 px-3 py-1.5 text-xs text-red-200"
              >
                重试
              </button>
            </div>
          )
        ) : shot.imageStatus === 'needkey' && !hasOldImage ? (
          <div className="flex flex-col items-center justify-center gap-1.5 py-10 px-4 text-center border-2 border-dashed border-amber-400/40 rounded-xl">
            <span className="text-sm font-semibold text-amber-300">未配置图像 API Key</span>
            <span className="text-xs text-muted">请在自有后端配置图像服务密钥后重试</span>
          </div>
        ) : hasOldImage ? (
          <img
            src={shot.imageUrl}
            alt={`镜 ${shot.no} 画面`}
            loading="lazy"
            onError={() => onImageError(shot.id)}
            className="w-full h-auto block object-contain"
          />
        ) : (
          <div className="flex flex-col items-center justify-center gap-1.5 py-10 px-4 text-center border-2 border-dashed border-border rounded-xl">
            <span className="text-sm text-muted">尚未生成画面</span>
          </div>
        )}
      </div>

      <button
        type="button"
        onClick={() => onGenerate(shot.id)}
        disabled={loading || cooling}
        className={`w-full rounded-xl py-2.5 text-sm transition-all ${
          loading || cooling
            ? 'bg-primary/30 text-white/70 cursor-not-allowed'
            : 'btn-gradient hover:opacity-90 active:scale-[0.99]'
        }`}
      >
        {loading ? '生成中...' : cooling ? '生成功能冷却中' : hasOldImage ? '重新生成' : '生成画面'}
      </button>
    </article>
  )
}

export default memo(ShotCardInner)
