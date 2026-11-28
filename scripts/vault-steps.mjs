// Runs a list of browser steps through the Vault proxy. Read-only unless a step fills.
// usage: node scripts/vault-steps.mjs '<json array of steps>' <outdir>
// steps: {goto}, {wait: ms}, {snap: "name"}, {click: selector}, {popup: true}, {select: [selector, value]}, {count: selector}, {observe: true}
import "./env.mjs";
import fs from "node:fs";
import { chromium } from "@agentvault/playwright";
const steps = JSON.parse(process.argv[2]); const out = process.argv[3]; fs.mkdirSync(out, { recursive: true });
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);
const browser = await chromium.launch(); let page = await browser.newPage();
async function fullSnap(name) {
  let text = "", cursor; for (let i = 0; i < 12; i++) {
    const s = await page.snapshot(cursor === undefined ? {} : { cursor, depth: 12 }); const t = typeof s === "string" ? s : JSON.stringify(s, null, 1);
    text += t + "\n"; const m = t.match(/call snapshot again with cursor=(\d+)/); if (!m) break; cursor = Number(m[1]);
  }
  fs.writeFileSync(`${out}/${name}.txt`, text); log("snap", name, text.length, "chars");
}
try {
  for (const s of steps) {
    try {
      if (s.goto) { await page.goto(s.goto, { waitUntil: "domcontentloaded" }); await page.waitForLoadState("load").catch(() => {}); log("goto ok"); }
      else if (s.wait) await new Promise((r) => setTimeout(r, s.wait));
      else if (s.snap) await fullSnap(s.snap);
      else if (s.click) { await page.click(s.click); log("click", s.click); }
      else if (s.clickNth) { await page.locator(s.clickNth[0]).nth(s.clickNth[1]).click(); log("clickNth", s.clickNth.join(" #")); }
      else if (s.popup) { page = await page.waitForPopup({ timeout: 15000 }); log("switched to popup"); }
      else if (s.select) { await page.selectOption(s.select[0], s.select[1]); log("select", s.select.join(" = ")); }
      else if (s.count) log("count", s.count, JSON.stringify(await page.locator(s.count).counts()));
      else if (s.observe) log("observe", JSON.stringify(await page.observe()).slice(0, 500));
    } catch (e) { log("STEP FAILED", JSON.stringify(s).slice(0, 120), "|", e.code || "", String(e.message).slice(0, 300)); if (!s.optional) break; }
  }
} finally { await browser.close(); log("closed"); }
