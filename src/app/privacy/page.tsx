import type { Metadata } from 'next'
import Link from 'next/link'
import { LegalPage, Reach, type LegalSection } from '@/components/legal'
import { LEGAL, WHO } from '@/lib/legal'

// What Longbox collects, who sees it and what a member can do about it.
// Every statement here describes what the site does today. When the site
// changes (a new outside service, analytics, payments), change this page in
// the same pull request and move LEGAL.updated.

export const metadata: Metadata = {
  title: 'Privacy policy',
  description: 'What Longbox collects about you, who can see it, the cookies it uses, and how to get a copy of your information or have it deleted.',
  alternates: { canonical: '/privacy' },
}

const sections: LegalSection[] = [
  {
    id: 'who',
    title: 'Who runs Longbox',
    body: (
      <>
        {LEGAL.operator ? (
          <p>
            Longbox is the website at uselongbox.com. It is run by {LEGAL.operator}, in {LEGAL.state}, United States. In this policy
            &quot;Longbox&quot;, &quot;we&quot; and &quot;us&quot; mean {LEGAL.operator}.
          </p>
        ) : (
          <p>
            Longbox is the website at uselongbox.com. It is run from {LEGAL.state}, United States. In this policy &quot;we&quot; and
            &quot;us&quot; mean Longbox.
          </p>
        )}
        <p>For anything about your privacy, <Reach />.</p>
      </>
    ),
  },
  {
    id: 'collect',
    title: 'What we collect',
    body: (
      <>
        <p>We collect what you give us, and a small amount that any website records when it is used.</p>
        <ul>
          <li><b>Account details.</b> Your name, email address, phone number, username and password. Your password is stored in scrambled form by our login provider. Longbox staff cannot read it.</li>
          <li><b>Your collection.</b> The books you add: title, issue, publisher, year, variant, condition or grade, notes, signatures and remarks, what you paid, the cover price, and the photos you upload, and where you keep each book. Also your wishlist, the series and characters you follow, and your own ratings of comics.</li>
          <li><b>Marketplace activity.</b> The books you list, your asking prices, the offers you make and receive, the messages you send other members, and the listings you follow.</li>
          <li><b>Connections.</b> The members you connect with.</li>
          <li><b>Problem reports.</b> What you write when you use &quot;Report a problem&quot;, and the page you were on.</li>
          <li><b>Use of the site.</b> How many cover scans you have used each month. Our hosting companies also keep the technical records every website keeps, such as your IP address, your browser type, the pages requested and when. These are used to keep the site running and secure.</li>
        </ul>
        <p>
          Longbox does not take payments today, so we hold no card or bank details. We do not collect your location or your contacts.
        </p>
      </>
    ),
  },
  {
    id: 'use',
    title: 'How we use it',
    body: (
      <>
        <ul>
          <li>To run your account and show you your collection, your series and your wishlist.</li>
          <li>To read covers from the photos you upload, to fill in a book&apos;s details.</li>
          <li>To run the Marketplace: showing listings, and passing offers and messages between members.</li>
          <li>To build the Longbox price guide and comic database, as described in <a href="#price-data">section 8</a>.</li>
          <li>To answer you when you report a problem or write to us.</li>
          <li>To keep the site secure and stop misuse.</li>
        </ul>
        <p>
          Today Longbox emails you only about your account, such as confirming your email address or resetting your password. If we
          add news or marketing emails, every one will carry a way to stop them. We use your phone number to reach you about your
          account. We do not send marketing texts.
        </p>
        <p>We do not sell your personal information. We do not show ads, and we do not share your information with advertisers.</p>
      </>
    ),
  },
  {
    id: 'see',
    title: 'Who can see what',
    body: (
      <>
        <ul>
          <li><b>Anyone, without logging in.</b> A book you list for sale or trade: the listing, its photo, its condition, your asking price and your username. Search engines can list these pages.</li>
          <li><b>Other members.</b> Your username, your listings, and the offers and messages you send them.</li>
          <li><b>Members you connect with.</b> The books in your collection. They never see what you paid, what your collection is worth, where you keep a book, or how you rated it.</li>
          <li><b>Longbox staff.</b> Your details and your collection, to run the site and to help you. Staff can correct a book&apos;s details, such as a misread title or a wrong year.</li>
        </ul>
        <p>
          No other member, and no visitor, is shown your name, your email address, your phone number, your wishlist or what you paid for a book.
        </p>
      </>
    ),
  },
  {
    id: 'photos',
    title: 'Your photos',
    body: (
      <>
        <p>
          Photos you upload are stored at long web addresses that are hard to guess. A photo appears on Longbox only to you, to
          members you connect with, to staff, and to everyone if you list the book. Anyone who has a photo&apos;s exact address can
          open it, so do not upload a photo that shows something you want kept private.
        </p>
        <p>When you remove a book or replace a photo, the old photo is deleted.</p>
      </>
    ),
  },
  {
    id: 'ai',
    title: 'Cover scanning',
    body: (
      <>
        <p>
          When you scan a cover, the photo is sent to Anthropic, the company whose AI model reads it. Anthropic
          handles it under its terms for business customers, which do not allow it to train its models on what we send. We send the
          photo and details of the book. We do not send your name, email address or phone number.
        </p>
        <p>The answer (the title, issue and other details read from the cover) is filled in for you to check and save.</p>
        <p>
          Longbox used to offer AI grade estimates from photos, which worked the same way. That is switched off for now. The
          estimates it made are kept with the books they were made for.
        </p>
      </>
    ),
  },
  {
    id: 'companies',
    title: 'Companies that help us run Longbox',
    body: (
      <>
        <p>We use these companies to run the site. Each holds only what it needs for its part.</p>
        <ul>
          <li><b>Supabase</b> stores the database and the photos, runs the login, and sends the account emails.</li>
          <li><b>Vercel</b> hosts the website.</li>
          <li><b>Anthropic</b> provides the AI that reads covers.</li>
        </ul>
        <p>
          To fill in details about a comic, Longbox looks it up in outside comic catalogs and price references (the Grand Comics
          Database, Metron and PriceCharting). Those look-ups carry the comic&apos;s title and issue number only, and nothing about you.
        </p>
        <p>
          Some pages link to other sites, such as eBay. Those sites have their own privacy policies, and what you do there is between
          you and them.
        </p>
        <p>
          We also share information when the law requires it, or when it is needed to protect members, the public or Longbox. If
          Longbox is sold or merged, your information moves to the new owner under this policy, and we will tell you.
        </p>
      </>
    ),
  },
  {
    id: 'price-data',
    title: 'The price guide and the comic database',
    body: (
      <>
        <p>
          Longbox builds its own price guide from what members paid for their books, asked for them and sold them for. Your prices
          are used only in combined figures, such as the typical price paid for an issue, and only once three or more members have a
          price for it. No other member is shown what you paid.
        </p>
        <p>
          You can take your purchase and sale prices out of the price guide at any time on your <Link href="/account">Account page</Link>.
          Asking prices on books you list stay in, because the Marketplace already shows them.
        </p>
        <p>
          Longbox also keeps a record of which comics members have added: title, issue, publisher, year, variant and cover price.
          That record says what the comic is and never whose it was. It stays after a book is removed and after an account is closed.
        </p>
        <p>
          Some facts belong to the comic, not to your copy: the year it came out, its publisher and its original cover price. Longbox
          uses those to fill in the same blanks on other members&apos; copies of that comic, and uses theirs to fill in yours. If
          Longbox staff correct one of them, every copy of the comic is corrected. Nothing about you or your copy goes with them:
          not your name, condition, photos, signatures, notes, prices or where you keep the book. Your book&apos;s page says which
          of its details Longbox filled in, and you can change them.
        </p>
      </>
    ),
  },
  {
    id: 'cookies',
    title: 'Cookies',
    body: (
      <>
        <p>
          A cookie is a small file a website saves in your browser. Longbox uses cookies for one thing: keeping you logged in. They
          are set when you log in and removed when you log out.
        </p>
        <ul>
          <li>Longbox uses no advertising cookies, no analytics cookies and no tracking from other companies.</li>
          <li>Longbox itself sets no cookies while you browse the public pages without logging in.</li>
          <li>Because the login cookies are needed for the site to work, there is no cookie banner to accept. If you block them in your browser, you cannot log in.</li>
        </ul>
        <p>If we ever add other kinds of cookies, we will update this page first and ask for your consent where the law requires it.</p>
      </>
    ),
  },
  {
    id: 'keep',
    title: 'How long we keep it',
    body: (
      <>
        <p>We keep your information for as long as your account is open.</p>
        <p>
          When your account is closed, we delete your account details, your collection and its photos, your wishlist, your prices,
          your listings, your offers and messages, your connections and your problem reports. This is done within 30 days of your
          request. Copies in our database provider&apos;s routine backups are overwritten on its own schedule.
        </p>
        <p>
          The comic record described in <a href="#price-data">section 8</a> stays, because it holds nothing about you. We also keep
          anything the law requires us to keep.
        </p>
      </>
    ),
  },
  {
    id: 'rights',
    title: 'Your choices and rights',
    body: (
      <>
        <ul>
          <li><b>Change your details.</b> Your name, phone number and password can be changed on your <Link href="/account">Account page</Link>.</li>
          <li><b>Leave the price guide.</b> Untick &quot;Include what I paid and sold for&quot; on your Account page.</li>
          <li><b>Remove books and photos.</b> Remove any book from its own page.</li>
          <li><b>Get a copy, fix a mistake, or close your account.</b> <Reach cap />{LEGAL.email ? ' from the email address on your account' : ''}. We answer within 30 days.</li>
        </ul>
        <p>
          Some states give their residents added privacy rights. We offer the choices above to every member, wherever they live, and
          we do not treat you differently for using them.
        </p>
      </>
    ),
  },
  {
    id: 'age',
    title: 'Age',
    body: (
      <p>
        Longbox is for people aged {LEGAL.minAge} and over. We do not knowingly collect information from anyone younger. If you
        believe someone under {LEGAL.minAge} has an account, <Reach /> and we will close it.
      </p>
    ),
  },
  {
    id: 'security',
    title: 'Security',
    body: (
      <p>
        Longbox is served over an encrypted connection, passwords are stored in scrambled form, and the database is set up so that a
        member can reach only their own information and what other members have chosen to show. No website can promise perfect
        security. If you think your account has been used by someone else, change your password and <Reach />.
      </p>
    ),
  },
  {
    id: 'where',
    title: 'Where your information is kept',
    body: <p>Longbox is run from the United States, and your information is stored and processed there.</p>,
  },
  {
    id: 'changes',
    title: 'Changes to this policy',
    body: (
      <p>
        When this policy changes, the date at the top changes with it. If a change affects how your information is used in an
        important way, we will tell you by email or with a notice on the site before it takes effect.
      </p>
    ),
  },
  {
    id: 'contact',
    title: 'Contact',
    body: <p>{WHO}, uselongbox.com. To reach us, <Reach />.</p>,
  },
]

export default function PrivacyPage() {
  return (
    <LegalPage
      title="Privacy policy"
      sections={sections}
      lede={
        <>
          <p><b>The short version</b></p>
          <ul>
            <li>We collect what you give us, to run your account and your collection.</li>
            <li>We do not sell your information, and we do not show ads.</li>
            <li>Other people see your username and the books you list. They never see your name, email address, phone number or what you paid.</li>
            <li>The only cookies are the ones that keep you logged in.</li>
            <li>You can ask for a copy of your information, or have your account deleted, at any time.</li>
          </ul>
        </>
      }
    />
  )
}
