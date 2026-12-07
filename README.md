# TripSplit

TripSplit is an agent for whoever organises a group trip: it books the hotel on Booking.com with the organiser's card through [Agent Vault](https://agentvault.io) without ever seeing the card, and it collects each traveller's deposit in USD₮ on Celo from that traveller's own [Altana](https://altana.network) wallet, under a capped key they can take back.

- **Live site:** https://tripsplithq.vercel.app
- **A real trip on Celo mainnet you can open:** https://tripsplithq.vercel.app/t/7F_Lk3H9 (every row links to its transaction)
- **Strongest evidence:** on 28 November 2026 the agent made a real hotel booking through Agent Vault, was refused by Agent Vault on a second booking over the card's limit, and moved a deposit there and back on Celo mainnet with the hackathon tag. Check the chain side yourself with `npm run verify` (below).
- **Demo video (3 min 22 s):** https://youtu.be/KjGrwBpUXDM
- **X post with a 1 min 33 s demo clip:** https://x.com/Big14teru/status/2127494233024004589

Built for the Celo "Agents Open for Business" hackathon (Agent Vault track and Altana track) by Godswill Idolor, working alone. First commit 28 November 2026; all code was written during the hackathon window, which opened on 20 November.

## The problem

When friends travel together, one person books the hotel on their own card and then chases everyone else for their share. Handing that job to an agent today means giving it the card number and letting it hold the group's money.

## What the organiser saves

Without TripSplit the organiser puts the whole stay on their card, messages each person for a bank transfer, and waits. With it, measured on the runs recorded below:

- **Booking:** after one approval from the organiser, the agent's session ran from start to "Checkout confirmed" in about a minute and a half (03:44:53 to 03:46:29 in Agent Vault's own record).
- **Collecting a share:** one transfer on Celo from the traveller's own wallet, settled in seconds, for a relay fee of about half a cent. No bank details are exchanged and nobody holds the money in between.
- **Exposure:** the room is paid at the hotel, so each traveller puts down a small refundable deposit (US$0.50 in the recorded run) instead of sending their whole share up front.

These are figures from one trip, not an average.

## What is different

A travel agent that books for you normally holds your card number, and one that settles a group normally holds the group's money. TripSplit holds neither.

- The card is typed into the hotel's form by Agent Vault. The agent holds a token (`av_card_1_number_…`) and stops if it is ever handed anything else. Agent Vault's spending limit can refuse it: a week-long stay over the US$75 limit was refused for real and the card was paused.
- What gets booked is what the agent found. The server signs the room and total at the end of a search, and the booking step accepts only that signed record, with the organiser's code (`lib/offer.ts`, `app/api/book/route.ts`).
- The money stays in each traveller's own wallet until it moves. The agent's key on a wallet can only call `transfer` on one stablecoin, up to a daily cap, until it expires. When a traveller takes the key back, the agent tries it once more and the refusal is shown on the page.
- The room is paid at the hotel, so the agent collects a small deposit and not the whole share, and sends it back if the booking is cancelled.

## Try it

No keys, wallet or account are needed for any of these.

1. Open https://tripsplithq.vercel.app/t/7F_Lk3H9. **You should see** a trip to Lagos with two wallets, "Paid · tagged" and "Sent back · tagged" links to Celoscan on the traveller's row, a "Key taken back" link, and the line saying the agent tried the old key and was refused.
2. Check the chain claims from your own machine (Node 20 or newer):

   ```bash
   git clone https://github.com/big14way/tripsplit && cd tripsplit
   npm install
   npm run verify
   ```

   **You should see** 14 lines starting `PASS`, one `INFO` line, and then `Every check passed.` The script reads public Celo nodes, trying several in turn because some no longer return receipts for older blocks (`CELO_RPC=<url> npm run verify` puts a node of your choice first). It checks that the five transactions succeeded, the ERC-8004 registry minted agent #10172 to the organiser's wallet, Celo's `@celo/attribution-tags` reads the tag `celo_4547734d6ff4` on both transfers and credits the paying wallet, the x402 payment was sent by Celo's facilitator to buy, and the traveller's wallet no longer holds the agent's key.
