// Prints what the Agent Vault key can see. Only mock tokens and non-secret fields come back.
import "./env.mjs";
import { listTokens, defaultIdentity } from "@agentvault/playwright";
const c = await listTokens();
const me = defaultIdentity(c);
console.log(JSON.stringify({
  connection: c.connection ?? null,
  cards: (c.cards ?? []).map((k) => ({ nickname: k.nickname, brand: k.brand, last4: k.last4, testCard: k.testCard, numberToken: k.number, cvvToken: k.cvv })),
  identity: me ? { label: me.label, missing: me.missing, tokenNames: Object.keys(me.tokens ?? {}) } : null,
  addresses: (c.addresses ?? []).map((a) => ({ label: a.label, missing: a.missing })),
  logins: (c.logins ?? []).length,
  otherKeys: Object.keys(c).filter((k) => !["connection", "cards", "identity", "addresses", "logins"].includes(k)),
}, null, 1));
