import { NextResponse } from "next/server";
import { understand } from "@/src/understand.mjs";

export const runtime = "nodejs";

export async function POST(req: Request) {
  let message = "";
  try { message = String((await req.json())?.message ?? "").trim(); } catch { /* fall through */ }
  if (!message) return NextResponse.json({ error: "Say where, when and how many." }, { status: 400 });
  if (message.length > 600) return NextResponse.json({ error: "That request is too long." }, { status: 400 });
  try {
    const { trip } = await understand(message);
    return NextResponse.json({ trip });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "The agent could not read that request." }, { status: 502 });
  }
}
