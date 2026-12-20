import type { Metadata } from 'next'
import Link from 'next/link'
import { LegalPage, Reach, type LegalSection } from '@/components/legal'
import { PLANS } from '@/lib/books'
import { LEGAL, WHO } from '@/lib/legal'

// The agreement between Longbox and its members. It describes the site as it
// is today: no payments, no checkout, deals arranged between members. When
// that changes, change this page in the same pull request and move LEGAL.updated.

export const metadata: Metadata = {
  title: 'Terms of use',
  description: 'The terms for using Longbox: accounts, your content, conditions and values, the Marketplace and the rules members agree to.',
  alternates: { canonical: '/terms' },
}

const sections: LegalSection[] = [
  {
    id: 'agreement',
    title: 'The agreement',
    body: (
      <>
        <p>
          Longbox is the website at uselongbox.com{LEGAL.operator ? <>, run by {LEGAL.operator} (&quot;Longbox&quot;, &quot;we&quot;, &quot;us&quot;)</> : <>. In these terms &quot;we&quot; and &quot;us&quot; mean Longbox</>}.
          These terms are an agreement between you and {WHO}. By creating an account or using the site, you agree to them and to
          the <Link href="/privacy">privacy policy</Link>. If you do not agree, do not use Longbox.
        </p>
      </>
    ),
  },
  {
    id: 'account',
    title: 'Your account',
    body: (
      <ul>
        <li>You must be {LEGAL.minAge} or older to have an account.</li>
        <li>Give your real name, email address and phone number, and keep them up to date.</li>
        <li>One account per person. Do not share your account or let someone else use it.</li>
        <li>Keep your password to yourself. You are responsible for what is done through your account.</li>
        <li>If you think someone else has used your account, change your password and <Reach />.</li>
      </ul>
    ),
  },
  {
    id: 'service',
    title: 'What Longbox does, and what it does not',
    body: (
      <>
        <p>Longbox is a tool for keeping track of a comic collection, with a Marketplace where members can list books.</p>
        <ul>
          <li><b>Conditions are the owner&apos;s description.</b> The condition shown on a book is the one its owner chose. A grade shown as &quot;Graded&quot; is the number its owner entered from a grading company&apos;s case. Longbox checks neither, and a buyer or a grading company may judge the book differently.</li>
          <li><b>Values are estimates.</b> Collection values, Longbox recommended prices and price figures are estimates for your own reference. They are not appraisals, not offers to buy, and not a promise of what a book will sell for.</li>
          <li><b>Catalog details can be wrong.</b> Titles, issue lists, cover prices and release dates come from outside catalogs and from members. Check anything that matters to you.</li>
          <li><b>The site can change.</b> We add, change and remove features, and the site may be unavailable at times.</li>
        </ul>
      </>
    ),
  },
  {
    id: 'plans',
    title: 'Plans and fees',
    body: (
      <>
        <p>
          Every member has the free plan: as many books as you own, with {PLANS.free.reads} cover scans a
          month. We may change those monthly amounts, and we will say so on the site when we do.
        </p>
        <p>
          Paid plans and checkout on Longbox are not open yet. When they open, the price and any seller fee will be shown before you
          pay or sell, these terms will be updated, and nothing will be charged without your agreement.
        </p>
      </>
    ),
  },
  {
    id: 'content',
    title: 'Your content',
    body: (
      <>
        <p>
          Your content is what you put on Longbox: photos, book details, notes, listings, offers and messages. It stays yours.
        </p>
        <ul>
          <li>You give Longbox permission to store, copy, resize and display your content as needed to run the site, including showing your listings to the public and sending photos to the AI service that reads them.</li>
          <li>You confirm that you took the photos you upload or have the right to use them, and that your content breaks no law and nobody else&apos;s rights.</li>
          <li>Longbox keeps a record of which comics have been added (never whose) and uses prices in combined figures, as the <Link href="/privacy#price-data">privacy policy</Link> explains. Those stay after a book is removed or an account is closed.</li>
          <li>Facts about a comic itself (its year, publisher and original cover price) are used to fill in other members&apos; copies of the same comic, and theirs to fill in yours. Longbox may also correct a book&apos;s title, issue or those facts so they match its comic records. You can change them on the book&apos;s page.</li>
        </ul>
      </>
    ),
  },
  {
    id: 'marketplace',
    title: 'The Marketplace',
    body: (
      <>
        <p>
          The Marketplace lets members list books for sale or trade and send each other offers and messages. <b>Any sale or trade is
          between the two members.</b> Longbox is not the buyer or the seller, and today it does not take payment, hold money or ship books.
        </p>
        <ul>
          <li>Longbox does not check listings, conditions, grades, signatures, authenticity or who a member is. Deal with other members at your own risk, and take the care you would with any private sale.</li>
          <li><b>If you sell:</b> you must own the book, describe it and its condition honestly, use photos of the actual copy, mark a book as graded only if it is sealed in a grading company&apos;s case, and honor an offer you accept. Any taxes on your sales are yours to handle.</li>
          <li><b>If you buy:</b> ask questions, check the photos, and agree payment and shipping with the seller before you pay.</li>
          <li>A dispute over a deal is between the two members. We may step in, for example by removing a listing or closing an account, but we are not obliged to and we cannot refund money we never held.</li>
          <li>Listings are public. Anyone can see them without logging in.</li>
        </ul>
      </>
    ),
  },
  {
    id: 'rules',
    title: 'Rules',
    body: (
      <>
        <p>On Longbox you must not:</p>
        <ul>
          <li>Break the law, or list stolen or counterfeit items.</li>
          <li>Post listings that are false or misleading, including about a book&apos;s condition, a grade, a signature or a certification.</li>
          <li>Harass, threaten or abuse another member, or send spam.</li>
          <li>Upload content that is unlawful, obscene or hateful, or that you have no right to use.</li>
          <li>Use another person&apos;s account, or try to get into parts of the site or data that are not yours.</li>
          <li>Copy listings, prices or catalog data in bulk, or use bots or scripts on the site, without our written permission.</li>
          <li>Use the cover scan for anything other than your own comics.</li>
          <li>Interfere with the site or try to get around its limits or security.</li>
        </ul>
        <p>See something that breaks these rules? Use &quot;Report a problem&quot; on any member page{LEGAL.email ? <>, or <Reach /></> : null}.</p>
      </>
    ),
  },
  {
    id: 'publishers',
    title: 'Publishers and trademarks',
    body: (
      <p>
        Comic titles, characters, logos and cover artwork belong to their publishers and creators. Longbox uses them only to identify
        comics. Longbox is independent: it is not connected to, sponsored by or endorsed by any publisher, grading company,
        marketplace or catalog named on the site. The Longbox name and logo {LEGAL.operator ? `belong to ${LEGAL.operator}` : 'are ours'}.
      </p>
    ),
  },
  {
    id: 'copyright',
    title: 'Copyright complaints',
    body: (
      <>
        <p>
          If you believe something on Longbox copies your work without permission, <Reach /> with:
        </p>
        <ul>
          <li>what the work is, and that you own it or act for the owner;</li>
          <li>the address of the page on Longbox where it appears;</li>
          <li>your name and how to reach you;</li>
          <li>a statement that you believe in good faith the use is not allowed, and that what you have written is accurate.</li>
        </ul>
        <p>We will review it and take down what should not be there. Members who repeatedly post work that is not theirs will have their accounts closed.</p>
      </>
    ),
  },
  {
    id: 'removal',
    title: 'Removing content and closing accounts',
    body: (
      <>
        <p>
          We may remove content or a listing, or suspend or close an account, if these terms are broken or if we believe it is needed
          to protect members or Longbox. Where we can, we will tell you why.
        </p>
        <p>
          You can stop using Longbox at any time. To close your account and have your information deleted, <Reach />{LEGAL.email ? ' from the email address on your account' : ''}.
        </p>
      </>
    ),
  },
  {
    id: 'links',
    title: 'Other sites',
    body: (
      <p>
        Longbox links to other sites, such as eBay. We do not control them and are not responsible for what is on them. Some links
        may earn Longbox a commission. Where one does, the page says so.
      </p>
    ),
  },
  {
    id: 'warranty',
    title: 'No guarantees',
    body: (
      <p>
        Longbox is provided as it is and as available. We do not promise that it will be free of mistakes or interruptions, that conditions, grades,
        values, prices or catalog details are accurate, or that another member will do what they said they would. We give no
        warranties, express or implied, including of merchantability or fitness for a particular purpose.
      </p>
    ),
  },
  {
    id: 'liability',
    title: 'Limit of our responsibility',
    body: (
      <>
        <p>
          {WHO} is not liable for lost profits, lost data, or indirect, special or consequential losses arising from your
          use of Longbox, or for any loss from a deal with another member or from relying on a condition, grade, value or price shown on the site.
        </p>
        <p>
          Our total liability to you for everything connected with Longbox is limited to the larger of $100 or the amount you paid
          Longbox in the 12 months before the claim arose.
        </p>
        <p>These limits do not apply to anything that {LEGAL.state} law does not allow to be limited.</p>
      </>
    ),
  },
  {
    id: 'indemnity',
    title: 'If your use causes a claim',
    body: (
      <p>
        If someone brings a claim against {WHO} because of your content, your listings, your deals with other members, or
        your breaking these terms, you agree to cover the reasonable costs and losses that result.
      </p>
    ),
  },
  {
    id: 'changes',
    title: 'Changes to these terms',
    body: (
      <p>
        When these terms change, the date at the top changes with them. For an important change we will tell you by email or with a
        notice on the site at least 14 days before it takes effect. If you keep using Longbox after that, you accept the new terms.
      </p>
    ),
  },
  {
    id: 'law',
    title: 'Law and disputes',
    body: (
      <>
        <p>
          If you have a problem with Longbox, <Reach /> first. Most things can be sorted out that way.
        </p>
        <p>
          These terms are governed by the law of {LEGAL.state}. Any court case about them or about Longbox must be brought in the
          state or federal courts in {LEGAL.state}.
        </p>
        <p>
          These terms and the privacy policy are the whole agreement between you and {WHO} about Longbox. If a court
          finds part of them cannot be enforced, the rest still applies. Our not enforcing a term at one time does not give it up.
          You may not transfer your account to someone else.
        </p>
      </>
    ),
  },
  {
    id: 'contact',
    title: 'Contact',
    body: <p>{WHO}, uselongbox.com. To reach us, <Reach />.</p>,
  },
]

export default function TermsPage() {
  return (
    <LegalPage
      title="Terms of use"
      sections={sections}
      lede={
        <>
          <p><b>The short version</b></p>
          <ul>
            <li>Longbox is for collectors aged {LEGAL.minAge} and over.</li>
            <li>Your photos and your collection stay yours.</li>
            <li>A book&apos;s condition is its owner&apos;s own description, and values are estimates, not appraisals.</li>
            <li>A sale or trade is between the two members. Longbox is not a party to it and does not handle payment or shipping.</li>
            <li>Be honest in your listings and decent to other members.</li>
          </ul>
          <p className="muted small">The short version is a summary. The full terms below are what apply.</p>
        </>
      }
    />
  )
}
