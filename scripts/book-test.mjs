// Dry-run the booking step for one hotel. With a test-card key this stops before "Complete booking".
import "./env.mjs";
const { bookRoom, vaultStatus } = await import("../src/book.mjs");
console.log("vault:", JSON.stringify(await vaultStatus()));
const req = { url: process.argv[2] ?? "https://www.booking.com/hotel/ng/nobleone-ltd.html", hotel: process.argv[3] ?? "Nobleone Hotel Ltd", room: process.argv[5] ?? null, approvedTotal: Number(process.argv[4] ?? 60), check_in: "2026-12-12", check_out: "2026-12-14", travellers: 3 };
const t0 = Date.now();
for await (const ev of bookRoom(req, { live: false })) console.log(((Date.now() - t0) / 1000).toFixed(0).padStart(3) + "s", JSON.stringify(ev));
