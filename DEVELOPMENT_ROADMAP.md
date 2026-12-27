# Development roadmap

The plan for growing Breakday, and where it stands. Keep the checklist up to date, so anyone can carry on from here.

Last updated: 27 December 2026. **Phases 1, 2 and 3 are online. The second contract and its screens (kinds of lock, contributions, gifts) are online too, all on Testnet.**

## What was there before

- Vaults on Stellar Testnet: create, add money, ask early (two-day wait), change your mind, open
- Varial and Albedo wallets, free test money, sample vaults
- One friend per vault, their own page, messages, and emails (switched off until the email key is set)
- Wallet sign-in, history per vault, email reminders, erasing everything
- A test of the whole journey on Testnet, and the live site at https://usedaybreak.org

## How it is built

| Part | What it is |
|---|---|
| breakday-contract | The lock. Soroban, no admin, can't be changed after deployment |
| breakday-frontend | TypeScript and Vite, no framework. Talks to the contract directly |
| breakday-backend | Fastify and Postgres. Reads the contract's events, sends emails, keeps preferences. Has no key that can move money |
| breakday-deploy | Render setup, and the whole-journey test |

New in the website: `prefs.ts` (settings), `currency.ts` (local amounts), `stats.ts` (all the savings maths, tested), `charts.ts`, `screens.ts` (dashboard, insights, notices, profile), `export.ts` (CSV and PDF), `together.ts` (groups and sharing links), `wrapped.ts` (the year in cards), `rules.ts` (kinds of lock), `gifts.ts` (adding to a vault, and gifts), `device.ts` (installing, updates and notifications), `offline.ts` (the last look at Stellar).

**Rules that hold for every feature:** money is `bigint`, never a decimal. Only the contract decides what opens. A number on screen comes from confirmed deposits. The app works when the backend is down. Nothing is sent to anyone who hasn't agreed.

## Checklist

### Phase 1: core
- [x] Onboarding: demo button, plan before wallet, plan kept for 14 days, exact amounts, check screen, short tour
- [x] Dashboard: totals, month and goal, growth, streak, next to open, filters, sorting, archive, hide amounts, pace
- [x] Exact deposits, and adding money from any page
- [x] Local currencies: nine of them, goals typed in either one, dated estimates, old rates hidden after 14 days
- [x] Insights: date ranges, charts, calendar, averages, projection, CSV and PDF, links to Stellar
- [x] Notices inside the app, email choices, quiet hours
- [x] Profile: name, colour, currency, theme, time zone, export, erase, wallet, help
- [x] Notifications on phones and browsers: opening days, plans, a friend's message, and money someone added. They never show an amount
- [ ] More languages (the app is English only, so there is no language menu that does nothing)

### Phase 2: keeping going
- [x] Savings coach: daily, weekly and monthly amounts, whether it fits, other dates. Income and costs stay on the page and are never saved or sent
- [x] Saving plans: daily, weekly, two-weekly, monthly or every few days, with pause, change, stop, catching up, low-balance notes and email reminders at 9 am where the person is. Every deposit is approved in the wallet
- [x] Daily and weekly streaks, bests, twelve badges, each celebrated once
- [x] "I didn't spend it", counted only when Stellar confirms the deposit
- [x] Eleven ready-made ideas, all editable
- [x] Start the next one after a vault opens. Nothing is ever locked again by itself

### Phase 3: together
- [x] Friends: links for WhatsApp, with a QR code. The owner chooses whether progress and the amount are shared, both off at first. A friend with a link can ask for emails
- [x] Groups of up to 20, where everyone keeps their own vault: goal, day, colour, link, cheers, milestones, private amounts
- [ ] Cheers and group milestones in Notices
- [x] Letting others add money: off until the owner turns it on, a link with a QR code, names and messages that only show with a confirmed payment.
- [x] Gifts: a card for seven occasions, accepted by one wallet only, taken back until then.
- [ ] Vaults that several people own. Left out on purpose: pooled money needs its own security and product review, and groups already cover it
- [x] Breakday Wrapped: the year in cards, hiding amounts, and a picture to share that is made on the device

