// The booking step. Returns to the hotel the organiser approved, checks the terms again,
// fills the guest details and the card through Agent Vault, and either stops before
// "Complete booking" (dry run) or clicks it (live).
//
// What decides the mode:
//  - A key marked "Fill a test card instead of my card" in Agent Vault can only ever dry-run.
//  - A real-card key books for real only when the caller passes { live: true }.
//    In a dry run with a real-card key, the card form is not touched at all.
//  - Two keys can sit side by side: SELF_AGENT_PAY_API_KEY (test card, used for search and dry runs)
//    and SELF_AGENT_PAY_LIVE_API_KEY (real card, used only for a live booking).
//
// With a real card, Agent Vault checks the total it reads from the page against the agent card's
// spending limit at the moment the number is typed, can ask the organiser to approve, asks the
// organiser for the security code (it is never stored), and hands a bank check to the organiser.
import { chromium, defaultIdentity, listTokens } from "@agentvault/playwright";
import { RATE_SELECT, launchOptions, readTerms, sleep, snapshotAll } from "./search.mjs";

const HOTEL_URL = /^https:\/\/www\.booking\.com\/hotel\/[a-z]{2}\/[a-z0-9-]+(\.[a-z-]+)?\.html$/;
const FRAME = 'iframe[src*="paymentcomponent.booking.com"]';
const TOTAL_AT = "aside"; // the price summary column, on the details step and the final step
// After a fill, Agent Vault refuses any selector that tests digits, so these markers use words only.
const DONE = 'text=/is confirmed|confirmation number|booking confirmed/i';
const same = (a, b) => String(a ?? "").trim().toLowerCase() === String(b ?? "").trim().toLowerCase();
// Everything the agent types is an Agent Vault token (av_id_… for personal details, av_card_… for the card).
// Agent Vault's browser swaps each token for the real value inside the page; the agent's process never receives one.
const isToken = (v) => typeof v === "string" && /^av_[a-z]+_[A-Za-z0-9_-]+$/.test(v);
const mask = (v) => String(v).replace(/_[0-9a-f]+$/i, "_…"); // the token's name without its id, e.g. av_card_1_number_…

const PLAIN = {
  destination_unauthorized: "Booking.com is not on your approved sites in Agent Vault. Add it under Destinations and try again.",
  approval_timeout: "Agent Vault waited for your approval and it did not arrive in time. Nothing was filled.",
  approval_denied: "You declined this in Agent Vault. Nothing was filled.",
  limit_reached: "Agent Vault blocked this: the total is over the spending limit on your agent card. The card number was not typed, and the agent card is paused until you resume it in Agent Vault.",
  checkout_total_unknown: "Agent Vault could not read the total on the page, so it refused to type the card. Nothing was booked.",
  plan_quota_reached: "Your Agent Vault plan's card payments for this 30-day window are used up. Nothing was typed.",
  paired_cvv_refused: "The card number is in the form but Agent Vault withheld the security code. The agent stopped without submitting. Nothing was booked.",
  challenge_required: "Your bank's check was not completed in time. The agent stopped. Check your email before trying again.",
  card_paused: "Your agent card is paused in Agent Vault. Nothing was typed.",
  account_paused: "All agents are paused in your Agent Vault account. Nothing was typed.",
  merchant_blocked: "Your agent card's merchant rules do not allow Booking.com. Nothing was typed.",
  cvv_entry_required: "The hotel's form wants the card's security code, which only you can enter in Agent Vault.",
  token_not_found: "A detail the form needs is missing from your Agent Vault profile.",
  connection_closed: "The connection to Agent Vault's browser dropped. Nothing was booked.",
  session_limit: "The agent's browser is busy. Try again in a minute.",
  egress_unavailable: "Agent Vault has no residential route free right now, so the agent did not open the hotel's site. Try again in a few minutes.",
  rate_limited: "Agent Vault is rate limiting the agent. Try again in a minute.",
};
const plain = (e) => PLAIN[e?.code] ?? `The booking step stopped (${e?.code || String(e?.message || e).slice(0, 120)}). Nothing was booked.`;
const liveKey = () => process.env.SELF_AGENT_PAY_LIVE_API_KEY || undefined;

/** What the Agent Vault keys can do. Safe to show: brand and last four digits only. */
export async function vaultStatus() {
  const c = await listTokens(); const me = defaultIdentity(c);
  const need = ["first_name", "last_name", "email", "phone_national"].filter((k) => !me?.tokens?.[k] || me.missing?.includes(k));
  const card = c.cards?.[0];
  let realCard = !c.connection?.testCard;
  if (!realCard && liveKey()) realCard = await listTokens({ apiKey: liveKey() }).then((l) => !l.connection?.testCard && !!l.cards?.length).catch(() => false);
  return { testCard: !!c.connection?.testCard, realCard, card: card ? { brand: card.brand, last4: card.last4 } : null, missingDetails: need };
}

