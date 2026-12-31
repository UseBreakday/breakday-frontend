# Breakday frontend

[Verification guide](https://github.com/UseBreakday/breakday-deploy/blob/main/VERIFICATION.md) · [Run two vaults on Stellar Testnet](https://usedaybreak.org/judge/#live)

[![CI](https://github.com/UseBreakday/breakday-frontend/actions/workflows/ci.yml/badge.svg)](https://github.com/UseBreakday/breakday-frontend/actions/workflows/ci.yml)
![Vite 8](https://img.shields.io/badge/Vite-8-646CFF)
![TypeScript 7](https://img.shields.io/badge/TypeScript-7-3178C6)
![Stellar Soroban](https://img.shields.io/badge/Stellar-Soroban-7510F7)
![network Testnet](https://img.shields.io/badge/network-Testnet-007ACC)
[![license MIT](https://img.shields.io/badge/license-MIT-70A500)](LICENSE)

## For judges

**A student can undo a panic withdrawal of tuition money.** [Try it on Stellar Testnet](https://usedaybreak.org/judge/#live) (one click, no wallet), then see [the proof for each judging criterion and how Breakday differs](https://github.com/UseBreakday/breakday-deploy#for-judges).

## What it is

Breakday helps students and renters set rules for accessing savings before they deposit. A Wait vault gives the owner time to cancel an early request. The contract enforces the earlier of the original date and 48 hours after the request.

## How it works

Screens from the demo, which uses sample money, shown in iPhone 18 frames.

![Start a vault: pick a reason, set the goal, choose your rule](docs/screens/1-start-a-vault.webp)

![Add money: your vaults, ways to add, quick add](docs/screens/2-add-money.webp)

![Stay shut: ask to open early, the two-day wait, keep it shut](docs/screens/3-stay-shut.webp)

![Open on the day: the day has come, confirm, the money is yours](docs/screens/4-open-day.webp)

![Keep track: insights, notifications, explore](docs/screens/5-track.webp)

## How to run

Use Node 22 or later. Run `npm ci && npm run dev` and open the printed URL. Choose **Try demo** for a sample session without keys. No environment variables are needed for the sample. For the full stack see the [review guide](https://github.com/UseBreakday/breakday-deploy#full-orbit-review).

[Verify one completed Testnet vault](https://usedaybreak.org/proof.html) without signing. The five receipts and the current contract read are separate checks. The short-maturity test used direct contract calls. Only the sample interface can advance time.

Explore the interactive verification center at `/judge/` and read the [technical verification guide](docs/verification.md). The guide distinguishes local simulations, recorded receipts and contract test coverage.

> **Testnet only.** It uses test money. The [contract](https://github.com/UseBreakday/breakday-contract) behind it has not been audited.

## Testnet deposits and withdrawals

Choose **Deposit** or **Withdraw** on Vaults or inside a vault. Select NGN, USD or GHS and review the test USDC amount before confirming. New vaults also accept a first deposit in these currencies, rounded to the nearest USDC cent.

Bank, dollar account and Mobile Money options simulate the payment experience. They collect no account details and send no fiat. The sample wallet runs locally. With a connected Stellar Testnet wallet, only test USDC moves between the wallet and the vault. Existing locks and emergency limits still apply.

Each transfer uses one rate through confirmation. USD uses 1:1. If the app cannot get a usable NGN or GHS estimate less than 14 days old, it labels the example rates of 1,500 NGN or 15 GHS per test USDC.

## What you can do

- Look around with sample vaults, or plan your own, with no wallet needed
- See how your savings grow, whether you're on track, and which days you save
- See amounts in naira, cedi, shilling, rand and others beside dollars
- Save your history as CSV or PDF
- Work out a plan with the savings coach, or start from a ready-made challenge
- Get reminded when a saving plan is due, and approve each deposit yourself
- Put away money you didn't spend, and earn badges
- Join with your face, fingerprint or screen lock, with no wallet app. Your device keeps the key, and only you can use it
- Receive USDC with a QR code or a link, and send it to any Stellar wallet that can hold it
- Or connect [Varial](https://varialwallet.com) (once called Freighter) or [Albedo](https://albedo.link)
- Get free test money in one step
- Start a vault by turning the ring to pick a day
- Try deposits and withdrawals shown in naira, cedi or dollars. The bank and Mobile Money steps are [simulated](#testnet-deposits-and-withdrawals)
- Add money, ask to open early, change your mind, and open it on the day

With the [backend](https://github.com/UseBreakday/breakday-backend) connected, you can also:

- Choose one friend, by email or with a link for WhatsApp. They can write to you, and see your progress only if you allow it
- Pick what happens if you need it sooner: wait two days, take a part once, take any amount, or nothing at all
- Let family and friends add money with a link, and give someone a gift that opens on their day
- Save with a group. Everyone keeps their own vault, and a group never holds money
- Put it on your phone like an app, look at your vaults without internet, and get notifications that never show amounts
- Look back on your year in a few cards, and share one with the amounts hidden
- Get a welcome email after confirming your address, an email before a vault opens, and a receipt each time you save if you ask for one
- Join the [Founding 100](#founding-100), follow your progress and send feedback
- See everything that happened to a vault
- Erase all of it

## Run it

You need Node.js 22 or newer.

```bash
npm ci
npm run dev
```

It connects to Testnet without any setup. To change where it connects, copy `.env.example` to `.env`.

Joining with a passkey works on `localhost` and on `usedaybreak.org` only, because a passkey belongs to one web address for good. Anywhere else, the app offers wallet apps. To run your own copy with passkeys, change `HOME` in `src/support.ts` before anyone joins, and never after.

## How it is put together

| File | What it does |
|---|---|
| `src/app.ts` | The screens and what happens when you press things |
| `src/screens.ts`, `src/charts.ts` | The dashboard, insights, notices and profile |
| `src/stats.ts` | Streaks, pace, projections and every other sum |
| `src/habits.ts`, `src/habit-screens.ts`, `src/schedule.ts` | Plans, the coach, badges and ideas |
| `src/prefs.ts`, `src/currency.ts`, `src/export.ts` | Settings, local amounts, and saving history |
| `src/home.ts` | The first page and its scroll film |
| `src/eclipse.js`, `src/light.ts` | The eclipse, drawn by one WebGL shader |
| `src/chain.ts` | Everything that talks to Stellar |
| `src/wallet.ts` | Connecting a wallet and asking it to sign |
| `src/passkey.ts`, `src/support.ts` | Joining with a passkey, and which devices can |
| `src/request.ts` | Says what a request does before a passkey signs it, and refuses everything that isn't ours |
| `src/pay.ts` | Receiving and sending: the screens, addresses and memos |
| `src/api.ts`, `src/signin.ts` | Friends, reminders and history, and checking a sign-in before the wallet sees it |
| `src/rules.ts`, `src/gifts.ts` | The kinds of lock, adding to someone's vault, and gifts |
| `src/together.ts`, `src/wrapped.ts` | Friends' links and groups, and the year in cards |
| `src/device.ts`, `src/offline.ts`, `sw/sw.js` | Installing, updates and notifications, and vaults without internet |
| `src/sample.ts` | The sample vaults |
| `src/transfers.ts`, `src/exchange.ts` | Simulated deposits and withdrawals, and their exact conversions |
| `src/founding.ts` | The Founding 100 page, invitations and feedback |
| `src/money.ts`, `src/dates.ts` | Exact amounts, and calendar days |

There is no framework. The Stellar code loads only when a wallet is involved, so the first page stays quick.

### Rules the code keeps

- **It never keeps a secret key.** A wallet app signs by itself. With a passkey, the key exists on the person's device for the moment it signs, after they unlock it, and is never saved or sent. Either way, the app stops if the signed request isn't the one it sent.
- **It doesn't need our server.** Saving and opening go straight to the contract, even when the backend is down.
- **It checks sign-in requests.** Anything Stellar could carry out as a payment is refused before the wallet sees it.
- **Amounts are whole numbers** of USDC's smallest unit, and are never rounded up on screen.
- **It never pays twice.** If the connection drops, it sends the same signed request again and keeps asking Stellar. Stellar carries out one signed request only once. If it still can't tell, it says it isn't sure, and never signs a new one by itself.

## Connect the backend

Charts, history and settings that follow people need the backend, through `VITE_API_URL`. Friends and reminders also need its emails, and stay marked "coming soon" until the backend says emails are on.

- **On your computer:** run the backend on port 8080, and start this with `VITE_API_URL=/api npm run dev`.
- **Online:** set `VITE_API_URL=/api`, and add this to `vercel.json` with your backend's address:

  ```json
  "rewrites": [{ "source": "/api/:path*", "destination": "https://your-backend.example/:path*" }]
  ```

Going through the app's own address matters. Some browsers block sign-in cookies from any other one. Set the backend's `WEB_URL` to this app's address.

## Tests

```bash
npm test              # amounts, dates, contract answers and lost connections
npm run test:e2e      # every screen, on a computer and a phone
npm run test:live     # a full journey on Testnet with a new throwaway wallet
```

The first time, run `npx playwright install chromium`.

## Put it online

It's a static site. `npm run build` writes it to `dist/`. `vercel.json` holds the security headers. If you change a network address, add the new one to `connect-src` there too.

When a new version is published, the home page takes it the next time the tab is out of sight. Other pages show a Refresh button, so nothing changes while someone is using them.

## The other parts

- [breakday-contract](https://github.com/UseBreakday/breakday-contract): the lock
- [breakday-backend](https://github.com/UseBreakday/breakday-backend): messages to friends, and history
- [breakday-deploy](https://github.com/UseBreakday/breakday-deploy): setup and end-to-end tests

## What's next

See [DEVELOPMENT_ROADMAP.md](DEVELOPMENT_ROADMAP.md).

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md). Report security problems privately, as [SECURITY.md](SECURITY.md) explains.

## Design

Breakday's UI was designed by [DesignByDami](https://github.com/DesignByDami).

[See the design in Figma](https://www.figma.com/design/kCWcnGQDFBRFCuMklNwRiZ/Breakday?node-id=0-1).

## Research and testing

Research and testing by [zbpchocolate-ship-it](https://github.com/zbpchocolate-ship-it).

## Licence

[MIT](LICENSE). Stellar is a trademark of the Stellar Development Foundation. Breakday isn't connected to them.

## Founding 100

Deploy the matching backend and set VITE_API_URL (normally /api). Open /#founding or use the homepage invitation. The page refreshes campaign totals every 30 seconds while visible. Without the service, campaign sign-up is disabled. Only wallets that explicitly join and fund a new test vault enter the counter. The suggested seven-day plan is editable. Any duration qualifies.

Share /#founding publicly. Individual invitation URLs use an opaque code in the fragment, retained in the tab until enrollment. The progress card contains no link, wallet, amount, or vault name. The public dashboard contains aggregate activity only. Account deletion removes participation and feedback.