### Phase 4: further
- [x] Kinds of lock: two-day wait, emergency share, flexible, strict (a year at most, and it needs a clear yes).
- [x] Joining with a face, fingerprint or screen lock, with no wallet app (Testnet). Chosen over Google or email, which would put a paid company between people and their savings
- [x] Receive and Send, for passkeys and wallet apps: QR code, link, memos, and a check that the other wallet can hold USDC
- [x] Simulated deposits and withdrawals in NGN, USD and GHS. Only test USDC moves
- [x] Founding 100: joining, invitations, public totals, and feedback by email
- [x] A welcome email, and receipts people can turn on
- [ ] Paying in and out in naira. Needs a licensed company, an agreement with them, and everything real money needs first
- [x] Every flow walked as a visitor and as three members, every button pressed, and the connection broken on purpose. Each fault found has a test in `tests/e2e/flows.spec.ts` or `tests/sending.test.ts`
- [ ] Try joining on a real iPhone and a real Android phone
- [ ] Passkeys through a Stellar contract account, so the secret never leaves the device. SECURITY.md says why
- [ ] Limits on how much can be saved, before any launch with real money
- [ ] An outside review of the passkey wallet, together with the contracts, before real money
- [x] Installable app: icons, shortcuts, vaults without internet, a Refresh button for new versions, notifications
- [ ] Try it on a real iPhone and a real Android phone, with Albedo
- [ ] Trust pages. The privacy policy and terms need a lawyer to read them
- [ ] Speed and accessibility checks

## Database changes

- [x] `002_settings_and_rates.sql`: sealed preferences, exchange rates
- [x] `003_plans_and_skips.sql`: saving plans, and what a deposit was instead of
- [x] `004_links_and_groups.sql`: friend links and sharing choices, groups, members, cheers and milestones
- [x] `005_gifts.sql`: who paid, links for adding to a vault, messages, gift cards
- [x] `006_devices.sql`: devices that asked for notifications, and the ones waiting to go

## Contract changes

The first contract can't be changed, so a **second contract** stands beside it (`contracts/vaults` in breakday-contract). New vaults start there, and old ones stay in the first.

Each contract counts its vaults up from 0. Outside the contracts, a vault in the second one is known by its id plus 1,000,000,000 (`SECOND` in both the website and the backend), so one number always means one vault.

The accountability vault needs no change: it is today's vault with a friend. These rules must never be only in the website, because anyone could go around it.

## Automatic deposits

Stellar tokens do have an allowance: a person can approve a program to take up to a set amount until a set date. A savings plan could use that, but someone's money would then move without them pressing anything, and a bug could take the whole allowance. So saving plans use reminders with one-tap deposits that the person approves in their wallet, and says so clearly. An allowance would need its own design, tests and an outside review first.

## Outside services

| Service | For | Status |
|---|---|---|
| ExchangeRate-API, open access | Local amounts | Working. No key. Needs a visible link wherever rates are shown |
| Resend | Emails | Working, from hello@usedaybreak.org |
| Render | Hosting | Working, on free plans |
| WhatsApp Business | WhatsApp notices | Not started. Needs a business account, and costs money per message |
| A wallet provider for Google, Apple or email | Easier sign-up | Not needed. Passkeys do this without a company in between |

## What depends on what

- `sw/sw.js` keeps the app itself, never private answers. The build fills in its list of files
- Wrapped uses badges and "I didn't spend it", which are ready

## Known limits

- The contract has not been audited. Everything stays on Testnet
- Stellar's public servers keep events for a limited time, so history can have gaps. The app says when it does
- Real Varial and Albedo wallets still need a person to try them
- Growth and pace count deposits only, because USDC here earns nothing

## Putting a phase online

1. Merge breakday-backend first, so the website never asks for something that isn't there
2. Merge breakday-frontend
3. Update the versions and the whole-journey test in breakday-deploy
