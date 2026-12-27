# Security

Breakday runs on Testnet only and has not been audited.

Please don't open a public issue for a security problem. Use **Report a vulnerability** on the repo's [Security tab](https://github.com/UseBreakday/breakday-frontend/security), and include the steps to repeat it.

Most serious to us are ways to make someone sign something they didn't mean to, to run code in someone else's page, or to show a wrong amount or date.

Never send a secret key or seed phrase to anyone, including us.

## The packages we depend on

- CI puts [Safe Chain](https://github.com/AikidoSec/safe-chain) in front of npm. It refuses known malware, and releases that are less than two days old.
- A daily check installs everything again, tests that the blocker still blocks, and checks npm's signatures.
- Packages can't run their own code while they install (`ignore-scripts` in `.npmrc`).
- Dependabot proposes updates once a release is a week old, and a person merges them.
- Actions are pinned to exact commits.

None of this catches malware that nobody has found yet, so please add a package only when it's really needed.

## Joining with a passkey

There is no wallet app here, so this is the part to read most carefully.

1. The device makes a passkey for `usedaybreak.org` that needs a face, a fingerprint or the screen lock every time.
2. When it is unlocked, the device's passkey keeper returns 32 secret bytes that only that passkey can produce (WebAuthn's `prf` extension).
3. HKDF turns them into a Stellar key, for this one network. The page signs one request with it and lets it go.

**What this protects against.** We have nothing to lose or hand over: the key is never saved, sent or logged. A copied phone backup of this site's storage holds only a public address. A look-alike website can't use the passkey, because it belongs to our address.

**What it doesn't.** For a moment the key is in the page's memory. JavaScript can't promise to wipe every copy, so code running inside our page at that moment could take it. That is why the page loads no outside code, a strict Content-Security-Policy blocks it, packages are pinned and checked for malware, and `src/request.ts` reads each request itself and refuses anything that isn't on its short list. Moving to a Stellar contract account, where the secret never leaves the device, would remove this risk and is what an outside review should compare it with before real money.

**Losing it.** Apple's and Google's passkeys come along to the next device. Some computers keep theirs to themselves, and people are told so. Nobody can reset a key, so people are asked to keep a copy, which opens in any Stellar wallet.

**Our address matters.** Passkeys only work on `usedaybreak.org`. If we ever lost that domain, people would need their copy. Keep it on auto-renew and locked, and never change the fixed words in `src/passkey.ts`.

Older iPhones (before iOS 18.4) are turned away, because they could make a different key on another device.

## What stays on the device

- The app itself, so it opens without internet. Answers from our service are never kept there.
- With a passkey: your public address, which passkey it is, and whether you said you keep a copy. Never the key.
- The last look at your vaults. It is public on Stellar, and disconnecting the wallet deletes it.
- Notifications are encrypted for one device, never show amounts, and can only open pages inside Breakday.
