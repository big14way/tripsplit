// Full run of Agent Vault's demo checkout with mock tokens. The key is test-card only,
// so the proxy types the public test card, never the real one.
import "./env.mjs";
import { chromium, listTokens, defaultIdentity } from "@agentvault/playwright";
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);
const c = await listTokens(); const me = defaultIdentity(c); const card = c.cards[0]; const addr = c.addresses[0];
if (!card) throw new Error("no card in the vault");
log("card:", card.brand, "ending", card.last4, "| testCard:", card.testCard, "| address label:", addr?.label, "missing:", JSON.stringify(addr?.missing ?? []));
const browser = await chromium.launch();
const tryFill = async (page, sel, val, opts) => { try { const r = await page.fill(sel, val, opts); log("fill", sel, "->", JSON.stringify(r ?? {})); return true; } catch (e) { log("fill", sel, "REFUSED:", e.code || "", String(e.message).slice(0, 260)); return false; } };
try {
  if (!(await browser.verificationOnly())) throw new Error("key is not test-card only; stopping");
  const page = await browser.newPage();
  await page.goto("https://app.agentvault.io/demo-checkout", { waitUntil: "domcontentloaded" });
  await page.waitForSelector("#submit", { timeout: 20000 });
  await tryFill(page, "#firstName", me.tokens.first_name);
  await tryFill(page, "#lastName", me.tokens.last_name);
  if (addr) for (const [sel, k] of [["#street", "street1"], ["#city", "city"], ["#state", "state"], ["#zip", "zip"]]) if (!addr.missing?.includes(k) && addr.tokens?.[k]) await tryFill(page, sel, addr.tokens[k]); else log("skip", sel, "(not in vault)");
  await tryFill(page, "#expiryMonth", String(card.expiryMonth));
  await tryFill(page, "#expiryYear", String(card.expiryYear));
  await tryFill(page, "#cardNumber", card.number, { amount: 20.0, currency: "USD" });
  await tryFill(page, "#cvv", card.cvv);
  // snapshot() is blocked once a sensitive value is filled; observe() and count() are what remain.
  try { await page.click("#submit"); log("clicked submit"); await page.waitForSelector("#order-success", { timeout: 15000 }); log("ORDER SUCCESS element appeared"); }
  catch (e) { log("after submit:", e.code || "", String(e.message).slice(0, 260)); }
  try { log("observe:", JSON.stringify(await page.observe()).slice(0, 700)); } catch (e) { log("observe failed:", e.code || "", String(e.message).slice(0, 200)); }
  try { log("#order-success count:", await page.locator("#order-success").count()); } catch (e) { log("count failed:", e.code || "", String(e.message).slice(0, 200)); }
} finally { await browser.close(); log("session closed"); }
