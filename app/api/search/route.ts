import { findRoom } from "@/src/search.mjs";
import { line, ndjson, streamEvents, vaultLock } from "@/lib/vault-lock";
import { signOffer } from "@/lib/offer";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300; // through the residential route a search can take three to four minutes

type Req = { city: string; country: string | null; check_in: string; check_out: string; travellers: number; budget_per_person_usd: number | null };
const cache = new Map<string, { at: number; room: unknown }>();
const TTL = 15 * 60 * 1000;

function validate(b: Record<string, unknown>): Req | string {
  const iso = /^\d{4}-\d{2}-\d{2}$/;
  const city = String(b.city ?? "").trim(), country = b.country ? String(b.country).trim().slice(0, 60) : null;
  const check_in = String(b.check_in ?? ""), check_out = String(b.check_out ?? "");
  const travellers = Number(b.travellers), budget = b.budget_per_person_usd == null ? null : Number(b.budget_per_person_usd);
  if (!city || city.length > 60 || !/^[\p{L}\s.'-]+$/u.test(city)) return "The city is missing or not readable.";
  if (!iso.test(check_in) || !iso.test(check_out)) return "The dates are missing.";
  const nights = (Date.parse(check_out) - Date.parse(check_in)) / 86400000;
  if (!(nights >= 1 && nights <= 14)) return "A stay must be between 1 and 14 nights.";
  if (Date.parse(check_in) < Date.now() - 86400000) return "The check-in date has already passed.";
  if (!Number.isInteger(travellers) || travellers < 1 || travellers > 8) return "The group must be between 1 and 8 people.";
  return { city, country, check_in, check_out, travellers, budget_per_person_usd: budget && budget > 0 ? budget : null };
}

export async function POST(request: Request) {
  let body: Record<string, unknown> = {};
  try { body = await request.json(); } catch { /* empty body */ }
  const req = validate(body);
  if (typeof req === "string") return new Response(line({ error: req }), { status: 400, headers: ndjson });

  const key = JSON.stringify(req);
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < TTL) return new Response(new ReadableStream({ start(c) { c.enqueue(line({ step: "cache", text: "Found a few minutes ago; showing that result" })); c.enqueue(line({ result: withOffer(hit.room as Found) })); c.close(); } }), { headers: ndjson });
  if (!vaultLock.take()) return new Response(line({ error: "The agent's browser is busy with another request. Try again in a minute." }), { status: 429, headers: ndjson });
  return streamEvents(signed(withinTime(findRoom(req), 270_000)), (ev) => { if (ev && "result" in ev && ev.result) cache.set(key, { at: Date.now(), room: ev.result }); });
}

type Found = Parameters<typeof signOffer>[0];
/** The room the agent found, with the server's signature over it. The booking step accepts nothing else. */
const withOffer = (room: Found) => ({ ...room, offer: signOffer(room) });
async function* signed<T>(gen: AsyncGenerator<T, void, void>): AsyncGenerator<T, void, void> {
  for await (const ev of gen) {
    const r = (ev as { result?: Found } | null)?.result;
    yield r ? ({ ...ev, result: withOffer(r) } as T) : ev;
  }
}

/** The host ends a request at 300 seconds with no message. This stops the search a little earlier and says so. */
async function* withinTime<T>(gen: AsyncGenerator<T, void, void>, ms: number): AsyncGenerator<T | { error: string }, void, void> {
  const end = Date.now() + ms;
  for (;;) {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const late = new Promise<"late">((r) => { timer = setTimeout(() => r("late"), Math.max(0, end - Date.now())); });
    const next = await Promise.race([gen.next(), late]);
    clearTimeout(timer);
    if (next === "late") {
      void gen.return(undefined).catch(() => {});
      yield { error: "The search took longer than this site allows, so the agent stopped. Nothing was booked. Try again, or try other dates." };
      return;
    }
    if (next.done) return;
    yield next.value;
  }
}
