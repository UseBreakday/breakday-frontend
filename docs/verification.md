# Verification guide

Breakday is a Testnet-only product. Nothing in this guide authorizes use of real funds. The interactive verification center at `/judge/` is a local educational model, not a signed transaction, contract test or security audit.

## Review in five minutes

1. Open `/judge/`. No account, passkey or wallet is needed.
2. Create a Two-day wait vault with 5 test USDC and add 2.
3. Try withdrawing now or as a non-owner; neither changes the practice balance.
4. Request early access; the new opening is the earlier of the original date and 48 hours after the request. Cancel, advance 48 hours, and attempt withdrawal again. It remains locked until the original date.
5. Advance to the original date and withdraw. A second payout is blocked. Reset to explore Strict, Emergency or Flexible separately.
6. Open `/proof.html`, check the five recorded receipt links, and select **Verify on Stellar**.

Local time controls do not modify Testnet time. The practice model uses integer units (10,000,000 units per USDC) and a seven-day example goal. Flexible full withdrawal closes the example; the actual contract also supports partial withdrawals. Emergency permits a one-time share, and no further share after use.

## Architecture and trust boundaries

```mermaid
flowchart LR
    U[User] --> F[Breakday web client]
    F --> W[User-controlled wallet / passkey]
    W --> R[Stellar Testnet RPC]
    R --> C[Soroban vault contracts]
    C --> T[Configured test USDC contract]
    F --> B[Optional backend]
    B --> D[(App data and history)]
    F --> P[Read-only receipt verifier]
    P --> R
    P --> H[Horizon Testnet]
```

- **Contract:** owner authorization, lock timing, allowed partial withdrawal, accounting, payouts. The token and early wait are configured at deployment. The current contract is not upgradeable from this frontend. The backend cannot override a contract lock.
- **Wallet:** authorizes transactions. The frontend validates signed transaction contents against its prepared request. No wallet key is needed or collected by the verification center.
- **Backend:** optional social features, settings, activity, reminders and history. A service outage does not change vault ownership or contract rules.
- **Proof:** reads a dedicated public recorded vault and receipt IDs. Successful lookups match the expected hash, ledger and owner; RPC fallback additionally recomputes the hash from the Testnet envelope. This does not independently establish the semantics of every operation or constitute an audit. Expired or unavailable records are never counted as verified.

## Evidence and regression checks

The [contract source and tests](https://github.com/UseBreakday/breakday-contract/tree/a2c654fca54dd2a9775708ba3e08dbb41a5fc71a/contracts/vaults/src) were inspected at the pinned revision. These are existing test cases, not a new independent audit or a rerun of the Rust suite.

| Scenario | Existing contract evidence | Frontend evidence |
| --- | --- | --- |
| Premature payout / date boundary | `asking_early_waits_two_days`, `a_vault_with_a_wait_gives_no_part_of_its_money`, `cancelling_at_the_last_second_restores_maturity_and_pays_once` | Practice cancellation, date and duplicate payout regression tests |
| Unauthorized operation | `every_change_needs_the_right_signature` | Practice non-owner rejection (simulation only) |
| Emergency and strict policies | `an_emergency_gives_its_share_once`, `an_emergency_share_is_exact_and_never_rounds_up`, `a_strict_vault_has_no_way_out` | Exact integer share and strict denial cases |
| Fixed asset / configuration | `settings_are_fixed_at_deployment`; contract `token_client` resolves only its configured token | Mainnet passphrase rejection; a wallet-substituted asset is rejected before broadcast |
| Failed payments / accounting | `a_payment_that_fails_leaves_nothing_behind`, `money_always_adds_up` | Existing sending, funding and wallet-RPC regressions |
| Network outage | Not a contract property | Existing wallet-RPC and sending tests; receipt fallback, missing receipt and mismatch tests |

The original recorded Testnet run used direct contract calls with short maturity, not the public app date picker or a full 48-hour wait. The premature opening was an unsigned simulation, not a broadcast failed transaction. Testnet may reset or expire historical data. The recorded run and current receipt verification are separate from the simulated walkthrough.

## Reproduce verification

```sh
npm ci
npm run typecheck
npm test
npm run build
npx playwright install --with-deps --no-shell chromium
npm run test:e2e
```

The unit and browser suites mock network responses; the separate `npm run test:live` creates and funds a disposable Testnet wallet and submits transactions, so run it only if intentionally testing the public network. See the [frontend CI](https://github.com/UseBreakday/breakday-frontend/actions/workflows/ci.yml) and [contract CI](https://github.com/UseBreakday/breakday-contract/actions/workflows/ci.yml) for statuses.

## Limits before Mainnet

No independent security audit or regulatory clearance is claimed. Mainnet, real-money transfers and real bank/Mobile Money payments are out of scope. The proof page is a reproducible read-only check of specific evidence, not proof of all security properties or live user demand.
