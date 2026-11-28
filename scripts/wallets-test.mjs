// End-to-end test of the wallet side against the running dev server, on Celo Sepolia.
// It plays two browsers (organiser and one traveller) with in-memory passkeys, so no fingerprint prompt is needed.
// Needs spike/.env (ADMIN_PK: a funded test account) and `npx next dev -p 3210`.
import fs from "node:fs";
import { createClient, CELO_SEPOLIA, createHeadlessPasskey, signerFromPasskey } from "@altananetwork/sdk";
import { createPublicClient, createWalletClient, http, erc20Abi, formatUnits, parseEther } from "viem";
import { privateKeyToAccount } from "viem/accounts";

const BASE = process.env.BASE ?? "http://localhost:3210";
const env = Object.fromEntries(fs.readFileSync(new URL("../spike/.env", import.meta.url), "utf8").trim().split("\n").map((l) => l.split("=")));
const USDC = "0x01C5C0122039549AD1493B8220cABEdD739BC44E", TAG = "celo_4547734d6ff4";
const pub = createPublicClient({ chain: CELO_SEPOLIA.chain, transport: http() });
const funder = createWalletClient({ account: privateKeyToAccount(env.ADMIN_PK), chain: CELO_SEPOLIA.chain, transport: http() });
const client = createClient({ chains: [CELO_SEPOLIA], appCode: [TAG], agentIdentity: false });
const bal = async (a) => ({ usdc: Number(formatUnits(await pub.readContract({ address: USDC, abi: erc20Abi, functionName: "balanceOf", args: [a] }), 6)), celo: Number(formatUnits(await pub.getBalance({ address: a }), 18)) });
const api = async (path, body) => { const r = await fetch(BASE + path, body ? { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) } : undefined); return { status: r.status, ...(await r.json()) }; };
let failed = 0; const t0 = Date.now();
const ok = (name, cond, extra = "") => { if (!cond) failed++; console.log(`${((Date.now() - t0) / 1000).toFixed(0).padStart(4)}s ${cond ? "PASS" : "FAIL"} ${name} ${extra}`); };

// Two test wallets, kept between runs so the test network's one-time wallet fee is paid once.
const store = new URL("../.data/test-wallets.json", import.meta.url);
const saved = fs.existsSync(store) ? JSON.parse(fs.readFileSync(store, "utf8")) : {};
async function person(name) {
  if (!saved[name]) { const signer = createHeadlessPasskey(); const w = await client.createWallet({ signer }); saved[name] = { address: w.address, credential: signer.credential }; fs.mkdirSync(new URL("../.data/", import.meta.url), { recursive: true }); fs.writeFileSync(store, JSON.stringify(saved), { mode: 0o600 }); }
  const p = { name, address: saved[name].address, signer: signerFromPasskey(saved[name].credential) };
  const b = await bal(p.address);
  if (b.celo < 0.4) await pub.waitForTransactionReceipt({ hash: await funder.sendTransaction({ to: p.address, value: parseEther("0.45") }) });
  if (b.usdc < 2.2) await pub.waitForTransactionReceipt({ hash: await funder.writeContract({ address: USDC, abi: erc20Abi, functionName: "transfer", args: [p.address, 2_500_000n] }) });
  return p;
}
// What the page does in the browser: grant with only the agent's PUBLIC key in hand.
async function grant(p, m) {
  const agent = { type: "privateKey", address: m.agentAddress, publicKey: m.agentPublicKey, signDigest: async () => { throw new Error("the agent's secret is not in the browser"); } };
  const s = await client.grantSession({ wallet: { address: p.address }, signer: p.signer, sessionSigner: agent, feeToken: USDC, expiry: m.expiry,
    permissions: { calls: [{ to: USDC, signature: "transfer(address,uint256)" }], spend: [{ token: USDC, limit: BigInt(m.cap), period: "day" }] } });
  return s.status;
}
const mine = (trip, id) => trip.members.find((x) => x.id === id);

const org = await person("organiser"), trav = await person("traveller");
console.log("wallets", org.address, trav.address);
const made = await api("/api/trips", { city: "Lagos", check_in: "2026-12-12", check_out: "2026-12-14", travellers: 2, deposit: 0.5, room: { hotel: "Nobleone Hotel Ltd", room: "Double Room", total: 60, totalText: "US$60", cancellation: "Free cancellation before December 11, 2026" } });
ok("open a trip", made.status === 200 && made.id, made.id ?? made.error);
const id = made.id;
ok("a stranger cannot collect", (await api(`/api/trips/${id}/collect`, { organiserToken: "nope" })).status === 403);

