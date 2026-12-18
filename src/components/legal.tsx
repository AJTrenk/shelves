import Link from 'next/link'
import { Logo } from '@/components/book-bits'
import { LEGAL } from '@/lib/legal'

/**
 * How to reach Longbox, as the end of a sentence: "write to name@site" once a
 * contact address is set, and the "Report a problem" button until then.
 * With `cap` it starts the sentence.
 */
export function Reach({ cap }: { cap?: boolean }) {
  if (LEGAL.email) return <>{cap ? 'Write' : 'write'} to <a href={`mailto:${LEGAL.email}`}>{LEGAL.email}</a></>
  return <>{cap ? 'Use' : 'use'} the &quot;Report a problem&quot; button at the foot of any member page</>
}

/** The links at the foot of every public page: the policies and the way to reach Longbox. */
export function SiteFooter() {
  return (
    <footer className="wrap site-foot">
      <span className="muted">Longbox. Your collection. Connected.</span>
      <nav aria-label="Policies">
        <Link href="/privacy">Privacy policy</Link>
        <Link href="/terms">Terms</Link>
        <Link href="/privacy#cookies">Cookies</Link>
      </nav>
    </footer>
  )
}

export type LegalSection = { id: string; title: string; body: React.ReactNode }

/** The frame of a policy page: its title, the day it last changed, a list of its sections, then the sections. */
export function LegalPage({ title, lede, sections }: { title: string; lede: React.ReactNode; sections: LegalSection[] }) {
  return (
    <>
      <header className="top">
        <div className="wrap">
          <Logo href="/" />
          <div className="pub">
            <Link className="btn ghost small" href="/">Back to Longbox</Link>
          </div>
        </div>
      </header>
      <main className="wrap">
        <article className="legal">
          <header className="stack">
            <h1>{title}</h1>
            <p className="muted small">Last updated {LEGAL.updated}</p>
            <div className="legal-lede">{lede}</div>
          </header>
          <nav className="panel legal-toc" aria-label="On this page">
            <p className="lbl">On this page</p>
            <ol>
              {sections.map((s) => (
                <li key={s.id}><a href={`#${s.id}`}>{s.title}</a></li>
              ))}
            </ol>
          </nav>
          {sections.map((s, i) => (
            <section key={s.id} id={s.id}>
              <h2>{i + 1}. {s.title}</h2>
              {s.body}
            </section>
          ))}
        </article>
      </main>
      <SiteFooter />
    </>
  )
}
