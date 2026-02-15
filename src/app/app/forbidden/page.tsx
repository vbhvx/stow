import { LinkButton } from '@/components/ui/button'
import { PageHeader } from '@/components/ui/surface'

export const metadata = { title: 'No access' }

export default async function ForbiddenPage({ searchParams }: { searchParams: Promise<{ need?: string }> }) {
  const { need } = await searchParams
  return (
    <>
      <PageHeader title="Your role cannot open this page" description={need ? `It needs the permission ${need}. Ask a workspace admin or owner if you need it.` : 'Ask a workspace admin or owner if you need access.'} />
      <LinkButton href="/app" variant="secondary">Back to the dashboard</LinkButton>
    </>
  )
}
