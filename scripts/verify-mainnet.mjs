// Check TripSplit's Celo mainnet claims yourself. No keys, no wallet, no account: it only reads public RPCs.
//   npm install && npm run verify
// Some public Celo nodes no longer serve receipts for older blocks, so each read is tried on several nodes in turn.
// CELO_RPC=<url> puts a node of your choice first.
import { createPublicClient, http, formatUnits } from "viem";
import { celo } from "viem/chains";
import { verifyTx } from "@celo/attribution-tags";
import { accountHasKey, keyHashForSessionOrKey } from "@altananetwork/sdk";

const TAG = "celo_4547734d6ff4", USDT = "0x48065fbBE25f71C9282ddf5e1cD6D6A887483D5e";
const ORGANISER = "0x598E5A193926Ed6d18Dc0173b1f78Bd223348D87", TRAVELLER = "0x85492417180D9B587f6eAA6dE9652a756b1ba040";
const REGISTRY = "0x8004a169fb4a3325136eb29fa0ceb6d2e539a432", FACILITATOR = "0x0d74D5Cefd2e7F24E623330ebE3d8D4cB45fFB48", BUY = "0x20faAca5F980E29639A0FCC6dcA6988E18ed333B";
const TX = {
  identity: "0xed37e0c22c893b5f6a52ace61af44837ee2d7f7d1b97aa9ffb6cc18f6eb3b7f8",
  collect: "0x0544c12d67f8389e19d3f037e858ee40d8475f5c7c298f9670a576575431f884",
  refund: "0xfd68f2490936a1e26e237e779698d37996e1fa10b1c372b3d73409feaced1f62",
  x402: "0x12c9b94f383f9d389428fb4d7addf44d94eb0401497e400708754ddc0e7acca0",
  revoke: "0x3ef9619f6457799182aa4c42d2e9468e14cf0309cfe64e5788ec7d5eb2240dce",
};

const NODES = [process.env.CELO_RPC, "https://forno.celo.org", "https://rpc.ankr.com/celo", "https://celo-rpc.publicnode.com", "https://celo.drpc.org", "https://1rpc.io/celo"].filter(Boolean);
const clients = NODES.map((url) => createPublicClient({ chain: celo, transport: http(url, { timeout: 12_000, retryCount: 0 }) }));
/** Runs one read on each node in turn, twice round, until one gives an answer. */
async function read(what, fn) {
  let last;
  for (let round = 0; round < 2; round++) for (const c of clients) {
    try { const v = await fn(c); if (v !== null && v !== undefined) return v; } catch (e) { last = e; }
  }
  console.log(`FAIL  ${what}: none of ${NODES.length} public nodes answered${last ? "  (" + String(last.shortMessage ?? last.message).split("\n")[0] + ")" : ""}`);
  process.exit(1);
}
const T = "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";
const eq = (a, b) => String(a).toLowerCase() === String(b).toLowerCase();
let failed = 0; const ok = (name, cond, extra = "") => { if (!cond) failed++; console.log(`${cond ? "PASS" : "FAIL"}  ${name}${extra ? "  " + extra : ""}`); };
const moved = (r, from, to) => r.logs.filter((l) => eq(l.address, USDT) && l.topics[0] === T && eq("0x" + l.topics[1].slice(26), from) && eq("0x" + l.topics[2].slice(26), to)).map((l) => Number(formatUnits(BigInt(l.data), 6)));

const rc = Object.fromEntries(await Promise.all(Object.entries(TX).map(async ([k, hash]) => [k, await read(`receipt of the ${k} transaction`, (c) => c.getTransactionReceipt({ hash }))])));
for (const [k, r] of Object.entries(rc)) ok(`${k} transaction succeeded`, r.status === "success", `https://celoscan.io/tx/${TX[k]}`);

const mint = rc.identity.logs.find((l) => eq(l.address, REGISTRY) && l.topics[0] === T && l.topics.length === 4 && BigInt(l.topics[1]) === 0n);
ok("ERC-8004 registry minted agent #10172 to the organiser's wallet", !!mint && eq("0x" + mint.topics[2].slice(26), ORGANISER) && BigInt(mint.topics[3]) === 10172n);

for (const [k, from, to] of [["collect", TRAVELLER, ORGANISER], ["refund", ORGANISER, TRAVELLER]]) {
  const v = await read(`tag on the ${k} transaction`, (c) => verifyTx({ client: c, hash: TX[k] }));
  ok(`${k}: 0.50 USD₮ moved between the two wallets`, moved(rc[k], from, to).includes(0.5));
  ok(`${k}: Celo's attribution library reads the tag and credits the paying wallet`, !!v && v.codes.includes(TAG) && eq(v.sender, from), JSON.stringify(v?.codes));
}

const x = await read("the x402 transaction", (c) => c.getTransaction({ hash: TX.x402 }));
ok("x402: sent by Celo's x402 facilitator", eq(x.from, FACILITATOR), x.from);
ok("x402: 0.023 USD₮ went from the organiser's wallet to buy", moved(rc.x402, ORGANISER, BUY).includes(0.023));

ok("revoke: the traveller's wallet itself acted in that transaction", rc.revoke.logs.some((l) => eq(l.address, TRAVELLER)));
// Who holds the agent's key right now? The key's public half comes from the live trip record.
const trip = await fetch("https://tripsplithq.vercel.app/api/trips/7F_Lk3H9").then((r) => r.json()).then((j) => j.trip).catch(() => null);
if (!trip) console.log("SKIP  key state: the live site could not be reached for the agent's public keys");
else for (const m of trip.members) {
  const held = await read("key state", (c) => accountHasKey(c, m.wallet, keyHashForSessionOrKey(m.agentPublicKey)));
  if (m.role === "traveller") ok("revoke: the traveller's wallet no longer holds the agent's key", held === false);
  else console.log(`INFO  the organiser's wallet ${held ? "still holds" : "no longer holds"} the agent's key (it expires on 5 December 2026)`);
}
console.log(failed ? `\n${failed} check(s) failed` : "\nEvery check passed.");
process.exit(failed ? 1 : 0);
