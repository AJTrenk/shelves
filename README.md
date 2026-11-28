# Longbox

*Your collection. Connected.*

A comic collector site (the repository and hosting project still carry the earlier working name, Shelves): catalog a collection, get an AI grade estimate from photos, track value, and sell or trade with other members.

## What works now

Longbox is a collection tracker first. Selling is optional.

- Home page for visitors, with sign-up and log-in (email and password).
- **Collection**: every book you own, total value, what you paid, average grade, value by publisher. Search, filter and sort.
- **Series**: your books grouped by series, with the issues you are missing. Set the run you are collecting (say, issues 1 to 50), or let Longbox check between the lowest and highest issue you own.
- **Wishlist**: books you are hunting for, added by hand or straight from a series' missing issues. A book comes off the list when you add it to your collection, and the list shows when another member has one listed.
- **Add a book**: up to three photos, an AI grade estimate from Claude (25 free a month per member), or your own grade.
- **Book page**: edit details, change the grade, remove the book, and optionally offer it for sale or trade.
- **Marketplace**: browse what other members have listed. Other members never see your collection, your wishlist, your value estimates or what you paid.

Not built yet: a comic catalog (so missing issues are gaps in a run, not a check against every issue ever published; variants, annuals and separate volumes of one title are not told apart); import and export; offers, trade proposals and messages between members; password reset; a market price feed; checkout and the seller fee; pushing a listing to eBay.

The earlier clickable prototype is kept at `/prototype.html`.

## Turning it on

The site builds and shows the home page without any setup. Accounts and everything behind them need these steps, once:

1. **Supabase**: create a project. In the SQL editor, paste and run each file in `supabase/migrations/`, in order.
2. **Supabase > Authentication > URL Configuration**: set Site URL to the site's address (for example `https://shelves-tau-steel.vercel.app`) and add `https://<your-address>/auth/confirm` under Redirect URLs.
3. **Anthropic Console**: create an API key for AI grading.
4. **Vercel > Project Settings > Environment Variables**: add the four values named in `.env.example`, then redeploy.

Until step 4 is done, the login page says accounts are not switched on. If only the Anthropic key is missing, everything works except AI grading, and members can still set their own grade.

## How it is put together

- Next.js (App Router) and TypeScript, hosted on Vercel.
- Supabase for logins, the database and photo storage. `supabase/migrations/` holds the database setup, including the rules for who can read and change what.
- Claude grades photos in `src/app/api/grade/route.ts`. The prompt and the checks on Claude's answer are in `src/lib/grading.ts`.
- `src/proxy.ts` keeps login sessions fresh and keeps logged-out visitors off member pages.

## Working on it locally

```bash
npm install
cp .env.example .env.local   # then fill in the values
npm run dev                  # http://localhost:3000
npm run check                # lint, type check and database rule tests
```
