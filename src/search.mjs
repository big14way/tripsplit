// Live, read-only room search on Booking.com through Agent Vault's browser.
// It fills nothing and books nothing: it stops at the guest-details step, where the terms are shown.
// The rules live here, in code: a room is only returned if the page says free cancellation
// and no payment today, and the total is readable.
import { chromium } from "@agentvault/playwright";

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// Where the agent's browser reaches the web from. On your own machine the SDK routes it back through your connection.
// A hosted server has a datacenter address, which Booking.com meets with a bot check, so there the site asks
// Agent Vault for its own residential route instead (TRIPSPLIT_EGRESS=residential).
export const launchOptions = (extra = {}) => (process.env.TRIPSPLIT_EGRESS === "residential" ? { residentialEgress: true, tunnel: false, ...extra } : extra);
const asText = (s) => (typeof s === "string" ? s : JSON.stringify(s));

export async function snapshotAll(page, maxPages = 6) {
  let text = "", cursor;
  for (let i = 0; i < maxPages; i++) {
    const t = asText(await page.snapshot(cursor === undefined ? {} : { cursor, depth: 12 }));
    text += t + "\n";
    const m = t.match(/call snapshot again with cursor=(\d+)/);
    if (!m) break;
    cursor = Number(m[1]);
  }
  return text;
}

// The rate to pick on a hotel page: the first row that states both conditions, not simply the first row.
export const RATE_SELECT = 'tr:has-text("Free cancellation"):has-text("No prepayment needed") select[name^="nr_rooms_"] >> nth=0';

export function searchUrl({ city, country, check_in, check_out, travellers }) {
  const q = new URLSearchParams({
    ss: country ? `${city}, ${country}` : city,
    checkin: check_in, checkout: check_out,
    group_adults: String(travellers), no_rooms: "1", group_children: "0",
    selected_currency: "USD", lang: "en-us",
    nflt: "fc=2;fc=5;ht_id=204", // free cancellation; no prepayment; hotels only
    order: "price",
  });
  return `https://www.booking.com/searchresults.html?${q}`;
}

/**
 * The same terms, read from the hotel's own page after one room has been selected: the price on the reserve button,
 * and the cancellation and prepayment lines of the selected rate. Used only when the reservation page will not load.
 */
