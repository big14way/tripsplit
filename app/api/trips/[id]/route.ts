import { NextResponse } from "next/server";
import { getTrip, publicTrip } from "@/lib/trips";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(_: Request, ctx: { params: Promise<{ id: string }> }) {
  const trip = await getTrip((await ctx.params).id);
  return trip ? NextResponse.json({ trip: publicTrip(trip) }, { headers: { "cache-control": "no-store" } }) : NextResponse.json({ error: "There is no trip at this link." }, { status: 404 });
}
