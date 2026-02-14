'use client'
import { GeistSans } from 'geist/font/sans'
import { GeistMono } from 'geist/font/mono'
import { ErrorScreen } from '@/components/error/error-screen'
import { Button, buttonClass } from '@/components/ui/button'
import './globals.css'

// Renders only when the root layout itself fails, so it supplies its own html and body.
export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <html lang="en" className={`${GeistSans.variable} ${GeistMono.variable}`}>
      <head><title>Something went wrong | Stow</title></head>
      <body>
        <ErrorScreen
          status="Something went wrong"
          title="Stow could not load."
          reference={error.digest}
          actions={
            <>
              <Button size="lg" onClick={() => reset()}>Try again</Button>
              <a href="/" className={buttonClass('secondary', 'lg')}>Go to the home page</a>
            </>
          }
        >
          <p>The page failed before it could draw. Try again, or come back in a minute.{error.digest ? ' If it continues, contact us and include the reference below.' : ''}</p>
        </ErrorScreen>
      </body>
    </html>
  )
}
