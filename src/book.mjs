// The booking step. Returns to the hotel the organiser approved, checks the terms again,
// fills the guest details and the card through Agent Vault, and either stops before
// "Complete booking" (dry run) or clicks it (live).
//
// What decides the mode:
//  - A key marked "Fill a test card instead of my card" in Agent Vault can only ever dry-run.
//  - A real-card key books for real only when the caller passes { live: true }.
//    In a dry run with a real-card key, the card form is not touched at all.
import { chromium, defaultIdentity, listTokens } from "@agentvault/playwright";
import { RATE_SELECT, readTerms, sleep, snapshotAll } from "./search.mjs";

const HOTEL_URL = /^https:\/\/www\.booking\.com\/hotel\/[a-z]{2}\/[a-z0-9-]+(\.[a-z-]+)?\.html$/;
const FRAME = 'iframe[src*="paymentcomponent.booking.com"]';
const same = (a, b) => String(a ?? "").trim().toLowerCase() === String(b ?? "").trim().toLowerCase();

const PLAIN = {
  destination_unauthorized: "Booking.com is not on your approved sites in Agent Vault. Add it under Destinations and try again.",
  approval_timeout: "Agent Vault waited for your approval and it did not arrive in time. Nothing was filled.",
  approval_denied: "You declined this in Agent Vault. Nothing was filled.",
  limit_reached: "Blocked by the spending limit on your agent card in Agent Vault. Nothing was typed.",
  card_paused: "Your agent card is paused in Agent Vault. Nothing was typed.",
  account_paused: "All agents are paused in your Agent Vault account. Nothing was typed.",
  merchant_blocked: "Your agent card's merchant rules do not allow Booking.com. Nothing was typed.",
  cvv_entry_required: "The hotel's form wants the card's security code, which only you can enter in Agent Vault.",
  token_not_found: "A detail the form needs is missing from your Agent Vault profile.",
  connection_closed: "The connection to Agent Vault's browser dropped. Nothing was booked.",
  session_limit: "The agent's browser is busy. Try again in a minute.",
  rate_limited: "Agent Vault is rate limiting the agent. Try again in a minute.",
};
const plain = (e) => PLAIN[e?.code] ?? `The booking step stopped (${e?.code || String(e?.message || e).slice(0, 120)}). Nothing was booked.`;

/** What the current Agent Vault key can do. Safe to show: brand and last four digits only. */
export async function vaultStatus() {
  const c = await listTokens(); const me = defaultIdentity(c);
  const need = ["first_name", "last_name", "email", "phone_national"].filter((k) => !me?.tokens?.[k] || me.missing?.includes(k));
  const card = c.cards?.[0];
  return { testCard: !!c.connection?.testCard, card: card ? { brand: card.brand, last4: card.last4 } : null, missingDetails: need };
}

