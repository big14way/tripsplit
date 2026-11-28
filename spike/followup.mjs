// Does a key keep working after a refused attempt? Fresh key on bro's wallet, cap 1 USDC/day.
import fs from "node:fs";
import { createClient, CELO_SEPOLIA, signerFromPrivateKey } from "@altananetwork/sdk";
import { verifyTx } from "@celo/attribution-tags";
import { createPublicClient, http, encodeFunctionData, erc20Abi, formatUnits } from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
let envTxt = fs.readFileSync(new URL(".env", import.meta.url), "utf8").trim();
if (!envTxt.includes("AGENT_KEY_BRO2=")) { envTxt += "\nAGENT_KEY_BRO2=" + generatePrivateKey(); fs.writeFileSync(new URL(".env", import.meta.url), envTxt + "\n", { mode: 0o600 }); }
const env = Object.fromEntries(envTxt.split("\n").map((l) => l.split("=")));
const USDC = "0x01C5C0122039549AD1493B8220cABEdD739BC44E", RPC = "https://forno.celo-sepolia.celo-testnet.org";
const chain = { id: 11142220, name: "Celo Sepolia", nativeCurrency: { name: "CELO", symbol: "CELO", decimals: 18 }, rpcUrls: { default: { http: [RPC] } } };
const pub = createPublicClient({ chain, transport: http(RPC) });
const me = privateKeyToAccount(env.ADMIN_PK).address;
const usdc = async (a) => Number(formatUnits(await pub.readContract({ address: USDC, abi: erc20Abi, functionName: "balanceOf", args: [a] }), 6));
const xfer = (amt) => ({ to: USDC, data: encodeFunctionData({ abi: erc20Abi, functionName: "transfer", args: [me, amt] }) });
const client = createClient({ chains: [CELO_SEPOLIA], appCode: ["celo_4547734d6ff4"], agentIdentity: false });
const admin = signerFromPrivateKey(env.BRO_PK); const wallet = await client.createWallet({ signer: admin });
console.log("bro start USDC", await usdc(wallet.address));
const session = await client.grantSession({ wallet, signer: admin, sessionSigner: signerFromPrivateKey(env.AGENT_KEY_BRO2),
  permissions: { calls: [{ to: USDC, signature: "transfer(address,uint256)" }], spend: [{ token: USDC, limit: 1_000_000n, period: "day" }] },
  expiry: Math.floor(Date.now() / 1000) + 7200, feeToken: USDC });
console.log("grant", session.status, session.transactionHash, "USDC", await usdc(wallet.address));
async function tryIt(label, amt) {
  const b = await usdc(wallet.address);
  try { const r = await client.execute({ session, calls: [xfer(amt)], feeToken: USDC });
    const v = r.transactionHash ? await verifyTx({ client: pub, hash: r.transactionHash }) : null;
    await new Promise((r) => setTimeout(r, 2500));
    console.log(label, "->", r.status, r.transactionHash ?? "", "codes", v?.codes, "credited", v?.sender, "spent", +(b - await usdc(wallet.address)).toFixed(4));
  } catch (e) { console.log(label, "-> THREW:", String(e?.message || e).slice(0, 1500)); }
}
await tryIt("1. 0.05 transfer", 50_000n);
await tryIt("2. 5 USDC transfer (over cap)", 5_000_000n);
await tryIt("3. 0.05 transfer right after a refusal", 50_000n);
await tryIt("4. 0.05 transfer (would pass 1 USDC cap incl. fees?)", 50_000n);
await tryIt("5. 0.05 transfer", 50_000n);
console.log("bro end USDC", await usdc(wallet.address));
