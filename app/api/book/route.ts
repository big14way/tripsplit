import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { bookRoom, vaultStatus } from "@/src/book.mjs";
import { line, ndjson, streamEvents, vaultLock } from "@/lib/vault-lock";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300; // the host's ceiling. A live booking that waits on a bank check (up to 10 min) needs a local run

// Booking uses the organiser's saved details and card, so it is not open to visitors:
// on a deployed site it needs the organiser's code. Real bookings also need a switch that is off by default.
const deployed = process.env.NODE_ENV === "production";
const liveSwitch = () => process.env.TRIPSPLIT_LIVE_BOOKING === "yes";
function codeOk(given: unknown) {
  const want = process.env.TRIPSPLIT_ORGANISER_CODE ?? "";
  if (!deployed) return true;
  if (want.length < 8 || typeof given !== "string") return false;
  const a = Buffer.from(given), b = Buffer.from(want);
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function GET() {
  try {
    const s = await vaultStatus();
    // Live needs both: the switch, and a key that can use the real card.
    const mode = liveSwitch() && s.realCard ? "live" : s.testCard ? "dry-run" : "dry-run-no-card";
    // On a deployed site visitors do not need to know which card is saved, so its brand and last digits stay private.
    return NextResponse.json({ mode, card: deployed ? null : s.card, cardSaved: !!s.card, missingDetails: deployed ? [] : s.missingDetails, needsCode: deployed });
  } catch { return NextResponse.json({ mode: "unavailable", card: null, missingDetails: [], needsCode: deployed }, { status: 503 }); }
}

export async function POST(request: Request) {
  let b: Record<string, unknown> = {};
  try { b = await request.json(); } catch { /* empty body */ }
  if (!codeOk(b.code)) return new Response(line({ error: "Only the organiser can approve a booking. Enter the organiser's code." }), { status: 403, headers: ndjson });
  const iso = /^\d{4}-\d{2}-\d{2}$/;
  const req = { url: String(b.url ?? ""), hotel: String(b.hotel ?? "").slice(0, 160), room: b.room ? String(b.room).slice(0, 160) : null, approvedTotal: Number(b.approvedTotal), check_in: String(b.check_in ?? ""), check_out: String(b.check_out ?? ""), travellers: Number(b.travellers) };
  if (!iso.test(req.check_in) || !iso.test(req.check_out) || !Number.isInteger(req.travellers) || req.travellers < 1 || req.travellers > 8 || !(req.approvedTotal > 0) || req.approvedTotal > 2000)
    return new Response(line({ error: "The approval is incomplete." }), { status: 400, headers: ndjson });
  if (!vaultLock.take()) return new Response(line({ error: "The agent's browser is busy with another request. Try again in a minute." }), { status: 429, headers: ndjson });
  return streamEvents(bookRoom(req, { live: liveSwitch() }));
}