/** Async generator: yields { step, text } events, then { result } or { error }. */
export async function* bookRoom(req, { live = false } = {}) {
  const { url, hotel, approvedTotal, check_in, check_out, travellers } = req;
  if (!HOTEL_URL.test(String(url))) { yield { error: "That is not a Booking.com hotel address." }; return; }
  if (!(approvedTotal > 0) || !hotel) { yield { error: "The approval is missing the hotel or the total." }; return; }
  let browser;
  try {
    const apiKey = live ? liveKey() : undefined; // the real-card key is only ever used for a live booking
    const catalog = await listTokens(apiKey ? { apiKey } : undefined); const me = defaultIdentity(catalog); const card = catalog.cards?.[0];
    const missing = ["first_name", "last_name", "email", "phone_national"].filter((k) => !me?.tokens?.[k] || me.missing?.includes(k));
    if (missing.length) { yield { error: `Your Agent Vault profile is missing: ${missing.join(", ").replace(/_/g, " ")}.` }; return; }
    const testCard = !!catalog.connection?.testCard;
    if (live && testCard) live = false; // a test-card key cannot book for real, whatever the caller asks
    // If Agent Vault ever handed over something that is not a token, the agent would be holding a real value. Stop.
    const held = [me.tokens.first_name, me.tokens.last_name, me.tokens.email, me.tokens.phone_national, me.tokens.full_name, card?.number, card?.cvv].filter((v) => v != null);
    if (!held.every(isToken)) { yield { error: "Agent Vault returned a value that is not a token. The agent stopped before opening the hotel's site, because it must never hold a real detail or card number." }; return; }
    const fillCard = testCard || live;

    yield { step: "open", text: `Going back to ${hotel} through Agent Vault's browser` };
    browser = await chromium.launch(launchOptions(apiKey ? { apiKey } : {}));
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
    for (let i = 0; i < 7 && terms.total === null; i++) { await sleep(3000); terms = readTerms(await snapshotAll(page)); } // the price can arrive well after the page
    if (process.env.SEARCH_DEBUG) { const fs = await import("node:fs"); fs.writeFileSync(`${process.env.SEARCH_DEBUG}/book-details.txt`, await snapshotAll(page)); }
    if (!same(terms.hotel, hotel)) { yield { error: `The page is for “${terms.hotel ?? "another hotel"}”, not the hotel you approved. Stopped.` }; return; }
    if (req.room && terms.room && !same(terms.room, req.room)) { yield { error: `The page is for the ${terms.room}, not the ${req.room} you approved. Stopped.` }; return; }
    if (terms.total === null) { yield { error: "The total could not be read, so the agent stopped." }; return; }
    if (terms.total > approvedTotal + 0.005) { yield { error: `The price is now ${terms.totalText}, more than the US$${approvedTotal.toFixed(2)} you approved. Stopped.` }; return; }
    if (!terms.freeCancellation || !terms.noPaymentToday) { yield { error: "The page no longer shows free cancellation and no payment today. Stopped." }; return; }
    // Point Agent Vault at the price summary so its spending limit is checked against the same total.
    const seenByVault = await page.hint("order.total", { selector: TOTAL_AT }).catch(() => null);
    if (live && !(seenByVault?.resolved && Math.abs(seenByVault.amount - terms.total) < 0.01 && (seenByVault.currency ?? "USD") === "USD")) {
      yield { error: "Agent Vault and the agent do not read the same total on this page, so the agent stopped before filling anything." }; return;
    }
    yield { step: "terms", text: `Checked again before filling anything: ${terms.totalText}, ${terms.schedule ?? "no payment today"}, ${terms.cancellation ?? "free cancellation"}` };

    await page.locator('input[name="firstname"] >> visible=true').fill(me.tokens.first_name);
    await page.locator('input[name="lastname"] >> visible=true').fill(me.tokens.last_name);
    await page.locator('input[name="email"] >> visible=true').fill(me.tokens.email);
    await page.locator('input[name="phoneNumber"]').fill(me.tokens.phone_national);
    yield { step: "details", text: `Filled your name, email and phone from Agent Vault tokens (${mask(me.tokens.first_name)}, ${mask(me.tokens.email)}, ${mask(me.tokens.phone_national)}). The agent never held the real values.` };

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
      if (live) {
        // The final step is a new page: point Agent Vault at its price summary again. The agent can no longer read
        // figures here (digit-testing selectors are refused after a fill), so Agent Vault reads the total itself
        // and checks it against the card's limit when it types the number.
        const shown = await page.locator(TOTAL_AT).counts().catch(() => ({ count: 0 }));
        if (!shown.count) { yield { error: "The final step shows no price summary for Agent Vault to check. The agent stopped before typing the card." }; return; }
        const kept = await page.hint("order.total", { selector: TOTAL_AT }).catch(() => null);
        if (!kept?.accepted) { yield { error: "Agent Vault did not accept where the total is on the final step. The agent stopped before typing the card." }; return; }
      }
      const exp = String(card.expiryMonth).padStart(2, "0") + "/" + String(card.expiryYear).slice(-2);
      const csc = await f.locator('input[autocomplete="cc-csc"]').counts().catch(() => ({ visible: 0 }));
      await f.locator('input[autocomplete="cc-name"]').fill(me.tokens.full_name);
      await f.locator('input[autocomplete="cc-exp"]').fill(exp);
      if (live) yield { step: "limit", text: `Asking Agent Vault to type your ${card.brand} ending ${card.last4} for ${terms.totalText}. It checks your spending limit first${csc.visible ? ", then asks you for the security code in your Agent Vault dashboard or email (you have about 3 minutes)" : ""}.` };
      // Number, then security code, with nothing in between.
      const filled = await f.locator('input[autocomplete="cc-number"]').fill(card.number, { amount: terms.total, currency: "USD" });
      if (csc.visible) await f.locator('input[autocomplete="cc-csc"]').fill(card.cvv);
      yield { step: "card", token: mask(card.number), text: filled?.verification ? `Agent Vault typed its test card into the form. The agent passed only the token ${mask(card.number)}. Your real card was not used.` : `Agent Vault typed your ${card.brand} ending ${card.last4}. The agent passed only the token ${mask(card.number)} and never saw the number${csc.visible ? " or the security code" : ""}.` };
    } else if (frames.count) {
      yield { step: "card", text: "Left the card form empty: this is a dry run, and this key can use your real card." };
    }

    const summary = { hotel: terms.hotel, room: terms.room, total: terms.total, totalText: terms.totalText, cancellation: terms.cancellation, schedule: terms.schedule, testCard, cardAsked: !!frames.count };
    if (!live) { yield { result: { status: "dry-run", ...summary, at: new Date().toISOString() } }; return; }

    // The agent's own ceiling, as a second lock behind Agent Vault's limit: if the card was typed for a total above it, do not submit.
    const ceiling = Number(process.env.TRIPSPLIT_STOP_ABOVE);
    if (ceiling > 0 && terms.total > ceiling) { yield { error: `Agent Vault typed the card although ${terms.totalText} is over the US$${ceiling} ceiling set for this agent. The agent stopped without submitting. Nothing was booked.`, code: "ceiling" }; return; }

    // Live: submit once, never twice.
    yield { step: "submit", text: "Clicking “Complete booking” once" };
    await page.click('button:has-text("Complete booking") >> visible=true');
    let status = "unclear", note = null, handoffs = 0, deadline = Date.now() + 60000;
    while (Date.now() < deadline) {
      await sleep(2500);
      const done = await page.locator(DONE).counts().catch(() => ({ visible: 0 }));
      if (done.visible) { status = "booked"; break; }
      const ch = await page.detectChallenge().catch(() => null);
      if (ch?.inconclusive) continue;
      if (ch?.detected && !ch.ambiguousOnly) {
        if (handoffs >= 2) { status = "needs-you"; note = "Your bank's check came up again after you finished it."; break; }
        yield { step: "bank", text: "Your bank wants to check this payment. Open the live page from your Agent Vault dashboard or email and complete it. The agent waits up to 10 minutes and never sees what you type." };
        handoffs++;
        let out = null;
        try { out = (await page.requestChallengeHandoff()).outcome; }
        catch (e) { if (e?.code === "challenge_scan_incomplete" || e?.code === "unknown_target") continue; throw e; }
        if (out !== "solved" && out !== "completed") { status = "needs-you"; note = "The bank's check was not completed."; break; }
        yield { step: "bank-done", text: "Bank check completed. Reading the result." };
        deadline = Date.now() + 45000; continue;
      }
      const seen = await page.observe().catch(() => null);
      const still = await page.locator('button:has-text("Complete booking")').counts().catch(() => ({ visible: 0 }));
      if (seen?.error && still.visible) { status = "rejected"; note = "Booking.com showed an error on the form and did not take the booking."; break; }
    }
    let report = null;
    if (status === "booked") report = await page.recordOutcome({ orderTotal: terms.totalText }).catch(() => null);
    report ??= await browser.outcome().catch(() => null);
    yield { result: { status, note, filled: report?.filledFieldKinds ?? null, ...summary, at: new Date().toISOString() } };
  } catch (e) {
    if (process.env.SEARCH_DEBUG) console.error("book error", e?.code, String(e?.message).slice(0, 600));
    yield { error: plain(e), code: e?.code ?? null };
  } finally { await browser?.close().catch(() => {}); }
}
