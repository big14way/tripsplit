// Which Celo network the wallet side runs on. Test network unless NEXT_PUBLIC_TRIPSPLIT_CHAIN=celo.
import { CELO, CELO_SEPOLIA, type NetworkConfig } from "@altananetwork/sdk";

/** The hackathon attribution tag. The Altana SDK writes it into every transaction the agent's key sends. */
export const TAG = "celo_4547734d6ff4";
export const MAINNET = process.env.NEXT_PUBLIC_TRIPSPLIT_CHAIN === "celo";
export const NETWORK: NetworkConfig = MAINNET ? CELO : CELO_SEPOLIA;
export const CHAIN_NAME = MAINNET ? "Celo" : "Celo Sepolia test network";
export const DECIMALS = 6;
export const TOKEN: { symbol: string; address: `0x${string}` } = !MAINNET
  ? { symbol: "USDC", address: "0x01C5C0122039549AD1493B8220cABEdD739BC44E" }
  : process.env.NEXT_PUBLIC_TRIPSPLIT_TOKEN === "usdc"
    ? { symbol: "USDC", address: "0xcebA9300f2b948710d2653dD7B07f33A8B32118C" }
    : { symbol: "USD₮", address: "0x48065fbBE25f71C9282ddf5e1cD6D6A887483D5e" };
const EXPLORER = MAINNET ? "https://celoscan.io" : "https://celo-sepolia.blockscout.com";
export const txUrl = (hash: string) => `${EXPLORER}/tx/${hash}`;
export const addressUrl = (a: string) => `${EXPLORER}/address/${a}`;
/** Room left inside a key's daily cap for the relay fees the agent pays from that wallet. */
export const FEE_ROOM = 0.75;
export const units = (usd: number) => BigInt(Math.round(usd * 10 ** DECIMALS));
export const fromUnits = (v: bigint | string) => Number(BigInt(v)) / 10 ** DECIMALS;
