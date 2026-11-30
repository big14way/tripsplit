// The record of what the agent found. When a search ends, the server signs the room it found (hotel, room,
// total, dates, group size). The booking step only accepts that signed record, so the hotel and the total
// that get booked are the ones the search produced, not whatever a browser sends later.
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

export type Offer = { url: string; hotel: string; room: string | null; total: number; check_in: string; check_out: string; travellers: number; exp: number };

const g = globalThis as { __offerKey?: Buffer };
/** The deployed site signs with its store secret. A local run has one process, so a key made at start-up is enough. */
function key(): Buffer | null {
  const s = process.env.TRIPSPLIT_STORE_SECRET;
  if (s && s.length >= 16) return Buffer.from(s);
  if (process.env.NODE_ENV === "production") return null;
  return (g.__offerKey ??= randomBytes(32));
}
const mac = (k: Buffer, body: string) => createHmac("sha256", k).update("tripsplit-offer:" + body).digest("base64url");

/** Signs a found room. Valid for 30 minutes: after that the price has to be read again by a new search. */
export function signOffer(r: { url: string | null; hotel: string; room: string | null; total: number; check_in: string; check_out: string; travellers: number }): string | null {
  const k = key();
  if (!k || !r.url) return null;
  const o: Offer = { url: r.url, hotel: r.hotel, room: r.room ?? null, total: r.total, check_in: r.check_in, check_out: r.check_out, travellers: r.travellers, exp: Date.now() + 30 * 60 * 1000 };
  const body = Buffer.from(JSON.stringify(o)).toString("base64url");
  return `${body}.${mac(k, body)}`;
}

/** Returns the signed room, or the reason it cannot be used. */
export function readOffer(token: unknown): { offer: Offer } | { error: string } {
  const k = key();
  if (!k) return { error: "This site is not set up to approve bookings." };
  if (typeof token !== "string" || token.length > 4000) return { error: "Search for the room first, then approve what the agent found." };
  const [body, sig] = token.split(".");
  if (!body || !sig) return { error: "Search for the room first, then approve what the agent found." };
  const a = Buffer.from(sig), b = Buffer.from(mac(k, body));
  if (a.length !== b.length || !timingSafeEqual(a, b)) return { error: "This approval does not match a room the agent found. Search again." };
  let o: Offer;
  try { o = JSON.parse(Buffer.from(body, "base64url").toString()); } catch { return { error: "This approval could not be read. Search again." }; }
  if (!(o.exp > Date.now())) return { error: "The agent found this room more than 30 minutes ago, so the price has to be checked again. Search again." };
  return { offer: o };
}
