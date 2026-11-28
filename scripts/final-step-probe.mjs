// Pre-flight for a real booking (test-card key, nothing typed into the card form, nothing booked):
// walks to the final step and prints what the live path will check there.
import "./env.mjs";
const { chromium, listTokens, defaultIdentity } = await import("@agentvault/playwright");
const { RATE_SELECT, readTerms, sleep, snapshotAll } = await import("../src/search.mjs");
const url = process.argv[2] ?? "https://www.booking.com/hotel/ng/nobleone-ltd.html";
const [ci, co, n] = [process.argv[3] ?? "2026-12-12", process.argv[4] ?? "2026-12-14", process.argv[5] ?? "3"];
const FRAME = 'iframe[src*="paymentcomponent.booking.com"]';
const catalog = await listTokens(); const me = defaultIdentity(catalog);
if (!catalog.connection?.testCard) { console.log("This probe only runs with the test-card key."); process.exit(1); }
const browser = await chromium.launch();
const c = async (loc) => loc.counts().catch((e) => ({ err: e.code }));
try {
  const page = await browser.newPage();
  const q = new URLSearchParams({ checkin: ci, checkout: co, group_adults: n, no_rooms: "1", group_children: "0", selected_currency: "USD", lang: "en-us" });
  await page.goto(`${url}?${q}`, { waitUntil: "domcontentloaded" });
  await page.waitForSelector('select[name^="nr_rooms_"]', { timeout: 30000 }); await sleep(1500);
  console.log("rate rows with free cancellation + no prepayment:", (await c(page.locator(RATE_SELECT))).count);
  await page.selectOption(RATE_SELECT, "1"); await sleep(1200);
  await page.click('.hprt-reservation-cta button[type="submit"] >> visible=true');
  await page.waitForSelector('button[name="book"]', { timeout: 30000 });
  await page.waitForSelector('h2:has-text("Your price summary")', { timeout: 8000 }).catch(() => {});
  await sleep(1500);
  let terms = readTerms(await snapshotAll(page));
  for (let i = 0; i < 7 && terms.total === null; i++) { await sleep(3000); terms = readTerms(await snapshotAll(page)); }
  console.log("details step:", JSON.stringify({ hotel: terms.hotel, room: terms.room, total: terms.totalText, free: terms.freeCancellation, noPay: terms.noPaymentToday, cancellation: terms.cancellation }));
  console.log("details hint:", JSON.stringify(await page.hint("order.total", { selector: "aside" }).catch((e) => ({ err: e.code }))));
  await page.locator('input[name="firstname"] >> visible=true').fill(me.tokens.first_name);
  await page.locator('input[name="lastname"] >> visible=true').fill(me.tokens.last_name);
  await page.locator('input[name="email"] >> visible=true').fill(me.tokens.email);
  await page.locator('input[name="phoneNumber"]').fill(me.tokens.phone_national);
  await page.click('button[name="book"] >> visible=true'); await sleep(9000);
  if ((await c(page.locator('label:has-text("No thanks")'))).visible) { await page.click('label:has-text("No thanks")'); await page.click('button:has-text("Final details") >> visible=true'); await sleep(9000); }
  let frames = { count: 0 };
  for (let i = 0; i < 6 && !frames.count; i++) { frames = await c(page.locator(FRAME)); if (!frames.count) await sleep(3000); }
  const f = page.frameLocator(FRAME);
  await f.locator('input[autocomplete="cc-number"]').waitFor({ state: "visible", timeout: 25000 }).catch(() => {});
  console.log("final step:", JSON.stringify({
    frame: frames.count, complete: await c(page.locator('button:has-text("Complete booking")')),
    asides: (await c(page.locator("aside"))).count, asideShowsTotal: await c(page.locator(`aside:has-text("${terms.totalText}")`)), asideWithPriceWord: await c(page.locator('aside:has-text("Price")')),
    doneMarker: await c(page.locator('text=/is confirmed|confirmation number|booking confirmed/i')), url: await Promise.resolve().then(() => page.url()).then((u) => String(u).split("?")[0]).catch((e) => "ERR " + e.code),
    number: await c(f.locator('input[autocomplete="cc-number"]')), name: await c(f.locator('input[autocomplete="cc-name"]')), exp: await c(f.locator('input[autocomplete="cc-exp"]')), csc: await c(f.locator('input[autocomplete="cc-csc"]')),
    visibleCheckboxes: await c(page.locator('input[type="checkbox"] >> visible=true')),
  }));
  console.log("final hint:", JSON.stringify(await page.hint("order.total", { selector: "aside" }).catch((e) => ({ err: e.code, msg: String(e.message).slice(0, 160) }))));
  console.log("challenge check:", JSON.stringify(await page.detectChallenge().catch((e) => ({ err: e.code }))));
} catch (e) { console.log("ERR", e.code, String(e.message).slice(0, 300)); } finally { await browser.close().catch(() => {}); }
