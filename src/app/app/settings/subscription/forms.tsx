'use client'
import { useRouter } from 'next/navigation'
import { Button } from '@/components/ui/button'
import { ConfirmAction } from '@/components/ui/confirm'
import { ActionForm, FormMessage, SubmitButton } from '@/components/ui/form'
import { cancelAction, changePlanAction, resumeAction } from './actions'

export function PlanButton({ plan, label, variant }: { plan: string; label: string; variant: 'primary' | 'secondary' }) {
  const router = useRouter()
  return <ActionForm action={changePlanAction.bind(null, plan)} toastOnSuccess onSuccess={() => router.refresh()}><SubmitButton variant={variant} pendingLabel="Saving" className="w-full">{label}</SubmitButton><FormMessage className="mt-2" /></ActionForm>
}
export function Cancel() { return <ConfirmAction trigger={<Button variant="secondary">Cancel at period end</Button>} title="Cancel your plan?" description="You keep the plan until the period ends, then move to Free." submitLabel="Cancel at period end" action={cancelAction} /> }
export function Resume() {
  const router = useRouter()
  return <ActionForm action={resumeAction} toastOnSuccess onSuccess={() => router.refresh()}><SubmitButton pendingLabel="Resuming">Resume plan</SubmitButton></ActionForm>
}
