// Read-only look at the split page in mainnet mode: one browser with a simulated passkey joins and the page
// is read back. Nothing is funded and nothing is sent. Needs Brave and a server started with NEXT_PUBLIC_TRIPSPLIT_CHAIN=celo.
import { chromium } from "playwright-core";
const BASE = process.env.BASE ?? "http://localhost:3210", SHOTS = process.env.SHOTS ?? null;
const api = async (path, body) => (await fetch(BASE + path, body ? { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) } : undefined)).json();
const browser = await chromium.launch({ executablePath: "/Applications/Brave Browser.app/Contents/MacOS/Brave Browser", headless: true });
try {
  const made = await api("/api/trips", { city: "Lagos", check_in: "2026-12-12", check_out: "2026-12-14", travellers: 2, deposit: 0.5, room: { hotel: "Nobleone Hotel Ltd", room: "Double Room", total: 60, totalText: "US$60", cancellation: "Free cancellation before Dec 11" } });
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } }); const page = await ctx.newPage();
  const cdp = await ctx.newCDPSession(page); await cdp.send("WebAuthn.enable");
  await cdp.send("WebAuthn.addVirtualAuthenticator", { options: { protocol: "ctap2", transport: "internal", hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true } });
  page.on("pageerror", (e) => console.log("page error:", String(e.message).slice(0, 300)));
  page.on("console", (m) => { if (m.type() === "error") console.log("console error:", m.text().slice(0, 300)); });
  await ctx.addInitScript(([k, v]) => localStorage.setItem(k, v), [`tripsplit:org:${made.id}`, made.organiserToken]);
  await page.goto(`${BASE}/t/${made.id}`, { waitUntil: "networkidle" });
  await page.getByPlaceholder(/Your name/).fill("Organiser");
  await page.getByRole("button", { name: /Join with a passkey/ }).click();
  const joined = await page.getByText("Fund it, then give a key.").first().waitFor({ state: "visible", timeout: 90000 }).then(() => true).catch(() => false);
  console.log("joined with a passkey:", joined);
  await page.waitForTimeout(15000); // let balances and the fee quote arrive
  const text = (await page.locator("main").innerText()).replace(/\n{2,}/g, "\n");
  const a = text.indexOf("YOUR PLACE") >= 0 ? text.indexOf("YOUR PLACE") : text.toUpperCase().indexOf("YOUR PLACE");
  console.log(text.slice(Math.max(0, a), a + 2200));
  console.log("alerts:", await page.getByRole("alert").allInnerTexts());
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/mainnet-place.png`, fullPage: true });
  const t = (await api(`/api/trips/${made.id}`)).trip; console.log("member:", JSON.stringify(t.members.map((m) => ({ role: m.role, wallet: m.wallet, cap: m.cap, key: m.key }))));
} finally { await browser.close(); }
