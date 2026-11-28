// Browser test of "Leftovers" on the split page, on Celo Sepolia: a wallet made with a simulated passkey is
// funded with test CELO only, and the page sends what is left to a brand-new address. The chain is then read
// to confirm the address received exactly what the page said. With STABLE=1 the two kept test wallets
// (.data/test-wallets.json) pass their test USDC to the same wallet and the page sends that out too.
// Needs Brave, spike/.env (ADMIN_PK with test CELO) and the dev server on Celo Sepolia.
import fs from "node:fs";
import { chromium } from "playwright-core";
import { CELO_SEPOLIA, NATIVE_TOKEN, createClient, signerFromPasskey } from "@altananetwork/sdk";
import { createPublicClient, createWalletClient, encodeFunctionData, erc20Abi, formatUnits, http, parseEther } from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";

const BASE = process.env.BASE ?? "http://localhost:3210", SHOTS = process.env.SHOTS ?? null;
const env = Object.fromEntries(fs.readFileSync(new URL("../spike/.env", import.meta.url), "utf8").trim().split("\n").map((l) => l.split("=")));
const USDC = "0x01C5C0122039549AD1493B8220cABEdD739BC44E";
const pub = createPublicClient({ chain: CELO_SEPOLIA.chain, transport: http() });
const funder = createWalletClient({ account: privateKeyToAccount(env.ADMIN_PK), chain: CELO_SEPOLIA.chain, transport: http() });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const celoOf = (a) => pub.getBalance({ address: a });
const usdcOf = (a) => pub.readContract({ address: USDC, abi: erc20Abi, functionName: "balanceOf", args: [a] });
const until = async (read, want, ms = 60000) => { const end = Date.now() + ms; let v; do { v = await read(); if (want(v)) return v; await sleep(2500); } while (Date.now() < end); return v; };
let failed = 0; const t0 = Date.now();
const ok = (name, cond, extra = "") => { if (!cond) failed++; console.log(`${((Date.now() - t0) / 1000).toFixed(0).padStart(4)}s ${cond ? "PASS" : "FAIL"} ${name} ${extra}`); };
const api = async (path, body) => (await fetch(BASE + path, body ? { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) } : undefined)).json();
const said = async (page) => (await page.getByRole("alert").first().textContent({ timeout: 1500 }).catch(() => "")) || "";

