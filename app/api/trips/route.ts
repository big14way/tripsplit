import { NextResponse } from "next/server";
import { createTrip } from "@/lib/trips";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Opening a trip only creates a record. No wallet or card is touched here.
export async function POST(request: Request) {
  let b: Record<string, unknown> = {};
  try { b = await request.json(); } catch { /* empty body */ }
  const iso = /^\d{4}-\d{2}-\d{2}$/; const room = (b.room ?? {}) as Record<string, unknown>;
  const t = { city: String(b.city ?? "").slice(0, 80), check_in: String(b.check_in ?? ""), check_out: String(b.check_out ?? ""), travellers: Number(b.travellers), deposit: Math.round(Number(b.deposit) * 100) / 100,
    room: { hotel: String(room.hotel ?? "").slice(0, 160), room: room.room ? String(room.room).slice(0, 160) : null, total: Number(room.total), totalText: String(room.totalText ?? "").slice(0, 24), cancellation: room.cancellation ? String(room.cancellation).slice(0, 160) : null } };
  if (!t.city || !t.room.hotel || !iso.test(t.check_in) || !iso.test(t.check_out) || !Number.isInteger(t.travellers) || t.travellers < 2 || t.travellers > 8 || !(t.room.total > 0) || t.room.total > 20000 || !(t.deposit >= 0.05) || t.deposit > 500)
    return NextResponse.json({ error: "The trip is missing something: a city, two dates, two to eight travellers, a room and a deposit." }, { status: 400 });
  try { const trip = await createTrip(t); return NextResponse.json({ id: trip.id, organiserToken: trip.organiserToken }); }
  catch { return NextResponse.json({ error: "No more trips can be opened right now." }, { status: 503 }); }
}
