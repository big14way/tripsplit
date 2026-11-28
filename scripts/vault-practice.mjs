// Practice run on Agent Vault's own demo checkout, through the proxy, with the test-card key.
import "./env.mjs";
import { chromium, listTokens, defaultIdentity } from "@agentvault/playwright";
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);
const c = await listTokens(); const me = defaultIdentity(c);
const browser = await chromium.launch();
try {
  log("session open; verificationOnly =", typeof browser.verificationOnly === "function" ? await browser.verificationOnly() : "n/a");
  const page = await browser.newPage();
  await page.goto("https://app.agentvault.io/demo-checkout", { waitUntil: "domcontentloaded" });
  await page.waitForSelector("#submit", { timeout: 20000 }).catch(() => log("no #submit found"));
  // page.evaluate is disabled in Vault sessions; snapshot() is the way to read a page.
  let snap = "";
  try { const s = await page.snapshot(); snap = typeof s === "string" ? s : JSON.stringify(s); log("snapshot:", snap.slice(0, 1800)); }
  catch (e) { log("snapshot refused:", e.code || "", String(e.message).slice(0, 200)); }
  const emailSel = "#email";
  if (emailSel && me?.tokens?.email && !me.missing?.includes("email")) {
    try { const r = await page.fill(emailSel, me.tokens.email); log("email token fill ->", JSON.stringify(r ?? {})); }
    catch (e) { log("email fill refused:", e.code || "", String(e.message).slice(0, 300)); }
  } else log("no email field or no email token");
  if (c.cards?.[0]) {
    try { const r = await page.fill("#cardNumber", c.cards[0].number, { amount: 49.99, currency: "USD" }); log("card fill ->", JSON.stringify(r ?? {})); }
    catch (e) { log("card fill refused:", e.code || "", String(e.message).slice(0, 300)); }
  } else log("no card in the vault yet, so there is no card token to fill");
} finally { await browser.close(); log("session closed"); }
