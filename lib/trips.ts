// Trip records: who joined, which limited key each wallet gave the agent, and what the agent did with it.
// Kept in one JSON file on the server. The agent's own session keys live here and never leave the server.
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

export type Tx = { kind: "collect" | "refund"; hash: string; at: string; amount: number; codes: string[] | null; creditedTo: string | null };
export type Member = {
  id: string; token: string; name: string; role: "organiser" | "traveller"; wallet: string;
  agentKey: string; agentPublicKey: string; agentAddress: string;
  cap: string; expiry: number; key: "none" | "granted" | "revoked"; money: "none" | "paid" | "refunded";
  identity?: { agentId: string; hash?: string } | null; txs: Tx[]; note?: string | null;
};
export type Trip = {
  id: string; organiserToken: string; createdAt: string;
  city: string; check_in: string; check_out: string; travellers: number;
  room: { hotel: string; room: string | null; total: number; totalText: string; cancellation: string | null };
  deposit: number; booking: { status: "none" | "dry-run" | "booked" | "cancelled"; at: string | null };
  members: Member[];
};

const FILE = path.join(process.cwd(), ".data", "trips.json");
const g = globalThis as { __trips?: Map<string, Trip>; __tripLocks?: Map<string, Promise<unknown>> };
function all() {
  if (!g.__trips) {
    g.__trips = new Map();
    try { for (const t of JSON.parse(fs.readFileSync(FILE, "utf8")) as Trip[]) g.__trips.set(t.id, t); } catch { /* first run */ }
  }
  return g.__trips;
}
function save() {
  fs.mkdirSync(path.dirname(FILE), { recursive: true });
  const tmp = FILE + ".tmp"; fs.writeFileSync(tmp, JSON.stringify([...all().values()]), { mode: 0o600 }); fs.renameSync(tmp, FILE);
}
export const rid = (bytes = 9) => crypto.randomBytes(bytes).toString("base64url");
export const same = (a: unknown, b: string) => typeof a === "string" && a.length === b.length && crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));

export function getTrip(id: string) { return all().get(id) ?? null; }
export function createTrip(t: Omit<Trip, "id" | "organiserToken" | "createdAt" | "members" | "booking">) {
  if (all().size >= 500) throw new Error("full");
  const trip: Trip = { ...t, id: rid(6), organiserToken: rid(18), createdAt: new Date().toISOString(), booking: { status: "none", at: null }, members: [] };
  all().set(trip.id, trip); save(); return trip;
}
/** One change at a time per trip, saved when it finishes. */
export async function withTrip<T>(id: string, fn: (trip: Trip) => Promise<T> | T): Promise<T> {
  g.__tripLocks ??= new Map();
  const prev = g.__tripLocks.get(id) ?? Promise.resolve();
  const run = prev.catch(() => {}).then(async () => { const trip = getTrip(id); if (!trip) throw new Error("no-trip"); try { return await fn(trip); } finally { save(); } });
  g.__tripLocks.set(id, run); return run;
}
/** What a visitor may see: no tokens, no agent keys. */
export function publicTrip(t: Trip) {
  return { id: t.id, createdAt: t.createdAt, city: t.city, check_in: t.check_in, check_out: t.check_out, travellers: t.travellers, room: t.room, deposit: t.deposit, booking: t.booking,
    members: t.members.map((m) => ({ id: m.id, name: m.name, role: m.role, wallet: m.wallet, agentPublicKey: m.agentPublicKey, agentAddress: m.agentAddress, cap: m.cap, expiry: m.expiry, key: m.key, money: m.money, identity: m.identity ?? null, txs: m.txs, note: m.note ?? null })) };
}
export type PublicTrip = ReturnType<typeof publicTrip>;
