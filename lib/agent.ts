// The agent's side of the wallets. It holds one limited key per traveller wallet and can only do
// what that wallet allowed: call transfer() on one stablecoin, up to a daily cap, until the key expires.
import { accountHasKey, createClient, createPrivateKeySigner, deserializeSession, getKey, keyHashForSessionOrKey, signerFromPrivateKey } from "@altananetwork/sdk";
import { verifyTx } from "@celo/attribution-tags";
import { createPublicClient, encodeFunctionData, erc20Abi, http, type Hex } from "viem";
import { FEE_ROOM, NETWORK, TAG, TOKEN, units } from "./chain";
import type { Member, Trip, Tx } from "./trips";

const client = createClient({ chains: [NETWORK], appCode: [TAG], agentIdentity: false });
const pub = createPublicClient({ chain: NETWORK.chain, transport: http(NETWORK.publicRpcUrl ?? NETWORK.chain.rpcUrls.default.http[0]) });

export function newAgentKey() { const s = createPrivateKeySigner(); return { agentKey: s._privateKey as string, agentPublicKey: s.publicKey as string, agentAddress: s.address as string }; }

/** The daily cap a wallet is asked for: what the agent may need to move, plus room for its relay fees. */
export function capFor(trip: Pick<Trip, "deposit" | "travellers">, role: Member["role"]) {
  const others = Math.max(1, trip.travellers - 1);
  return units(role === "organiser" ? (trip.deposit + FEE_ROOM) * others : trip.deposit + FEE_ROOM);
}
/** Seven days, or until the day after check-out if that is sooner. */
export function expiryFor(trip: Pick<Trip, "check_out">) {
  const week = Math.floor(Date.now() / 1000) + 7 * 86400, after = Math.floor(Date.parse(trip.check_out + "T00:00:00Z") / 1000) + 86400;
  return Math.max(Math.floor(Date.now() / 1000) + 3600, Math.min(week, after));
}
/** The exact permissions the browser grants and the server later signs under. */
export function termsFor(m: Pick<Member, "cap" | "expiry" | "agentPublicKey" | "agentAddress">) {
  return { agentPublicKey: m.agentPublicKey, agentAddress: m.agentAddress, token: TOKEN.address, signature: "transfer(address,uint256)", cap: m.cap, period: "day" as const, expiry: m.expiry };
}
const sessionOf = (m: Member) => deserializeSession({ walletAddress: m.wallet as Hex, publicKey: m.agentPublicKey as Hex, expiry: m.expiry,
  permissions: { calls: [{ to: TOKEN.address, signature: "transfer(address,uint256)" }], spend: [{ token: TOKEN.address, limit: m.cap, period: "day" }] } }, signerFromPrivateKey(m.agentKey as Hex));

/** Reads the wallet on-chain: does it hold the agent's key right now, and until when? */
export async function keyOnChain(m: Pick<Member, "wallet" | "agentPublicKey">) {
  const hash = keyHashForSessionOrKey(m.agentPublicKey as Hex);
  if (!(await accountHasKey(pub, m.wallet as Hex, hash))) return { held: false as const };
  const k = await getKey(pub, m.wallet as Hex, hash).catch(() => null);
  return { held: true as const, expiry: k?.expiry ?? null };
}

async function send(from: Member, to: string, usd: number, kind: Tx["kind"]): Promise<Tx> {
  const r = await client.execute({ session: sessionOf(from), feeToken: TOKEN.address,
    calls: [{ to: TOKEN.address, data: encodeFunctionData({ abi: erc20Abi, functionName: "transfer", args: [to as Hex, units(usd)] }) }] });
  if (r.status !== "CONFIRMED" || !r.transactionHash) throw new Error(`relay ${r.status}${r.statusCode ? " " + r.statusCode : ""}`);
  // Read the attribution tag back from the chain with Celo's own library, the way the hackathon tracker does.
  let v = null; for (let i = 0; i < 4 && !v; i++) { v = await verifyTx({ client: pub as never, hash: r.transactionHash }).catch(() => null); if (!v) await new Promise((x) => setTimeout(x, 1500)); }
  return { kind, hash: r.transactionHash, at: new Date().toISOString(), amount: usd, codes: v?.codes ? [...v.codes] : null, creditedTo: (v as { sender?: string } | null)?.sender ?? null };
}
export const collect = (trip: Trip, m: Member, organiser: Member) => send(m, organiser.wallet, trip.deposit, "collect");
export const refund = (trip: Trip, m: Member, organiser: Member) => send(organiser, m.wallet, trip.deposit, "refund");

/** Plain words for why the relay or the wallet said no. */
export function why(e: unknown) {
  const s = String((e as { shortMessage?: string })?.shortMessage || (e as Error)?.message || e);
  if (/unknown|KeyDoesNotExist|revoked/i.test(s)) return "The wallet no longer holds the agent's key.";
  if (/exceed|spend|limit|cap/i.test(s)) return "The wallet refused: it is over the key's daily cap.";
  if (/insufficient|balance|fund/i.test(s)) return "The wallet does not hold enough for the amount and the fee.";
  if (/expir/i.test(s)) return "The key has expired.";
  return "The wallet refused the transfer.";
}
