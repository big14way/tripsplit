"use client";
// The traveller's side of the wallet, in their own browser. The wallet's only owner is a passkey on
// their device. The agent's secret key is never here: a grant needs only the agent's public key.
import { createClient, signerFromPasskey, type Client, type PasskeyCredential, type PasskeySigner, type Signer } from "@altananetwork/sdk";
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
/** Plain words for a wallet error. */
export function explain(e: unknown) {
  const s = String((e as { shortMessage?: string })?.shortMessage || (e as Error)?.message || e);
  if (/NotAllowedError|abort|cancel|timed out or was not allowed/i.test(s)) return "The passkey prompt was closed, so nothing was signed.";
  if (/insufficient|shortfall|not enough|needs about|balance/i.test(s)) return "The wallet does not hold enough yet for this step and its fee.";
  if (/No user handle|no credential|not found/i.test(s)) return "No TripSplit passkey was found on this device.";
  return s.length > 180 ? s.slice(0, 180) + "…" : s;
}