/** Async generator: yields { step, text } events, then { result } or { error }. */
export async function* bookRoom(req, { live = false } = {}) {
  const { url, hotel, approvedTotal, check_in, check_out, travellers } = req;
  if (!HOTEL_URL.test(String(url))) { yield { error: "That is not a Booking.com hotel address." }; return; }
  if (!(approvedTotal > 0) || !hotel) { yield { error: "The approval is missing the hotel or the total." }; return; }
  let browser;
  try {
    const catalog = await listTokens(); const me = defaultIdentity(catalog); const card = catalog.cards?.[0];
    const missing = ["first_name", "last_name", "email", "phone_national"].filter((k) => !me?.tokens?.[k] || me.missing?.includes(k));
    if (missing.length) { yield { error: `Your Agent Vault profile is missing: ${missing.join(", ").replace(/_/g, " ")}.` }; return; }
    const testCard = !!catalog.connection?.testCard;
    if (live && testCard) live = false; // a test-card key cannot book for real, whatever the caller asks
    const fillCard = testCard || live;

    yield { step: "open", text: `Going back to ${hotel} through Agent Vault's browser` };
    browser = await chromium.launch();
    if ((await browser.verificationOnly()) !== testCard) { yield { error: "The Agent Vault key changed mode mid-run. Stopped before anything was filled." }; return; }
    const page = await browser.newPage();
    const q = new URLSearchParams({ checkin: check_in, checkout: check_out, group_adults: String(travellers), no_rooms: "1", group_children: "0", selected_currency: "USD", lang: "en-us" });
    await page.goto(`${url}?${q}`, { waitUntil: "domcontentloaded" });
    await page.waitForSelector('select[name^="nr_rooms_"]', { timeout: 30000 });
    await sleep(1500);
    if (!(await page.locator(RATE_SELECT).counts()).count) { yield { error: "The hotel no longer lists a rate with free cancellation and no prepayment for these dates. Stopped." }; return; }
    await page.selectOption(RATE_SELECT, "1");
    await sleep(1200);
    await page.click('.hprt-reservation-cta button[type="submit"] >> visible=true');
    await page.waitForSelector('button[name="book"]', { timeout: 30000 });
    await page.waitForSelector('h2:has-text("Your price summary")', { timeout: 8000 }).catch(() => {});
    await sleep(1500);

    // Read the terms again BEFORE the first fill. After a fill, Agent Vault stops the agent reading the page.
    let terms = readTerms(await snapshotAll(page));
    if (terms.total === null) { await sleep(4000); terms = readTerms(await snapshotAll(page)); }
    if (!same(terms.hotel, hotel)) { yield { error: `The page is for “${terms.hotel ?? "another hotel"}”, not the hotel you approved. Stopped.` }; return; }
    if (req.room && terms.room && !same(terms.room, req.room)) { yield { error: `The page is for the ${terms.room}, not the ${req.room} you approved. Stopped.` }; return; }
    if (terms.total === null) { yield { error: "The total could not be read, so the agent stopped." }; return; }
    if (terms.total > approvedTotal + 0.005) { yield { error: `The price is now ${terms.totalText}, more than the US$${approvedTotal.toFixed(2)} you approved. Stopped.` }; return; }
    if (!terms.freeCancellation || !terms.noPaymentToday) { yield { error: "The page no longer shows free cancellation and no payment today. Stopped." }; return; }
    yield { step: "terms", text: `Checked again before filling anything: ${terms.totalText}, ${terms.schedule ?? "no payment today"}, ${terms.cancellation ?? "free cancellation"}` };

    await page.locator('input[name="firstname"] >> visible=true').fill(me.tokens.first_name);
    await page.locator('input[name="lastname"] >> visible=true').fill(me.tokens.last_name);
    await page.locator('input[name="email"] >> visible=true').fill(me.tokens.email);
    await page.locator('input[name="phoneNumber"]').fill(me.tokens.phone_national);
    yield { step: "details", text: "Filled your name, email and phone from Agent Vault tokens. The agent never held the real values." };

    await page.click('button[name="book"] >> visible=true');
    await sleep(9000);
    if ((await page.locator('label:has-text("No thanks")').counts()).visible) {
      await page.click('label:has-text("No thanks")'); await page.click('button:has-text("Final details") >> visible=true'); await sleep(9000);
      yield { step: "extras", text: "Declined the optional travel protection" };
    }
    const finish = await page.locator('button:has-text("Complete booking")').counts().catch(() => ({ visible: 0 }));
    let frames = { count: 0 };
    for (let i = 0; i < 6 && !frames.count; i++) { frames = await page.locator(FRAME).counts(); if (!frames.count) await sleep(3000); }
    if (!finish.visible && !frames.count) { yield { error: "The agent did not reach the final step (Booking.com may be asking for something else). Nothing was booked." }; return; }
    yield { step: "payment", text: frames.count ? "Reached the final step. The hotel asks for a card as a guarantee." : "Reached the final step. This room asks for no card." };

    if (frames.count && fillCard) {
      if (!card) { yield { error: "There is no card in your Agent Vault." }; return; }
      const f = page.frameLocator(FRAME);
      await f.locator('input[autocomplete="cc-number"]').waitFor({ state: "visible", timeout: 25000 });
      const exp = String(card.expiryMonth).padStart(2, "0") + "/" + String(card.expiryYear).slice(-2);
      await f.locator('input[autocomplete="cc-name"]').fill(me.tokens.full_name);
      await f.locator('input[autocomplete="cc-exp"]').fill(exp);
      const filled = await f.locator('input[autocomplete="cc-number"]').fill(card.number, { amount: terms.total, currency: "USD" });
      const csc = await f.locator('input[autocomplete="cc-csc"]').counts().catch(() => ({ visible: 0 }));
      if (csc.visible) await f.locator('input[autocomplete="cc-csc"]').fill(card.cvv);
      yield { step: "card", text: filled?.verification ? "Agent Vault typed its test card into the form. Your real card was not used." : `Agent Vault typed your ${card.brand} ending ${card.last4}. The agent held only a token.` };
    } else if (frames.count) {
      yield { step: "card", text: "Left the card form empty: this key can use your real card and this is a dry run." };
    }

    const summary = { hotel: terms.hotel, room: terms.room, total: terms.total, totalText: terms.totalText, cancellation: terms.cancellation, schedule: terms.schedule, testCard, cardAsked: !!frames.count };
    if (!live) { yield { result: { status: "dry-run", ...summary, at: new Date().toISOString() } }; return; }

    await page.click('button:has-text("Complete booking") >> visible=true');
    await sleep(12000);
    const challenge = await page.detectChallenge().catch(() => null);
    const seen = await page.observe().catch(() => null);
    yield { result: { status: challenge?.detected ? "needs-you" : seen?.error ? "rejected" : "submitted", challenge: challenge?.types ?? [], pageErrors: seen?.errorText ?? [], ...summary, at: new Date().toISOString() } };
  } catch (e) {
    if (process.env.SEARCH_DEBUG) console.error("book error", e?.code, String(e?.message).slice(0, 600));
    yield { error: plain(e) };
  } finally { await browser?.close().catch(() => {}); }
}
