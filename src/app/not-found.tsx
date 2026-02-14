import type { Metadata } from 'next'
import { ErrorScreen } from '@/components/error/error-screen'
import { buttonClass } from '@/components/ui/button'

export const metadata: Metadata = { title: 'Page not found' }

export default function NotFound() {
  return (
    <ErrorScreen
      status="404"
      title="We could not find that page."
      actions={
        <>
          <a href="/" className={buttonClass('primary', 'lg')}>Go to the home page</a>
          <a href="/docs" className={buttonClass('secondary', 'lg')}>Read the docs</a>
          <a href="/app" className={buttonClass('ghost', 'lg')}>Open the console</a>
        </>
      }
    >
      <p>The address may be mistyped, or the page has moved. A bucket or object in a workspace you do not belong to answers the same way, so a link someone sent you may need an invitation first.</p>
    </ErrorScreen>
  )
}
