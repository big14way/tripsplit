import { NextResponse } from "next/server";
import { tryStoppedKey, walletActedIn, CannotPay, buyFlights, canPayForData, capFor, collect, expiryFor, flightPrice, keyOnChain, newAgentKey, refund, why } from "@/lib/agent";
import { publicTrip, rid, same, withTrip, type Member, type Trip } from "@/lib/trips";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 180;

class Refuse extends Error { constructor(public status: number, message: string) { super(message); } }
// Where a test transfer from this wallet would have gone: the organiser, or for the organiser's own wallet, a traveller.
const elsewhere = (trip: Trip, m: Member) => (trip.members.find((x) => x.id !== m.id && (m.role === "organiser" ? true : x.role === "organiser")) ?? m).wallet;
const organiserOnly = (trip: Trip, b: Record<string, unknown>) => { if (!same(b.organiserToken, trip.organiserToken)) throw new Refuse(403, "Only the organiser can do that."); };
const memberOf = (trip: Trip, b: Record<string, unknown>) => {
  const m = trip.members.find((x) => x.id === b.memberId);
  if (!m || !same(b.token, m.token)) throw new Refuse(403, "That is not your place on this trip.");
  return m;
};

const actions: Record<string, (trip: Trip, b: Record<string, unknown>) => Promise<Record<string, unknown> | void>> = {
  // A traveller takes a place with the wallet they made in their browser. The server makes the agent's key for that wallet.
  async join(trip, b) {
    const name = String(b.name ?? "").trim().slice(0, 40), wallet = String(b.wallet ?? "");
    if (!name || !/^0x[0-9a-fA-F]{40}$/.test(wallet)) throw new Refuse(400, "A name and a wallet are needed to join.");
    if (trip.members.some((m) => m.wallet.toLowerCase() === wallet.toLowerCase())) throw new Refuse(409, "That wallet has already joined this trip.");
    const role: Member["role"] = same(b.organiserToken, trip.organiserToken) && !trip.members.some((m) => m.role === "organiser") ? "organiser" : "traveller";
    if (role === "traveller" && trip.members.filter((m) => m.role === "traveller").length >= trip.travellers - 1) throw new Refuse(409, "Every place on this trip is taken.");
    const m: Member = { id: rid(6), token: rid(18), name, role, wallet, ...newAgentKey(), cap: capFor(trip, role).toString(), expiry: expiryFor(trip), key: "none", money: "none", txs: [] };
    trip.members.push(m);
    return { memberId: m.id, memberToken: m.token };
  },
  // After the browser grants or revokes, the server reads the wallet on-chain instead of taking the browser's word.
  async key(trip, b) {
    const m = memberOf(trip, b); const was = m.key;
    // Straight after a grant or a revoke, a node can still answer with the old state. When the browser says which change it just made, read again for a few seconds until the chain shows it.
    const expectHeld = b.expect === "granted" ? true : b.expect === "revoked" ? false : null;
    let k = await keyOnChain(m);
    for (let i = 0; i < 6 && expectHeld !== null && k.held !== expectHeld; i++) { await new Promise((r) => setTimeout(r, 1500)); k = await keyOnChain(m); }
    m.key = k.held ? "granted" : m.key === "granted" ? "revoked" : m.key; m.note = null;
    if (k.held) { m.stopped = null; m.revokeTx = null; }
    else if (m.key === "revoked" && typeof b.hash === "string" && /^0x[0-9a-fA-F]{64}$/.test(b.hash) && (await walletActedIn(m.wallet, b.hash))) m.revokeTx = b.hash;
    // The key was just taken back: the agent tries to use it anyway, and the refusal is kept as proof.
    if (was === "granted" && m.key === "revoked") m.stopped = await tryStoppedKey(m, elsewhere(trip, m)).catch(() => null);
  },
  // Anyone on the trip can make the agent try again on a wallet whose key was taken back. It is only attempted when the wallet no longer holds the key.
  async stopcheck(trip, b) {
    const m = trip.members.find((x) => x.id === b.memberId);
    if (!m) throw new Refuse(404, "That traveller is not on this trip.");
    if (!same(b.organiserToken, trip.organiserToken) && !same(b.token, m.token)) throw new Refuse(403, "Only the organiser or that traveller can ask for this.");
    if (m.key !== "revoked") throw new Refuse(409, "This wallet's key has not been taken back.");
    const out = await tryStoppedKey(m, elsewhere(trip, m));
    if (!out) { m.key = "granted"; throw new Refuse(409, "The wallet holds the agent's key again, so nothing was tried."); }
    m.stopped = { ...out, firstAt: m.stopped?.firstAt ?? m.stopped?.at ?? out.at, tries: (m.stopped?.tries ?? 1) + 1 };
    // A revoke link can be added later, but only one the chain confirms came from this wallet.
    if (!m.revokeTx && typeof b.hash === "string" && /^0x[0-9a-fA-F]{64}$/.test(b.hash) && (await walletActedIn(m.wallet, b.hash))) m.revokeTx = b.hash;
  },
  async sync(trip) {
    for (const m of trip.members) { const k = await keyOnChain(m).catch(() => null); if (k) m.key = k.held ? "granted" : m.key === "granted" ? "revoked" : m.key; }
  },
  async identity(trip, b) {
    const m = memberOf(trip, b); if (m.role !== "organiser") throw new Refuse(403, "Only the organiser's wallet carries the agent's identity.");
    const agentId = String(b.agentId ?? "").slice(0, 40); if (!/^\d+$/.test(agentId)) throw new Refuse(400, "That is not an agent number.");
    m.identity = { agentId, hash: typeof b.hash === "string" && /^0x[0-9a-fA-F]{64}$/.test(b.hash) ? b.hash : undefined };
  },
  async booking(trip, b) {
    organiserOnly(trip, b); const s = String(b.status);
    if (!["none", "dry-run", "booked", "cancelled"].includes(s)) throw new Refuse(400, "Unknown booking status.");
    trip.booking = { status: s as Trip["booking"]["status"], at: new Date().toISOString() };
  },
  // The agent moves each traveller's deposit to the organiser, from the traveller's own wallet, under that wallet's key.
  async collect(trip, b) {
    organiserOnly(trip, b); const organiser = trip.members.find((m) => m.role === "organiser");
    if (!organiser) throw new Refuse(409, "The organiser has not made a wallet yet, so there is nowhere to send deposits.");
    for (const m of trip.members) {
      if (m.role !== "traveller" || m.money !== "none" || m.key !== "granted") continue;
      try { m.txs.push(await collect(trip, m, organiser)); m.money = "paid"; m.note = null; }
      catch (e) { m.note = why(e); if (process.env.TRIPS_DEBUG) console.error("collect", m.id, String((e as Error)?.message).slice(0, 400)); }
    }
  },
  // If the booking is cancelled, the agent sends each deposit back from the organiser's wallet, under the organiser's key.
  async refund(trip, b) {
    organiserOnly(trip, b); const organiser = trip.members.find((m) => m.role === "organiser");
    if (!organiser || organiser.key !== "granted") throw new Refuse(409, "The organiser's wallet has not given the agent a key, so it cannot send refunds.");
    for (const m of trip.members) {
      if (m.role !== "traveller" || m.money !== "paid") continue;
      try { m.txs.push(await refund(trip, m, organiser)); m.money = "refunded"; m.note = null; }
      catch (e) { m.note = why(e); if (process.env.TRIPS_DEBUG) console.error("refund", m.id, String((e as Error)?.message).slice(0, 400)); }
    }
  },
  // What one flight search costs, and whether the organiser's wallet lets the agent's key pay for it. Nothing is paid.
  async "flights-price"(trip, b) {
    organiserOnly(trip, b); const { origin, destination } = route(b);
    const organiser = trip.members.find((m) => m.role === "organiser");
    if (!organiser || organiser.key !== "granted") throw new Refuse(409, "Give the agent a key to your own wallet first. It pays for the search from there.");
    const [quote, allowed] = await Promise.all([flightPrice(origin, destination, trip.check_in).catch((e) => { throw new Refuse(502, e instanceof CannotPay ? e.message : "The flight search service could not be reached."); }), canPayForData(organiser)]);
    return { flightQuote: { ...quote, origin, destination, date: trip.check_in, allowed, payer: organiser.wallet } };
  },
  // The agent pays the seller over x402, from the organiser's wallet under its key, and keeps what the search found.
  async flights(trip, b) {
    organiserOnly(trip, b); const { origin, destination } = route(b); const max = Number(b.maxPrice);
    const organiser = trip.members.find((m) => m.role === "organiser");
    if (!organiser || organiser.key !== "granted") throw new Refuse(409, "Give the agent a key to your own wallet first. It pays for the search from there.");
    if (!(max > 0) || max > 0.5) throw new Refuse(400, "See the price first.");
    try { trip.flights = await buyFlights(organiser, origin, destination, trip.check_in, max); }
    catch (e) { if (process.env.TRIPS_DEBUG) console.error("flights", String((e as Error)?.message).slice(0, 600)); throw new Refuse(e instanceof CannotPay ? 409 : 502, e instanceof CannotPay ? e.message : "The payment could not be made. Check the wallet before trying again."); }
  },
};
function route(b: Record<string, unknown>) {
  const origin = String(b.origin ?? "").trim().toUpperCase(), destination = String(b.destination ?? "").trim().toUpperCase();
  if (!/^[A-Z]{3}$/.test(origin) || !/^[A-Z]{3}$/.test(destination) || origin === destination) throw new Refuse(400, "Give two different three-letter airport codes, like ABV and LOS.");
  return { origin, destination };
}

export async function POST(request: Request, ctx: { params: Promise<{ id: string; action: string }> }) {
  const { id, action } = await ctx.params; const run = actions[action];
  if (!run) return NextResponse.json({ error: "Unknown action." }, { status: 404 });
  let b: Record<string, unknown> = {};
  try { b = await request.json(); } catch { /* empty body */ }
  try {
    const out = await withTrip(id, async (trip) => ({ ...((await run(trip, b)) ?? {}), trip: publicTrip(trip) }));
    return NextResponse.json(out);
  } catch (e) {
    if (e instanceof Refuse) return NextResponse.json({ error: e.message }, { status: e.status });
    if ((e as Error)?.message === "no-trip") return NextResponse.json({ error: "There is no trip at this link." }, { status: 404 });
    return NextResponse.json({ error: "That did not go through. Nothing was changed." }, { status: 500 });
  }
}
