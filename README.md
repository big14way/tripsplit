# TripSplit

An agent that books a group trip and settles who owes what. It is being built for the Celo "Agents Open for Business" hackathon.

- The hotel is paid by card through [Agent Vault](https://agentvault.io), so the agent never sees the card number.
- Each traveller's share is paid in stablecoins on Celo from their own [Altana](https://altana.network) wallet, under a spending limit they set and can revoke.

**Status: work in progress.** The two halves have been tested separately and are not joined into one agent yet.

## What has been tested so far

| Part | Where | Result |
|---|---|---|
| Altana wallet, limited agent key, x402 payment through Celo's facilitator, over-limit refusal, revoke | Celo Sepolia (testnet) | Passed, see `spike/results.json` |
| Three-wallet trip: each person grants a capped key, the agent collects shares, one person revokes | Celo Sepolia (testnet) | Passed, see `spike/sim-results.json` |
| Checkout through Agent Vault on its demo page | Test-card key | Passed |
| Booking.com dry run: find a free-cancellation, pay-at-property room, fill guest details and the card form, stop before "Complete booking" | Test-card key, nothing booked | Passed |
| Live room search from the web page (`src/search.mjs`): Lagos and Accra, real dates, terms read from the page | Read-only, nothing filled | Passed |

Nothing has run on Celo mainnet yet.

## The web page

A Next.js app at the repo root: a landing page and a trip page. Type a request and Claude Haiku turns it into a city, dates and a head count. The agent then searches Booking.com live through Agent Vault's browser (about a minute, read-only) and shows the cheapest room that passes the rules, with each step as it happens. Booking the room and connecting wallets are not wired into the page yet, so the grant/revoke table is a preview.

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
node scripts/booking-dryrun.mjs   # stops before the final booking button
```

`scripts/booking-dryrun.mjs` refuses to run unless the key is test-card only, and refuses any room that is not free cancellation with no payment today.

## Honest notes

- In the testnet simulation the organiser funded the other two wallets. On mainnet that means those wallets are not independent users, and this README will say so wherever it applies.
- x402 settlements made through Celo's facilitator carry no attribution tag today; only the agent's direct transfers do.
