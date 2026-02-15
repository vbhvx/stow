import { buttonClass } from '@/components/ui/button'
import { enabledProviders, type OAuthProvider } from '@/modules/identity/oauth'

const LABEL: Record<OAuthProvider, string> = { google: 'Google', github: 'GitHub' }

/** One link per configured provider. Renders nothing at all when no provider has credentials. */
export function OAuthButtons({ next, verb = 'Continue' }: { next?: string; verb?: string }) {
  const providers = enabledProviders()
  if (providers.length === 0) return null
  return (
    <div className="mb-6 grid gap-2">
      {providers.map((p) => (
        <a key={p} href={`/api/auth/oauth/${p}/start${next ? `?next=${encodeURIComponent(next)}` : ''}`} className={buttonClass('secondary', 'md', 'w-full')}>
          {verb} with {LABEL[p]}
        </a>
      ))}
      <p className="mt-2 text-[13px] text-muted">Or use your email address:</p>
    </div>
  )
}
