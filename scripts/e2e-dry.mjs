// Search, then dry-run the booking step for the room found. Nothing is booked.
import "./env.mjs";
const { findRoom } = await import("../src/search.mjs");
const { bookRoom, vaultStatus } = await import("../src/book.mjs");
const req = { city: process.argv[2] ?? "Lagos", country: null, check_in: process.argv[3] ?? "2026-12-12", check_out: process.argv[4] ?? "2026-12-14", travellers: Number(process.argv[5] ?? 3), budget_per_person_usd: null };
const t0 = Date.now(); const at = () => ((Date.now() - t0) / 1000).toFixed(0).padStart(3) + "s";
console.log("vault:", JSON.stringify(await vaultStatus()));
let room;
for await (const ev of findRoom(req)) { console.log(at(), "search", JSON.stringify(ev).slice(0, 330)); if (ev.result) room = ev.result; }
if (!room?.url) { console.log("no room to book"); process.exit(1); }
for await (const ev of bookRoom({ url: room.url, hotel: room.hotel, room: room.room, approvedTotal: room.total, check_in: req.check_in, check_out: req.check_out, travellers: req.travellers }, { live: false })) console.log(at(), "book  ", JSON.stringify(ev).slice(0, 420));
