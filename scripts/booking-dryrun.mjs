// Booking.com DRY RUN through Agent Vault. Stops before "Complete booking": nothing is booked.
// Refuses to run unless the key is test-card only, and refuses any room that is not
// free-cancellation with no payment today.
import "./env.mjs";
import fs from "node:fs";
import { chromium, listTokens, defaultIdentity } from "@agentvault/playwright";
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const SEARCH = "https://www.booking.com/searchresults.html?ss=Lagos%2C+Nigeria&checkin=2026-12-12&checkout=2026-12-13&group_adults=1&no_rooms=1&selected_currency=USD&lang=en-us&nflt=fc%3D2%3Bfc%3D5&order=price";
const PICK = Number(process.env.PICK ?? 3);
const result = { steps: [] }; const note = (k, v) => { result[k] = v; log(k + ":", typeof v === "string" ? v : JSON.stringify(v)); };
const catalog = await listTokens(); const me = defaultIdentity(catalog); const card = catalog.cards[0];
const browser = await chromium.launch();
const snapText = async (page) => { let text = "", cursor; for (let i = 0; i < 12; i++) { const s = await page.snapshot(cursor === undefined ? {} : { cursor, depth: 12 }); const t = typeof s === "string" ? s : JSON.stringify(s); text += t + "\n"; const m = t.match(/call snapshot again with cursor=(\d+)/); if (!m) break; cursor = Number(m[1]); } return text; };
const fill = async (target, sel, val, opts) => { try { const r = await target.fill(val, opts); log("fill", sel, "->", JSON.stringify(r ?? {})); result.steps.push({ fill: sel, ok: true, r: r ?? {} }); return true; } catch (e) { log("fill", sel, "REFUSED:", e.code || "", String(e.message).slice(0, 300)); result.steps.push({ fill: sel, ok: false, code: e.code, msg: String(e.message).slice(0, 300) }); return false; } };
try {
  if (!(await browser.verificationOnly())) throw new Error("key is not test-card only; refusing to run");
  let page = await browser.newPage();
  await page.goto(SEARCH, { waitUntil: "domcontentloaded" }); await sleep(6000);
  await page.locator('a[data-testid="title-link"]').nth(PICK).click(); page = await page.waitForPopup({ timeout: 15000 }); await sleep(6000);
  await page.selectOption('select[name^="nr_rooms_"] >> nth=0', "1"); await sleep(1500);
  await page.click('.hprt-reservation-cta button[type="submit"] >> visible=true'); await sleep(9000);

  // Read the terms BEFORE any fill: afterwards Vault stops the agent reading the page.
  const s = await snapText(page); fs.writeFileSync(new URL("../.dryrun-details.txt", import.meta.url), s);
  note("hotel", (s.match(/heading "([^"]+)" \[level=1\]/) || [])[1] ?? "?");
  note("room", (s.match(/heading "([^"]+)" \[level=2\] \[ref=\w+\]\n(?:.*\n){0,8}.*Free cancellation/) || [])[1] ?? "?");
  const total = (s.match(/: Total\n.*?: (US\$[\d.,]+)/) || [])[1]; note("total", total ?? "?");
  note("paymentSchedule", (s.match(/Your payment schedule"[^\n]*\n[^\n]*?: ([^\n]+)/) || [])[1] ?? "?");
  note("cancellation", (s.match(/: (Free cancellation[^\n]*)/) || [])[1] ?? "NOT FOUND");
  const okTerms = /Free cancellation/.test(s) && /No payment today|No payment needed now|No prepayment/.test(s);
  note("termsOk", okTerms); if (!okTerms || !total) throw new Error("room is not free-cancellation/no-prepayment, or total unreadable; stopping");
  const amount = Number(total.replace(/[^\d.]/g, ""));

  log(">>> filling guest details with Vault tokens; the first fill waits for the owner's approval of booking.com");
  const ok1 = await fill(page.locator('input[name="firstname"] >> visible=true'), "firstname", me.tokens.first_name);
  if (!ok1) throw new Error("guest details fill refused; stopping");
  await fill(page.locator('input[name="lastname"] >> visible=true'), "lastname", me.tokens.last_name);
  await fill(page.locator('input[name="email"] >> visible=true'), "email", me.tokens.email);
  await fill(page.locator('input[name="phoneNumber"]'), "phone", me.tokens.phone_national);
  await page.click('button[name="book"] >> visible=true'); log("clicked Next: Final details"); await sleep(9000);
  note("observeAfterNext", await page.observe().catch((e) => ({ err: e.code })));
  if ((await page.locator('label:has-text("No thanks")').counts()).visible) { await page.click('label:has-text("No thanks")'); await page.click('button:has-text("Final details") >> visible=true'); log("declined travel protection"); await sleep(9000); }

  const FRAME = 'iframe[src*="paymentcomponent.booking.com"]';
  let frames = { count: 0 }; for (let i = 0; i < 6 && !frames.count; i++) { frames = await page.locator(FRAME).counts(); if (!frames.count) await sleep(3000); }
  note("cardFrame", frames);
  note("completeBookingButton", await page.locator('button:has-text("Complete booking")').counts().catch((e) => ({ err: e.code })));
  note("bookNowButtons", await page.locator('button[type="submit"]').counts().catch((e) => ({ err: e.code })));
  if (frames.count) {
    const f = page.frameLocator(FRAME);
    await f.locator('input[autocomplete="cc-number"]').waitFor({ state: "visible", timeout: 20000 }).catch((e) => log("card number field wait:", e.code || e.message));
    const exp = String(card.expiryMonth).padStart(2, "0") + "/" + String(card.expiryYear).slice(-2);
    await fill(f.locator('input[autocomplete="cc-name"]'), "cc-name", me.tokens.full_name);
    await fill(f.locator('input[autocomplete="cc-exp"]'), "cc-exp", exp);
    await fill(f.locator('input[autocomplete="cc-number"]'), "cc-number (test card)", card.number, { amount, currency: "USD" });
    await fill(f.locator('input[autocomplete="cc-csc"]'), "cc-csc (test code)", card.cvv);
  } else log("no card form on the final step: this room takes no card");
  note("observeFinal", await page.observe().catch((e) => ({ err: e.code })));
  log(">>> STOPPING HERE. 'Complete booking' was NOT clicked. Nothing is booked.");
} catch (e) { note("stopped", (e.code ? e.code + " " : "") + String(e.message).slice(0, 400)); }
finally { await browser.close(); fs.writeFileSync(new URL("../.dryrun-result.json", import.meta.url), JSON.stringify(result, null, 1)); log("session closed"); }
