// Test of the x402 flight-search purchase against the running dev server, on Celo Sepolia.
// The organiser's wallet (an in-memory passkey) gives the agent its usual key; the agent is refused until the
// wallet allows that key to pay for data; then it buys one flight search from buy's sandbox and Celo's
// facilitator settles it. Test funds only. Needs spike/.env (ADMIN_PK holds test CELO) and `npx next dev -p 3210`.
// If the wallet is short of test USDC it asks buy's sandbox faucet for 1 (no account needed, capped per day).
import fs from "node:fs";
import { createClient, CELO_SEPOLIA, NATIVE_TOKEN, buildSetCheckerApprovalCall, createHeadlessPasskey, keyHashForSessionOrKey, signerFromPasskey } from "@altananetwork/sdk";
import { createPublicClient, createWalletClient, http, erc20Abi, formatUnits, parseAbiItem, parseEther } from "viem";
import { privateKeyToAccount } from "viem/accounts";

const BASE = process.env.BASE ?? "http://localhost:3210";
const env = Object.fromEntries(fs.readFileSync(new URL("../spike/.env", import.meta.url), "utf8").trim().split("\n").map((l) => l.split("=")));
const USDC = "0x01C5C0122039549AD1493B8220cABEdD739BC44E", TAG = "celo_4547734d6ff4", BUY = "0x20faAca5F980E29639A0FCC6dcA6988E18ed333B", FACILITATOR = "0x0d74D5Cefd2e7F24E623330ebE3d8D4cB45fFB48";
const pub = createPublicClient({ chain: CELO_SEPOLIA.chain, transport: http() });
const funder = createWalletClient({ account: privateKeyToAccount(env.ADMIN_PK), chain: CELO_SEPOLIA.chain, transport: http() });
const client = createClient({ chains: [CELO_SEPOLIA], appCode: [TAG], agentIdentity: false });
const bal = async (a) => ({ usdc: Number(formatUnits(await pub.readContract({ address: USDC, abi: erc20Abi, functionName: "balanceOf", args: [a] }), 6)), celo: Number(formatUnits(await pub.getBalance({ address: a }), 18)) });
const api = async (path, body) => { const r = await fetch(BASE + path, body ? { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) } : undefined); return { status: r.status, ...(await r.json()) }; };
let failed = 0; const t0 = Date.now();
const ok = (name, cond, extra = "") => { if (!cond) failed++; console.log(`${((Date.now() - t0) / 1000).toFixed(0).padStart(4)}s ${cond ? "PASS" : "FAIL"} ${name} ${extra}`); };

const store = new URL("../.data/test-wallets.json", import.meta.url);
const saved = fs.existsSync(store) ? JSON.parse(fs.readFileSync(store, "utf8")) : {};
if (!saved.organiser) { const signer = createHeadlessPasskey(); const w = await client.createWallet({ signer }); saved.organiser = { address: w.address, credential: signer.credential }; fs.mkdirSync(new URL("../.data/", import.meta.url), { recursive: true }); fs.writeFileSync(store, JSON.stringify(saved), { mode: 0o600 }); }
const org = { address: saved.organiser.address, signer: signerFromPasskey(saved.organiser.credential) };
let b = await bal(org.address);
if (b.celo < 0.5) await funder.sendTransaction({ to: org.address, value: parseEther("0.3") }).then((hash) => pub.waitForTransactionReceipt({ hash })).catch(() => console.log("the test funder is short of test CELO; carrying on with what the wallet has"));
if (b.usdc < 0.05) { const f = await (await fetch("https://gateway.usebuy.ai/v1/sandbox/fund", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ address: org.address }) })).json(); console.log("sandbox faucet:", f.amount ?? f.error, f.alreadyFunded ? "(already funded today)" : ""); await new Promise((r) => setTimeout(r, 6000)); }
b = await bal(org.address); console.log("organiser wallet", org.address, b);
if (b.usdc < 0.03) { console.log("NOT RUN: the wallet has no test USDC to pay with."); process.exit(2); }

// RESUME=<trip id> picks up a trip from an earlier run of this test (read from the local file store), so the key is not paid for twice.
let id, T, jo, m;
if (process.env.RESUME) {
  const t = JSON.parse(fs.readFileSync(new URL("../.data/trips.json", import.meta.url), "utf8")).find((x) => x.id === process.env.RESUME);
  const mem = t.members.find((x) => x.role === "organiser");
  id = t.id; T = t.organiserToken; m = mem; jo = { memberId: mem.id, memberToken: mem.token };
  ok("resuming a trip whose key the wallet still holds", (await api(`/api/trips/${id}/key`, { memberId: jo.memberId, token: jo.memberToken })).trip.members[0].key === "granted", id);
} else {
  const made = await api("/api/trips", { city: "Lagos", check_in: "2026-12-12", check_out: "2026-12-14", travellers: 2, deposit: 0.5, room: { hotel: "Nobleone Hotel Ltd", room: "Double Room", total: 60, totalText: "US$60", cancellation: "Free cancellation until Dec 10" } });
  id = made.id; T = made.organiserToken;
  jo = await api(`/api/trips/${id}/join`, { name: "Organiser", wallet: org.address, organiserToken: T });
  m = jo.trip.members.find((x) => x.id === jo.memberId);
  ok("open a trip and take the organiser's place", made.status === 200 && jo.status === 200 && m.role === "organiser", id);
  ok("no key yet: the price is refused", (await api(`/api/trips/${id}/flights-price`, { organiserToken: T, origin: "ABV", destination: "LOS" })).status === 409);
  ok("a stranger cannot ask or pay", (await api(`/api/trips/${id}/flights-price`, { organiserToken: "nope", origin: "ABV", destination: "LOS" })).status === 403 && (await api(`/api/trips/${id}/flights`, { organiserToken: "nope", origin: "ABV", destination: "LOS", maxPrice: 0.023 })).status === 403);

  // The same grant the page makes: transfer() on the stablecoin only, daily cap, expiry.
  const agent = { type: "privateKey", address: m.agentAddress, publicKey: m.agentPublicKey, signDigest: async () => { throw new Error("the agent's secret is not in the browser"); } };
  const g = await client.grantSession({ wallet: { address: org.address }, signer: org.signer, sessionSigner: agent, feeToken: USDC, expiry: m.expiry,
    permissions: { calls: [{ to: USDC, signature: "transfer(address,uint256)" }], spend: [{ token: USDC, limit: BigInt(m.cap), period: "day" }] } });
  ok("organiser gives the agent its usual key", g.status === "granted", g.transactionHash ?? "");
  ok("server sees the key on-chain", (await api(`/api/trips/${id}/key`, { memberId: jo.memberId, token: jo.memberToken })).trip.members[0].key === "granted");
}

