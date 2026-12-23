import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react'

interface ToastContextValue {
  showToast: (text: string) => void
}

const ToastContext = createContext<ToastContextValue>({ showToast: () => {} })

export function useToast(): ToastContextValue {
  return useContext(ToastContext)
}

interface ToastItem {
  id: number
  text: string
}

export default function ToastProvider({ children }: { children: ReactNode }) {
  const [toast, setToast] = useState<ToastItem | null>(null)
  const timerRef = useRef<number | null>(null)

  const showToast = useCallback((text: string) => {
    if (timerRef.current !== null) window.clearTimeout(timerRef.current)
    setToast({ id: Date.now() + Math.random(), text })
    timerRef.current = window.setTimeout(() => {
      setToast(null)
      timerRef.current = null
    }, 2000)
  }, [])

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current)
    }
  }, [])

  return (
    <ToastContext.Provider value={{ showToast }}>
      {children}
      {toast && (
        <div className="fixed inset-x-0 top-5 z-[100] flex justify-center pointer-events-none px-4">
          <div className="pointer-events-auto max-w-[90vw] rounded-xl bg-card/95 border border-primary/40 shadow-xl shadow-black/40 px-4 py-2.5 text-sm text-white backdrop-blur">
            {toast.text}
          </div>
        </div>
      )}
    </ToastContext.Provider>
  )
}
