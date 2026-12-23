import { useEffect, useRef, useState } from 'react'
import { searchWeb, resultsToContext, type SearchResult } from '../utils/search'

interface Props {
  open: boolean
  initialQuery: string
  onClose: () => void
  onConfirm: (context: string) => void
}

export default function SearchModal({ open, initialQuery, onClose, onConfirm }: Props) {
  const [query, setQuery] = useState(initialQuery)
  const [results, setResults] = useState<SearchResult[]>([])
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const abortRef = useRef<AbortController | null>(null)

  useEffect(() => {
    if (!open) {
      abortRef.current?.abort()
      return
    }
    setQuery(initialQuery)
    setSelected(new Set())
  }, [open, initialQuery])

  useEffect(() => {
    if (!open) return
    abortRef.current?.abort()
    const controller = new AbortController()
    abortRef.current = controller
    const trimmed = query.trim()
    if (!trimmed) {
      setResults([])
      setError('')
      setLoading(false)
      return
    }
    setLoading(true)
    setError('')
    const timer = window.setTimeout(async () => {
      try {
        const list = await searchWeb(trimmed, controller.signal)
        if (!controller.signal.aborted) {
          setResults(list)
          if (!list.length) setError('未找到相关结果，试试其他关键词')
        }
      } catch (e) {
        if (!controller.signal.aborted) {
          setResults([])
          setError(e instanceof Error ? e.message : '搜索失败，继续生成')
        }
      } finally {
        if (!controller.signal.aborted) setLoading(false)
      }
    }, 300)

    return () => {
      window.clearTimeout(timer)
      controller.abort()
    }
  }, [open, query])

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onClose])

  if (!open) return null

  const toggle = (title: string) => {
    setSelected(prev => {
      const next = new Set(prev)
      if (next.has(title)) next.delete(title)
      else next.add(title)
      return next
    })
  }

  const handleConfirm = () => {
    const picked = results.filter(r => selected.has(r.title))
    if (!picked.length) return
    onConfirm(resultsToContext(picked))
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/70 backdrop-blur-sm p-3 sm:p-4">
      <div className="w-full max-w-2xl max-h-[88vh] flex flex-col rounded-2xl bg-card border border-border shadow-2xl">
        <div className="flex items-center justify-between px-5 py-4 border-b border-border">
          <h2 className="font-semibold text-base">🔍 联网搜索参考资料</h2>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-lg bg-black/30 border border-border text-muted hover:text-white"
          >
            ✕
          </button>
        </div>

        <div className="px-5 pt-4 pb-3 space-y-3 border-b border-border/60">
          <input
            type="text"
            value={query}
            onChange={e => setQuery(e.target.value)}
            placeholder="输入要搜索的关键词，例如：赛博朋克 城市"
            className="w-full rounded-xl bg-bg/70 border border-border px-3.5 py-2.5 text-sm text-white placeholder:text-muted/60 focus:outline-none focus:border-primary/60"
          />
          <p className="text-[11px] text-muted">数据来源：Wikipedia · 勾选结果后注入分镜上下文</p>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-3 space-y-2 min-h-[160px]">
          {loading && (
            <div className="flex items-center justify-center gap-2 py-10 text-sm text-muted">
              <span className="w-5 h-5 rounded-full border-2 border-primary/30 border-t-primary animate-spin" />
              搜索中...
            </div>
          )}
          {!loading && error && <div className="text-sm text-amber-300 py-6 text-center">{error}</div>}
          {!loading && !error && results.map(r => (
            <label
              key={r.title}
              className={`flex gap-3 rounded-xl border p-3 cursor-pointer transition-colors ${
                selected.has(r.title)
                  ? 'border-primary/60 bg-primary/10'
                  : 'border-border bg-bg/40 hover:border-primary/30'
              }`}
            >
              <input
                type="checkbox"
                checked={selected.has(r.title)}
                onChange={() => toggle(r.title)}
                className="mt-1 accent-primary"
              />
              <div className="min-w-0">
                <div className="text-sm font-semibold text-slate-100 break-words">{r.title}</div>
                <div className="text-xs text-muted leading-relaxed mt-1 line-clamp-3">{r.snippet}</div>
              </div>
            </label>
          ))}
        </div>

        <div className="flex items-center justify-between gap-3 px-5 py-4 border-t border-border">
          <span className="text-xs text-muted">已选 {selected.size} 条</span>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl bg-black/30 border border-border px-4 py-2 text-sm text-slate-200"
            >
              取消
            </button>
            <button
              type="button"
              onClick={handleConfirm}
              disabled={selected.size === 0}
              className="btn-gradient rounded-xl px-4 py-2 text-sm disabled:opacity-40 disabled:cursor-not-allowed"
            >
              注入选中内容
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
