import "./env.mjs";
const { understand } = await import("../src/understand.mjs");
const tests = [
  "two nights in Lagos for three of us from 12 December, under $40 each",
  "me and my brother need a room in Abuja this weekend, we have $60 total",
  "book us somewhere nice",
];
for (const t of tests) {
  const { trip, usage } = await understand(t, "2026-11-28");
  console.log("\n>", t); console.log(JSON.stringify(trip)); console.log("tokens in/out:", usage.input_tokens, usage.output_tokens);
}
