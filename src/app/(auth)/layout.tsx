import Link from 'next/link'
import { Wordmark } from '@/components/brand'

/** Quiet single-column frame for sign-in, verification and recovery. */
export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="grid min-h-dvh grid-rows-[auto_1fr_auto]">
      <header className="mx-auto flex w-full max-w-6xl items-center justify-between px-4 py-5 sm:px-6">
        <Wordmark />
        <Link href="/docs" className="text-sm text-ink-2 hover:text-ink">Documentation</Link>
      </header>
      <main id="main" className="mx-auto w-full max-w-md px-4 pb-16 pt-6 sm:pt-12">{children}</main>
      <footer className="px-4 py-6 text-center text-[13px] text-muted">Stow reference build. Email codes and links appear in the <Link className="underline" href="/dev/mail">dev inbox</Link> unless a mail provider is configured.</footer>
    </div>
  )
}
