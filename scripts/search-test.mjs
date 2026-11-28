import "./env.mjs";
const { findRoom } = await import("../src/search.mjs");
const req = { city: "Lagos", country: "Nigeria", check_in: "2026-12-12", check_out: "2026-12-14", travellers: 3, budget_per_person_usd: 40 };
const t0 = Date.now();
for await (const ev of findRoom(req)) console.log(((Date.now() - t0) / 1000).toFixed(0).padStart(3) + "s", JSON.stringify(ev));
