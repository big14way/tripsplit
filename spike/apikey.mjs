import { privateKeyToAccount } from "viem/accounts";
import fs from "node:fs";
const e = Object.fromEntries(fs.readFileSync(".env","utf8").trim().split("\n").map(l=>l.split("=")));
if (e.X402_API_KEY) { console.log("key already present"); process.exit(0); }
const acct = privateKeyToAccount(e.SELLER_PK);
const B = "https://x402.celo.org";
const { nonce } = await (await fetch(`${B}/api/keys/nonce`)).json();
const msg = `x402.celo.org wants you to create an x402 API key.\n\nAddress: ${acct.address}\nNonce: ${nonce}\n\nSigning this message proves you control this wallet. It costs no gas and sends no transaction.`;
const signature = await acct.signMessage({ message: msg });
const r = await fetch(`${B}/api/keys`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ address: acct.address, nonce, signature }) });
const j = await r.json();
if (!r.ok) { console.log("ERR", r.status, JSON.stringify(j)); process.exit(1); }
fs.appendFileSync(".env", `X402_API_KEY=${j.apiKey}\n`);
console.log("ok; prefix", j.apiKey.slice(0, 8), "balances", JSON.stringify(j.balances), "mainnetGrant", j.mainnetGrant);
