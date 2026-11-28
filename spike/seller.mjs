// Minimal x402 seller on Celo Sepolia, settled by Celo's hosted facilitator.
import express from "express";
import fs from "node:fs";
import { paymentMiddleware, x402ResourceServer } from "@x402/express";
import { HTTPFacilitatorClient } from "@x402/core/server";
import { ExactEvmScheme } from "@x402/evm/exact/server";
import { privateKeyToAccount } from "viem/accounts";

const env = Object.fromEntries(fs.readFileSync(new URL(".env", import.meta.url), "utf8").trim().split("\n").map((l) => l.split("=")));
const payTo = privateKeyToAccount(env.SELLER_PK).address;

const facilitator = new HTTPFacilitatorClient({
  url: "https://api.x402.sepolia.celo.org",
  createAuthHeaders: async () => {
    const h = { "X-API-Key": env.X402_API_KEY };
    return { verify: h, settle: h, supported: h };
  },
});
const server = new x402ResourceServer(facilitator);
server.register("eip155:*", new ExactEvmScheme());

const routes = {
  "GET /quote": {
    accepts: [{
      scheme: "exact",
      network: "eip155:11142220",
      payTo,
      price: { amount: "23000", asset: "0x01C5C0122039549AD1493B8220cABEdD739BC44E", extra: { name: "USDC", version: "2" } },
    }],
    description: "Flight search stand-in, same price as buy ($0.023)",
  },
};

const app = express();
app.use(paymentMiddleware(routes, server));
app.get("/quote", (_req, res) => res.json({ ok: true, data: "paid content" }));
app.listen(4021, () => console.log("seller on :4021 payTo", payTo));
