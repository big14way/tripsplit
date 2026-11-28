"use client";
// The traveller's side of the wallet, in their own browser. The wallet's only owner is a passkey on
// their device. The agent's secret key is never here: a grant needs only the agent's public key.
import { NATIVE_TOKEN, buildSetCheckerApprovalCall, createClient, keyHashForSessionOrKey, signerFromPasskey, type Client, type PasskeyCredential, type PasskeySigner, type Signer } from "@altananetwork/sdk";
import { encodeFunctionData, erc20Abi } from "viem";
import { DECIMALS, NETWORK, TAG, TOKEN } from "./chain";

export type MyWallet = { address: `0x${string}`; signer: PasskeySigner };
export type Terms = { agentPublicKey: string; agentAddress: string; cap: string; expiry: number };
const KEY = `tripsplit:wallet:${NETWORK.chainId}`;
let made: Client | null = null;
const client = () => (made ??= createClient({ chains: [NETWORK], appCode: [TAG], agentIdentity: false }));
const keep = (w: { address: string; signer: PasskeySigner }): MyWallet => {
  localStorage.setItem(KEY, JSON.stringify({ address: w.address, credential: w.signer.credential }));
  return { address: w.address as `0x${string}`, signer: w.signer };
};

export const passkeysWork = () => typeof window !== "undefined" && !!window.PublicKeyCredential;
/** The wallet this browser made earlier, if any. Nothing secret is stored: a passkey's private half stays in the device. */
export function loadWallet(): MyWallet | null {
  try { const s = JSON.parse(localStorage.getItem(KEY) ?? "null") as { address: `0x${string}`; credential: PasskeyCredential } | null; return s ? { address: s.address, signer: signerFromPasskey(s.credential) } : null; }
  catch { return null; }
}
export const makeWallet = async (name: string) => keep(await client().createPasskeyWallet({ name: `TripSplit · ${name}` }));
/** For someone who made a wallet on this site before, on this or a synced device. */
export const findWallet = async () => keep(await client().recoverFromPasskey());
export const forgetWallet = () => localStorage.removeItem(KEY);

export async function readBalances(address: string) {
  const b = await client().balances({ wallet: address as `0x${string}`, tokens: [TOKEN.address] });
  const t = b.tokens?.[0];
  return { token: t?.ok ? Number(t.raw) / 10 ** DECIMALS : 0, celo: Number(b.native) / 1e18 };
}

// The agent as the browser knows it: an address and a public key. It cannot sign anything from here.
const agentOf = (t: Terms): Signer => ({ type: "privateKey", address: t.agentAddress as `0x${string}`, publicKey: t.agentPublicKey as `0x${string}`, signDigest: async () => { throw new Error("The agent's key is not in this browser."); } });
const grantArgs = (w: MyWallet, t: Terms) => ({
  wallet: { address: w.address }, signer: w.signer, sessionSigner: agentOf(t), expiry: t.expiry, feeToken: TOKEN.address,
  permissions: { calls: [{ to: TOKEN.address, signature: "transfer(address,uint256)" }], spend: [{ token: TOKEN.address, limit: BigInt(t.cap), period: "day" as const }] },
});