const jo = await api(`/api/trips/${id}/join`, { name: "Organiser", wallet: org.address, organiserToken: made.organiserToken });
const jt = await api(`/api/trips/${id}/join`, { name: "Traveller", wallet: trav.address });
ok("organiser and traveller join", jo.status === 200 && jt.status === 200 && mine(jt.trip, jo.memberId).role === "organiser" && mine(jt.trip, jt.memberId).role === "traveller");
ok("the trip is then full", (await api(`/api/trips/${id}/join`, { name: "Extra", wallet: "0x00000000000000000000000000000000000000aa" })).status === 409);
ok("no secrets in the public trip", !JSON.stringify(jt.trip).includes("agentKey") && !JSON.stringify(jt.trip).includes("organiserToken") && !/"token"/.test(JSON.stringify(jt.trip)));
ok("key check before any grant says none", mine((await api(`/api/trips/${id}/key`, { memberId: jt.memberId, token: jt.memberToken })).trip, jt.memberId).key === "none");
ok("collect before a grant moves nothing", mine((await api(`/api/trips/${id}/collect`, { organiserToken: made.organiserToken })).trip, jt.memberId).money === "none");

ok("traveller grants the agent a limited key", (await grant(trav, mine(jt.trip, jt.memberId))) === "granted");
ok("server sees the key on-chain", mine((await api(`/api/trips/${id}/key`, { memberId: jt.memberId, token: jt.memberToken })).trip, jt.memberId).key === "granted");
ok("someone else cannot report for the traveller", (await api(`/api/trips/${id}/key`, { memberId: jt.memberId, token: "x".repeat(24) })).status === 403);

const before = { o: await bal(org.address), t: await bal(trav.address) };
const col = await api(`/api/trips/${id}/collect`, { organiserToken: made.organiserToken });
const tm = mine(col.trip, jt.memberId), tx = tm.txs.at(-1);
ok("agent collects the deposit", tm.money === "paid" && !!tx, tx?.hash ?? tm.note ?? col.error);
ok("tagged and credited to the traveller's wallet", !!tx?.codes?.includes(TAG) && tx?.creditedTo?.toLowerCase() === trav.address.toLowerCase(), JSON.stringify(tx?.codes));
const after = { o: await bal(org.address), t: await bal(trav.address) };
ok("organiser received 0.50", Math.abs(after.o.usdc - before.o.usdc - 0.5) < 1e-6, `traveller paid ${(before.t.usdc - after.t.usdc).toFixed(4)} (deposit + relay fee)`);
ok("a second collect does not charge twice", mine((await api(`/api/trips/${id}/collect`, { organiserToken: made.organiserToken })).trip, jt.memberId).txs.length === 1);
ok("refund without the organiser's key is refused", (await api(`/api/trips/${id}/refund`, { organiserToken: made.organiserToken })).status === 409);

ok("organiser grants the agent a key for refunds", (await grant(org, mine(col.trip, jo.memberId))) === "granted");
await api(`/api/trips/${id}/key`, { memberId: jo.memberId, token: jo.memberToken });
await api(`/api/trips/${id}/booking`, { organiserToken: made.organiserToken, status: "cancelled" });
const ref = await api(`/api/trips/${id}/refund`, { organiserToken: made.organiserToken });
const rm = mine(ref.trip, jt.memberId), rtx = rm.txs.at(-1);
ok("agent refunds the deposit from the organiser's wallet", rm.money === "refunded" && rtx?.kind === "refund", rtx?.hash ?? rm.note ?? ref.error);
ok("refund tagged and credited to the organiser's wallet", !!rtx?.codes?.includes(TAG) && rtx?.creditedTo?.toLowerCase() === org.address.toLowerCase());

const rv = await client.revokeSession({ wallet: { address: trav.address }, signer: trav.signer, session: tm.agentPublicKey, feeToken: USDC });
ok("traveller takes the key back", rv.status === "revoked");
ok("server sees the key is gone", mine((await api(`/api/trips/${id}/key`, { memberId: jt.memberId, token: jt.memberToken })).trip, jt.memberId).key === "revoked");
console.log("trip", `${BASE}/t/${id}`, "balances", JSON.stringify({ organiser: await bal(org.address), traveller: await bal(trav.address) }));
console.log(failed ? `${failed} FAILED` : "ALL PASSED"); process.exit(failed ? 1 : 0);
