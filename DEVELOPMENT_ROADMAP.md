# Development roadmap

The plan for growing Breakday, and where it stands. Keep the checklist up to date, so anyone can carry on from here.

Last updated: 26 December 2026. **Phase 1 is done and online. Friends and emails switch themselves on once the email key is set.**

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

New in the website: `prefs.ts` (settings), `currency.ts` (local amounts), `stats.ts` (all the savings maths, tested), `charts.ts`, `screens.ts` (dashboard, insights, notices, profile), `export.ts` (CSV and PDF).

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
- [ ] Browser push (needs a service worker, so it comes with the PWA in phase 4)
- [ ] More languages (the app is English only, so there is no language menu that does nothing)

### Phase 2: keeping going
- [ ] Savings coach, calculated on the device and never sent anywhere
- [ ] Savings plans with reminders and one-tap deposits (see "Automatic deposits")
- [ ] Badges and daily streaks
- [ ] "I didn't spend it"
- [ ] Templates and challenges
- [ ] Start the next one after a vault opens

### Phase 3: together
- [ ] Friends: WhatsApp invitation links, choosing what to share
- [ ] Groups, where everyone keeps their own vault
- [ ] Shared and gift vaults (needs the new contract)
- [ ] Breakday Wrapped

### Phase 4: further
- [ ] Vault types (needs the new contract)
- [ ] Sign in with Google, Apple or email (needs a provider and a security review)
- [ ] Installable app, offline viewing, push
- [ ] Trust pages. The privacy policy and terms need a lawyer to read them
- [ ] Speed and accessibility checks

## Database changes

- [x] `002_settings_and_rates.sql`: sealed preferences, exchange rates
- [ ] Savings plans and their reminders
- [ ] "I didn't spend it" entries, tied to a confirmed deposit
- [ ] Groups, members and invitations
- [ ] Push subscriptions

## Contract changes

The live contract can't be changed, so these need a **second contract** beside it. Old vaults stay in the old one.

| Feature | Why the current contract can't do it |
|---|---|
| Strict vault | Every vault can be asked open early |
| Flexible vault | There is no way to take money out at once |
| Emergency vault | It only pays out everything at once |
| Contributions from other people | Only the owner can put money in |
| Gift vaults | A vault always belongs to whoever created it |

The accountability vault needs no change: it is today's vault with a friend. These rules must never be only in the website, because anyone could go around it.

## Automatic deposits

Stellar tokens do have an allowance: a person can approve a program to take up to a set amount until a set date. A savings plan could use that, but someone's money would then move without them pressing anything, and a bug could take the whole allowance. So phase 2 uses reminders with one-tap deposits that the person approves in their wallet, and says so clearly. An allowance would need its own design, tests and an outside review first.

## Outside services

| Service | For | Status |
|---|---|---|
| ExchangeRate-API, open access | Local amounts | Working. No key. Needs a visible link wherever rates are shown |
| Resend | Emails | Domain verified. Waiting for `MAIL_API_KEY` in Render |
| Render | Hosting | Working, on free plans |
| WhatsApp Business | WhatsApp notices | Not started. Needs a business account, and costs money per message |
| A wallet provider for Google, Apple or email | Easier sign-up | Not chosen. Check that people truly hold their own keys |

## What depends on what

- Shared vaults, gift vaults and vault types all wait for the second contract
- Push and offline viewing both wait for the service worker
- Wrapped waits for badges and "I didn't spend it"
- Emailed plan reminders wait for the email key

## Known limits

- The contract has not been audited. Everything stays on Testnet
- Stellar's public servers keep events for a limited time, so history can have gaps. The app says when it does
- Real Varial and Albedo wallets still need a person to try them
- Growth and pace count deposits only, because USDC here earns nothing

## Putting a phase online

1. Merge breakday-backend first, so the website never asks for something that isn't there
2. Merge breakday-frontend
3. Update the versions and the whole-journey test in breakday-deploy
