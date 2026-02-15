import type { Metadata } from 'next'
import { EndCta } from '@/components/marketing/end-cta'
import { ContactForm } from './contact-form'

export const metadata: Metadata = { title: 'Contact', description: 'Write to the Stow team. The form opens your email app; nothing is saved here.' }

export default function Contact() {
  return (
    <>
      <div className="mx-auto max-w-2xl px-4 py-16 sm:px-6 sm:py-24">
        <h1 className="text-balance text-5xl font-semibold leading-[1.05] tracking-tight text-ink">Write to us.</h1>
        <p className="mt-5 text-lg text-ink-2">This form builds an email in your own mail app. Stow does not store what you type. Signed-in users can also open a conversation from Help and support.</p>
        <ContactForm />
      </div>
      <EndCta />
    </>
  )
}
