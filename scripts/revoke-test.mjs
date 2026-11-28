// Test on Celo Sepolia, against the running dev server: after a wallet takes its key back, the agent tries the old key
// and is refused, and the trip record keeps that answer. RESUME=<trip id> picks a local test trip whose organiser
// wallet (the in-memory passkey in .data/test-wallets.json) still holds the agent's key.
import fs from "node:fs";
import { createClient, CELO_SEPOLIA, NATIVE_TOKEN, signerFromPasskey } from "@altananetwork/sdk";
import { createPublicClient, http, erc20Abi, formatUnits } from "viem";
const BASE = process.env.BASE ?? "http://localhost:3210", USDC = "0x01C5C0122039549AD1493B8220cABEdD739BC44E";
const pub = createPublicClient({ chain: CELO_SEPOLIA.chain, transport: http() });
const client = createClient({ chains: [CELO_SEPOLIA], appCode: ["celo_4547734d6ff4"], agentIdentity: false });
const api = async (path, body) => { const r = await fetch(BASE + path, body ? { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) } : undefined); return { status: r.status, ...(await r.json()) }; };
let failed = 0; const t0 = Date.now();
const ok = (name, cond, extra = "") => { if (!cond) failed++; console.log(`${((Date.now() - t0) / 1000).toFixed(0).padStart(4)}s ${cond ? "PASS" : "FAIL"} ${name} ${extra}`); };
const saved = JSON.parse(fs.readFileSync(new URL("../.data/test-wallets.json", import.meta.url), "utf8"));
const t = JSON.parse(fs.readFileSync(new URL("../.data/trips.json", import.meta.url), "utf8")).find((x) => x.id === process.env.RESUME);
if (!t) { console.log("Set RESUME=<trip id> of a local test trip."); process.exit(2); }
const m = t.members.find((x) => x.role === "organiser"), id = t.id, who = { memberId: m.id, token: m.token };
const wallet = { address: saved.organiser.address }, signer = signerFromPasskey(saved.organiser.credential);
console.log("wallet", wallet.address, "USDC", formatUnits(await pub.readContract({ address: USDC, abi: erc20Abi, functionName: "balanceOf", args: [wallet.address] }), 6), "CELO", formatUnits(await pub.getBalance({ address: wallet.address }), 18));

let r = await api(`/api/trips/${id}/key`, who);
const already = r.trip?.members[0].key === "revoked"; // a second run on the same trip: the key is already gone
if (already) console.log("   the key was already taken back in an earlier run; checking what follows");
else {
ok("the wallet still holds the key before the test", r.trip?.members[0].key === "granted");
r = await api(`/api/trips/${id}/stopcheck`, who);
ok("no attempt is made while the key is live", r.status === 409, r.error ?? "");
// The fee is taken in whichever of the two the test wallet can afford.
let out = { status: "not tried" };
for (const feeToken of [USDC, NATIVE_TOKEN]) { out = await client.revokeSession({ wallet, signer, session: m.agentPublicKey, feeToken }).catch((e) => ({ status: "ERR " + String(e.message).slice(0, 160) })); if (out.status === "revoked") break; console.log("   fee in", feeToken === USDC ? "USDC" : "CELO", "->", out.status); }
ok("the wallet takes its key back", out.status === "revoked", `${out.status} ${out.transactionHash ?? ""}`);
}
r = await api(`/api/trips/${id}/key`, { ...who, expect: "revoked" }); let me = r.trip?.members[0];
ok("the server reads the wallet: key gone", me?.key === "revoked");
ok("the agent tried the old key straight away and was refused", me?.stopped?.refused === true, `| plain: ${me?.stopped?.plain} | said: ${me?.stopped?.said}`);
r = await api(`/api/trips/${id}/stopcheck`, { memberId: m.id, organiserToken: t.organiserToken }); me = r.trip?.members[0];
ok("asked again by the organiser: refused again", r.status === 200 && me?.stopped?.refused === true, `| at ${me?.stopped?.at}`);
r = await api(`/api/trips/${id}/stopcheck`, { memberId: m.id, token: "wrong-token-000000000000" });
ok("a stranger cannot ask for it", r.status === 403);
r = await api(`/api/trips/${id}`); ok("the public record shows the refusal and no secrets", r.trip.members[0].stopped?.refused === true && !("agentKey" in r.trip.members[0]) && !("token" in r.trip.members[0]));
console.log(failed ? `${failed} FAILED` : "all passed"); process.exit(failed ? 1 : 0);
