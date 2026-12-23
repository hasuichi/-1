import type { Shot } from '../types'

interface Props {
  shots: Shot[]
  target: number
}

export default function DurationBar({ shots, target }: Props) {
  const total = shots.reduce((a, s) => a + (Number(s.duration) || 0), 0)
  const mismatch = total !== target

  return (
    <section className="rounded-2xl bg-card border border-border p-4">
      <div className="flex items-center justify-between text-xs mb-2.5">
        <span className="text-muted">时长分配</span>
        <span className={mismatch ? 'text-amber-300 font-semibold' : 'text-slate-200'}>
          合计 {total}s / 目标 {target}s
        </span>
      </div>

      <div className="flex h-2.5 w-full gap-0.5 rounded-full overflow-hidden bg-bg">
        {shots.map((s, i) => {
          const weight = total > 0 ? Math.max(2, ((Number(s.duration) || 0) / total) * 100) : 100 / shots.length
          return (
            <div
              key={s.id || i}
              style={{ width: `${weight}%` }}
              title={`镜 ${s.no}：${s.duration}s`}
              className={i % 2 === 0 ? 'bg-gradient-to-r from-primary to-primary-2' : 'bg-primary/60'}
            />
          )
        })}
      </div>

      {mismatch && (
        <div className="mt-3 rounded-xl border border-amber-400/40 bg-amber-400/10 px-3 py-2 text-xs text-amber-200">
          时长警告：各镜时长合计 {total}s 与目标时长 {target}s 不一致，请调整单个镜头时长。
        </div>
      )}
    </section>
  )
}
