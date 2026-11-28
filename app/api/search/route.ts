import { findRoom } from "@/src/search.mjs";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 180;

type Req = { city: string; country: string | null; check_in: string; check_out: string; travellers: number; budget_per_person_usd: number | null };
const cache = new Map<string, { at: number; room: unknown }>();
const TTL = 15 * 60 * 1000;
let busy = false; // one browser session at a time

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
  const enc = new TextEncoder();
  const line = (o: unknown) => enc.encode(JSON.stringify(o) + "\n");
  if (typeof req === "string") return new Response(line({ error: req }), { status: 400, headers: { "content-type": "application/x-ndjson" } });

  const key = JSON.stringify(req);
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < TTL) return new Response(new ReadableStream({ start(c) { c.enqueue(line({ step: "cache", text: "Found a few minutes ago; showing that result" })); c.enqueue(line({ result: hit.room })); c.close(); } }), { headers: { "content-type": "application/x-ndjson" } });
  if (busy) return new Response(line({ error: "The agent is already searching for someone else. Try again in a minute." }), { status: 429, headers: { "content-type": "application/x-ndjson" } });

  busy = true;
  const it = findRoom(req)[Symbol.asyncIterator]();
  const stream = new ReadableStream({
    async pull(controller) {
      try {
        const { value, done } = await it.next();
        if (done) { busy = false; controller.close(); return; }
        if (value?.result) cache.set(key, { at: Date.now(), room: value.result });
        controller.enqueue(line(value));
      } catch { busy = false; controller.enqueue(line({ error: "The search stopped unexpectedly." })); controller.close(); }
    },
    async cancel() { try { await it.return?.(undefined); } finally { busy = false; } }, // the visitor left: close the browser
  });
  return new Response(stream, { headers: { "content-type": "application/x-ndjson", "cache-control": "no-store" } });
}
