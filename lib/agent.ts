// The agent's side of the wallets. It holds one limited key per traveller wallet and can only do
// what that wallet allowed: call transfer() on one stablecoin, up to a daily cap, until the key expires.
import { accountHasKey, approvedSignatureCheckers, checkX402Approvals, checkX402SpendCap, createClient, createPrivateKeySigner, deserializeSession, getKey, keyHashForSessionOrKey, networkToChainId, signX402Payment, signerFromPrivateKey, type X402Requirement } from "@altananetwork/sdk";
import { verifyTx } from "@celo/attribution-tags";
import { createPublicClient, encodeFunctionData, erc20Abi, http, type Hex } from "viem";
import { DECIMALS, FEE_ROOM, NETWORK, TAG, TOKEN, units } from "./chain";
import type { Flights, Member, Stopped, Trip, Tx } from "./trips";

const client = createClient({ chains: [NETWORK], appCode: [TAG], agentIdentity: false });
const pub = createPublicClient({ chain: NETWORK.chain, transport: http(NETWORK.publicRpcUrl ?? NETWORK.chain.rpcUrls.default.http[0]) });

export function newAgentKey() { const s = createPrivateKeySigner(); return { agentKey: s._privateKey as string, agentPublicKey: s.publicKey as string, agentAddress: s.address as string }; }

/** The daily cap a wallet is asked for: what the agent may need to move, plus room for its relay fees. */
export function capFor(trip: Pick<Trip, "deposit" | "travellers">, role: Member["role"]) {
  const others = Math.max(1, trip.travellers - 1);
  return units(role === "organiser" ? (trip.deposit + FEE_ROOM) * others : trip.deposit + FEE_ROOM);
}
/** Seven days, or until the day after check-out if that is sooner. */
export function expiryFor(trip: Pick<Trip, "check_out">) {
  const week = Math.floor(Date.now() / 1000) + 7 * 86400, after = Math.floor(Date.parse(trip.check_out + "T00:00:00Z") / 1000) + 86400;
  return Math.max(Math.floor(Date.now() / 1000) + 3600, Math.min(week, after));
}
/** The exact permissions the browser grants and the server later signs under. */
export function termsFor(m: Pick<Member, "cap" | "expiry" | "agentPublicKey" | "agentAddress">) {
  return { agentPublicKey: m.agentPublicKey, agentAddress: m.agentAddress, token: TOKEN.address, signature: "transfer(address,uint256)", cap: m.cap, period: "day" as const, expiry: m.expiry };
}
const sessionOf = (m: Member) => deserializeSession({ walletAddress: m.wallet as Hex, publicKey: m.agentPublicKey as Hex, expiry: m.expiry,
  permissions: { calls: [{ to: TOKEN.address, signature: "transfer(address,uint256)" }], spend: [{ token: TOKEN.address, limit: m.cap, period: "day" }] } }, signerFromPrivateKey(m.agentKey as Hex));

/** Reads the wallet on-chain: does it hold the agent's key right now, and until when? */
export async function keyOnChain(m: Pick<Member, "wallet" | "agentPublicKey">) {
  const hash = keyHashForSessionOrKey(m.agentPublicKey as Hex);
  if (!(await accountHasKey(pub, m.wallet as Hex, hash))) return { held: false as const };
  const k = await getKey(pub, m.wallet as Hex, hash).catch(() => null);
  return { held: true as const, expiry: k?.expiry ?? null };
}

async function send(from: Member, to: string, usd: number, kind: Tx["kind"]): Promise<Tx> {
  const r = await client.execute({ session: sessionOf(from), feeToken: TOKEN.address,
    calls: [{ to: TOKEN.address, data: encodeFunctionData({ abi: erc20Abi, functionName: "transfer", args: [to as Hex, units(usd)] }) }] });
  if (r.status !== "CONFIRMED" || !r.transactionHash) throw new Error(`relay ${r.status}${r.statusCode ? " " + r.statusCode : ""}`);
  // Read the attribution tag back from the chain with Celo's own library, the way the hackathon tracker does.
  let v = null; for (let i = 0; i < 4 && !v; i++) { v = await verifyTx({ client: pub as never, hash: r.transactionHash }).catch(() => null); if (!v) await new Promise((x) => setTimeout(x, 1500)); }
  return { kind, hash: r.transactionHash, at: new Date().toISOString(), amount: usd, codes: v?.codes ? [...v.codes] : null, creditedTo: (v as { sender?: string } | null)?.sender ?? null };
}
export const collect = (trip: Trip, m: Member, organiser: Member) => send(m, organiser.wallet, trip.deposit, "collect");
export const refund = (trip: Trip, m: Member, organiser: Member) => send(organiser, m.wallet, trip.deposit, "refund");

/** Is this a successful transaction in which that wallet itself emitted an event? Used before a revoke link is shown. */
export async function walletActedIn(wallet: string, hash: string) {
  const r = await pub.getTransactionReceipt({ hash: hash as Hex }).catch(() => null);
  return !!r && r.status === "success" && r.logs.some((l) => l.address.toLowerCase() === wallet.toLowerCase());
}

