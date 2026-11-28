// Read-only: what a traveller's first key would cost on Celo mainnet. Nothing is signed or sent.
import { createClient, CELO, createHeadlessPasskey, createPrivateKeySigner, feeCurrencies } from "@altananetwork/sdk";
import { createPublicClient, http, erc20Abi } from "viem";
const pub = createPublicClient({ chain: CELO.chain, transport: http() });
const TOKENS = { "USD₮": "0x48065fbBE25f71C9282ddf5e1cD6D6A887483D5e", USDC: "0xcebA9300f2b948710d2653dD7B07f33A8B32118C" };
for (const [n, a] of Object.entries(TOKENS)) console.log(n, a, "on-chain symbol:", await pub.readContract({ address: a, abi: erc20Abi, functionName: "symbol" }), "decimals:", await pub.readContract({ address: a, abi: erc20Abi, functionName: "decimals" }));
const client = createClient({ chains: [CELO], appCode: ["celo_4547734d6ff4"], agentIdentity: false });
const signer = createHeadlessPasskey(); const wallet = await client.createWallet({ signer });
const agent = createPrivateKeySigner(); const pubOnly = { type: "privateKey", address: agent.address, publicKey: agent.publicKey, signDigest: async () => { throw new Error("no"); } };
for (const [n, a] of Object.entries(TOKENS)) {
  const q = await client.quoteGrantSession({ wallet, signer, sessionSigner: pubOnly, feeToken: a, expiry: Math.floor(Date.now() / 1000) + 7 * 86400, permissions: { calls: [{ to: a, signature: "transfer(address,uint256)" }], spend: [{ token: a, limit: 1_250_000n, period: "day" }] } }).catch((e) => ({ err: String(e.message).slice(0, 300) }));
  if (q.err) { console.log(n, "quote error:", q.err); continue; }
  let token = 0, celo = 0; for (const l of q.lines) for (const x of l.needs ?? []) { if (/^0x0{40}$/.test(x.token)) celo += Number(x.amount) / 1e18; else token += Number(x.amount) / 1e6; }
  if (process.env.RAW) console.log(JSON.stringify(q, (k, v) => (typeof v === "bigint" ? v.toString() : v)).slice(0, 1500));
  console.log(`first key, fee in ${n}: about ${token.toFixed(4)} ${n} and ${celo.toFixed(2)} CELO`, "complete:", q.complete);
}