/** What giving the key will cost this wallet, before anything is signed. */
export async function quoteKey(w: MyWallet, t: Terms) {
  const q = await client().quoteGrantSession(grantArgs(w, t));
  type Line = { value?: bigint; fee?: bigint; reason?: string; needs?: { token: string; amount: bigint }[] };
  let token = 0, celo = 0, feeKnown = false;
  for (const l of q.lines as Line[]) {
    for (const n of l.needs ?? []) { if (/^0x0{40}$/.test(n.token)) celo += Number(n.amount) / 1e18; else { token += Number(n.amount) / 10 ** DECIMALS; feeKnown = true; } }
    // An empty wallet gets no fee quote, only how much CELO the key registry asks for.
    const short = /needs about ([\d.]+) CELO/.exec(l.reason ?? "");
    if (!l.needs?.length) celo += short ? Number(short[1]) : Number(l.value ?? 0n) / 1e18;
  }
  // Until the relay can quote its fee, assume the most the test network has charged.
  return { token: feeKnown ? token : 0.5, celo, exact: feeKnown && q.complete };
}
export async function giveKey(w: MyWallet, t: Terms, onStep: (s: string) => void) {
  const words: Record<string, string> = { "registry-write": "Recording the key in Celo's public key registry", "registry-write-pending": "Waiting for the registry", "account-authorization": "Authorising the key on your wallet, with its limits", done: "Done" };
  const s = await client().grantSession({ ...grantArgs(w, t), onStatus: (st) => { if (words[st]) onStep(words[st]); } });
  if (s.status !== "granted") throw new Error(s.legs.map((l) => (l as { error?: string }).error).filter(Boolean).join(" ") || "The grant did not go through.");
  return s.transactionHash ?? null;
}
export async function takeKeyBack(w: MyWallet, t: Terms) {
  const r = await client().revokeSession({ wallet: { address: w.address }, signer: w.signer, session: t.agentPublicKey as `0x${string}`, feeToken: TOKEN.address });
  if (r.status !== "revoked") throw new Error("The key was not taken back.");
  return r.transactionHash ?? null;
}
/** Registers the organiser's wallet as the agent's on-chain identity (ERC-8004). */
export async function registerAgent(w: MyWallet, endpoint: string) {
  return client().registerAgentIdentity({ wallet: { address: w.address }, signer: w.signer, feeToken: TOKEN.address,
    identity: { name: "TripSplit", description: "Books a group's room by card through Agent Vault and settles each traveller's deposit in stablecoins on Celo, under a key the traveller can take back.", endpoint } });
}
/**
 * Lets the agent's key sign payments for data (x402) in this wallet's stablecoin. A wallet accepts a limited key's
 * payment signature only from a contract its owner approved for that key, so this names the token contract, for
 * this one key. It does not widen what the key may call or how much it may spend, and it ends when the key does.
 */
export async function allowDataPayments(w: MyWallet, t: Terms) {
  const call = buildSetCheckerApprovalCall({ wallet: w.address, keyHash: keyHashForSessionOrKey(t.agentPublicKey as `0x${string}`), checker: TOKEN.address, isApproved: true });
  const r = await client().execute({ wallet: { address: w.address }, signer: w.signer, calls: [call], feeToken: TOKEN.address, agentIdentity: false });
  if (r.status !== "CONFIRMED") throw new Error(r.status === "PENDING" ? "It was sent but has not confirmed yet. Wait a minute and press See the price again." : "The wallet did not accept that. Nothing changed.");
  return r.transactionHash ?? null;
}
// ---- Taking what is left out of the wallet ----
type Out = { to: `0x${string}`; value?: bigint; data?: `0x${string}` };
const pay = (to: `0x${string}`, amount: bigint): Out => ({ to: TOKEN.address, data: encodeFunctionData({ abi: erc20Abi, functionName: "transfer", args: [to, amount] }) });
const sameToken = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
const withRoom = (fee: bigint) => fee + fee / 5n; // the relay's own maximum, plus a fifth
export type Leftovers = { token: number; celo: number; feeIn: string; fee: number; calls: Out[]; feeToken: `0x${string}` };

/**
 * Works out what can leave the wallet once the relay's fee is set aside, without signing or sending anything.
 * The fee is paid in the stablecoin when the wallet holds enough of it, otherwise in CELO.
 * A wallet that has never signed anything also pays Celo's key registry for its first action; the quote includes that.
 */
