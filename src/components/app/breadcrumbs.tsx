'use client'
import Link from 'next/link'
import { usePathname } from 'next/navigation'

const LABELS: Record<string, string> = {
  app: 'Dashboard', storage: 'Storage', uploads: 'Upload manager', links: 'Signed links', lifecycle: 'Lifecycle', analytics: 'Analytics', audit: 'Audit log',
  notifications: 'Notifications', inbox: 'Inbox', settings: 'Settings', profile: 'Profile', workspace: 'Workspace', members: 'Members', security: 'Security',
  'api-keys': 'API keys', webhooks: 'Webhooks', billing: 'Billing', subscription: 'Subscription', account: 'Account', connected: 'Connected accounts', help: 'Help and support', forbidden: 'No access',
}

/** workspace > section > item, derived from the URL so every page gets it for free. */
export function Breadcrumbs({ workspaceName }: { workspaceName: string }) {
  const path = usePathname()
  const rest = path.replace(/^\/app\/?/, '').split('/').filter(Boolean)
  const crumbs = rest.map((seg, i) => ({ label: LABELS[seg] ?? decodeURIComponent(seg), href: `/app/${rest.slice(0, i + 1).join('/')}`, raw: !LABELS[seg] }))
  return (
    <nav aria-label="Breadcrumb" className="min-w-0 flex-1 truncate text-sm text-ink-2">
      <ol className="flex items-center gap-1.5 truncate">
        <li className="truncate"><Link href="/app" className="hover:text-ink">{workspaceName}</Link></li>
        {crumbs.map((c, i) => (
          <li key={c.href} className="flex min-w-0 items-center gap-1.5 truncate">
            <span aria-hidden className="text-muted">/</span>
            {i === crumbs.length - 1 ? <span aria-current="page" className={`truncate font-medium text-ink ${c.raw ? 'font-mono text-xs' : ''}`}>{c.label}</span> : <Link href={c.href} className="hover:text-ink">{c.label}</Link>}
          </li>
        ))}
      </ol>
    </nav>
  )
}
