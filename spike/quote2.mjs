import fs from "node:fs";
import { createClient, CELO, signerFromPrivateKey } from "@altananetwork/sdk";
const env = Object.fromEntries(fs.readFileSync(new URL(".env", import.meta.url), "utf8").trim().split("\n").map((l) => l.split("=")));
const USDT = "0x48065fbBE25f71C9282ddf5e1cD6D6A887483D5e";
const j = (x) => JSON.stringify(x, (k, v) => (typeof v === "bigint" ? v.toString() : v));
const client = createClient({ chains: [CELO], appCode: ["celo_4547734d6ff4"] });
const admin = signerFromPrivateKey(env.ADMIN_PK);
const wallet = await client.createWallet({ signer: admin });
try {
  const q = await client.quoteGrantSession({ wallet, signer: admin, register: false, permissions: { calls: [{ to: USDT }], spend: [{ token: USDT, limit: 2_000_000n, period: "day" }] }, expiry: Math.floor(Date.now() / 1000) + 3600, x402Tokens: [USDT], feeToken: USDT });
  console.log("register:false", j(q).slice(0, 1200));
} catch (e) { console.log("ERR", String(e?.shortMessage || e?.message || e).slice(0, 600)); }
