'use client'
import { useEffect } from 'react'
import { ErrorScreen } from '@/components/error/error-screen'
import { Button, buttonClass } from '@/components/ui/button'

export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => { console.error(error) }, [error])
  return (
    <ErrorScreen
      status="Something went wrong"
      title="That did not work, and it was not your doing."
      reference={error.digest}
      actions={
        <>
          <Button size="lg" onClick={() => reset()}>Try again</Button>
          <a href="/" className={buttonClass('secondary', 'lg')}>Go to the home page</a>
        </>
      }
    >
      <p>An error stopped this page from loading. Try again. If it keeps happening, wait a minute or contact us{error.digest ? ' and include the reference below' : ''}.</p>
    </ErrorScreen>
  )
}
