// Crops each source photo to its slot and writes WebP under ~300 KB into public/photos.
// usage: node scripts/photos.mjs <folder with the downloaded JPEGs>
import sharp from "sharp";
import fs from "node:fs";
import path from "node:path";
const raw = process.argv[2]; const out = new URL("../public/photos/", import.meta.url).pathname;
const slots = [
  // [slot, source id, width, height, crop focus]
  ["hero", "0EhDwwtMDks", 2400, 1350, "centre"],
  ["statement", "f1JeYZ4B_XI", 1200, 2000, "centre"],
  ["rules", "xzC31x_RmZI", 2400, 1350, "centre"],
  ["proof", "4Y7DTHX1ins", 1400, 1800, "left"],
  ["cta", "659LhIPfIZc", 2400, 1350, "centre"],
  ["trip-hero", "jbwrqHBZPUY", 2400, 1350, "centre"],
  ["city-accra", "rH4ojQpbjws", 800, 1160, "centre"],
  ["city-lagos-sunset", "6UqJTfoXIq8", 800, 1160, "centre"],
  ["city-lagos-bridge", "n8DxalbQBic", 800, 1160, "centre"],
  ["city-nairobi", "eeijZpKf2Kg", 800, 1160, "centre"],
  ["city-cape-town", "659LhIPfIZc", 800, 1160, "centre"],
  ["step-ask", "f1JeYZ4B_XI", 1800, 1400, "centre"],
  ["step-search", "0EhDwwtMDks", 1800, 1400, "centre"],
  ["step-check", "jbwrqHBZPUY", 1800, 1400, "centre"],
  ["step-book", "ho0QVxiNyeQ", 1800, 1400, "centre"],
  ["step-split", "6UqJTfoXIq8", 1800, 1400, "centre"],
  ["step-stop", "DE9MM2voqKc", 1800, 1400, "centre"],
  ["chip-room", "jbwrqHBZPUY", 320, 160, "centre"],
  ["chip-card", "ho0QVxiNyeQ", 320, 160, "centre"],
  ["chip-city", "0EhDwwtMDks", 320, 160, "centre"],
];
for (const [slot, id, w, h, position] of slots) {
  let q = 74, buf;
  do { buf = await sharp(path.join(raw, id + ".jpg")).resize(w, h, { fit: "cover", position }).webp({ quality: q }).toBuffer(); q -= 8; } while (buf.length > 300 * 1024 && q > 30);
  fs.writeFileSync(path.join(out, slot + ".webp"), buf); // sharp drops metadata unless asked to keep it
  console.log(slot.padEnd(18), `${w}x${h}`, Math.round(buf.length / 1024) + " KB", "q" + (q + 8));
}
