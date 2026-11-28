// Read-only: ask Altana what a session-key grant would cost on Celo mainnet. Sends nothing.
import fs from "node:fs";
import { createClient, CELO, signerFromPrivateKey } from "@altananetwork/sdk";
const env = Object.fromEntries(fs.readFileSync(new URL(".env", import.meta.url), "utf8").trim().split("\n").map((l) => l.split("=")));
const USDT = "0x48065fbBE25f71C9282ddf5e1cD6D6A887483D5e", USDC = "0xcebA9300f2b948710d2653dD7B07f33A8B32118C";
const j = (x) => JSON.stringify(x, (k, v) => (typeof v === "bigint" ? v.toString() : v), 1);
const client = createClient({ chains: [CELO], appCode: ["celo_4547734d6ff4"], agentIdentity: { name: "spike-agent", description: "quote only" } });
const admin = signerFromPrivateKey(env.ADMIN_PK);
const wallet = await client.createWallet({ signer: admin });
for (const [n, t] of [["USDT", USDT], ["USDC", USDC]]) {
  try {
    const q = await client.quoteGrantSession({ wallet, signer: admin, permissions: { calls: [{ to: t }], spend: [{ token: t, limit: 2_000_000n, period: "day" }] }, expiry: Math.floor(Date.now() / 1000) + 3600, x402Tokens: [t], feeToken: t });
    console.log(n, j(q));
  } catch (e) { console.log(n, "ERR", String(e?.shortMessage || e?.message || e).slice(0, 500)); }
}