/** After a key is taken back, the agent tries to move one cent with it anyway, and the answer is kept as proof that it was stopped.
 *  The wallet is read on-chain first: if it still holds the key, nothing is attempted, so this can only ever be refused. */
export async function tryStoppedKey(from: Member, to: string): Promise<Stopped | null> {
  if ((await keyOnChain(from)).held) return null;
  const at = new Date().toISOString();
  try {
    const r = await client.execute({ session: sessionOf(from), feeToken: TOKEN.address,
      calls: [{ to: TOKEN.address, data: encodeFunctionData({ abi: erc20Abi, functionName: "transfer", args: [to as Hex, units(0.01)] }) }] });
    if (r.status === "CONFIRMED") return { at, refused: false, plain: "The transfer went through, which should not be possible.", said: r.transactionHash ?? "" };
    return { at, refused: true, plain: "The relay would not send it: the wallet no longer holds the agent's key.", said: `relay ${r.status}${r.statusCode ? " " + r.statusCode : ""}`.slice(0, 200) };
  } catch (e) {
    const said = String((e as { shortMessage?: string })?.shortMessage || (e as Error)?.message || e).replace(/\s+/g, " ").slice(0, 200);
    return { at, refused: true, plain: why(e), said };
  }
}

/** Plain words for why the relay or the wallet said no. */
export function why(e: unknown) {
  const s = String((e as { shortMessage?: string })?.shortMessage || (e as Error)?.message || e);
  if (/unknown|KeyDoesNotExist|revoked/i.test(s)) return "The wallet no longer holds the agent's key.";
  if (/exceed|spend|limit|cap/i.test(s)) return "The wallet refused: it is over the key's daily cap.";
  if (/insufficient|balance|fund/i.test(s)) return "The wallet does not hold enough for the amount and the fee.";
  if (/expir/i.test(s)) return "The key has expired.";
  return "The wallet refused the transfer.";
}

// ---- Paying for data over x402 ----
// The agent buys one flight search from buy (Celo's service marketplace). buy answers an unpaid request with
// HTTP 402 and a price; the agent's key signs a payment for exactly that amount from the organiser's wallet,
// and Celo's x402 facilitator settles it on-chain. A wallet only accepts that signature after its owner has
// allowed this key to pay with this token (one passkey confirmation, see allowDataPayments in wallet-client).
// The key's daily cap is applied here before signing: the wallet itself never sees an x402 amount.
const FLIGHTS_URL = process.env.TRIPSPLIT_FLIGHTS_URL ?? "https://gateway.usebuy.ai/v1/travel/flights/search";
export class CannotPay extends Error {}
type Challenge = { x402Version?: number; resource?: unknown; accepts?: X402Requirement[] };
const decode = (b64: string) => JSON.parse(Buffer.from(b64, "base64").toString("utf8"));
const flightBody = (origin: string, destination: string, date: string) => JSON.stringify({ origin: origin.toUpperCase(), destination: destination.toUpperCase(), date, country: "ng" });
const ask = (body: string, headers: Record<string, string> = {}) => fetch(FLIGHTS_URL, { method: "POST", headers: { "content-type": "application/json", ...headers }, body, signal: AbortSignal.timeout(90_000) });

