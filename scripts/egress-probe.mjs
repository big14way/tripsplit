// What does Booking.com's search page look like from each route? (test-card key, read-only)
//   node scripts/egress-probe.mjs tunnel | direct | residential
import "./env.mjs";
const { chromium } = await import("@agentvault/playwright");
const { searchUrl, sleep } = await import("../src/search.mjs");
const mode = process.argv[2] ?? "tunnel";
const opts = mode === "direct" ? { tunnel: false } : mode === "residential" ? { residentialEgress: true, tunnel: false } : {};
let browser;
try {
  browser = await chromium.launch(opts);
  const page = await browser.newPage();
  await page.goto(searchUrl({ city: "Lagos", country: "Nigeria", check_in: "2026-12-12", check_out: "2026-12-14", travellers: 3 }), { waitUntil: "domcontentloaded" });
  await page.waitForSelector('a[data-testid="title-link"]', { timeout: 30000 }).catch(() => {});
  await sleep(2500);
  const snap = await page.snapshot(); const text = typeof snap === "string" ? snap : JSON.stringify(snap);
  console.log(mode, "| hotel links:", (await page.locator('a[data-testid="title-link"]').counts()).count, "| frames:", JSON.stringify((await page.listFrames().catch(() => [])).slice(0, 2).map((f) => String(f.url).slice(0, 110))));
  console.log(text.replace(/\\n/g, "\n").replace(/\s+/g, " ").slice(0, 900));
} catch (e) { console.log(mode, "ERR", e.code, String(e.message).slice(0, 300), e.retryAfterSeconds ?? ""); } finally { await browser?.close().catch(() => {}); }
