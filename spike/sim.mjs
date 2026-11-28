// Group-trip simulation on Celo Sepolia. Three wallets (me, brother, girlfriend), one agent holding a
// limited key on each. Flow: fund -> each grants a capped key -> agent buys a flight search (x402) ->
// hotel paid by card off-chain (not simulated) -> agent collects each share -> limits -> revoke.
import fs from "node:fs";
import { createClient, CELO_SEPOLIA, signerFromPrivateKey } from "@altananetwork/sdk";
import { verifyTx, verifyIntents } from "@celo/attribution-tags";
import { createPublicClient, createWalletClient, http, encodeFunctionData, erc20Abi, formatUnits, parseEther } from "viem";
import { privateKeyToAccount } from "viem/accounts";

const env = Object.fromEntries(fs.readFileSync(new URL(".env", import.meta.url), "utf8").trim().split("\n").map((l) => l.split("=")));
const USDC = "0x01C5C0122039549AD1493B8220cABEdD739BC44E", TAG = "celo_4547734d6ff4", RPC = "https://forno.celo-sepolia.celo-testnet.org";
const chain = { id: 11142220, name: "Celo Sepolia", nativeCurrency: { name: "CELO", symbol: "CELO", decimals: 18 }, rpcUrls: { default: { http: [RPC] } } };
const pub = createPublicClient({ chain, transport: http(RPC) });
const j = (x) => JSON.stringify(x, (k, v) => (typeof v === "bigint" ? v.toString() : v));
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);
const bal = async (a) => ({ usdc: Number(formatUnits(await pub.readContract({ address: USDC, abi: erc20Abi, functionName: "balanceOf", args: [a] }), 6)), celo: Number(formatUnits(await pub.getBalance({ address: a }), 18)) });
const xfer = (to, amt) => ({ to: USDC, data: encodeFunctionData({ abi: erc20Abi, functionName: "transfer", args: [to, amt] }) });
const out = { steps: [], txs: [] };
async function tagOf(label, hash) {
  if (!hash) return null;
  const tx = await pub.getTransaction({ hash });
  let v = null; for (let i = 0; i < 3 && !v; i++) { v = await verifyTx({ client: pub, hash }); if (!v) await new Promise((r) => setTimeout(r, 1500)); }
  const intents = await verifyIntents({ client: pub, hash }).catch(() => null);
  const r = { label, hash, submittedBy: tx.from, to: tx.to, codes: v?.codes ?? null, creditedTo: v?.sender ?? null, intents: intents?.map((i) => ({ sender: i.sender, codes: i.attribution?.codes ?? null })) ?? null };
  out.txs.push(r); return r;
}
async function step(name, fn) {
  try { const r = await fn(); out.steps.push({ name, ok: true, ...r }); log("PASS", name, j(r).slice(0, 500)); return r; }
  catch (e) { const error = String(e?.shortMessage || e?.message || e).slice(0, 500); out.steps.push({ name, ok: false, error }); log("FAIL", name, error); return null; }
}
async function mustRefuse(name, fn) {
  return step(name, async () => {
    try { const r = await fn(); if (r?.status === "CONFIRMED" || r?.status === 200) throw new Error("NOT REFUSED " + j(r).slice(0, 200)); return { refused: true, how: String(r?.status ?? "") + " " + String(r?.statusCode ?? r?.body ?? "") }; }
    catch (e) { if (String(e.message).startsWith("NOT REFUSED")) throw e; return { refused: true, how: String(e.shortMessage || e.message).slice(0, 220) }; }
  });
}

const people = {
  me: { pk: env.ADMIN_PK, agentKey: env.AGENT_KEY_ME, cap: 1_000_000n },      // organiser: agent may spend 1 USDC/day on data
  bro: { pk: env.BRO_PK, agentKey: env.AGENT_KEY_BRO, cap: 3_500_000n },      // share 3 USDC + fees
  gf: { pk: env.GF_PK, agentKey: env.AGENT_KEY_GF, cap: 3_500_000n },
};
const agentClient = createClient({ chains: [CELO_SEPOLIA], appCode: [TAG], agentIdentity: { name: "trip-agent-sim", description: "Group trip agent simulation" } });
const friendClient = createClient({ chains: [CELO_SEPOLIA], appCode: [TAG], agentIdentity: false });
for (const [n, p] of Object.entries(people)) {
  p.client = n === "me" ? agentClient : friendClient;
  p.admin = signerFromPrivateKey(p.pk); p.wallet = await p.client.createWallet({ signer: p.admin }); p.addr = p.wallet.address;
}
const start = {}; for (const [n, p] of Object.entries(people)) start[n] = await bal(p.addr);
log("start", j(start));

// 1. Fund the two friends (testnet only: on mainnet they fund themselves, or they don't count as independent users)
await step("fund friends (test only)", async () => {
  const acct = privateKeyToAccount(env.ADMIN_PK); const w = createWalletClient({ account: acct, chain, transport: http(RPC) });
  const hashes = [];
  for (const n of ["bro", "gf"]) {
    const b = await bal(people[n].addr);
    if (b.celo < 0.55) { const h = await w.sendTransaction({ to: people[n].addr, value: parseEther("0.6") }); await pub.waitForTransactionReceipt({ hash: h }); hashes.push(h); }
    if (b.usdc < 5.5) { const h = await w.writeContract({ address: USDC, abi: erc20Abi, functionName: "transfer", args: [people[n].addr, 6_000_000n] }); await pub.waitForTransactionReceipt({ hash: h }); hashes.push(h); }
  }
  return { hashes };
});
const funded = {}; for (const [n, p] of Object.entries(people)) funded[n] = await bal(p.addr);
log("funded", j(funded));

