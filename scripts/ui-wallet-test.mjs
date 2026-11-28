// Browser test of the split page on Celo Sepolia: two separate browsers (organiser, traveller), each with
// its own simulated passkey device, clicking the real page. Needs Brave, spike/.env and the dev server.
import fs from "node:fs";
import { chromium } from "playwright-core";
import { CELO_SEPOLIA } from "@altananetwork/sdk";
import { createPublicClient, createWalletClient, http, erc20Abi, parseEther } from "viem";
import { privateKeyToAccount } from "viem/accounts";

const BASE = process.env.BASE ?? "http://localhost:3210", SHOTS = process.env.SHOTS ?? null;
const env = Object.fromEntries(fs.readFileSync(new URL("../spike/.env", import.meta.url), "utf8").trim().split("\n").map((l) => l.split("=")));
const USDC = "0x01C5C0122039549AD1493B8220cABEdD739BC44E";
const pub = createPublicClient({ chain: CELO_SEPOLIA.chain, transport: http() });
const funder = createWalletClient({ account: privateKeyToAccount(env.ADMIN_PK), chain: CELO_SEPOLIA.chain, transport: http() });
let failed = 0; const t0 = Date.now();
const ok = (name, cond, extra = "") => { if (!cond) failed++; console.log(`${((Date.now() - t0) / 1000).toFixed(0).padStart(4)}s ${cond ? "PASS" : "FAIL"} ${name} ${extra}`); };
const api = async (path, body) => (await fetch(BASE + path, body ? { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) } : undefined)).json();
const fund = async (to, usdc) => {
  await pub.waitForTransactionReceipt({ hash: await funder.sendTransaction({ to, value: parseEther("0.45") }) });
  await pub.waitForTransactionReceipt({ hash: await funder.writeContract({ address: USDC, abi: erc20Abi, functionName: "transfer", args: [to, usdc] }) });
};
const seen = (page, text, ms = 90000) => page.getByText(text).first().waitFor({ state: "visible", timeout: ms }).then(() => true).catch(() => false);
const said = async (page) => (await page.getByRole("alert").first().textContent({ timeout: 1000 }).catch(() => "")) || "";
const shot = async (page, name) => { if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png` }).catch(() => {}); };

const browser = await chromium.launch({ executablePath: "/Applications/Brave Browser.app/Contents/MacOS/Brave Browser", headless: true });
async function person() {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } }); const page = await ctx.newPage();
  const cdp = await ctx.newCDPSession(page); await cdp.send("WebAuthn.enable");
  await cdp.send("WebAuthn.addVirtualAuthenticator", { options: { protocol: "ctap2", transport: "internal", hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true } });
  page.on("pageerror", (e) => console.log("   page error:", String(e.message).slice(0, 200)));
  return { ctx, page };
}
try {
  const made = await api("/api/trips", { city: "Lagos", check_in: "2026-12-12", check_out: "2026-12-14", travellers: 2, deposit: 0.5, room: { hotel: "Nobleone Hotel Ltd", room: "Double Room", total: 60, totalText: "US$60", cancellation: "Free cancellation before December 11, 2026" } });
  const url = `${BASE}/t/${made.id}`; console.log("trip", url);
  const members = async () => (await api(`/api/trips/${made.id}`)).trip.members;

  const O = await person(), T = await person();
  await O.ctx.addInitScript(([k, v]) => localStorage.setItem(k, v), [`tripsplit:org:${made.id}`, made.organiserToken]);
  for (const [p, name] of [[O, "Organiser"], [T, "Traveller"]]) {
    await p.page.goto(url, { waitUntil: "networkidle" });
    await p.page.getByPlaceholder(/Your name/).fill(name);
    await p.page.getByRole("button", { name: /Join with a passkey/ }).click();
    ok(`${name} joins with a passkey`, await seen(p.page, "Fund it, then give a key."));
  }
  const ms = await members(); const org = ms.find((m) => m.role === "organiser"), trav = ms.find((m) => m.role === "traveller");
  ok("roles are right", org?.name === "Organiser" && trav?.name === "Traveller", `${org?.wallet} ${trav?.wallet}`);
  await shot(T.page, "1-joined");
  await fund(org.wallet, 1_500_000n); await fund(trav.wallet, 1_300_000n);

  for (const [p, name] of [[T, "Traveller"], [O, "Organiser"]]) {
    ok(`${name}'s page sees the money`, await seen(p.page, "That is covered.", 60000));
    await p.page.getByRole("button", { name: /Give the agent a key/ }).click();
    ok(`${name} gives the agent a key`, await seen(p.page, "The agent has your key.", 120000));
  }
  await shot(T.page, "2-key-given");

  await O.page.getByRole("button", { name: /Collect deposits/ }).click();
  ok("organiser collects, row shows a tagged payment", await seen(O.page, /Paid · tagged/, 120000));
  ok("traveller's page shows the deposit is in", await seen(T.page, "Your deposit is in.", 30000));
  await shot(O.page, "3-collected");

  await O.page.getByRole("button", { name: /Mark as cancelled/ }).click();
  await seen(O.page, /Marked as cancelled/, 20000);
  await O.page.getByRole("button", { name: /Send deposits back/ }).click();
  ok("organiser sends the deposit back, tagged", await seen(O.page, /Sent back · tagged/, 120000));
  ok("traveller's page shows the deposit is back", await seen(T.page, "Your deposit is back.", 30000));

  await T.page.getByRole("button", { name: /Take the key back/ }).click();
  ok("traveller takes the key back", await seen(T.page, "The agent can no longer move anything from this wallet.", 120000));
  await shot(T.page, "4-key-back");

  await O.page.getByRole("button", { name: /Register the agent's identity/ }).click();
  const reg = await seen(O.page, /Agent #\d+ in the ERC-8004 registry/, 150000);
  ok("organiser's wallet registers the agent identity", reg, reg ? "" : await said(O.page));
  await O.page.locator("#place").scrollIntoViewIfNeeded(); await shot(O.page, "5-identity");
  const end = await members();
  console.log("end", JSON.stringify(end.map((m) => ({ name: m.name, key: m.key, money: m.money, identity: m.identity?.agentId ?? null, txs: m.txs.map((x) => [x.kind, x.hash, x.codes]) }))));
} catch (e) { failed++; console.log("ERR", String(e?.message ?? e).slice(0, 400)); }
finally { await browser.close(); }
console.log(failed ? `${failed} FAILED` : "ALL PASSED"); process.exit(failed ? 1 : 0);