const q1 = await api(`/api/trips/${id}/flights-price`, { organiserToken: T, origin: "ABV", destination: "LOS" });
ok("the seller's price is read without paying", q1.status === 200 && q1.flightQuote?.price > 0 && q1.flightQuote.price <= 0.05 && q1.flightQuote.seller.toLowerCase() === BUY.toLowerCase(), JSON.stringify(q1.flightQuote ?? q1.error));
const fresh = q1.flightQuote?.allowed === false; // false on a resumed trip whose wallet already allowed it
if (fresh) ok("the wallet has not allowed data payments yet", true); else console.log("     (resumed: the wallet already allows data payments, so the two refusal checks and the approval are skipped)");
ok("bad airport codes are refused", (await api(`/api/trips/${id}/flights-price`, { organiserToken: T, origin: "LAGOS", destination: "LOS" })).status === 400);
if (fresh) {
  const before = await bal(org.address);
  const no = await api(`/api/trips/${id}/flights`, { organiserToken: T, origin: "ABV", destination: "LOS", maxPrice: q1.flightQuote.price });
  ok("paying before the wallet allows it is refused, and nothing leaves", no.status === 409 && (await bal(org.address)).usdc === before.usdc, no.error);
}
ok("a lower agreed price is refused", (await api(`/api/trips/${id}/flights`, { organiserToken: T, origin: "ABV", destination: "LOS", maxPrice: 0.001 })).status === 409);

if (fresh) {
  // What "Let the key pay for data" does in the browser, signed by the wallet's passkey. Its relay fee is paid in test CELO when the wallet has plenty, to keep the test USDC for the payment.
  const call = buildSetCheckerApprovalCall({ wallet: org.address, keyHash: keyHashForSessionOrKey(m.agentPublicKey), checker: USDC, isApproved: true });
  const feeIn = (await bal(org.address)).celo > 0.6 ? NATIVE_TOKEN : USDC;
  const a = await client.execute({ wallet: { address: org.address }, signer: org.signer, calls: [call], feeToken: feeIn, agentIdentity: false });
  ok("the wallet allows this key to pay for data", a.status === "CONFIRMED", a.transactionHash ?? a.status);
}
const q2 = await api(`/api/trips/${id}/flights-price`, { organiserToken: T, origin: "ABV", destination: "LOS" });
ok("the server reads that from the chain", q2.flightQuote?.allowed === true);

const mid = await bal(org.address);
const paid = await api(`/api/trips/${id}/flights`, { organiserToken: T, origin: "ABV", destination: "LOS", maxPrice: q2.flightQuote.price });
const f = paid.trip?.flights;
ok("the agent pays over x402 and gets the search", paid.status === 200 && !!f, paid.error ?? JSON.stringify({ price: f?.price, tx: f?.tx, found: f?.found, cheapest: f?.cheapest, codes: f?.codes }));
if (f?.tx) {
  const r = await pub.waitForTransactionReceipt({ hash: f.tx }); const tx = await pub.getTransaction({ hash: f.tx });
  const moved = r.logs.filter((l) => l.address.toLowerCase() === USDC.toLowerCase() && l.topics[0] === "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef").map((l) => ({ from: "0x" + l.topics[1].slice(26), to: "0x" + l.topics[2].slice(26), amount: Number(BigInt(l.data)) / 1e6 }));
  ok("on-chain: the wallet paid buy exactly the price", r.status === "success" && moved.some((x) => x.from.toLowerCase() === org.address.toLowerCase() && x.to.toLowerCase() === BUY.toLowerCase() && Math.abs(x.amount - f.price) < 1e-9), JSON.stringify(moved));
  ok("on-chain: Celo's facilitator sent the settlement", tx.from.toLowerCase() === FACILITATOR.toLowerCase(), tx.from);
  const after = await bal(org.address);
  ok("the wallet is down by the price and nothing more", Math.abs(mid.usdc - after.usdc - f.price) < 1e-9, `${mid.usdc} -> ${after.usdc}`);
  console.log("     tag on the settlement:", JSON.stringify(f.codes), "(the facilitator sends it, so none is expected)");
}
ok("the public trip shows the result and no secrets", !!(await api(`/api/trips/${id}`)).trip.flights && !JSON.stringify((await api(`/api/trips/${id}`)).trip).includes("agentKey"));
console.log(failed ? `\n${failed} FAILED` : "\nall passed", "| trip", `${BASE}/t/${id}`);
process.exit(failed ? 1 : 0);
