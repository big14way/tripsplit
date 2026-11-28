// Live, read-only room search on Booking.com through Agent Vault's browser.
// It fills nothing and books nothing: it stops at the guest-details step, where the terms are shown.
// The rules live here, in code: a room is only returned if the page says free cancellation
// and no payment today, and the total is readable.
import { chromium } from "@agentvault/playwright";

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const asText = (s) => (typeof s === "string" ? s : JSON.stringify(s));

async function snapshotAll(page, maxPages = 6) {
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

export function searchUrl({ city, country, check_in, check_out, travellers }) {
  const q = new URLSearchParams({
    ss: country ? `${city}, ${country}` : city,
    checkin: check_in, checkout: check_out,
    group_adults: String(travellers), no_rooms: "1", group_children: "0",
    selected_currency: "USD", lang: "en-us",
    nflt: "fc=2;fc=5", // free cancellation; no prepayment
    order: "price",
  });
  return `https://www.booking.com/searchresults.html?${q}`;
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
  return { hotel, room, address, total, totalText, schedule, cancellation, noPaymentToday, freeCancellation };
}

/** Async generator: yields { step, text } progress events, then { result } or { error }. */
export async function* findRoom(req, { maxTries = 4 } = {}) {
  const need = ["city", "check_in", "check_out", "travellers"].filter((k) => !req[k]);
  if (need.length) { yield { error: `Missing: ${need.join(", ")}` }; return; }
  let browser;
  try {
    yield { step: "open", text: "Opening Booking.com through Agent Vault's browser" };
    browser = await chromium.launch();
    const list = await browser.newPage();
    await list.goto(searchUrl(req), { waitUntil: "domcontentloaded" });
    await list.waitForSelector('a[data-testid="title-link"]', { timeout: 30000 }).catch(() => {});
    await sleep(2500);
    const first = asText(await list.snapshot());
    const matched = Number((first.match(/checkbox "Free cancellation: ([\d,]+) propert/) || [])[1]?.replace(/,/g, "") ?? NaN);
    const { count } = await list.locator('a[data-testid="title-link"]').counts();
    if (!count) { yield { error: `Booking.com showed no rooms in ${req.city} for those dates with free cancellation and no prepayment.` }; return; }
    yield { step: "filter", text: `${Number.isFinite(matched) ? matched : count} places in ${req.city} offer free cancellation and no prepayment`, matched: Number.isFinite(matched) ? matched : null };

    let cheapestOverBudget = null;
    for (let i = 0; i < Math.min(maxTries, count); i++) {
      let page;
      try {
        if (i > 0) {
          // Booking.com covers the results with a sign-in prompt after a while, which blocks clicks.
          // Close it if its button is there; otherwise load the results again.
          const dismiss = list.locator('[data-bui-trap-root] button[aria-label*="ismiss"]');
          if ((await dismiss.counts()).visible) await dismiss.first().click();
          else { await list.goto(searchUrl(req), { waitUntil: "domcontentloaded" }); await list.waitForSelector('a[data-testid="title-link"]', { timeout: 30000 }); await sleep(1500); }
        }
        await list.locator('a[data-testid="title-link"]').nth(i).click({ timeout: 12000 });
        page = await list.waitForPopup({ timeout: 20000 });
        yield { step: "property", text: `Opening result ${i + 1} and choosing one room` };
        // wait for the page itself, not a fixed time: slow connections made the first version miss the total
        await page.waitForSelector('select[name^="nr_rooms_"]', { timeout: 30000 });
        await sleep(1500);
        await page.selectOption('select[name^="nr_rooms_"] >> nth=0', "1");
        await sleep(1200);
        await page.click('.hprt-reservation-cta button[type="submit"] >> visible=true');
        await page.waitForSelector('button[name="book"]', { timeout: 30000 });
        await sleep(2500);
        let snap = await snapshotAll(page);
        if (readTerms(snap).total === null) { await sleep(4000); snap = await snapshotAll(page); }
        if (process.env.SEARCH_FORCE_SKIP && i < Number(process.env.SEARCH_FORCE_SKIP)) { yield { step: "skip", text: `Result ${i + 1}: skipped on purpose (test)` }; continue; }
        if (process.env.SEARCH_DEBUG) (await import("node:fs")).writeFileSync(`${process.env.SEARCH_DEBUG}/details-${i}.txt`, snap);
        const terms = readTerms(snap);
        if (!terms.hotel || terms.total === null) { yield { step: "skip", text: `Result ${i + 1}: the total could not be read, so it was skipped` }; continue; }
        if (!terms.freeCancellation || !terms.noPaymentToday) { yield { step: "skip", text: `${terms.hotel}: the page did not confirm free cancellation and no payment today, so it was skipped` }; continue; }
        const each = terms.total / req.travellers;
        yield { step: "terms", text: `${terms.hotel}: ${terms.totalText} in total, ${terms.schedule ?? "no payment today"}, ${terms.cancellation ?? "free cancellation"}` };
        const room = { ...terms, each, travellers: req.travellers, check_in: req.check_in, check_out: req.check_out, city: req.city, foundAt: new Date().toISOString(), matched: Number.isFinite(matched) ? matched : null, rank: i + 1 };
        if (req.budget_per_person_usd && each > req.budget_per_person_usd) {
          // Results are sorted cheapest first, so later ones will not fit the budget either.
          cheapestOverBudget = room;
          break;
        }
        yield { result: room };
        return;
      } catch (e) {
        if (process.env.SEARCH_DEBUG) console.error("attempt", i, e?.code, String(e?.message).slice(0, 400));
        yield { step: "skip", text: `Result ${i + 1} could not be opened (${e?.code || "page error"}), trying the next` };
      } finally { await page?.close().catch(() => {}); }
    }
    if (cheapestOverBudget) yield { result: { ...cheapestOverBudget, overBudget: true } };
    else yield { error: "None of the cheapest rooms passed the rules. Try other dates." };
  } catch (e) {
    yield { error: e?.code === "session_limit" || e?.code === "rate_limited" ? "The agent's browser is busy. Try again in a minute." : `The search could not finish (${e?.code || e?.message || "unknown error"}).` };
  } finally { await browser?.close().catch(() => {}); }
}
