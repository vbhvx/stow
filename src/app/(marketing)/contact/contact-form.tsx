'use client'
import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Input, Textarea } from '@/components/ui/field'

const TO = 'hello@stow.example'

export function ContactForm() {
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [topic, setTopic] = useState('Question')
  const [msg, setMsg] = useState('')
  const href = `mailto:${TO}?subject=${encodeURIComponent(`${topic} from ${name || 'a visitor'}`)}&body=${encodeURIComponent(`${msg}\n\n${name}${email ? ` <${email}>` : ''}`)}`
  const ok = msg.trim().length > 0
  return (
    <form className="mt-10 grid gap-5" onSubmit={(e) => { e.preventDefault(); if (ok) window.location.href = href }}>
      <label className="grid gap-1.5 text-sm font-medium text-ink">Your name<Input value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" /></label>
      <label className="grid gap-1.5 text-sm font-medium text-ink">Your email <span className="font-normal text-muted">optional</span><Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" /></label>
      <label className="grid gap-1.5 text-sm font-medium text-ink">Topic<select value={topic} onChange={(e) => setTopic(e.target.value)} className="h-10 rounded-lg border border-line-strong bg-surface px-3 text-sm font-normal"><option>Question</option><option>Bug report</option><option>Pricing</option><option>Security</option></select></label>
      <label className="grid gap-1.5 text-sm font-medium text-ink">Message<Textarea value={msg} onChange={(e) => setMsg(e.target.value)} rows={6} required /></label>
      <div className="flex flex-wrap items-center gap-4"><Button type="submit" disabled={!ok}>Open in my email app</Button><a className="text-sm text-ink-2 underline underline-offset-2" href={`mailto:${TO}`}>or email {TO}</a></div>
    </form>
  )
}