// 2. Each person grants the agent a limited key: transfer() on USDC only, daily cap, 2 hour expiry
for (const [n, p] of Object.entries(people)) {
  await step(`${n}: grant agent key (cap ${formatUnits(p.cap, 6)} USDC/day, USDC transfer only, 2h)`, async () => {
    const before = await bal(p.addr);
    const s = await p.client.grantSession({ wallet: p.wallet, signer: p.admin, sessionSigner: signerFromPrivateKey(p.agentKey),
      permissions: { calls: [{ to: USDC, signature: "transfer(address,uint256)" }], spend: [{ token: USDC, limit: p.cap, period: "day" }] },
      expiry: Math.floor(Date.now() / 1000) + 7200, x402Tokens: n === "me" ? [USDC] : [], feeToken: USDC });
    if (s.status !== "granted") throw new Error("grant status " + s.status + " " + j(s.legs));
    p.session = s; const after = await bal(p.addr);
    return { tx: s.transactionHash, identity: s.agentIdentities?.map((a) => ({ status: a.status, agentId: a.agentId })) ?? null, tag: await tagOf(`${n} grant`, s.transactionHash), costUsdc: +(before.usdc - after.usdc).toFixed(4), costCelo: +(before.celo - after.celo).toFixed(4) };
  });
}

// 3. Agent buys a flight search from the organiser's wallet over x402 (Celo facilitator)
if (people.me.session) await step("agent: x402 flight search from my wallet ($0.023)", async () => {
  const res = await agentClient.fetchWithX402({ session: people.me.session, url: "http://localhost:4021/quote" });
  const body = await res.text(); if (res.status !== 200) throw new Error(`status ${res.status} ${body.slice(0, 300)}`);
  const pr = res.headers.get("payment-response") || res.headers.get("x-payment-response"); const settle = pr ? JSON.parse(Buffer.from(pr, "base64").toString()) : null;
  await new Promise((r) => setTimeout(r, 4000));
  return { status: res.status, settleTx: settle?.transaction, tag: await tagOf("x402 settlement", settle?.transaction) };
});

log("NOTE hotel is paid by card through Agent Vault (off-chain, not simulated). Total 9 USDC, 3 each; I fronted it.");

// 4. Agent collects each friend's share from their own wallet into mine
for (const n of ["bro", "gf"]) if (people[n].session) await step(`agent: collect ${n}'s 3 USDC share -> me`, async () => {
  const before = await bal(people[n].addr);
  const r = await friendClient.execute({ session: people[n].session, calls: [xfer(people.me.addr, 3_000_000n)], feeToken: USDC });
  if (r.status !== "CONFIRMED") throw new Error("status " + r.status + " code " + r.statusCode);
  const after = await bal(people[n].addr);
  return { tx: r.transactionHash, tag: await tagOf(`${n} share`, r.transactionHash), feeUsdc: +(before.usdc - after.usdc - 3).toFixed(4) };
});

// 5. Limits
if (people.bro.session) {
  await mustRefuse("agent: take 1 more USDC from bro (over his cap)", () => friendClient.execute({ session: people.bro.session, calls: [xfer(people.me.addr, 1_000_000n)], feeToken: USDC }));
  await mustRefuse("agent: approve() bro's USDC to itself (function not allowed)", () => friendClient.execute({ session: people.bro.session, calls: [{ to: USDC, data: encodeFunctionData({ abi: erc20Abi, functionName: "approve", args: [people.me.addr, 1_000_000n] }) }], feeToken: USDC }));
  await step("agent: small 0.05 USDC refund-style transfer from bro still inside cap", async () => {
    const r = await friendClient.execute({ session: people.bro.session, calls: [xfer(people.me.addr, 50_000n)], feeToken: USDC });
    if (r.status !== "CONFIRMED") throw new Error("status " + r.status + " code " + r.statusCode);
    return { tx: r.transactionHash, tag: await tagOf("bro small transfer", r.transactionHash) };
  });
}

// 6. Girlfriend revokes; the agent is stopped on her wallet only
if (people.gf.session) {
  await step("gf: revoke the agent's key", async () => {
    const before = await bal(people.gf.addr);
    const r = await friendClient.revokeSession({ wallet: people.gf.wallet, signer: people.gf.admin, session: people.gf.session });
    const after = await bal(people.gf.addr);
    return { status: r.status, tx: r.transactionHash, tag: await tagOf("gf revoke", r.transactionHash), costUsdc: +(before.usdc - after.usdc).toFixed(4), costCelo: +(before.celo - after.celo).toFixed(4) };
  });
  await mustRefuse("agent: move gf's money after revoke", () => friendClient.execute({ session: people.gf.session, calls: [xfer(people.me.addr, 100_000n)], feeToken: USDC }));
}
if (people.bro.session) await step("agent: bro's key still works after gf's revoke (0.01 USDC)", async () => {
  const r = await friendClient.execute({ session: people.bro.session, calls: [xfer(people.me.addr, 10_000n)], feeToken: USDC });
  if (r.status !== "CONFIRMED") throw new Error("status " + r.status + " code " + r.statusCode);
  return { tx: r.transactionHash, tag: await tagOf("bro after gf revoke", r.transactionHash) };
});

const end = {}; for (const [n, p] of Object.entries(people)) end[n] = await bal(p.addr);
out.addresses = Object.fromEntries(Object.entries(people).map(([n, p]) => [n, p.addr])); out.start = start; out.funded = funded; out.end = end;
fs.writeFileSync(new URL("sim-results.json", import.meta.url), j(out));
log("end", j(end));
