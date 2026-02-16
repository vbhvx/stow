'use client'
import { useState } from 'react'
import { Menu, MenuContent, MenuItem, MenuLabel, MenuSeparator, MenuTrigger } from '@/components/ui/menu'
import { Dialog, DialogClose, DialogContent } from '@/components/ui/dialog'
import { ActionForm, FormMessage, SubmitButton, TextField } from '@/components/ui/form'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { createWorkspaceAction, switchWorkspaceAction } from '@/app/actions/workspace'

export interface SwitcherWorkspace { id: string; name: string; plan: string; role: string; status: string }

export function WorkspaceSwitcher({ current, workspaces }: { current: { id: string; name: string }; workspaces: SwitcherWorkspace[] }) {
  const [creating, setCreating] = useState(false)
  return (
    <>
      <Menu>
        <MenuTrigger asChild>
          <button type="button" aria-label={`Workspace: ${current.name}. Switch workspace`} className="flex h-11 w-full items-center justify-between gap-2 rounded-lg border border-line-strong bg-surface px-3 text-left text-sm hover:bg-surface-2">
            <span className="min-w-0"><span className="block truncate font-medium text-ink">{current.name}</span></span>
            <svg aria-hidden viewBox="0 0 20 20" className="size-4 shrink-0 text-muted" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="m6 8 4-4 4 4M6 12l4 4 4-4" /></svg>
          </button>
        </MenuTrigger>
        <MenuContent align="start" className="w-72">
          <MenuLabel>Your workspaces</MenuLabel>
          {workspaces.map((w) => (
            <MenuItem key={w.id} onSelect={() => { if (w.id !== current.id) void switchWorkspaceAction(w.id) }}>
              <span className="min-w-0 flex-1"><span className="block truncate font-medium">{w.name}</span><span className="block text-xs text-muted">{w.plan} plan, {w.role}{w.status === 'suspended' ? ', suspended' : ''}</span></span>
              {w.id === current.id && <Badge tone="accent">Current</Badge>}
            </MenuItem>
          ))}
          <MenuSeparator />
          <MenuItem onSelect={() => setCreating(true)}>New workspace</MenuItem>
        </MenuContent>
      </Menu>
      <Dialog open={creating} onOpenChange={setCreating}>
        <DialogContent title="New workspace" description="A workspace has its own buckets, members, keys and plan. It starts on the Free plan.">
          <ActionForm action={createWorkspaceAction} className="grid gap-4">
            <TextField name="name" label="Workspace name" required maxLength={80} autoComplete="off" />
            <FormMessage />
            <div className="flex justify-end gap-2">
              <DialogClose asChild><Button type="button" variant="secondary">Cancel</Button></DialogClose>
              <SubmitButton pendingLabel="Creating">Create workspace</SubmitButton>
            </div>
          </ActionForm>
        </DialogContent>
      </Dialog>
    </>
  )
}
