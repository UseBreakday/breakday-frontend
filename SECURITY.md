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

## What stays on the device

- The app itself, so it opens without internet. Answers from our service are never kept there.
- The last look at your vaults. It is public on Stellar, and disconnecting the wallet deletes it.
- Notifications are encrypted for one device, never show amounts, and can only open pages inside Breakday.
