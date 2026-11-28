import { NextResponse } from "next/server";
import { understand } from "@/src/understand.mjs";

export const runtime = "nodejs";

// A light brake for a public site: each visitor gets 30 readings per 10 minutes on this server instance.
const seen = new Map<string, number[]>();
function tooMany(req: Request) {
  const who = (req.headers.get("x-forwarded-for") ?? "local").split(",")[0].trim(), now = Date.now();
  const recent = (seen.get(who) ?? []).filter((t) => now - t < 600_000); recent.push(now); seen.set(who, recent);
  if (seen.size > 5000) seen.clear();
  return recent.length > 30;
}

export async function POST(req: Request) {
  if (tooMany(req)) return NextResponse.json({ error: "Too many requests from you just now. Try again in a few minutes." }, { status: 429 });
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
