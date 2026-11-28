// Trip records: who joined, which limited key each wallet gave the agent, and what the agent did with it.
// The agent's own session keys live here and never leave the server.
// Where they are kept: Postgres when DATABASE_URL is set (the deployed site), otherwise one JSON file (local runs).
// With TRIPSPLIT_STORE_SECRET set, each record is encrypted before it is written to the database.
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { neon } from "@neondatabase/serverless";

export type Tx = { kind: "collect" | "refund"; hash: string; at: string; amount: number; codes: string[] | null; creditedTo: string | null };
export type Member = {
  id: string; token: string; name: string; role: "organiser" | "traveller"; wallet: string;
  agentKey: string; agentPublicKey: string; agentAddress: string;
  cap: string; expiry: number; key: "none" | "granted" | "revoked"; money: "none" | "paid" | "refunded";
  identity?: { agentId: string; hash?: string } | null; txs: Tx[]; note?: string | null;
  /** After the key was taken back: what happened when the agent tried to use it anyway. */
  stopped?: Stopped | null;
  /** The transaction in which the wallet took its key back, as the browser reported it. */
  revokeTx?: string | null;
};
export type Stopped = { at: string; refused: boolean; plain: string; said: string; firstAt?: string; tries?: number };
/** One flight search the agent bought over x402, paid from the organiser's wallet under the agent's key. */
export type Flights = {
  origin: string; destination: string; date: string; at: string;
  price: number; token: string; payer: string; seller: string; tx: string | null; codes: string[] | null;
  found: number; cheapest: { price: string | null; airline: string | null; departs: string | null; stops: number | null } | null;
};
export type Trip = {
  id: string; organiserToken: string; createdAt: string;
  city: string; check_in: string; check_out: string; travellers: number;
  room: { hotel: string; room: string | null; total: number; totalText: string; cancellation: string | null };
  deposit: number; booking: { status: "none" | "dry-run" | "booked" | "cancelled"; at: string | null };
  members: Member[];
  flights?: Flights | null;
};


export const rid = (bytes = 9) => crypto.randomBytes(bytes).toString("base64url");
export const same = (a: unknown, b: string) => typeof a === "string" && a.length === b.length && crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));
const fresh = (t: NewTrip): Trip => ({ ...t, id: rid(6), organiserToken: rid(18), createdAt: new Date().toISOString(), booking: { status: "none", at: null }, members: [] });
type NewTrip = Omit<Trip, "id" | "organiserToken" | "createdAt" | "members" | "booking">;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// ---- Postgres (deployed) ----
const db = () => neon(process.env.DATABASE_URL!);
const storeKey = () => { const s = process.env.TRIPSPLIT_STORE_SECRET; return s && s.length >= 24 ? crypto.createHash("sha256").update(s).digest() : null; };
function seal(trip: Trip) {
  const plain = JSON.stringify(trip), key = storeKey(); if (!key) return plain;
  const iv = crypto.randomBytes(12), c = crypto.createCipheriv("aes-256-gcm", key, iv);
  const body = Buffer.concat([c.update(plain, "utf8"), c.final()]);
  return "enc1:" + Buffer.concat([iv, c.getAuthTag(), body]).toString("base64");
}
function open(doc: string): Trip {
  if (!doc.startsWith("enc1:")) return JSON.parse(doc);
  const key = storeKey(); if (!key) throw new Error("store-secret-missing");
  const raw = Buffer.from(doc.slice(5), "base64"), d = crypto.createDecipheriv("aes-256-gcm", key, raw.subarray(0, 12));
  d.setAuthTag(raw.subarray(12, 28));
  return JSON.parse(Buffer.concat([d.update(raw.subarray(28)), d.final()]).toString("utf8"));
}
/** One change at a time per trip, across server instances: a short lease on the row, released when the change is saved. */
async function withTripDb<T>(id: string, fn: (trip: Trip) => Promise<T> | T): Promise<T> {
  const sql = db(), token = rid(9); let doc: string | null = null;
  for (let i = 0; i < 24 && doc === null; i++) {
    const got = await sql`UPDATE trips SET lock_token = ${token}, locked_until = now() + interval '240 seconds' WHERE id = ${id} AND (locked_until IS NULL OR locked_until < now()) RETURNING doc`;
    if (got.length) { doc = got[0].doc as string; break; }
    if (i === 0 && !(await sql`SELECT 1 FROM trips WHERE id = ${id}`).length) throw new Error("no-trip");
    await sleep(2500);
  }
  if (doc === null) throw new Error("busy");
  const trip = open(doc);
  try { return await fn(trip); }
  finally { await sql`UPDATE trips SET doc = ${seal(trip)}, lock_token = NULL, locked_until = NULL WHERE id = ${id} AND lock_token = ${token}`; }
}

// ---- One JSON file (local) ----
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

const useDb = () => !!process.env.DATABASE_URL;
export async function getTrip(id: string): Promise<Trip | null> {
  if (!useDb()) return all().get(id) ?? null;
  const rows = await db()`SELECT doc FROM trips WHERE id = ${id}`;
  return rows.length ? open(rows[0].doc as string) : null;
}
export async function createTrip(t: NewTrip): Promise<Trip> {
  const trip = fresh(t);
  if (!useDb()) { if (all().size >= 500) throw new Error("full"); all().set(trip.id, trip); save(); return trip; }
  const sql = db();
  if (Number((await sql`SELECT count(*)::int AS n FROM trips`)[0].n) >= 500) throw new Error("full");
  await sql`INSERT INTO trips (id, doc) VALUES (${trip.id}, ${seal(trip)})`;
  return trip;
}
/** One change at a time per trip, saved when it finishes. */
export async function withTrip<T>(id: string, fn: (trip: Trip) => Promise<T> | T): Promise<T> {
  if (useDb()) return withTripDb(id, fn);
  g.__tripLocks ??= new Map();
  const prev = g.__tripLocks.get(id) ?? Promise.resolve();
  const run = prev.catch(() => {}).then(async () => { const trip = all().get(id); if (!trip) throw new Error("no-trip"); try { return await fn(trip); } finally { save(); } });
  g.__tripLocks.set(id, run); return run;
}
/** What a visitor may see: no tokens, no agent keys. */
export function publicTrip(t: Trip) {
  return { id: t.id, createdAt: t.createdAt, city: t.city, check_in: t.check_in, check_out: t.check_out, travellers: t.travellers, room: t.room, deposit: t.deposit, booking: t.booking, flights: t.flights ?? null,
    members: t.members.map((m) => ({ id: m.id, name: m.name, role: m.role, wallet: m.wallet, agentPublicKey: m.agentPublicKey, agentAddress: m.agentAddress, cap: m.cap, expiry: m.expiry, key: m.key, money: m.money, identity: m.identity ?? null, txs: m.txs, note: m.note ?? null, stopped: m.stopped ?? null, revokeTx: m.revokeTx ?? null })) };
}
export type PublicTrip = ReturnType<typeof publicTrip>;
