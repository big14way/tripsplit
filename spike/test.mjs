// End-to-end spike on Celo Sepolia:
// Altana wallet -> session key (cap, allowlist, expiry, x402) -> x402 payment via Celo facilitator
// -> tagged session transfer -> over-cap attempt -> revoke -> payment after revoke.
import fs from "node:fs";
import { createClient, CELO_SEPOLIA, signerFromPrivateKey, parseAttribution } from "@altananetwork/sdk";
import { verifyTx, fromDataSuffix } from "@celo/attribution-tags";
import { createPublicClient, http, encodeFunctionData, erc20Abi, formatUnits } from "viem";
import { privateKeyToAccount } from "viem/accounts";

const env = Object.fromEntries(fs.readFileSync(new URL(".env", import.meta.url), "utf8").trim().split("\n").map((l) => l.split("=")));
const USDC = "0x01C5C0122039549AD1493B8220cABEdD739BC44E";
const TAG = "celo_4547734d6ff4";
const RPC = "https://forno.celo-sepolia.celo-testnet.org";
const chain = { id: 11142220, name: "Celo Sepolia", nativeCurrency: { name: "CELO", symbol: "CELO", decimals: 18 }, rpcUrls: { default: { http: [RPC] } } };
const pub = createPublicClient({ chain, transport: http(RPC) });
const seller = privateKeyToAccount(env.SELLER_PK).address;
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);
const j = (x) => JSON.stringify(x, (k, v) => (typeof v === "bigint" ? v.toString() : v));
const usdc = async (a) => formatUnits(await pub.readContract({ address: USDC, abi: erc20Abi, functionName: "balanceOf", args: [a] }), 6);
const results = {};
async function step(name, fn) {
  try { const r = await fn(); results[name] = { ok: true, ...r }; log("PASS", name, j(r).slice(0, 400)); return r; }
  catch (e) { results[name] = { ok: false, error: String(e?.shortMessage || e?.message || e).slice(0, 400) }; log("FAIL", name, results[name].error); return null; }
}
async function tags(hash) {
  const tx = await pub.getTransaction({ hash });
  return { altanaParse: parseAttribution(tx.input)?.codes ?? null, celoVerifyTx: (await verifyTx({ client: pub, hash }))?.codes ?? null, celoSuffix: fromDataSuffix(tx.input)?.codes ?? null };
}

const client = createClient({ chains: [CELO_SEPOLIA], appCode: [TAG], agentIdentity: { name: "spike-agent", description: "Tech spike for Agents Open for Business" } });
const admin = signerFromPrivateKey(env.ADMIN_PK);
const wallet = await client.createWallet({ signer: admin });
log("wallet", wallet.address, "USDC", await usdc(wallet.address), "seller USDC", await usdc(seller));

const quote = await step("quoteGrantSession", async () => {
  const q = await client.quoteGrantSession({ wallet, signer: admin, permissions: { calls: [{ to: USDC }], spend: [{ token: USDC, limit: 500_000n, period: "day" }] }, expiry: Math.floor(Date.now() / 1000) + 3600, x402Tokens: [USDC] });
  return { quote: JSON.parse(j(q)) };
});

const session = await step("grantSession", async () => {
  const s = await client.grantSession({
    wallet, signer: admin,
    permissions: { calls: [{ to: USDC }], spend: [{ token: USDC, limit: 500_000n, period: "day" }] }, // 0.50 USDC/day, only USDC contract
    expiry: Math.floor(Date.now() / 1000) + 3600,
    x402Tokens: [USDC],
    feeToken: USDC,
  });
  if (s.status !== "granted") throw new Error("grant status " + s.status + " " + j(s.legs));
  results._session = s;
  return { status: s.status, tx: s.transactionHash, agentIdentities: s.agentIdentities, grantTags: s.transactionHash ? await tags(s.transactionHash) : null };
}).then(() => results._session);

if (session) {
  await step("x402 pay via Celo facilitator", async () => {
    const before = await usdc(seller);
    const res = await client.fetchWithX402({ session, url: "http://localhost:4021/quote" });
    const body = await res.text();
    const pr = res.headers.get("payment-response") || res.headers.get("x-payment-response");
    let settle = null; try { settle = pr ? JSON.parse(Buffer.from(pr, "base64").toString()) : null; } catch {}
    if (res.status !== 200) throw new Error(`status ${res.status} ${body.slice(0, 300)}`);
    await new Promise((r) => setTimeout(r, 4000));
    return { status: res.status, body, settleTx: settle?.transaction, sellerBefore: before, sellerAfter: await usdc(seller), settleTags: settle?.transaction ? await tags(settle.transaction) : null };
  });

  await step("session tagged transfer 0.01 USDC", async () => {
    const r = await client.execute({ session, calls: [{ to: USDC, data: encodeFunctionData({ abi: erc20Abi, functionName: "transfer", args: [seller, 10_000n] }) }], feeToken: USDC });
    if (r.status !== "CONFIRMED") throw new Error("status " + r.status + " code " + r.statusCode);
    return { tx: r.transactionHash, tags: await tags(r.transactionHash) };
  });

  await step("over-cap transfer 1 USDC is refused", async () => {
    try {
      const r = await client.execute({ session, calls: [{ to: USDC, data: encodeFunctionData({ abi: erc20Abi, functionName: "transfer", args: [seller, 1_000_000n] }) }], feeToken: USDC });
      if (r.status === "CONFIRMED") throw new Error("NOT REFUSED: " + r.transactionHash);
      return { refused: true, status: r.status, code: r.statusCode };
    } catch (e) { if (String(e.message).startsWith("NOT REFUSED")) throw e; return { refused: true, error: String(e.shortMessage || e.message).slice(0, 200) }; }
  });

  await step("call outside allowlist is refused", async () => {
    try {
      const r = await client.execute({ session, calls: [{ to: seller, value: 0n, data: "0x" }], feeToken: USDC });
      if (r.status === "CONFIRMED") throw new Error("NOT REFUSED: " + r.transactionHash);
      return { refused: true, status: r.status, code: r.statusCode };
    } catch (e) { if (String(e.message).startsWith("NOT REFUSED")) throw e; return { refused: true, error: String(e.shortMessage || e.message).slice(0, 200) }; }
  });

  await step("revokeSession", async () => {
    const r = await client.revokeSession({ wallet, signer: admin, session });
    return { r: JSON.parse(j(r)) };
  });

  await step("x402 pay after revoke is refused", async () => {
    try {
      const res = await client.fetchWithX402({ session, url: "http://localhost:4021/quote" });
      if (res.status === 200) throw new Error("NOT REFUSED: paid after revoke");
      return { refused: true, status: res.status, body: (await res.text()).slice(0, 200) };
    } catch (e) { if (String(e.message).startsWith("NOT REFUSED")) throw e; return { refused: true, error: String(e.shortMessage || e.message).slice(0, 200) }; }
  });
}

delete results._session;
fs.writeFileSync(new URL("results.json", import.meta.url), j(results));
log("done; wallet USDC", await usdc(wallet.address));
