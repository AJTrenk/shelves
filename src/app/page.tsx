import Link from 'next/link'
import type { CSSProperties } from 'react'
import { Cover, DefectList, Logo, Stamp } from '@/components/book-bits'
import { AI_MONTHLY_ALLOWANCE, bookName, formatGrade, money, type Defect } from '@/lib/books'

// The home page a visitor sees before logging in. Every book and number on it
// is an illustration, and the page says so.

const SIGNUP = '/login?mode=signup'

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
const exampleDefects: Defect[] = [
  { area: 'spine', note: 'Three small stress ticks near the top staple', severity: 'minor' },
  { area: 'corners', note: 'Lower right corner slightly blunted', severity: 'minor' },
]

const market = [
  { title: 'The Incredible Hulk', issue: '181', publisher: 'Marvel', year: 1974, grade: 5.5, ask: 320000 },
  { title: 'The Sandman', issue: '1', publisher: 'DC', year: 1989, grade: 9, ask: 12000 },
  { title: 'Bone', issue: '1', publisher: 'Cartoon Books', year: 1991, grade: 8, ask: null },
]

const steps = [
  ['Snap the cover', 'Take a photo with your phone. Longbox reads the title and issue for you.'],
  ['Get a grade estimate', 'An AI estimate on the 0.5 to 10.0 scale, with a likely range and the defects it found.'],
  ['Keep it, sell it or trade it', 'Your shelf totals itself. List any book for sale or trade from its page.'],
]

export default function Home() {
  return (
    <>
      <header className="top">
        <div className="wrap">
          <Logo href="/" />
          <div className="pub">
            <Link className="btn ghost small" href="/login">Log in</Link>
            <Link className="btn key small" href={SIGNUP}>Sign up free</Link>
          </div>
        </div>
      </header>
      <main className="wrap">
        <div className="lp">
          <section className="lp-hero">
            <div>
              <p className="lbl">Your collection. Connected.</p>
              <h1>Know what your <em>long boxes</em> are worth</h1>
              <p className="lede">
                Photograph a comic once. Longbox identifies it, estimates its grade, keeps track of its value and lets
                you offer it for sale or trade to other collectors.
              </p>
              <div className="cta">
                <Link className="btn key" href={SIGNUP}>Start your shelf free</Link>
                <a className="btn ghost" href="#how">See how it works</a>
              </div>
              <p className="muted small" style={{ marginTop: 14 }}>Free for every member. No subscription, no listing fees.</p>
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

          <section className="lp-sec" id="how">
            <h2>From photo to shelf in three steps</h2>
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
              <p className="lbl">Your shelf</p>
              <h2>Every book you own, one number</h2>
              <p className="big muted">
                See the value of the whole collection, what you paid, and which books carry it. Search and sort your
                issues without opening a box.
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
              <p className="lbl">AI grading</p>
              <h2>A grade estimate from a photo</h2>
              <p className="big muted">
                Longbox checks the spine, corners and cover, then shows its work: a grade, a likely range and each
                defect it found. You can always set your own grade instead.
              </p>
            </div>
            <div className="panel result">
              <Stamp grade={example.grade} big />
              <p>
                <b>Likely range {formatGrade(8)} to {formatGrade(9)}.</b> {bookName(example)} · example
              </p>
              <DefectList defects={exampleDefects} />
              <p className="note">
                An AI estimate from photos. It is not a certified grade, and every listing says which kind of grade it
                shows.
              </p>
            </div>
          </section>

          <section className="feat">
            <div>
              <p className="lbl">Marketplace</p>
              <h2>Sell it or swap it</h2>
              <p className="big muted">
                List a book straight from your shelf with its photo and grade attached, for a price, for trade, or
                both. Other members browse what is on offer.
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
            <h2>Free to collect. Free to list.</h2>
            <div className="cols">
              <div>
                <b>No subscription</b>
                <p>Catalog as many books as you own, with {AI_MONTHLY_ALLOWANCE} free AI grades every month.</p>
              </div>
              <div>
                <b>No listing fees</b>
                <p>Put any book up for sale or trade at no cost.</p>
              </div>
              <div>
                <b>A fee only when you sell</b>
                <p>When checkout on Longbox launches, it will take a seller fee on books sold through it. Nothing else.</p>
              </div>
            </div>
          </section>

          <section className="closer">
            <h2>Start with one box</h2>
            <p className="muted" style={{ maxWidth: '46ch' }}>Add your first ten books and see what the stack is worth.</p>
            <Link className="btn key" href={SIGNUP}>Start your shelf free</Link>
          </section>

          <p className="lp-foot muted">
            Longbox. Your collection. Connected. The books and prices on this page are examples, not market prices.
          </p>
        </div>
      </main>
    </>
  )
}
