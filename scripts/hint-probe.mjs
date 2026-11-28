// Probe (test-card key): find a selector for the booking total that Agent Vault accepts before AND after a fill.
import "./env.mjs";
const { chromium, listTokens, defaultIdentity } = await import("@agentvault/playwright");
const { RATE_SELECT, sleep } = await import("../src/search.mjs");
const url = process.argv[2] ?? "https://www.booking.com/hotel/ng/nobleone-ltd.html";
const T = "[data-testid*='price']";
const catalog = await listTokens(); const me = defaultIdentity(catalog);
const browser = await chromium.launch();
const n = async (page, s) => (await page.locator(s).counts().catch((e) => ({ count: -1, err: e.code }))).count;
async function pathTo(page) {
  let path = "body"; const out = [];
  for (let d = 0; d < 40; d++) {
    let found = null;
    for (let k = 1; k <= 30; k++) {
      if (await n(page, `${path} > ${T}:nth-child(${k})`) === 1) { found = { k, self: true }; break; }
      if (await n(page, `${path} > :nth-child(${k}):has(${T})`) === 1) { found = { k }; break; }
    }
    if (!found) { out.push("LOST at " + path); break; }
    let tag = "*"; for (const t of ["div", "aside", "main", "section", "form", "span", "ul", "li", "table", "tbody", "tr", "td", "p"]) if (await n(page, `${path} > ${t}:nth-child(${found.k})`) === 1) { tag = t; break; }
    const hasId = await n(page, `${path} > [id]:nth-child(${found.k})`) === 1;
    path = `${path} > ${tag}:nth-child(${found.k})`; out.push(`${tag}:nth-child(${found.k})${hasId ? "[id]" : ""}`);
    if (found.self) break;
  }
  return { path, out };
}
const hint = (page, s) => page.hint("order.total", { selector: s }).catch((e) => ({ err: e.code, msg: String(e.message).slice(0, 140) }));
try {
  const page = await browser.newPage();
  const q = new URLSearchParams({ checkin: "2026-12-12", checkout: "2026-12-14", group_adults: "3", no_rooms: "1", group_children: "0", selected_currency: "USD", lang: "en-us" });
  await page.goto(`${url}?${q}`, { waitUntil: "domcontentloaded" });
  await page.waitForSelector('select[name^="nr_rooms_"]', { timeout: 30000 }); await sleep(1500);
  await page.selectOption(RATE_SELECT, "1"); await sleep(1200);
  await page.click('.hprt-reservation-cta button[type="submit"] >> visible=true');
  await page.waitForSelector('button[name="book"]', { timeout: 30000 });
  await page.waitForSelector('h2:has-text("Your price summary")', { timeout: 8000 }).catch(() => {});
  await sleep(2500);
  console.log("A counts", JSON.stringify({ any: await n(page, T), div: await n(page, "div" + T), span: await n(page, "span" + T), cls: await n(page, T + "[class]"), id: await n(page, T + "[id]"), inAside: await n(page, "aside " + T), kids: await n(page, T + " > *"), desc: await n(page, T + " *"), asides: await n(page, "aside"), testidsInAside: await n(page, "aside [data-testid]") }));
  const A = await pathTo(page); console.log("A path", A.out.join(" > "));
  const tail = (p, k) => p.split(" > ").slice(-k).join(" > ");
  const cands = [A.path, "aside " + tail(A.path, 3), "aside " + tail(A.path, 2), "aside [data-testid]", "aside"];
  for (const s of cands) console.log("A hint", s.slice(-90).padEnd(92), JSON.stringify(await hint(page, s)));
  // stage B: fill identity tokens, move to the final step
  await page.locator('input[name="firstname"] >> visible=true').fill(me.tokens.first_name);
  await page.locator('input[name="lastname"] >> visible=true').fill(me.tokens.last_name);
  await page.locator('input[name="email"] >> visible=true').fill(me.tokens.email);
  await page.locator('input[name="phoneNumber"]').fill(me.tokens.phone_national);
  await page.click('button[name="book"] >> visible=true'); await sleep(9000);
  if ((await page.locator('label:has-text("No thanks")').counts()).visible) { await page.click('label:has-text("No thanks")'); await page.click('button:has-text("Final details") >> visible=true'); await sleep(9000); }
  await sleep(4000);
  console.log("B counts", JSON.stringify({ any: await n(page, T), inAside: await n(page, "aside " + T), asides: await n(page, "aside"), complete: await n(page, 'button:has-text("Complete booking")'), frame: await n(page, 'iframe[src*="paymentcomponent.booking.com"]') }));
  const B = await pathTo(page); console.log("B path", B.out.join(" > "));
  for (const s of [B.path, "aside " + tail(B.path, 3), T]) console.log("B hint", s.slice(-90).padEnd(92), JSON.stringify(await hint(page, s)));
  console.log("B success-marker counts", JSON.stringify({ confirmedText: await n(page, 'text=/confirmed/i'), h1: await n(page, "h1"), checkboxes: await n(page, 'input[type="checkbox"] >> visible=true') }));
} catch (e) { console.log("ERR", e.code, String(e.message).slice(0, 300)); } finally { await browser.close().catch(() => {}); }
