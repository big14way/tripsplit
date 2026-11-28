import { createClient, CELO_SEPOLIA, signerFromPrivateKey } from "@altananetwork/sdk";
import fs from "node:fs";
const e = Object.fromEntries(fs.readFileSync(".env","utf8").trim().split("\n").map(l=>l.split("=")));
const client = createClient({ chains: [CELO_SEPOLIA] });
const wallet = await client.createWallet({ signer: signerFromPrivateKey(e.ADMIN_PK) });
console.log("altana wallet", wallet.address);
console.log("fee currencies", JSON.stringify(await client.feeCurrencies?.() ?? "n/a", (k,v)=>typeof v==="bigint"?v.toString():v).slice(0,600));
