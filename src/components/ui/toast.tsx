'use client'
import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react'
import { cn } from '@/lib/utils'

type Toast = { id: number; tone: 'ok' | 'error'; message: string }
const Ctx = createContext<{ toast: (message: string, tone?: Toast['tone']) => void }>({ toast: () => {} })
export const useToast = () => useContext(Ctx)

let seq = 0
export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<Toast[]>([])
  const toast = useCallback((message: string, tone: Toast['tone'] = 'ok') => {
    const id = ++seq
    setItems((x) => [...x, { id, tone, message }])
    setTimeout(() => setItems((x) => x.filter((t) => t.id !== id)), tone === 'error' ? 8000 : 4500)
  }, [])
  const value = useMemo(() => ({ toast }), [toast])
  return (
    <Ctx.Provider value={value}>
      {children}
      {/* Polite live region: async results and quota errors are announced without stealing focus. */}
      <div aria-live="polite" role="status" className="pointer-events-none fixed inset-x-0 bottom-4 z-[60] flex flex-col items-center gap-2 px-4">
        {items.map((t) => (
          <div key={t.id} className={cn('tick-in pointer-events-auto max-w-md rounded-xl border px-4 py-3 text-sm shadow-lift', t.tone === 'error' ? 'border-transparent bg-deny-soft text-deny' : 'border-line bg-surface text-ink')}>
            {t.message}
          </div>
        ))}
      </div>
    </Ctx.Provider>
  )
}
