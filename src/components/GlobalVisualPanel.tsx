import { useState } from 'react'
import type { GlobalVisual } from '../types'

interface Props {
  gv: GlobalVisual
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-col gap-1 py-2.5 border-b border-border/60 last:border-b-0 sm:flex-row sm:gap-4">
      <span className="w-20 shrink-0 text-xs text-muted pt-0.5">{label}</span>
      <span className="text-sm text-slate-100 break-words leading-relaxed">{value}</span>
    </div>
  )
}

export default function GlobalVisualPanel({ gv }: Props) {
  const [open, setOpen] = useState(false)

  return (
    <section className="rounded-2xl bg-card border border-border overflow-hidden">
      <button
        type="button"
        onClick={() => setOpen(v => !v)}
        className="w-full flex items-center justify-between px-4 py-3.5 text-left hover:bg-white/[0.02] transition-colors"
      >
        <div className="flex items-center gap-2.5">
          <span className="w-1.5 h-4 rounded-full bg-gradient-to-b from-primary to-primary-2" />
          <span className="font-semibold text-sm">全局视觉设定</span>
          <span className="text-xs text-muted">7 项 · 保证跨镜风格一致</span>
        </div>
        <span className={`text-muted text-sm transition-transform duration-200 ${open ? 'rotate-180' : ''}`}>
          ▾
        </span>
      </button>

      {open && (
        <div className="px-4 pb-3 border-t border-border/60">
          <Row label="主角" value={gv.character} />
          <Row label="场景" value={gv.scene} />
          <Row label="色调" value={gv.colorTone} />
          <Row label="光影" value={gv.lighting} />
          <Row label="风格" value={gv.styleKeywords.join('、')} />
          <Row label="负面" value={gv.negativePrompt} />
          <Row label="Seed" value={String(gv.seed)} />
        </div>
      )}
    </section>
  )
}
