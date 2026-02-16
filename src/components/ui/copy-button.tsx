'use client'
import { useState } from 'react'
import { Button } from './button'

export function CopyButton({ value, label = 'Copy', size = 'sm' }: { value: string; label?: string; size?: 'sm' | 'md' }) {
  const [done, setDone] = useState(false)
  return (
    <Button type="button" variant="secondary" size={size} onClick={async () => {
      try { await navigator.clipboard.writeText(value); setDone(true); setTimeout(() => setDone(false), 2000) } catch { /* clipboard blocked */ }
    }}>
      {done ? 'Copied' : label}
      <span aria-live="polite" className="sr-only">{done ? 'Copied to clipboard' : ''}</span>
    </Button>
  )
}
