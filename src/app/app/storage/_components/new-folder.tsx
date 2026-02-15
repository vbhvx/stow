'use client'
import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogClose, DialogContent, DialogTrigger } from '@/components/ui/dialog'
import { Input } from '@/components/ui/field'

/** Folders only exist as key prefixes. This opens an empty one so files dropped there create it. */
export function NewFolder({ bucket, base }: { bucket: string; base: string }) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [name, setName] = useState('')
  const clean = name.trim().replace(/^\/+|\/+$/g, '')
  // eslint-disable-next-line no-control-regex
  const bad = !clean || /\.\.|\/\/|[\\\u0000-\u001f]/.test(clean)
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild><Button variant="secondary">New folder</Button></DialogTrigger>
      <DialogContent title="New folder" description="A folder is just the part of an object name before a slash. It appears once the first file lands in it.">
        <form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); if (bad) return; setOpen(false); router.push(`/app/storage/${bucket}/${(base + clean).split('/').filter(Boolean).map(encodeURIComponent).join('/')}`) }}>
          <label className="grid gap-1.5 text-sm font-medium text-ink">Folder name<Input value={name} onChange={(e) => setName(e.target.value)} autoComplete="off" placeholder="reports/2027" /></label>
          <div className="flex justify-end gap-2"><DialogClose asChild><Button type="button" variant="secondary">Cancel</Button></DialogClose><Button type="submit" disabled={bad}>Open folder</Button></div>
        </form>
      </DialogContent>
    </Dialog>
  )
}