export async function planSendOut(w: MyWallet, to: string): Promise<Leftovers> {
  if (!/^0x[0-9a-fA-F]{40}$/.test(to)) throw new Error("That is not a wallet address. It should start with 0x and have 40 more characters.");
  if (to.toLowerCase() === w.address.toLowerCase()) throw new Error("That is this wallet's own address. Type the address the money should go to.");
  const dest = to as `0x${string}`, c = client(), who = { wallet: { address: w.address }, signer: w.signer };
  const b = await c.balances({ wallet: w.address, tokens: [TOKEN.address] });
  const t0 = b.tokens?.[0]; const T = t0?.ok ? t0.raw : 0n, N = BigInt(b.native);
  if (T === 0n && N === 0n) throw new Error("This wallet is empty, so there is nothing to send.");

  // First choice: pay the fee in the stablecoin and send every bit of CELO not owed to the registry.
  if (T > 0n) {
    const probe: Out[] = [pay(dest, 1n), ...(N > 0n ? [{ to: dest, value: 1n }] : [])];
    const q = await c.quoteExecute({ ...who, calls: probe, feeToken: TOKEN.address }).catch(() => null);
    if (q && sameToken(q.feeToken, TOKEN.address) && T > withRoom(q.fee)) {
      const sendT = T - withRoom(q.fee), owedN = q.nativeNeeded - (N > 0n ? 1n : 0n), sendN = N > owedN ? N - owedN : 0n;
      if (owedN <= N) return { token: Number(sendT) / 10 ** DECIMALS, celo: Number(sendN) / 1e18, feeIn: TOKEN.symbol, fee: Number(q.fee) / 10 ** DECIMALS, feeToken: TOKEN.address, calls: [pay(dest, sendT), ...(sendN > 0n ? [{ to: dest, value: sendN }] : [])] };
    }
  }
  // Otherwise: pay the fee in CELO, and send the stablecoin whole.
  const probe: Out[] = [...(T > 0n ? [pay(dest, T)] : []), { to: dest, value: 1n }];
  const tooSmall = (celo: number) => new Error(`What is left is smaller than the cost of sending it (about ${celo.toFixed(3)} CELO), so it cannot be sent.`);
  const q = await c.quoteExecute({ ...who, calls: probe, feeToken: NATIVE_TOKEN }).catch((e) => { const m = /needs about ([\d.]+)/.exec(String((e as Error)?.message)); if (m) throw tooSmall(Number(m[1])); throw e; });
  const owed = q.nativeNeeded - 1n + q.fee / 5n;
  if (N <= owed) throw tooSmall(Number(owed) / 1e18);
  const sendN = N - owed;
  return { token: Number(T) / 10 ** DECIMALS, celo: Number(sendN) / 1e18, feeIn: "CELO", fee: Number(q.fee) / 1e18, feeToken: NATIVE_TOKEN, calls: [...(T > 0n ? [pay(dest, T)] : []), { to: dest, value: sendN }] };
}
/** Sends what `planSendOut` worked out. The device asks for the passkey; the fee comes out of the wallet. */
export async function sendOut(w: MyWallet, to: string, onStep: (s: string) => void) {
  onStep("Asking the relay what the fee will be");
  const plan = await planSendOut(w, to);
  onStep("Your device will ask you to confirm");
  const r = await client().execute({ wallet: { address: w.address }, signer: w.signer, calls: plan.calls, feeToken: plan.feeToken, agentIdentity: false });
  if (r.status !== "CONFIRMED") throw new Error(r.status === "PENDING" ? "The transfer was sent but has not confirmed yet. Check the wallet's address in the explorer before trying again." : "The transfer did not go through. Nothing left the wallet.");
  return { hash: r.transactionHash ?? null, token: plan.token, celo: plan.celo, feeIn: plan.feeIn, fee: plan.fee };
}

/** Plain words for a wallet error. */
export function explain(e: unknown) {
  const s = String((e as { shortMessage?: string })?.shortMessage || (e as Error)?.message || e);
  if (/NotAllowedError|abort|cancel|timed out or was not allowed/i.test(s)) return "The passkey prompt was closed, so nothing was signed.";
  if (/insufficient|shortfall|not enough|needs about|balance/i.test(s)) return "The wallet does not hold enough yet for this step and its fee.";
  if (/No user handle|no credential|not found/i.test(s)) return "No TripSplit passkey was found on this device.";
  return s.length > 180 ? s.slice(0, 180) + "…" : s;
}
