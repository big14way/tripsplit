// Every figure on the site comes from a run we actually did. Sources are in the repo:
// spike/results.json, spike/sim-results.json and the dry run described in the README.
export const REPO = "https://github.com/big14way/tripsplit";
const TX = "https://celo-sepolia.blockscout.com/tx/";

export const steps = [
  { key: "ask", short: "Ask", title: "Tell it where", body: "You type where, when and how many. Claude Haiku turns the sentence into a request and asks for anything you left out.", meta: "It never guesses a city or a date", photo: "step-ask" },
  { key: "search", short: "Search", title: "Find the room", body: "It searches Booking.com through Agent Vault's browser, with the free cancellation and no prepayment filters on.", meta: "469 rooms matched in Lagos on our test dates", photo: "step-search" },
  { key: "check", short: "Check", title: "Read the terms", body: "Before it fills anything in, it reads the total, the payment schedule and the cancellation date. If one is wrong, it stops.", meta: "No payment today · free cancellation", photo: "step-check" },
  { key: "book", short: "Book", title: "Book by card", body: "Agent Vault types the card into the hotel's form. The agent only ever holds a token, never the number.", meta: "Card numbers seen by the agent: none", photo: "step-book" },
  { key: "split", short: "Split", title: "Collect each deposit", body: "The room is paid at the hotel, so the agent collects a small deposit from each traveller's own Altana wallet on Celo, inside the limit they set, and sends it back if the booking is cancelled.", meta: "Stablecoins · tagged on Celo", photo: "step-split" },
  { key: "stop", short: "Stop", title: "Revoke any time", body: "One transaction removes the agent's key from your wallet. Everyone else's trip carries on.", meta: "Permanent · your call", photo: "step-stop" },
] as const;

export const trips = [
  { slug: "accra", title: "Two nights in Accra", place: "Accra", country: "Ghana", photo: "city-accra", where: "Accra", when: "19 Dec, 2 nights", people: "2 people", nights: "2 nights", budget: "$60 each", from: "19 Dec" },
  { slug: "lagos-budget", title: "Lagos on a budget", place: "Lagos", country: "Nigeria", photo: "city-lagos-sunset", where: "Lagos", when: "9 Jan, 1 night", people: "2 people", nights: "1 night", budget: "$15 each", from: "9 Jan" },
  { slug: "lagos-weekend", title: "A weekend in Lagos", place: "Lagos", country: "Nigeria", photo: "city-lagos-bridge", where: "Lagos", when: "12 Dec, 2 nights", people: "3 people", nights: "2 nights", budget: "$40 each", from: "12 Dec" },
  { slug: "nairobi", title: "A work week in Nairobi", place: "Nairobi", country: "Kenya", photo: "city-nairobi", where: "Nairobi", when: "5 Jan, 4 nights", people: "4 people", nights: "4 nights", budget: "$120 each", from: "5 Jan" },
  { slug: "cape-town", title: "A long weekend in Cape Town", place: "Cape Town", country: "South Africa", photo: "city-cape-town", where: "Cape Town", when: "16 Jan, 3 nights", people: "3 people", nights: "3 nights", budget: "$150 each", from: "16 Jan" },
] as const;

export const rules = [
  { name: "Free cancellation", when: "Every room, every time", body: "It only books rooms you can cancel for free. Prepaid and non-refundable rates are skipped." },
  { name: "No prepayment", when: "Nothing charged today", body: "The card is a guarantee and you pay at the property. If the page says anything else, the agent stops." },
  { name: "Your limit", when: "A daily cap and an expiry", body: "The agent's key on your wallet can only send up to the amount you chose. Its own fees count against that amount." },
  { name: "Your approval", when: "Asked once per site", body: "The first time the agent uses your details on a website, Agent Vault holds it until you say yes." },
  { name: "Your revoke", when: "One transaction", body: "Remove the agent's key whenever you like. It stops on your wallet and nobody else's." },
] as const;

export const run = [
  { n: "01", title: "It understands the request", body: "“Two nights in Lagos for three of us from 12 December, under $40 each” became a city, two dates, three travellers and a budget.", photo: "step-ask" },
  { n: "02", title: "It finds a room that fits", body: "Nobleone Hotel Ltd in Lagos, a Double Room for US$60 with breakfast. No payment today and free cancellation until 10 December.", photo: "step-search" },
  { n: "03", title: "It books by card", body: "Agent Vault filled the guest details and typed the organiser's card on Booking.com. On 28 November that booked a real room, with the card as a guarantee and nothing charged.", photo: "step-book" },
  { n: "04", title: "It collects each share", body: "On the Celo test network, each traveller's wallet paid its share to the organiser through a key capped at their limit.", photo: "step-split" },
  { n: "05", title: "It stops when told", body: "One traveller revoked. The agent was refused on her wallet straight away and kept working for the others.", photo: "step-stop" },
] as const;

export const proofs = [
  { who: "Booking.com", text: "The agent booked a real room in Lagos for US$60, paid at the hotel. Agent Vault typed the card. The agent never saw it.", by: "Real booking", detail: "28 Nov 2026 · Booking.com's email, with the booking number hidden", href: `${REPO}/blob/main/docs/proof/booking-email-redacted.jpg` },
  { who: "Limits", text: "Asked for a US$199.50 stay, the agent was refused. Agent Vault saw it was over the card's US$75 limit, typed nothing and paused the card.", by: "Real card", detail: "28 Nov 2026 · Agent Vault's own record", href: `${REPO}/blob/main/docs/proof/agent-vault-limit-events.jpg` },
  { who: "Deposits", text: "The agent collected a traveller's deposit into the organiser's wallet and later sent it back, each time under that wallet's own key, carrying our hackathon tag.", by: "Celo mainnet", detail: "The collect, on Celoscan", href: "https://celoscan.io/tx/0x0544c12d67f8389e19d3f037e858ee40d8475f5c7c298f9670a576575431f884" },
  { who: "Paying its way", text: "The agent bought a flight search from buy for 2 cents over x402, from the organiser's wallet under the same key. Celo's facilitator settled it.", by: "Celo mainnet", detail: "The x402 payment, on Celoscan", href: "https://celoscan.io/tx/0x12c9b94f383f9d389428fb4d7addf44d94eb0401497e400708754ddc0e7acca0" },
  { who: "Revoke", text: "The traveller took the key back. The agent then tried to move one cent with it and was refused.", by: "Celo mainnet", detail: "The revoke, on Celoscan", href: "https://celoscan.io/tx/0x3ef9619f6457799182aa4c42d2e9468e14cf0309cfe64e5788ec7d5eb2240dce" },
  { who: "Still to do", text: "Not proven yet: an independent user. The builder funded the traveller's wallet in the mainnet run, so the hackathon does not count it as one.", by: "Honest note", detail: "See the README for what each test covers", href: `${REPO}#not-done` },
] as const;

export const dryRun = { hotel: "BEN AUTO Hotel", room: "Budget Double Room", city: "Lagos", total: 14.9, cancelBy: "11 Dec", nights: 1, date: "28 Nov 2026" };