/** Has the wallet allowed this key to sign payments in our token? Read from the chain. */
export async function canPayForData(m: Pick<Member, "wallet" | "agentPublicKey">) {
  const list = await approvedSignatureCheckers(pub as never, m.wallet as Hex, keyHashForSessionOrKey(m.agentPublicKey as Hex)).catch(() => [] as readonly string[]);
  return list.some((a) => a.toLowerCase() === TOKEN.address.toLowerCase());
}
/** The seller's offer in our token on our network, from its 402 answer. Nothing is paid. */
async function offer(body: string) {
  const res = await ask(body);
  if (res.status !== 402) throw new CannotPay(res.ok ? "The seller answered without asking for payment, so there is nothing to pay." : `The seller refused the request (${res.status}).`);
  // buy answers in two dialects at once. Its gateway takes the payment back in the first one (x402 v1, in the body),
  // so that is the offer the agent reads and signs.
  const c = (await res.json().catch(() => ({}))) as Challenge;
  const req = (c.accepts ?? []).find((o) => { try { return o.scheme === "exact" && networkToChainId(o.network) === NETWORK.chainId && o.asset?.toLowerCase() === TOKEN.address.toLowerCase(); } catch { return false; } });
  if (!req) throw new CannotPay(`The seller does not take ${TOKEN.symbol} on this network.`);
  return { req: { ...req, x402Version: 1 } as X402Requirement, price: Number(BigInt(req.maxAmountRequired ?? req.amount ?? "0")) / 10 ** DECIMALS, seller: req.payTo as string };
}
export async function flightPrice(origin: string, destination: string, date: string) {
  const o = await offer(flightBody(origin, destination, date)); return { price: o.price, seller: o.seller };
}
/** Pays the seller's price from the organiser's wallet under the agent's key and returns what the search found. */
export async function buyFlights(organiser: Member, origin: string, destination: string, date: string, maxPrice: number): Promise<Flights> {
  const body = flightBody(origin, destination, date), session = sessionOf(organiser);
  const { req, price, seller } = await offer(body);
  if (!(price > 0) || price > maxPrice + 1e-9) throw new CannotPay(`The price is now US$${price.toFixed(3)}, more than the US$${maxPrice.toFixed(3)} you agreed to. Nothing was paid.`);
  const ok = await checkX402Approvals(session, req, { network: NETWORK, publicClient: pub as never });
  if (!ok.ok) throw new CannotPay("Your wallet has not allowed the agent's key to pay for data yet. Nothing was paid.");
  const cap = await checkX402SpendCap(session, req, { publicClient: pub as never });
  if (!cap.ok) throw new CannotPay("That would take the key over its daily cap. Nothing was paid.");
  const signed = await signX402Payment(session, req);
  // The plain x402 v1 envelope: version, scheme, network and the signed authorization.
  const header = Buffer.from(JSON.stringify({ x402Version: 1, scheme: req.scheme, network: req.network, payload: signed.payload.payload })).toString("base64");
  const res = await ask(body, { "X-PAYMENT": header });
  const text = await res.text();
  if (!res.ok) throw new CannotPay(res.status === 402 ? "The seller did not accept the payment, so nothing was charged." : `The seller answered ${res.status} after the payment was offered. Check the wallet before trying again.`);
  const receipt = res.headers.get("payment-response") ?? res.headers.get("x-payment-response");
  let tx: string | null = null; try { tx = receipt ? (decode(receipt).transaction ?? null) : null; } catch { /* no receipt header */ }
  let codes: string[] | null = null;
  if (tx) { const v = await verifyTx({ client: pub as never, hash: tx as Hex }).catch(() => null); codes = v?.codes ? [...v.codes] : null; }
  let data: unknown = null; try { data = JSON.parse(text); } catch { /* not JSON */ }
  tx ??= typeof (data as { transaction?: unknown } | null)?.transaction === "string" ? ((data as { transaction: string }).transaction) : null;
  if (tx && !codes) { const v = await verifyTx({ client: pub as never, hash: tx as Hex }).catch(() => null); codes = v?.codes ? [...v.codes] : null; }
  return { origin: origin.toUpperCase(), destination: destination.toUpperCase(), date, at: new Date().toISOString(), price, token: TOKEN.symbol, payer: organiser.wallet, seller, tx, codes, ...summarise(data) };
}
/** A short, defensive reading of the seller's answer: how many itineraries, and the cheapest one. */
function summarise(data: unknown): Pick<Flights, "found" | "cheapest"> {
  const lists: Record<string, unknown>[][] = [];
  const walk = (v: unknown, depth: number) => {
    if (depth > 4 || !v || typeof v !== "object") return;
    if (Array.isArray(v)) { if (v.length && v.every((x) => x && typeof x === "object" && !Array.isArray(x))) lists.push(v as Record<string, unknown>[]); return; }
    for (const x of Object.values(v as Record<string, unknown>)) walk(x, depth + 1);
  };
  walk(data, 0);
  const num = (x: unknown) => { const n = typeof x === "number" ? x : typeof x === "string" ? Number(x.replace(/[^0-9.]/g, "")) : NaN; return Number.isFinite(n) && n > 0 ? n : null; };
  const priceOf = (f: Record<string, unknown>) => num(f.price ?? f.total_price ?? f.totalPrice ?? f.amount ?? (f.price as { amount?: unknown } | undefined)?.amount);
  const flights = lists.flat().filter((f) => priceOf(f) !== null);
  if (!flights.length) return { found: 0, cheapest: null };
  const best = flights.reduce((a, b) => (priceOf(a)! <= priceOf(b)! ? a : b));
  const str = (x: unknown) => (typeof x === "string" && x.trim() ? x.trim().slice(0, 60) : null);
  const leg = (Array.isArray(best.flights) ? best.flights[0] : Array.isArray(best.legs) ? best.legs[0] : best) as Record<string, unknown>;
  const raw = best.price ?? best.total_price ?? best.totalPrice ?? best.amount;
  return { found: flights.length, cheapest: {
    price: typeof raw === "string" ? raw.slice(0, 24) : String(priceOf(best)),
    airline: str(best.airline) ?? str(leg?.airline) ?? str(best.carrier) ?? str((best.airlines as unknown[] | undefined)?.[0]),
    departs: str(best.departure_time) ?? str(best.departureTime) ?? str(best.departure) ?? str((leg?.departure_airport as { time?: unknown } | undefined)?.time) ?? str(leg?.departure_time),
    stops: typeof best.stops === "number" ? best.stops : Array.isArray(best.flights) ? best.flights.length - 1 : null } };
}
