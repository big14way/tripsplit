# Records of the card side

A hotel booking leaves no trace on a blockchain, so this folder holds the records the two services kept, plus a run anyone with an Agent Vault key can repeat.

Parts 1 and 2 are typed out from Agent Vault's own session pages; the screenshots they come from are in this folder. Times are as Agent Vault shows them. Part 3 is the output of `npm run demo:dry`.

## 1. The real booking, 28 November 2026

Agent Vault session on `www.booking.com`, key `tripsplit-live`, status **Confirmed** ([screenshot](agent-vault-booking-session.jpg)). Booking.com's confirmation email is [here](booking-email-redacted.jpg), with the booking number and PIN covered.

| Time | Event |
|---|---|
| 03:44:53 PM | Session started |
| 03:44:57 PM | Navigated to www.booking.com |
| 03:45:16 PM | Navigated to secure.booking.com |
| 03:45:29 PM | order.total hint declared |
| 03:45:30 PM | Filled Identity |
| 03:45:31 PM | Filled Identity |
| 03:45:32 PM | Filled Identity (email) |
| 03:45:33 PM | Filled Identity |
| 03:46:01 PM | order.total hint declared |
| 03:46:02 PM | Filled Identity |
| 03:46:08 PM | Filled Card number (card-number) |
| 03:46:29 PM | Checkout confirmed |
| 03:46:30 PM | Session ended |

From "Session started" to "Checkout confirmed": 1 minute 36 seconds. "order.total hint declared" is the agent pointing Agent Vault at the price summary (`page.hint` in `src/book.mjs`), so the spending limit is checked against the total on the page. Each "Filled" line is Agent Vault typing a real value where the agent supplied a token.

The booking was cancelled on 4 December, inside the free window. Booking.com's email: "Your booking has been canceled free of charge", cancellation fee US$0. Nothing was paid, because the room was to be paid at the hotel.

## 2. The stay over the limit, 28 November 2026

The agent card's limit was US$75 a booking. The agent was sent after a week at the same hotel, US$199.50. Agent Vault session on `www.booking.com`, key `tripsplit-live`, status **Denied** ([screenshot](agent-vault-limit-session.jpg)).

| Time | Event |
|---|---|
| 04:05:46 PM | Session started |
| 04:05:49 PM | Navigated to www.booking.com |
| 04:06:07 PM | Navigated to secure.booking.com |
| 04:06:20 PM | order.total hint declared |
| 04:06:21 PM | Filled Identity |
| 04:06:23 PM | Filled Identity |
| 04:06:24 PM | Filled Identity (email) |
| 04:06:25 PM | Filled Identity |
| 04:06:51 PM | order.total hint declared |
| 04:06:53 PM | Filled Identity |
| 04:06:56 PM | Denied: Spending limit reached |

There is no "Filled Card number" line: the card was never typed. Agent Vault's activity feed for the same moment ([screenshot](agent-vault-limit-events.jpg)) reads:

- **Declined: Default agent card.** "A card fill by Default agent card at secure.booking.com was declined (spending limit on the card)."
- **Purchase over per-transaction limit refused.** "A purchase by Default agent card was refused because it would exceed its per-transaction spending limit ($75.00). It was paused: resume it, and raise the limit if needed, in the Agent Vault dashboard."
- **Auto-paused: Default agent card.** "Default agent card hit a spending limit and was automatically paused."

## 3. A run you can repeat: search, then a dry-run booking with Agent Vault's test card

`npm run demo:dry` with an Agent Vault key set to "Fill a test card instead of my card". It searches Booking.com, goes back to the room it found, checks the terms again, fills the guest details and the card form with tokens, and stops before "Complete booking". Nothing is booked. This is the output on 30 November 2026 (the SDK's network log lines are left out):

```
  1s search {"step":"open","text":"Opening Booking.com through Agent Vault's browser"}
 22s search {"step":"filter","text":"100 hotels in Lagos, Nigeria offer free cancellation and no prepayment","matched":100}
 24s search {"step":"property","text":"Opening result 1 and choosing one room"}
 47s search {"step":"terms","text":"Nobleone Hotel Ltd: US$60 in total, No payment today. You'll pay when you stay., Free cancellation before Dec 11"}
 47s search {"result":{"hotel":"Nobleone Hotel Ltd","room":"Double Room","total":60,"totalText":"US$60", ...}}
 49s book   {"step":"open","text":"Going back to Nobleone Hotel Ltd through Agent Vault's browser"}
 87s book   {"step":"terms","text":"Checked again before filling anything: US$60, No payment today. You'll pay when you stay., Free cancellation before Dec 11"}
 92s book   {"step":"details","text":"Filled your name, email and phone from Agent Vault tokens (av_id_first_name_…, av_id_email_…, av_id_phone_national_…). The agent never held the real values."}
110s book   {"step":"payment","text":"Reached the final step. The hotel asks for a card as a guarantee."}
115s book   {"step":"card","text":"Agent Vault typed its test card into the form. The agent passed only the token av_card_1_number_…. Your real card was not used."}
115s book   {"result":{"status":"dry-run","hotel":"Nobleone Hotel Ltd","room":"Double Room","total":60,"totalText":"US$60","cancellation":"Free cancellation before Dec 11","schedule":"No payment today. You'll pay when you stay.","testCard":true,"cardAsked":true}}
```

Each token is printed by name with its id left out.

## What the agent holds

Agent Vault gives the agent's process a list of tokens, never values: `av_id_first_name_…`, `av_id_email_…`, `av_card_1_number_…`, `av_card_1_cvv_…`. The agent passes a token to `fill()`, and Agent Vault's browser types the real value into the page. `src/book.mjs` checks that every value it is about to type has the token form and stops before opening the hotel's site if one does not, so the agent cannot end up holding a real card number without noticing. After the first fill, Agent Vault also stops the agent reading digits back from the page.
