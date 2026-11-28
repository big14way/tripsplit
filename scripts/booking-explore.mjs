// Read-only look at Booking.com through the Vault proxy. Fills nothing, books nothing.
// usage: node scripts/booking-explore.mjs <url> <outfile>
import "./env.mjs";
import fs from "node:fs";
import { chromium } from "@agentvault/playwright";
const [url, out] = process.argv.slice(2);
const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  await page.goto(url, { waitUntil: "domcontentloaded" });
  await page.waitForLoadState("load").catch(() => {});
  await new Promise((r) => setTimeout(r, 6000));
  const s = await page.snapshot(); const text = typeof s === "string" ? s : JSON.stringify(s, null, 1);
  fs.writeFileSync(out, text); console.log("snapshot chars:", text.length);
  try { console.log("challenge:", JSON.stringify(await page.detectChallenge()).slice(0, 300)); } catch (e) { console.log("detectChallenge:", e.code || "", String(e.message).slice(0, 150)); }
} finally { await browser.close(); }
