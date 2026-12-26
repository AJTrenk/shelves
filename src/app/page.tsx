import type { Metadata } from 'next'
import { Suspense } from 'react'
import Link from 'next/link'
import type { CSSProperties } from 'react'
import { Cover, Logo, Stamp } from '@/components/book-bits'
import { CONDITIONS, PLANS, bookName, conditionOf, money } from '@/lib/books'
import { SiteFooter } from '@/components/legal'
import { ThisWeek } from '@/components/this-week'

// The home page a visitor sees before logging in. The new comics list is the
// real release calendar; every other book and number on it is an
// illustration, and the page says so.

const SIGNUP = '/login?mode=signup'

// The one address search engines should file this page under.
export const metadata: Metadata = { alternates: { canonical: '/' } }

const fan = [
  { title: 'The Walking Dead', issue: '1', publisher: 'Image', year: 2003, grade: 9.4 },
  { title: 'The Amazing Spider-Man', issue: '300', publisher: 'Marvel', year: 1988, grade: 8.5 },
  { title: 'The Batman Adventures', issue: '12', publisher: 'DC', year: 1993, grade: 7.5 },
  { title: 'Ultimate Fallout', issue: '4', publisher: 'Marvel', year: 2011, grade: 9.6 },
]
const tilt = [
  { r: '-7deg', y: '12px' }, { r: '-2deg', y: '0px' }, { r: '3deg', y: '3px' }, { r: '8deg', y: '16px' },
]

const example = fan[1]
const market = [
  { title: 'The Incredible Hulk', issue: '181', publisher: 'Marvel', year: 1974, grade: 5.5, ask: 320000 },
  { title: 'The Sandman', issue: '1', publisher: 'DC', year: 1989, grade: 9, ask: 12000 },
  { title: 'Bone', issue: '1', publisher: 'Cartoon Books', year: 1991, grade: 8, ask: null },
]

const steps = [
  ['Add your books', 'Snap the cover with your phone and Longbox reads the title and issue, or type them in.'],
  ['See the whole collection', 'Every book in one place, grouped by series, with its condition and what the stack is worth.'],
  ['Know what you are missing', 'Longbox shows the gaps in each run. Put them on your wishlist and tick them off as you find them.'],
]

// An example run for the home page: issues owned and missing.
const run = { title: 'Daredevil', first: 158, last: 172, missing: [160, 163, 168, 171] }

