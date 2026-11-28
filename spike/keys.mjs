import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import fs from "node:fs";
if (!fs.existsSync(".env")) {
  const env = ["ADMIN_PK","SELLER_PK"].map(k=>`${k}=${generatePrivateKey()}`).join("\n")+"\n";
  fs.writeFileSync(".env", env, { mode: 0o600 });
}
const e = Object.fromEntries(fs.readFileSync(".env","utf8").trim().split("\n").map(l=>l.split("=")));
for (const k of ["ADMIN_PK","SELLER_PK"]) console.log(k.replace("_PK",""), privateKeyToAccount(e[k]).address);