3. Open https://tripsplithq.vercel.app/trip. **You should see** the agent read the request, then search Booking.com live through Agent Vault's browser (one to four minutes) and show a room with free cancellation and nothing to pay today. The search only reads. Some of the connections Agent Vault gives a hosted server cannot reach Booking.com's reservation page; the agent then reads the terms from the hotel's own page, or starts again on a fresh connection (twice at most). If it still ends without a room, run it again. Booking from the live site is a dry run and asks for the organiser's code, so a visitor cannot use the organiser's card.

4. Optional, with your own Agent Vault key (the free plan is enough): copy `.env.example` to `.env`, set the `SELF_AGENT_PAY_*` values, mark the key "Fill a test card instead of my card" in Agent Vault, and run `npm run demo:dry`. **You should see** the search steps, then the booking steps up to the card form, each fill naming the token the agent passed, and a final line with `"status":"dry-run"`. Nothing is booked. A recorded run, and Agent Vault's own records of the real booking and of the refusal, are typed out in [`docs/proof/README.md`](docs/proof/README.md).

Running the whole app yourself needs your own Agent Vault key and Anthropic key; see "The web page" and "Run the tests yourself".

## How this meets the brief

| Requirement, in the organisers' words | Where it is met |
|---|---|
| Celo mainnet only | "What ran on Celo mainnet": five transactions, checked by `npm run verify` |
| Every entry registers its agent on ERC-8004 | Agent #10172, minted to the organiser's wallet in [`0xed37e0c2…b7f8`](https://celoscan.io/tx/0xed37e0c22c893b5f6a52ace61af44837ee2d7f7d1b97aa9ffb6cc18f6eb3b7f8) |
| Public GitHub repo | This repository |
| An attribution tag in every transaction you want counted | `celo_4547734d6ff4` on the collect and the refund, read back with Celo's library (`lib/agent.ts`, `scripts/verify-mainnet.mjs`). The x402 settlement and the key grants carry no tag; see "Honest notes" |
| Code is written during the hackathon, from 20 Nov | First commit 28 November 2026 |
| Agent Vault: the agent checks out on at least one regular website through Agent Vault | **Booking.com**: a real booking on 28 November 2026 (`src/book.mjs`); row "A real booking from the web page" below |
| Agent Vault: at least one x402 payment through Celo's native facilitator | [`0x12c9b94f…cca0`](https://celoscan.io/tx/0x12c9b94f383f9d389428fb4d7addf44d94eb0401497e400708754ddc0e7acca0): US$0.023 to buy for a flight search, sent by Celo's facilitator (`lib/agent.ts`, `buyFlights`). The payment has its own rules: the organiser sees the seller's price and agrees to it first, the wallet must have allowed this key to pay for data, and the amount is checked against the key's daily cap (2.50 USD₮) before the agent signs |
| Agent Vault: a spending limit in Agent Vault, and the demo shows what happens when the agent hits it | Limit of US$75 a booking; a US$199.50 stay was refused and the card paused; row "Spending limit, for real" below. Shown in the [demo video](https://youtu.be/KjGrwBpUXDM) from 0:43 |
| Agent Vault: the agent never sees the card number or password | The agent fills Agent Vault tokens (`av_card_…`); Agent Vault substitutes the real values in its own browser (`src/book.mjs`). Shown in the [demo video](https://youtu.be/KjGrwBpUXDM) |
| Agent Vault: public X post with a demo clip and the repo link, tagging @selfxyz and @Celo | Posted 30 November 2026: https://x.com/Big14teru/status/2127494233024004589. It carries the 1 min 33 s clip and ends with "Try it: https://tripsplithq.vercel.app", "Code: https://github.com/big14way/tripsplit" and "@selfxyz @Celo" (open "Show more") |
| Altana: agent acts from an Altana wallet on Celo mainnet | Collect and refund, each sent from a wallet under the agent's session key |
| Altana: a session key with a spend cap, contract allowlist, or expiry | `transfer` on USD₮ only, a daily cap (2.50 on the organiser's wallet, 1.25 on the traveller's), expiry 5 December 2026 (`lib/agent.ts`, `lib/wallet-client.ts`) |
| Altana: the demo shows a revoke transaction and the agent being stopped | [`0x3ef9619f…0dce`](https://celoscan.io/tx/0x3ef9619f6457799182aa4c42d2e9468e14cf0309cfe64e5788ec7d5eb2240dce); the agent's next attempt with that key was refused, and the trip page shows the latest refusal and can repeat it |
| A named user and a real job done | The organiser is the builder, Godswill Idolor, booking a real stay for three in Lagos, 12 to 14 December. The second wallet is the traveller's (Sandy on the trip page). The organiser sent that wallet its CELO and USD₮, and the hackathon counts a wallet as independent only if the builder did not fund it, so it does **not** count as an independent user |

## What each sponsor's technology does here

- **Agent Vault** runs the browser that searches and books, holds the card and the guest details, types them into Booking.com, and enforces the spending limit. Without it the agent would need the card number.
- **Altana** gives each person a passkey wallet and enforces the agent's key on-chain: which function, which token, how much a day, until when. Without it the agent would need custody of the money or a blanket approval.
- **Celo** is where the deposits settle in USD₮, where the agent's ERC-8004 identity lives, and whose x402 facilitator settles the agent's payment to **buy** for the flight search.

## Evidence for the card side

The chain cannot show a hotel booking, so these are the records from the two services involved, captured from the organiser's own browser on 28 November 2026. The booking number and PIN are covered.

| What | Record |
|---|---|
| Booking.com's confirmation email for the real booking | [`docs/proof/booking-email-redacted.jpg`](docs/proof/booking-email-redacted.jpg) |
| Agent Vault's record of that session: details filled, card number filled, checkout confirmed | [`docs/proof/agent-vault-booking-session.jpg`](docs/proof/agent-vault-booking-session.jpg) |
| Agent Vault's record of the week-long attempt, ending "Denied: Spending limit reached" | [`docs/proof/agent-vault-limit-session.jpg`](docs/proof/agent-vault-limit-session.jpg) |
| Both session records typed out line by line, with a dry run anyone can repeat | [`docs/proof/README.md`](docs/proof/README.md) |
| Agent Vault's activity: declined, "over per-transaction limit ($75.00)", card auto-paused | [`docs/proof/agent-vault-limit-events.jpg`](docs/proof/agent-vault-limit-events.jpg) |

These are screenshots, so they show what the services recorded, not something a reader can re-run.

## Not done

- No independent user by the hackathon's definition yet: the builder funded the traveller's wallet.
- On the live site the booking step is a dry run; the one real booking was made from the builder's machine.

## What ran on Celo mainnet (28 November 2026)

One trip, on the live site: the organiser's wallet and one traveller's wallet, each made with a passkey (the organiser's on a laptop, the traveller's on a phone). Attribution tag: `celo_4547734d6ff4`.

| Step | Transaction | What the chain shows |
|---|---|---|
| The organiser's wallet gives the agent a key (USD₮ transfers only, 2.50 a day, expires 5 December) and registers the agent in the ERC-8004 registry | [`0xed37e0c2…b7f8`](https://celoscan.io/tx/0xed37e0c22c893b5f6a52ace61af44837ee2d7f7d1b97aa9ffb6cc18f6eb3b7f8) | Agent **#10172** minted to the organiser's wallet [`0x598E5A19…8D87`](https://celoscan.io/address/0x598E5A193926Ed6d18Dc0173b1f78Bd223348D87) |
| The agent collects the traveller's 0.50 USD₮ deposit, from the traveller's wallet under the traveller's key | [`0x0544c12d…f884`](https://celoscan.io/tx/0x0544c12d67f8389e19d3f037e858ee40d8475f5c7c298f9670a576575431f884) | `verifyTx`: codes `altana`, `celo_4547734d6ff4`; sender is the traveller's wallet |
| The agent sends the deposit back, from the organiser's wallet under the organiser's key | [`0xfd68f249…1f62`](https://celoscan.io/tx/0xfd68f2490936a1e26e237e779698d37996e1fa10b1c372b3d73409feaced1f62) | `verifyTx`: codes `altana`, `celo_4547734d6ff4`; sender is the organiser's wallet |
| The agent buys one flight search from [buy](https://gateway.usebuy.ai) over x402 for US$0.023, from the organiser's wallet under the same key | [`0x12c9b94f…cca0`](https://celoscan.io/tx/0x12c9b94f383f9d389428fb4d7addf44d94eb0401497e400708754ddc0e7acca0) | Sent by Celo's x402 facilitator (`0x0d74…fb48`); 0.023 USD₮ from the wallet to buy. No attribution tag: facilitator settlements carry none |
| The traveller takes the key back | [`0x3ef9619f…0dce`](https://celoscan.io/tx/0x3ef9619f6457799182aa4c42d2e9468e14cf0309cfe64e5788ec7d5eb2240dce) | The wallet no longer holds the key. Straight after it, the server had the agent try to move one cent with the old key, and the relay refused ("Key hash … is unknown"). Anyone on the trip can make it try again, so the trip page shows the time of the latest attempt, not the first |

Read this with two cautions. The traveller's wallet was funded by the organiser, so it is not an independent user. And the relay fees were paid by the wallets themselves in USD₮ (about half a cent a transfer). The hackathon playground's own tag check accepts the refund transfer as a tagged transaction from the agent wallet ("Tag seen on-chain", checked 30 November 2026), and Celo's `@celo/attribution-tags` 0.7.0 reads both transfers as tagged and sent by these wallets.

## What has been tested so far

| Part | Where | Result |
|---|---|---|
| Altana wallet, limited agent key, x402 payment through Celo's facilitator, over-limit refusal, revoke | Celo Sepolia (testnet) | Passed, see `spike/results.json` |
| Three-wallet trip: each person grants a capped key, the agent collects shares, one person revokes | Celo Sepolia (testnet) | Passed, see `spike/sim-results.json` |
| Checkout through Agent Vault on its demo page | Test-card key | Passed |
| Booking.com dry run: find a free-cancellation, pay-at-property room, fill guest details and the card form, stop before "Complete booking" | Test-card key, nothing booked | Passed |
| Live room search from the web page (`src/search.mjs`): Lagos and Accra, real dates, terms read from the page | Read-only, nothing filled | Passed |
| Search then approve from the web page (`src/book.mjs`): terms re-checked, details and card form filled, stopped before "Complete booking" | Test-card key, nothing booked | Passed |
| **A real booking from the web page**, 28 November 2026: the organiser pressed Approve; the agent re-checked the terms, Agent Vault checked the US$60 total against the card's US$75 limit and typed the organiser's real Mastercard, and the agent clicked "Complete booking" once. Nobleone Hotel Ltd, Lagos, 12 to 14 December, 3 adults, US$60, paid at the hotel, free to cancel until 10 December | Real card through Agent Vault (`tripsplit-live` key) | Booked. Booking.com emailed the confirmation one minute later. No security code or bank check was asked for. Cancelled on 4 December inside the free window: Booking.com's email says it was cancelled free of charge, cancellation fee US$0 |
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
8. The organiser can have the agent check flights to the trip's city. It buys one search from [buy](https://gateway.usebuy.ai), Celo's service marketplace, and pays for that request over x402 from the organiser's wallet, under the same key, through Celo's x402 facilitator. The page shows the seller's price first (US$0.023 today) and pays on a second press. Before the first payment the wallet's owner allows the key to pay for data, with one passkey confirmation.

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