export function hotelPageTerms(s) {
  const lines = String(s).split("\n");
  const hotel = (s.match(/heading "([^"]+)" \[level=1\]/) || [])[1] ?? null;
  const totalText = (s.match(/button "Reserve \d+ rooms? for (US\$[\d.,]+)"/) || s.match(/: \d+ rooms? for (US\$[\d.,]+)/) || [])[1] ?? null;
  const total = totalText ? Number(totalText.replace(/[^\d.]/g, "")) : null;
  const i = lines.findIndex((l) => /row "/.test(l) && /Free cancellation/.test(l) && /No prepayment needed/.test(l));
  const row = i >= 0 ? lines[i] : "";
  let room = null;
  for (let k = i; k >= 0 && i >= 0; k--) {
    if (/row "Room type/.test(lines[k])) break;
    const m = lines[k].match(/row "(?!Price )(.+?) (?:Recommended for|We have|Only \d|\d+ m²|\d+ (?:queen|king|single|double|twin|large|extra-large|full|bunk|sofa)|Price US)/);
    if (m) { room = m[1]; break; }
  }
  const address = (s.match(/heading "[^"]+" \[level=1\][^\n]*\n(?:[^\n]*\n){0,6}?[^\n]*button "([^"]{8,140})" \[ref/) || [])[1] ?? null;
  const freeCancellation = /Free cancellation/.test(row);
  const noPaymentToday = /No prepayment needed/.test(row);
  const cancellation = (row.match(/(Free cancellation before [A-Z][a-z]+ \d{1,2}(?:, \d{4})?)/) || [])[1] ?? (freeCancellation ? "Free cancellation" : null);
  const schedule = noPaymentToday ? "No prepayment needed. You pay at the property." : null;
  const cardNeeded = !/No credit card needed/i.test(row);
  return { hotel, room, address, total, totalText, schedule, cancellation, noPaymentToday, freeCancellation, cardNeeded };
}

export function readTerms(s) {
  const hotel = (s.match(/heading "([^"]+)" \[level=1\]/) || [])[1] ?? null;
  const totalText = (s.match(/: Total\n[^\n]*?: (US\$[\d.,]+)/) || [])[1] ?? null;
  const total = totalText ? Number(totalText.replace(/[^\d.]/g, "")) : null;
  const schedule = (s.match(/Your payment schedule"[^\n]*\n[^\n]*?: ([^\n]+)/) || [])[1] ?? null;
  const cancellation = (s.match(/: (Free cancellation[^\n]*)/) || [])[1] ?? null;
  const room = (s.match(/heading "Good to know:"[^\n]*\n(?:[^\n]*\n){0,14}?[^\n]*heading "([^"]+)" \[level=2\]/) || [])[1] ?? null;
  const address = (s.match(/heading "[^"]+" \[level=1\][^\n]*\n(?:[^\n]*\n){0,6}?[^\n]*button "([^"]{8,140})" \[ref/) || [])[1] ?? null;
  const noPaymentToday = /No payment today|No payment needed now|No prepayment needed/.test(s);
  const freeCancellation = /Free cancellation/.test(s);
  const cardNeeded = !/No credit card needed/i.test(s); // Booking.com says so on the page when a room takes no card
  return { hotel, room, address, total, totalText, schedule, cancellation, noPaymentToday, freeCancellation, cardNeeded };
}

/**
 * On a hotel page: picks one room and goes on to the details step.
 * Two things go wrong on a hosted connection. The page can ignore the first press of the reserve button, so the
 * agent looks again and presses once more. Or the connection cannot reach Booking.com's reservation page at all
 * (the browser shows "This site can't be reached"): that is reported as code "connection", so the caller can start
 * again on a fresh connection instead of waiting on a dead one.
 */
export async function reserveRoom(page) {
  for (let k = 0; ; k++) {
    await page.selectOption(RATE_SELECT, "1");
    await sleep(1200 + k * 1500);
    await page.click('.hprt-reservation-cta button[type="submit"] >> visible=true');
    try { await page.waitForSelector('button[name="book"]', { timeout: 12000 }); return; }
    catch (e) {
      const shown = await snapshotAll(page, 1).catch(() => "");
      if (/site can.t be reached|took too long to respond|ERR_[A-Z_]{4,}/i.test(shown)) throw Object.assign(new Error("the connection could not reach Booking.com's reservation page"), { code: "connection" });
      const stillOnHotelPage = (await page.locator(RATE_SELECT).counts().catch(() => ({ count: 0 }))).count > 0;
      if (!stillOnHotelPage) { await page.waitForSelector('button[name="book"]', { timeout: 20000 }); return; } // it did move on; it is only slow
      if (k >= 1) throw e;
    }
  }
}

/** Async generator: yields { step, text } progress events, then { result } or { error }. */
export async function* findRoom(req, opts = {}) {
  const need = ["city", "check_in", "check_out", "travellers"].filter((k) => !req[k]);
  if (need.length) { yield { error: `Missing: ${need.join(", ")}` }; return; }
  // Some connections Agent Vault hands out cannot reach Booking.com's reservation page. When the very first hotel
  // fails, or any hotel fails for that reason, close that browser and start again on a fresh connection (twice at most)
  // instead of working down a dead list.
  for (let fresh = 0; fresh < 3; fresh++) {
    if ((yield* searchOnce(req, opts, fresh < 2)) !== "retry") return;
    yield { step: "retry", text: "That connection to Booking.com failed. Starting again on a fresh one" };
  }
}

async function* searchOnce(req, { maxTries = 6, requireCard = true } = {}, mayRetry = false) {
  let browser;
  try {
    yield { step: "open", text: "Opening Booking.com through Agent Vault's browser" };
    browser = await chromium.launch(launchOptions());
    const list = await browser.newPage();
    await list.goto(searchUrl(req), { waitUntil: "domcontentloaded" });
    await list.waitForSelector('a[data-testid="title-link"]', { timeout: 30000 }).catch(() => {});
    await sleep(2500);
    const first = asText(await list.snapshot());
    const matched = Number((first.match(/checkbox "Free cancellation: ([\d,]+) propert/) || [])[1]?.replace(/,/g, "") ?? NaN);
    const { count } = await list.locator('a[data-testid="title-link"]').counts();
    if (!count) { yield { error: `Booking.com showed no hotels in ${req.city} for those dates with free cancellation and no prepayment.` }; return; }
    yield { step: "filter", text: `${Number.isFinite(matched) ? matched : count} hotels in ${req.city} offer free cancellation and no prepayment`, matched: Number.isFinite(matched) ? matched : null };

    let cheapestOverBudget = null;
    for (let i = 0; i < Math.min(maxTries, count); i++) {
      let page;
      try {
        // Booking.com sometimes covers the results with a sign-in prompt, which blocks clicks.
        // Close it if its button is there; on later tries, load the results again instead.
        const dismiss = list.locator('[data-bui-trap-root] button[aria-label*="ismiss"]');
        if ((await dismiss.counts().catch(() => ({ visible: 0 }))).visible) { await dismiss.first().click({ timeout: 5000 }).catch(() => {}); await sleep(600); }
        else if (i > 0) { await list.goto(searchUrl(req), { waitUntil: "domcontentloaded" }); await list.waitForSelector('a[data-testid="title-link"]', { timeout: 30000 }); await sleep(1500); }
        await list.locator('a[data-testid="title-link"]').nth(i).click({ timeout: 12000 });
        page = await list.waitForPopup({ timeout: 20000 });
        yield { step: "property", text: `Opening result ${i + 1} and choosing one room` };
        if (process.env.SEARCH_FAIL_FIRST && mayRetry && i === 0) throw Object.assign(new Error("failed on purpose (test)"), { code: "error" });
        // wait for the page itself, not a fixed time: slow connections made the first version miss the total
        await page.waitForSelector('select[name^="nr_rooms_"]', { timeout: 30000 });
        // The hotel's own address, so the booking step can return to exactly this hotel later.
        const url = (await page.listFrames().catch(() => []))[0]?.url ?? null;
        await sleep(1500);
        if (!(await page.locator(RATE_SELECT).counts()).count) { yield { step: "skip", text: `Result ${i + 1}: no rate with both free cancellation and no prepayment, so it was skipped` }; continue; }
        // Select the room and read the hotel's own page first: if the reservation page will not load on this
        // connection, these terms are what the search reports (the booking step reads the reservation page itself).
        await page.selectOption(RATE_SELECT, "1");
        await sleep(1500);
        const onHotelPage = hotelPageTerms(await snapshotAll(page).catch(() => ""));
        let snap = null;
        try {
          if (process.env.SEARCH_FAIL_RESERVE) throw Object.assign(new Error("failed on purpose (test)"), { code: "connection" });
          await reserveRoom(page);
          // the price summary sometimes arrives after the form; give it a moment before reading
          await page.waitForSelector('h2:has-text("Your price summary")', { timeout: 8000 }).catch(() => {});
          await sleep(1500);
          snap = await snapshotAll(page);
          for (let w = 0; w < 6 && readTerms(snap).total === null; w++) { await sleep(3000); snap = await snapshotAll(page); } // the price can arrive well after the page
        } catch (e) {
          if (e?.code !== "connection" || !onHotelPage.hotel || onHotelPage.total === null) throw e;
          console.error("search: reservation page unreachable; using the hotel page's terms for", onHotelPage.hotel);
        }
        if (process.env.SEARCH_FORCE_SKIP && i < Number(process.env.SEARCH_FORCE_SKIP)) { yield { step: "skip", text: `Result ${i + 1}: skipped on purpose (test)` }; continue; }
        if (process.env.SEARCH_DEBUG && snap) (await import("node:fs")).writeFileSync(`${process.env.SEARCH_DEBUG}/details-${i}.txt`, snap);
        const terms = snap ? readTerms(snap) : { ...onHotelPage, readFrom: "hotel page" };
        if (!terms.hotel || terms.total === null) { yield { step: "skip", text: `Result ${i + 1}: the total could not be read, so it was skipped` }; continue; }
        if (!terms.freeCancellation || !terms.noPaymentToday) { yield { step: "skip", text: `${terms.hotel}: the page did not confirm free cancellation and no payment today, so it was skipped` }; continue; }
        // This build exists to show a card checkout through Agent Vault, so it passes over rooms that take no card.
        if (requireCard && !terms.cardNeeded) { yield { step: "skip", text: `${terms.hotel}: this room takes no card, so there is nothing for Agent Vault to do. Passed over.` }; continue; }
        const each = terms.total / req.travellers;
        yield { step: "terms", text: `${terms.hotel}: ${terms.totalText} in total, ${terms.schedule ?? "no payment today"}, ${terms.cancellation ?? "free cancellation"}${terms.readFrom ? ". Read from the hotel's page, because its reservation page did not load on this connection" : ""}` };
        const room = { ...terms, url, each, travellers: req.travellers, check_in: req.check_in, check_out: req.check_out, city: req.city, foundAt: new Date().toISOString(), matched: Number.isFinite(matched) ? matched : null, rank: i + 1 };
        if (req.budget_per_person_usd && each > req.budget_per_person_usd) {
          // Results are sorted cheapest first, so later ones will not fit the budget either.
          cheapestOverBudget = room;
          break;
        }
        yield { result: room };
        return;
      } catch (e) {
        console.error("search: result", i + 1, "failed:", e?.code, String(e?.message).slice(0, 300)); // for the server log; the page gets the short form below
        // What the hotel page was showing when it failed (headings, buttons and alerts only), also for the server log.
        const seen = page ? await snapshotAll(page, 1).catch(() => "") : "";
        if (seen) console.error("search: page then showed:", seen.split("\n").filter((l) => /heading|button|alert|dialog|link "Sign|captcha|verify|robot|unusual/i.test(l)).slice(0, 28).map((l) => l.trim().slice(0, 90)).join(" | "));
        if (mayRetry && (i === 0 || e?.code === "connection")) { yield { step: "skip", text: `Result ${i + 1} could not be opened (${e?.code || "page error"})` }; return "retry"; }
        yield { step: "skip", text: `Result ${i + 1} could not be opened (${e?.code || "page error"}), trying the next` };
      } finally { await page?.close().catch(() => {}); }
    }
    if (cheapestOverBudget) yield { result: { ...cheapestOverBudget, overBudget: true } };
    else yield { error: "None of the cheapest rooms passed the rules. Try other dates." };
  } catch (e) {
    // Agent Vault sometimes drops the connection as the browser opens, or the last session is still closing. Wait and start again.
    if (mayRetry && (e?.code === "connection_closed" || e?.code === "session_limit")) { await sleep(6000); return "retry"; }
    yield { error: e?.code === "session_limit" || e?.code === "rate_limited" ? "The agent's browser is busy. Try again in a minute." : e?.code === "egress_unavailable" ? "Agent Vault has no residential route free right now, so the agent could not open Booking.com. Try again in a few minutes." : `The search could not finish (${e?.code || e?.message || "unknown error"}).` };
  } finally { await browser?.close().catch(() => {}); }
}
