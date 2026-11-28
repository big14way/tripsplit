# TripSplit

An agent that books a group trip and settles who owes what. It is being built for the Celo "Agents Open for Business" hackathon.

- The hotel is paid by card through [Agent Vault](https://agentvault.io), so the agent never sees the card number.
- The room is paid at the hotel, so nobody pays a whole share up front. Each traveller puts down a small deposit to the organiser, whose card guarantees the room. The agent moves it in stablecoins on Celo from the traveller's own [Altana](https://altana.network) wallet, under a key the traveller gives it and can take back, and sends it back if the booking is cancelled.

**Live site:** https://tripsplithq.vercel.app (wallet side set to Celo mainnet; the booking step there is a dry run and needs the organiser's code).

**Status: work in progress.** Both halves run from the same web page. On 28 November 2026 one real booking was made through it, and the wallet half ran once on Celo mainnet (below).

## What ran on Celo mainnet (28 November 2026)

One trip, on the live site: the organiser's wallet and one traveller's wallet, each made with a passkey (the organiser's on a laptop, the traveller's on a phone). Attribution tag: `celo_4547734d6ff4`.

| Step | Transaction | What the chain shows |
|---|---|---|
| The organiser's wallet gives the agent a key (USD₮ transfers only, 2.50 a day, expires 5 December) and registers the agent in the ERC-8004 registry | [`0xed37e0c2…b7f8`](https://celoscan.io/tx/0xed37e0c22c893b5f6a52ace61af44837ee2d7f7d1b97aa9ffb6cc18f6eb3b7f8) | Agent **#10172** minted to the organiser's wallet [`0x598E5A19…8D87`](https://celoscan.io/address/0x598E5A193926Ed6d18Dc0173b1f78Bd223348D87) |
| The agent collects the traveller's 0.50 USD₮ deposit, from the traveller's wallet under the traveller's key | [`0x0544c12d…f884`](https://celoscan.io/tx/0x0544c12d67f8389e19d3f037e858ee40d8475f5c7c298f9670a576575431f884) | `verifyTx`: codes `altana`, `celo_4547734d6ff4`; sender is the traveller's wallet |
| The agent sends the deposit back, from the organiser's wallet under the organiser's key | [`0xfd68f249…1f62`](https://celoscan.io/tx/0xfd68f2490936a1e26e237e779698d37996e1fa10b1c372b3d73409feaced1f62) | `verifyTx`: codes `altana`, `celo_4547734d6ff4`; sender is the organiser's wallet |
| The agent buys one flight search from [buy](https://usebuy.ai) over x402 for US$0.023, from the organiser's wallet under the same key | [`0x12c9b94f…cca0`](https://celoscan.io/tx/0x12c9b94f383f9d389428fb4d7addf44d94eb0401497e400708754ddc0e7acca0) | Sent by Celo's x402 facilitator (`0x0d74…fb48`); 0.023 USD₮ from the wallet to buy. No attribution tag: facilitator settlements carry none |
| The traveller takes the key back | [`0x3ef9619f…0dce`](https://celoscan.io/tx/0x3ef9619f6457799182aa4c42d2e9468e14cf0309cfe64e5788ec7d5eb2240dce) | The wallet no longer holds the key. Two seconds later the agent tried to move one cent with it and the relay refused ("Key hash … is unknown"); the trip page keeps that answer |

Read this with three cautions. The traveller's wallet was funded by the organiser, so it is not an independent user. The relay fees were paid by the wallets themselves in USD₮ (about half a cent a transfer). And at the time of writing, the hackathon playground's own tag check does not yet recognise transactions that Altana's relay submits, although Celo's `@celo/attribution-tags` 0.7.0 reads both transfers as tagged and sent by these wallets; this has been reported to the organisers.

## What has been tested so far

| Part | Where | Result |
|---|---|---|
| Altana wallet, limited agent key, x402 payment through Celo's facilitator, over-limit refusal, revoke | Celo Sepolia (testnet) | Passed, see `spike/results.json` |
| Three-wallet trip: each person grants a capped key, the agent collects shares, one person revokes | Celo Sepolia (testnet) | Passed, see `spike/sim-results.json` |
| Checkout through Agent Vault on its demo page | Test-card key | Passed |
| Booking.com dry run: find a free-cancellation, pay-at-property room, fill guest details and the card form, stop before "Complete booking" | Test-card key, nothing booked | Passed |
| Live room search from the web page (`src/search.mjs`): Lagos and Accra, real dates, terms read from the page | Read-only, nothing filled | Passed |
| Search then approve from the web page (`src/book.mjs`): terms re-checked, details and card form filled, stopped before "Complete booking" | Test-card key, nothing booked | Passed |
| **A real booking from the web page**, 28 November 2026: the organiser pressed Approve; the agent re-checked the terms, Agent Vault checked the US$60 total against the card's US$75 limit and typed the organiser's real Mastercard, and the agent clicked "Complete booking" once. Nobleone Hotel Ltd, Lagos, 12 to 14 December, 3 adults, US$60, paid at the hotel, free to cancel until 10 December | Real card through Agent Vault (`tripsplit-live` key) | Booked. Booking.com emailed the confirmation one minute later. No security code or bank check was asked for. The booking will be cancelled inside the free window |
| **Spending limit, for real**, 28 November 2026: the same page was asked for seven nights at the same hotel, US$199.50, and Approve was pressed in real mode. The agent re-checked the terms and filled the guest details; when it asked for the card, Agent Vault refused | Real-card key; the agent card's limit is US$75 per booking | Blocked. Agent Vault logged "Purchase over per-transaction limit refused", did not type the card, and paused the agent card until the organiser resumes it. Nothing was booked |
| The deployed site (Vercel, with Agent Vault's residential route because Booking.com meets a datacenter address with a bot check): live search for Lagos, 12 to 14 December, 3 people | Read-only | Passed: Nobleone Hotel Ltd, US$60, in 83 seconds. Over the SDK's default route from the host it found nothing |
| Stopped after a revoke (`scripts/revoke-test.mjs`): the wallet takes its key back; the server reads the wallet, then has the agent try to move one cent with the old key; the refusal is kept on the trip record and shown on the page, and anyone on the trip can make it try again | Celo Sepolia (testnet) | Passed, in two runs on one trip: the first run took the key back and showed the server could read the wallet a moment too early, which is now fixed by reading again for a few seconds; the second run passed every check after the revoke. The relay answered "Key hash … is unknown" |
| Wallet side through the page's own API (`scripts/wallets-test.mjs`, 20 checks): a traveller's passkey wallet gives the agent a key using only the agent's public key, the agent collects the deposit, the organiser's wallet refunds it, the traveller takes the key back. Both transfers read back with the hackathon tag, credited to the paying wallet | Celo Sepolia (testnet) | Passed |
| The split page in a real browser (`scripts/ui-wallet-test.mjs`): two separate browsers with simulated passkey devices join, fund, give keys, collect, refund, revoke, and register the agent's ERC-8004 identity | Celo Sepolia (testnet) | Passed in full once (13 of 13). After later edits to the cost estimate and wording it was not re-run to the end, because the test account ran out of test USDC |
| Leftovers on the split page (`scripts/withdraw-test.mjs`, 12 checks): a wallet made with a simulated passkey sends what is left to a brand-new address, first with test CELO only (fee in CELO), then with test USDC as well (fee in USDC). The chain is read to confirm the address received exactly what the page said; a bad address, the wallet's own address and an empty wallet are refused | Celo Sepolia (testnet) | Passed |
| Paying for data over x402 (`scripts/x402-test.mjs`): the organiser's wallet gives the agent its usual key; the agent is refused until the wallet allows that key to pay for data; then it buys one flight search from buy's sandbox for US$0.023, and Celo's facilitator settles it from the smart wallet | Celo Sepolia (testnet), buy's sandbox | Passed across three runs of the same trip, because the test wallet could not afford a second key: the refusals and the price check, then the approval, then the payment (settlement `0xde2fd258…230e`, sent by Celo's facilitator `0x0d74…fb48` using the token's signature-bytes transfer). The Flights row was also pressed in a browser for the price and the payment. Not run on mainnet |

The real-booking path has run once. Its branches for a security code and for a bank check follow Agent Vault's rules but were not exercised, because this hotel's form asked for neither.

## The web page

A Next.js app at the repo root: a landing page, a trip page for the organiser (`/trip`), and a split page for the group (`/t/<id>`).

1. You type where, when and how many. Claude Haiku turns that into a city, dates and a head count.
2. The agent searches Booking.com live through Agent Vault's browser (one to three minutes, read-only). It only accepts a hotel rate that states free cancellation and no prepayment, and it passes over rooms that take no card.
3. You approve. The agent goes back to that hotel, checks the terms and the price again, fills your details from Agent Vault tokens and has Agent Vault type the card.
4. You open the split and send the link to the others. Each person joins from their own browser with a passkey, which makes an Altana wallet only their device can sign for. There is no seed phrase and no extension.
5. Each traveller funds their wallet and gives the agent a key. The key can only call `transfer` on one stablecoin, up to a daily cap (the deposit plus room for the relay fee), and it expires. The browser needs only the agent's public key; the agent's secret stays on the server. The server then reads the wallet on-chain instead of trusting the browser.
6. You collect. The agent moves each deposit to your wallet. If the booking is cancelled, it sends each one back from your wallet under your own key. Anyone can take their key back at any time. Every transfer is read back with `@celo/attribution-tags` and shown with its tag.
7. Whatever is left in a wallet stays its owner's. The "Leftovers" row sends the stablecoin and the CELO to any address they type, signed with their passkey. The page shows the amounts first and sends on a second press.
8. The organiser can have the agent check flights to the trip's city. It buys one search from [buy](https://usebuy.ai), Celo's service marketplace, and pays for that request over x402 from the organiser's wallet, under the same key, through Celo's x402 facilitator. The page shows the seller's price first (US$0.023 today) and pays on a second press. Before the first payment the wallet's owner allows the key to pay for data, with one passkey confirmation.

With an Agent Vault key set to "Fill a test card instead of my card", step 3 is a dry run: it stops before "Complete booking" and nothing can be charged. A real booking needs a second key that can use the real card (`SELF_AGENT_PAY_LIVE_API_KEY`) **and** `TRIPSPLIT_LIVE_BOOKING=yes`. On a deployed site the booking step also asks for `TRIPSPLIT_ORGANISER_CODE`, so visitors cannot use the organiser's card. `TRIPSPLIT_STOP_ABOVE` is an optional second lock of the agent's own: above that many dollars it never clicks "Complete booking", even if Agent Vault typed the card.

The wallet side runs on the Celo Sepolia test network unless `NEXT_PUBLIC_TRIPSPLIT_CHAIN=celo`. Trip records and the agent's keys are kept on the server: in Postgres when `DATABASE_URL` is set (encrypted with `TRIPSPLIT_STORE_SECRET`), otherwise in `.data/trips.json` for local runs.

```bash
npm install
cp .env.example .env     # add ANTHROPIC_API_KEY and the Agent Vault key
npm run dev              # http://localhost:3000
```

The layout follows the free Framer template "Tour Operator" by SoloFoundry, rebuilt from scratch with our own words and assets. Photos are from Unsplash and credited in [`public/photos/CREDITS.md`](public/photos/CREDITS.md).

## Run the tests yourself

Requires Node 20 or newer.

```bash
# Altana + x402 on Celo Sepolia
cd spike && npm install
cp .env.example .env     # fill in test keys; keys.mjs generates them
node seller.mjs &        # local x402 seller
node sim.mjs             # three-wallet trip simulation

# Agent Vault
cd .. && npm install
cp .env.example .env     # add an Agent Vault API key set to "Fill a test card instead of my card"
node scripts/vault-catalog.mjs
node scripts/vault-demo-checkout.mjs
node scripts/e2e-dry.mjs          # search, then dry-run the booking step; stops before the final button

# The wallet side, against the running page (needs spike/.env with a funded test account)
npm run dev -- -p 3210
node scripts/wallets-test.mjs     # two wallets through the page's API
node scripts/ui-wallet-test.mjs   # the split page in a browser, with simulated passkeys (needs Brave)
node scripts/withdraw-test.mjs    # sending a wallet's leftovers out from the page (STABLE=1 adds the stablecoin check)
node scripts/x402-test.mjs        # the agent buys a flight search over x402 from buy's sandbox (RESUME=<trip id> reuses a trip)
```

With a test-card key the booking step can only dry-run. It stops if the hotel, the room, the price or the terms differ from what was approved.

## Honest notes

- A key limits which function the agent may call, on which token, how much a day and until when. It cannot fix who receives the transfer, so a traveller is trusting the agent to send the deposit to the organiser and nowhere else. The cap is what bounds that trust.
- The relay's fee comes out of the same wallet and counts against the same cap, which is why the cap is the deposit plus a margin.
- On Celo mainnet a wallet's first key costs about 18.8 CELO for the public key registry (read from the relay's quote on 28 November 2026), and only CELO is accepted for it. Later keys on the same wallet cost half that.
- Sending leftovers out is not free and never empties a wallet. The relay sets aside its maximum fee and charged about half of it in our tests, so a remainder stays behind, and a balance smaller than the fee cannot be sent at all. A wallet that never gave a key also pays the key registry for its first action (about 9.4 CELO on mainnet), so pulling money back out of an unused wallet costs that too. Not yet run on mainnet.
- A passkey wallet belongs to the site it was made on. A wallet made on `localhost` cannot be used on the deployed site.
- After Agent Vault types a card, the agent can no longer read the page. A real booking's confirmation number reaches the organiser by email from Booking.com, not through the agent.
- In the testnet simulation the organiser funded the other two wallets. On mainnet that means those wallets are not independent users, and this README will say so wherever it applies.
- x402 settlements made through Celo's facilitator carry no attribution tag today; only the agent's direct transfers do.
- A wallet enforces a key's daily cap on transfers the key sends. An x402 payment is a signature that the seller's side settles, so the wallet never sees its amount. The agent's server applies the same cap before it signs, and refuses a price above the one the organiser saw. That check is ours, not the chain's, and the README says so here.
- A wallet accepts a limited key's payment signature only from a contract its owner approved for that key. The "Let the key pay for data" step approves the stablecoin's own contract for that one key; it ends when the key does.