export default function Home() {
  return (
    <>
      <header className="top">
        <div className="wrap">
          <Logo href="/" />
          <div className="pub">
            <Link className="btn ghost small" href="/releases">New comics</Link>
            <Link className="btn ghost small" href="/marketplace">Marketplace</Link>
            <Link className="btn ghost small" href="/login">Log in</Link>
            <Link className="btn key small" href={SIGNUP}>Sign up free</Link>
          </div>
        </div>
      </header>
      <main className="wrap">
        <div className="lp">
          <section className="lp-hero">
            <div>
              <img className="lp-logo" src="/brand/longbox-wordmark.png" alt="Longbox" width={1334} height={360} />
              <p className="tagline">Your collection. Connected.</p>
              <h1>Know what is in your <em>long boxes</em></h1>
              <p className="lede">
                Longbox is where you keep track of your comics: every book you own, the issues you are missing, the
                ones you are hunting for, and what the collection is worth.
              </p>
              <div className="cta">
                <Link className="btn key" href={SIGNUP}>Start your collection free</Link>
                <a className="btn ghost" href="#how">See how it works</a>
              </div>
              <p className="muted small" style={{ marginTop: 14 }}>Free plan for every member. No card needed to start.</p>
            </div>
            <div className="fan" aria-hidden="true">
              {fan.map((b, i) => (
                <div className="f" key={b.title} style={{ '--r': tilt[i].r, '--y': tilt[i].y } as CSSProperties}>
                  <Stamp grade={b.grade} />
                  <Cover book={b} />
                </div>
              ))}
            </div>
          </section>

          {/* Read for each visit, so it is always this week's. The rest of the page does not wait for it. */}
          <Suspense fallback={null}>
            <ThisWeek />
          </Suspense>

          <section className="lp-sec" id="how">
            <h2>How it works</h2>
            <div className="steps">
              {steps.map(([title, body], i) => (
                <div className="panel step" key={title}>
                  <span className="n">{i + 1}</span>
                  <h3>{title}</h3>
                  <p className="muted">{body}</p>
                </div>
              ))}
            </div>
          </section>

          <section className="feat">
            <div>
              <p className="lbl">Your collection</p>
              <h2>Every book you own, in one place</h2>
              <p className="big muted">
                Search and sort your issues without opening a box. See the value of the whole collection, what you
                paid, and which books carry it.
              </p>
            </div>
            <div className="panel">
              <p className="lbl">Collection value · example</p>
              <p className="bignum"><span>{money(535000)}</span></p>
              <p className="hero-sub">
                <span>12 books</span>
                <span className="muted">Paid {money(94500)}</span>
                <span className="up">Up {money(440500)}</span>
              </p>
            </div>
          </section>

          <section className="feat flip">
            <div>
              <p className="lbl">Series and wishlist</p>
              <h2>See the gaps in every run</h2>
              <p className="big muted">
                Tell Longbox which run you are collecting and it lists the issues you still need. One tap puts them on
                your wishlist, and they come off by themselves when you add the book.
              </p>
            </div>
            <div className="panel stack" style={{ gap: 14 }} aria-hidden="true">
              <p className="lbl">{run.title} #{run.first} to #{run.last} · example</p>
              <div className="issues">
                {Array.from({ length: run.last - run.first + 1 }, (_, i) => run.first + i).map((n) =>
                  run.missing.includes(n) ? (
                    <span className="issue gap" key={n}>+ #{n}</span>
                  ) : (
                    <span className="issue" key={n}>#{n}</span>
                  ),
                )}
              </div>
              <p className="muted small">
                {run.last - run.first + 1 - run.missing.length} of {run.last - run.first + 1} owned · {run.missing.length} missing
              </p>
            </div>
          </section>

          <section className="feat">
            <div>
              <p className="lbl">Condition</p>
              <h2>Five conditions, no grading chart</h2>
              <p className="big muted">
                Say what shape each book is in: Poor, OK, Good, Very Good or Brand New. If a copy is sealed in a CGC
                case, mark it as graded and enter the grade on its label.
              </p>
            </div>
            <div className="panel result">
              <Stamp grade={example.grade} big />
              <p><b>{bookName(example)}</b> · example</p>
              <div className="choices" aria-hidden="true">
                {CONDITIONS.map((c) => <span key={c.id} className={c.id === conditionOf(example.grade).id ? 'choice on' : 'choice'}>{c.label}</span>)}
              </div>
              <p className="note">
                A condition is the owner&apos;s own description of the copy. A graded copy shows the grade on its case
                instead.
              </p>
            </div>
          </section>

          <section className="feat flip">
            <div>
              <p className="lbl">Marketplace · optional</p>
              <h2>Sell or swap, when you want to</h2>
              <p className="big muted">
                Your collection is private. If you decide to part with a book, list it from its page with its photo
                and condition attached, and see when another member lists one from your wishlist.
              </p>
            </div>
            <div className="mini" aria-hidden="true">
              {market.map((b) => (
                <div className="book" key={b.title}>
                  <Stamp grade={b.grade} />
                  <Cover book={b} />
                  <span className="t">{bookName(b)}</span>
                  <span className="num">{b.ask ? money(b.ask) : 'Trade only'}</span>
                </div>
              ))}
            </div>
          </section>

          <section className="band">
            <h2>Free to start</h2>
            <div className="cols">
              <div>
                <b>A free plan, for good</b>
                <p>
                  Catalog as many books as you own, with {PLANS.free.reads} cover scans every month, at no
                  charge. Paid plans with more scans each month are on the way for bigger collections.
                </p>
              </div>
              <div>
                <b>Yours and private</b>
                <p>Your collection is seen only by you and members you choose to connect with. Nobody else sees your wishlist or what you paid. Listing a book is your choice.</p>
              </div>
              <div>
                <b>A fee only if you sell</b>
                <p>Listing is free on every plan. When checkout on Longbox launches, it will take a seller fee on books sold through it.</p>
              </div>
            </div>
          </section>

          <section className="closer">
            <h2>Start with one box</h2>
            <p className="muted" style={{ maxWidth: '46ch' }}>Add your first ten books and see what the stack is worth.</p>
            <Link className="btn key" href={SIGNUP}>Start your collection free</Link>
          </section>

          <p className="muted small" style={{ textAlign: 'center' }}>Apart from the new comics list, the books and prices on this page are examples, not market prices.</p>
        </div>
      </main>
      <SiteFooter />
    </>
  )
}
