// Read-only: what the relay would charge a given mainnet wallet for giving the agent its key. Nothing is signed or sent.
//   node scripts/quote-wallet.mjs <trip id> [site]
import { createClient, CELO, createHeadlessPasskey } from "@altananetwork/sdk";
const [id, site = "https://tripsplithq.vercel.app"] = process.argv.slice(2);
const USDT = "0x48065fbBE25f71C9282ddf5e1cD6D6A887483D5e";
const { trip } = await (await fetch(`${site}/api/trips/${id}`)).json();
const client = createClient({ chains: [CELO], appCode: ["celo_4547734d6ff4"], agentIdentity: false });
const show = (q) => JSON.stringify(q, (k, v) => (typeof v === "bigint" ? v.toString() : v));
for (const m of trip.members) {
  const sessionSigner = { type: "privateKey", address: m.agentAddress, publicKey: m.agentPublicKey, signDigest: async () => { throw new Error("no"); } };
  const base = { wallet: { address: m.wallet }, signer: createHeadlessPasskey(), sessionSigner, expiry: m.expiry, permissions: { calls: [{ to: USDT, signature: "transfer(address,uint256)" }], spend: [{ token: USDT, limit: BigInt(m.cap), period: "day" }] } };
  for (const [label, feeToken] of [["fee in USD₮", USDT], ["fee in whatever the wallet holds", undefined]]) {
    const q = await client.quoteGrantSession({ ...base, ...(feeToken ? { feeToken } : {}) }).catch((e) => ({ err: String(e.message).slice(0, 300) }));
    console.log(`${m.role} ${m.wallet.slice(0, 8)} | ${label}:`, q.err ? "ERROR " + q.err : show(q).slice(0, 1400));
  }
}