const browser = await chromium.launch({ executablePath: "/Applications/Brave Browser.app/Contents/MacOS/Brave Browser", headless: true });
try {
  const made = await api("/api/trips", { city: "Lagos", check_in: "2026-12-12", check_out: "2026-12-14", travellers: 2, deposit: 0.5, room: { hotel: "Nobleone Hotel Ltd", room: "Double Room", total: 60, totalText: "US$60", cancellation: "Free cancellation before Dec 11" } });
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } }); const page = await ctx.newPage();
  const cdp = await ctx.newCDPSession(page); await cdp.send("WebAuthn.enable");
  await cdp.send("WebAuthn.addVirtualAuthenticator", { options: { protocol: "ctap2", transport: "internal", hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true } });
  page.on("pageerror", (e) => console.log("   page error:", String(e.message).slice(0, 200)));
  await page.goto(`${BASE}/t/${made.id}`, { waitUntil: "networkidle" });
  await page.getByPlaceholder(/Your name/).fill("Traveller");
  await page.getByRole("button", { name: /Join with a passkey/ }).click();
  ok("joins with a passkey", await page.getByText("Fund it, then give a key.").first().waitFor({ state: "visible", timeout: 90000 }).then(() => true).catch(() => false));
  const wallet = (await api(`/api/trips/${made.id}`)).trip.members[0].wallet; console.log("     wallet", wallet);
  const box = page.getByLabel("Address to send what is left to"), ask = page.getByRole("button", { name: /Send what's left to this address/ });
  ok("the Leftovers row is there for the wallet's owner", await box.isVisible());

  // refusals that need no money
  await box.fill("not-an-address"); await ask.click();
  ok("a non-address is refused", /not a wallet address/.test(await said(page)), `"${(await said(page)).slice(0, 80)}"`);
  await box.fill(wallet); await ask.click(); await sleep(800);
  ok("the wallet's own address is refused", /own address/.test(await said(page)));
  const dest1 = privateKeyToAccount(generatePrivateKey()).address;
  await box.fill(dest1); await ask.click(); await sleep(6000);
  ok("an empty wallet is refused in plain words", /empty|smaller than the cost/.test(await said(page)), `"${(await said(page)).slice(0, 110)}"`);

  // CELO only
  await pub.waitForTransactionReceipt({ hash: await funder.sendTransaction({ to: wallet, value: parseEther("1.3") }) });
  await until(() => celoOf(wallet), (v) => v > 0n);
  ok("the page sees the test CELO", await page.getByText(/1\.30 CELO in the wallet/).first().waitFor({ state: "visible", timeout: 40000 }).then(() => true).catch(() => false));
  await box.fill(dest1); await ask.click();
  const line1 = await page.getByText(/^This sends/).first().textContent({ timeout: 60000 }).catch(() => "");
  const planned1 = Number((/([\d.]+) CELO to/.exec(line1) || [])[1]);
  ok("the page shows what would be sent before anything is signed", planned1 > 0 && (await celoOf(dest1)) === 0n, `"${line1}"`);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/withdraw-1-confirm.png` });
  await page.getByRole("button", { name: /Yes, send it/ }).click();
  const sent1 = await page.getByText(/^Sent .* to 0x/).first().waitFor({ state: "visible", timeout: 150000 }).then(() => true).catch(() => false);
  ok("the page reports the transfer", sent1, sent1 ? "" : `"${(await said(page)).slice(0, 200)}"`);
  const hash1 = await page.locator('a:has-text("transaction")').last().getAttribute("href").catch(() => null);
  const got1 = await until(() => celoOf(dest1), (v) => v > 0n), left1 = await celoOf(wallet);
  ok("the new address received the CELO the page promised", Math.abs(Number(formatUnits(got1, 18)) - planned1) < 0.0001, `received ${formatUnits(got1, 18)} · wallet keeps ${formatUnits(left1, 18)} · ${hash1}`);
  console.log(`     fee and registry cost actually taken: ${(1.3 - Number(formatUnits(got1, 18)) - Number(formatUnits(left1, 18))).toFixed(6)} CELO (the page set aside ${(1.3 - planned1).toFixed(6)})`);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/withdraw-2-sent.png` });

  if (process.env.STABLE) {
    // Pass the kept test wallets' USDC to this wallet (fee in CELO), then send it out from the page.
    const client = createClient({ chains: [CELO_SEPOLIA], appCode: ["celo_4547734d6ff4"], agentIdentity: false });
    const kept = JSON.parse(fs.readFileSync(new URL("../.data/test-wallets.json", import.meta.url), "utf8"));
    for (const [name, k] of Object.entries(kept)) {
      const have = await usdcOf(k.address); if (have === 0n) continue;
      if ((await celoOf(k.address)) < parseEther("0.6")) { await pub.waitForTransactionReceipt({ hash: await funder.sendTransaction({ to: k.address, value: parseEther("0.6") }) }); await until(() => celoOf(k.address), (v) => v >= parseEther("0.6")); }
      const r = await client.execute({ wallet: { address: k.address }, signer: signerFromPasskey(k.credential), feeToken: NATIVE_TOKEN, agentIdentity: false,
        calls: [{ to: USDC, data: encodeFunctionData({ abi: erc20Abi, functionName: "transfer", args: [wallet, have] }) }] }).catch((e) => ({ status: "ERR " + String(e.message).slice(0, 140) }));
      console.log(`     ${name} passed on ${formatUnits(have, 6)} test USDC: ${r.status}`);
    }
    const usdc = await until(() => usdcOf(wallet), (v) => v > 0n, 30000);
    if (usdc === 0n) ok("test USDC reached the wallet (needed for the stablecoin check)", false);
    else {
      if ((await celoOf(wallet)) < parseEther("0.7")) await pub.waitForTransactionReceipt({ hash: await funder.sendTransaction({ to: wallet, value: parseEther("0.7") }) });
      await page.getByText(new RegExp(`${Number(formatUnits(usdc, 6)).toFixed(2)} USDC and`)).first().waitFor({ state: "visible", timeout: 40000 }).catch(() => {});
      await sleep(9000); // let the page's balance reading catch up with the CELO top-up
      const dest2 = privateKeyToAccount(generatePrivateKey()).address;
      await box.fill(dest2); await ask.click();
      const line2 = await page.getByText(/^This sends/).first().textContent({ timeout: 60000 }).catch(() => "");
      const planned2 = Number((/([\d.]+) USDC/.exec(line2) || [])[1] ?? 0), feeIn = (/([A-Z]+), is taken/.exec(line2) || [])[1];
      ok("with USDC in the wallet the page plans a stablecoin transfer", planned2 > 0, `"${line2}"`);
      await page.getByRole("button", { name: /Yes, send it/ }).click();
      const sent2 = await page.getByText(new RegExp(`^Sent .* to ${dest2.slice(0, 6)}`)).first().waitFor({ state: "visible", timeout: 150000 }).then(() => true).catch(() => false);
      ok("the page reports the second transfer", sent2, sent2 ? "" : `"${(await said(page)).slice(0, 200)}"`);
      const hash2 = await page.locator('a:has-text("transaction")').last().getAttribute("href").catch(() => null);
      const got2 = await until(() => usdcOf(dest2), (v) => v > 0n);
      ok(`the new address received the USDC the page promised (fee paid in ${feeIn})`, Math.abs(Number(formatUnits(got2, 6)) - planned2) < 0.006, `received ${formatUnits(got2, 6)} USDC and ${formatUnits(await celoOf(dest2), 18)} CELO · wallet keeps ${formatUnits(await usdcOf(wallet), 6)} USDC, ${formatUnits(await celoOf(wallet), 18)} CELO · ${hash2}`);
    }
  }
} finally { await browser.close(); }
console.log(failed ? `\n${failed} check(s) failed` : "\nAll checks passed");
process.exit(failed ? 1 : 0);
