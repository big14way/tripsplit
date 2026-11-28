"use client";
import { motion } from "motion/react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Arrow, EASE, Eyebrow, FadeUp, Lines, Photo } from "@/components/ui";
import { CHAIN_NAME, FEE_ROOM, MAINNET, TAG, TOKEN, addressUrl, fromUnits, txUrl } from "@/lib/chain";
import type { PublicTrip } from "@/lib/trips";
import { allowDataPayments, explain, findWallet, giveKey, loadWallet, makeWallet, passkeysWork, planSendOut, quoteKey, readBalances, registerAgent, sendOut, takeKeyBack, type Leftovers, type MyWallet } from "@/lib/wallet-client";

type Member = PublicTrip["members"][number];
type FlightQuote = { price: number; seller: string; origin: string; destination: string; date: string; allowed: boolean; payer: string };
const usd3 = (n: number) => `US$${n.toFixed(3)}`;
// Main airport for the cities the examples use. The organiser can type any other code.
const AIRPORTS: Record<string, string> = { lagos: "LOS", abuja: "ABV", accra: "ACC", nairobi: "NBO", kigali: "KGL", "cape town": "CPT", johannesburg: "JNB", "port harcourt": "PHC", dakar: "DSS", cairo: "CAI", "addis ababa": "ADD", kano: "KAN", enugu: "ENU", zanzibar: "ZNZ", marrakech: "RAK" };
const money = (n: number) => `$${n.toFixed(2)}`;
const short = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;
const day = (iso: string | number) => new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", timeZone: "UTC" }).format(new Date(typeof iso === "number" ? iso * 1000 : iso.length === 10 ? iso + "T00:00:00Z" : iso));
const post = async (path: string, body: unknown) => { const r = await fetch(path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }); const j = await r.json(); if (!r.ok) throw new Error(j.error ?? "That did not go through."); return j as { trip: PublicTrip; memberId?: string; memberToken?: string }; };

export default function TripRoom({ id }: { id: string }) {
  const [trip, setTrip] = useState<PublicTrip | null>(null);
  const [missing, setMissing] = useState(false);
  const [me, setMe] = useState<{ memberId: string; memberToken: string } | null>(null);
  const [orgToken, setOrgToken] = useState<string | null>(null);
  const [wallet, setWallet] = useState<MyWallet | null>(null);
  const [bal, setBal] = useState<{ token: number; celo: number } | null>(null);
  const [need, setNeed] = useState<{ token: number; celo: number; exact: boolean } | null>(null);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [log, setLog] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const [canPasskey, setCanPasskey] = useState(true);
  const quoted = useRef("");
  const [outTo, setOutTo] = useState("");
  const [outPlan, setOutPlan] = useState<Leftovers | null>(null);
  const [outDone, setOutDone] = useState<{ hash: string | null; token: number; celo: number; to: string } | null>(null);
  const [fly, setFly] = useState({ from: "", to: "" });
  const [flyQuote, setFlyQuote] = useState<FlightQuote | null>(null);
  const [last, setLast] = useState("");

  useEffect(() => {
    try {
      // An organiser's link carries their token after the #, which browsers never send to a server. Keep it on this device and clean the address bar.
      const given = /^#org=([A-Za-z0-9_-]{16,64})$/.exec(window.location.hash)?.[1];
      if (given) { localStorage.setItem(`tripsplit:org:${id}`, given); history.replaceState(null, "", window.location.pathname); }
      setMe(JSON.parse(localStorage.getItem(`tripsplit:me:${id}`) ?? "null")); setOrgToken(localStorage.getItem(`tripsplit:org:${id}`));
    } catch { /* private mode */ }
    setWallet(loadWallet()); setCanPasskey(passkeysWork());
  }, [id]);
  const load = useCallback(async () => {
    const r = await fetch(`/api/trips/${id}`, { cache: "no-store" }).catch(() => null);
    if (r?.status === 404) setMissing(true); else if (r?.ok) setTrip((await r.json()).trip);
  }, [id]);
  useEffect(() => { load(); const t = setInterval(load, 7000); return () => clearInterval(t); }, [load]);

  const mine: Member | null = useMemo(() => trip?.members.find((m) => m.id === me?.memberId) ?? null, [trip, me]);
  const organiser = trip?.members.find((m) => m.role === "organiser") ?? null;
  const isOrganiser = !!orgToken;
  const address = mine?.wallet ?? wallet?.address ?? null;
  useEffect(() => {
    if (!address) return; let off = false;
    const read = () => readBalances(address).then((b) => !off && setBal(b)).catch(() => {});
    read(); const t = setInterval(read, 8000); return () => { off = true; clearInterval(t); };
  }, [address]);
  // What giving the key will cost. Asked again when the balance changes, because an empty wallet gets no fee quote.
  const balKey = bal ? `${bal.token.toFixed(2)}:${bal.celo.toFixed(2)}` : "";
  useEffect(() => {
    if (!wallet || !mine || mine.key === "granted" || wallet.address.toLowerCase() !== mine.wallet.toLowerCase()) return;
    const k = mine.id + mine.agentPublicKey + balKey; if (quoted.current === k) return; quoted.current = k;
    quoteKey(wallet, mine).then(setNeed).catch(() => {});
  }, [wallet, mine, balKey]);

  const act = async (label: string, fn: () => Promise<void>) => {
    setBusy(label); setLast(label); setError(null); setLog([]);
    try { await fn(); } catch (e) { setError(explain(e)); } finally { setBusy(null); }
  };
  const step = (s: string) => setLog((l) => (l.at(-1) === s ? l : [...l, s]));
  const copy = (what: string, text: string) => navigator.clipboard?.writeText(text).then(() => { setCopied(what); setTimeout(() => setCopied(null), 1600); });

  const join = (found: boolean) => act(found ? "find" : "join", async () => {
    const who = name.trim() || (isOrganiser ? "Organiser" : "");
    if (!who) throw new Error("Type your name first.");
    step(found ? "Looking for your TripSplit passkey" : "Your device is making a passkey. It will ask for your fingerprint, face or screen lock.");
    const w = wallet ?? (found ? await findWallet() : await makeWallet(who)); setWallet(w);
    step("Taking your place on the trip");
    const r = await post(`/api/trips/${id}/join`, { name: who, wallet: w.address, organiserToken: orgToken ?? undefined });
    const mineNow = { memberId: r.memberId!, memberToken: r.memberToken! };
    localStorage.setItem(`tripsplit:me:${id}`, JSON.stringify(mineNow)); setMe(mineNow); setTrip(r.trip);
  });
  const grant = () => act("grant", async () => {
    if (!wallet || !mine || !me) return;
    step("Your device will ask you to confirm, two or three times the first time");
    await giveKey(wallet, mine, step);
    step("Checking the wallet on-chain");
    setTrip((await post(`/api/trips/${id}/key`, { memberId: me.memberId, token: me.memberToken, expect: "granted" })).trip);
  });
  const revoke = () => act("revoke", async () => {
    if (!wallet || !mine || !me) return;
    step("Your device will ask you to confirm");
    const hash = await takeKeyBack(wallet, mine);
    step("Checking the wallet on-chain, then having the agent try the old key");
    setTrip((await post(`/api/trips/${id}/key`, { memberId: me.memberId, token: me.memberToken, expect: "revoked", hash: hash ?? undefined })).trip);
  });
  // Proof that a taken-back key is dead: the agent tries to move one cent with it and the answer is shown.
  const tryStopped = (memberId: string) => act("stopcheck", async () => {
    step("The agent is trying to move one cent with the old key");
    setTrip((await post(`/api/trips/${id}/stopcheck`, { memberId, token: me?.memberId === memberId ? me.memberToken : undefined, organiserToken: orgToken ?? undefined })).trip);
  });
  const identity = () => act("identity", async () => {
    if (!wallet || !me) return;
    step("Registering the agent in Celo's ERC-8004 identity registry");
    const out = await registerAgent(wallet, window.location.origin);
    if (out.status === "failed") throw new Error(out.reason);
    if (out.status === "registered") setTrip((await post(`/api/trips/${id}/identity`, { memberId: me.memberId, token: me.memberToken, agentId: out.agentId, hash: out.transactionHash })).trip);
    else step("This wallet already carries an agent identity");
  });
  const organise = (action: "collect" | "refund", status?: string) => act(action + (status ?? ""), async () => {
    step(action === "collect" ? "The agent is moving each deposit from the traveller's wallet to yours" : "The agent is sending each deposit back from your wallet");
    setTrip((await post(`/api/trips/${id}/${action}`, { organiserToken: orgToken })).trip);
  });
  // Taking what is left out of the wallet: first show what would go, then send on a second press.
  const planOut = () => act("plan-out", async () => { if (!wallet) return; setOutDone(null); setOutPlan(await planSendOut(wallet, outTo.trim())); });
  const sendLeft = () => act("send-out", async () => {
    if (!wallet) return; const to = outTo.trim();
    const r = await sendOut(wallet, to, step);
    setOutPlan(null); setOutDone({ hash: r.hash, token: r.token, celo: r.celo, to });
    readBalances(wallet.address).then(setBal).catch(() => {});
  });
  // Buying one flight search over x402: see the price first, then pay on a second press.
  const flyTo = fly.to || AIRPORTS[trip?.city.toLowerCase() ?? ""] || "";
  const flyPrice = () => act("fly-price", async () => {
    setFlyQuote(((await post(`/api/trips/${id}/flights-price`, { organiserToken: orgToken, origin: fly.from, destination: flyTo })) as unknown as { flightQuote: FlightQuote }).flightQuote);
  });
  const flyAllow = () => act("fly-allow", async () => {
    if (!wallet || !organiser) return;
    step("Your device will ask you to confirm");
    await allowDataPayments(wallet, organiser);
    step("Checking the wallet on-chain");
    setFlyQuote(((await post(`/api/trips/${id}/flights-price`, { organiserToken: orgToken, origin: fly.from, destination: flyTo })) as unknown as { flightQuote: FlightQuote }).flightQuote);
  });
  const flyPay = () => act("fly-pay", async () => {
    if (!flyQuote) return;
    step(`The agent is paying ${usd3(flyQuote.price)} over x402 and running the search`);
    setTrip((await post(`/api/trips/${id}/flights`, { organiserToken: orgToken, origin: flyQuote.origin, destination: flyQuote.destination, maxPrice: flyQuote.price })).trip);
    setFlyQuote(null);
  });
  const setBooking = (status: string) => act("booking", async () => { setTrip((await post(`/api/trips/${id}/booking`, { organiserToken: orgToken, status })).trip); });

  if (missing) return (<section className="wrap" style={{ minHeight: "80vh", display: "flex", flexDirection: "column", justifyContent: "center", paddingTop: 160 }}><Eyebrow>Trip</Eyebrow><h1 className="display" style={{ fontSize: "clamp(44px, 6vw, 90px)", marginTop: 24 }}>There is no trip at <span className="serif">this link.</span></h1><p style={{ marginTop: 24, fontSize: 18, color: "var(--body)" }}>Ask the organiser to send it again, or <a href="/" style={{ textDecoration: "underline" }}>start a trip of your own</a>.</p></section>);
  if (!trip) return <div style={{ minHeight: "100vh" }} />;

  const share = trip.room.total / trip.travellers;
  const cap = mine ? fromUnits(mine.cap) : (trip.deposit + FEE_ROOM) * (isOrganiser && !organiser ? Math.max(1, trip.travellers - 1) : 1);
  const cancelBy = trip.room.cancellation?.replace(/^Free cancellation before\s*/i, "") ?? "See the hotel";
  const places = trip.travellers - trip.members.length;
  const ownWallet = !!(wallet && mine && wallet.address.toLowerCase() === mine.wallet.toLowerCase());
  const funded = !!(bal && need && bal.token + 1e-9 >= need.token + (mine?.role === "traveller" ? trip.deposit + 0.4 : 0) && bal.celo + 1e-9 >= need.celo);
  const payable = trip.members.filter((m) => m.role === "traveller" && m.key === "granted" && m.money === "none").length;
  const refundable = trip.members.filter((m) => m.role === "traveller" && m.money === "paid").length;
  const hotel = trip.booking.status === "booked" ? "Booked" : trip.booking.status === "cancelled" ? "Cancelled" : trip.booking.status === "dry-run" ? "Dry run only" : "Not booked yet";
  const headline = !mine ? (places > 0 || (isOrganiser && !organiser) ? "Take your place." : "This trip is full.")
    : mine.money === "paid" ? "Your deposit is in." : mine.money === "refunded" ? "Your deposit is back." : mine.key === "granted" ? "The agent has your key." : mine.key === "revoked" ? "You took the key back." : "Fund it, then give a key.";

  return (
    <>
      <section style={{ position: "relative", minHeight: "max(92vh, 680px)", display: "flex", alignItems: "flex-end", overflow: "hidden" }}>
        <Photo name="step-split" shade="linear-gradient(180deg, rgba(12,18,16,0.72) 0%, rgba(12,18,16,0.3) 40%, rgba(12,18,16,0.96) 100%)" />
        <div className="wrap" style={{ position: "relative", width: "100%", paddingBottom: 66, paddingTop: 160 }}>
          <FadeUp><Eyebrow>The split <span className="dim">·</span> {trip.city} <span className="dim">·</span> {trip.travellers} travellers <span className="dim">·</span> {CHAIN_NAME}</Eyebrow></FadeUp>
          <Lines as="h1" className="display" delay={0.1} style={{ fontSize: "clamp(48px, 7.6vw, 115px)", marginTop: 24 }} lines={[<>Split <span className="serif">{trip.city}.</span></>]} />
          <FadeUp delay={0.25}><p style={{ fontSize: "clamp(18px, 1.52vw, 23px)", lineHeight: 1.4, letterSpacing: "-0.015em", maxWidth: 760, margin: "26px 0 0" }}>{trip.room.room ? `${trip.room.room}, ` : ""}{trip.room.hotel}, {day(trip.check_in)} to {day(trip.check_out)}. {trip.room.totalText} for the stay, {money(share)} each, paid at the hotel.</p></FadeUp>
          <FadeUp delay={0.3} style={{ marginTop: 36 }}>
            <div className="bar" style={{ width: "min(100%, 820px)" }}>
              {([["Room", trip.room.totalText], ["Deposit each", money(trip.deposit)], ["Cancel by", cancelBy], ["Hotel", hotel]] as const).map(([l, v]) => (<div key={l} className="bar-field"><span className="mono" style={{ color: "var(--muted)" }}>{l}</span><span className="val">{v}</span></div>))}
              <a href="#place" className="pill pill-accent">{mine ? "Your place" : "Join"} <Arrow /></a>
            </div>
          </FadeUp>
        </div>
      </section>

      {/* the visitor's own place: wallet, funding, key */}
      <section id="place" className="wrap trip-two" style={{ display: "grid", gridTemplateColumns: "minmax(0, 1.25fr) minmax(0, 1fr)", gap: "clamp(30px, 5vw, 76px)", paddingTop: 110, paddingBottom: 120, scrollMarginTop: 90 }}>
        <div>
          <Eyebrow>Your place{mine ? <> <span className="dim">·</span> {mine.name}</> : null}</Eyebrow>
          <motion.p key={headline} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5, ease: EASE }} style={{ fontSize: "clamp(34px, 4.4vw, 66px)", fontWeight: 600, lineHeight: 1.02, letterSpacing: "-0.045em", margin: "30px 0 0" }}>{headline}</motion.p>
          {mine?.role === "organiser" || (!mine && isOrganiser) ? (<>
            <p style={{ fontSize: 17, lineHeight: "28px", color: "var(--body)", margin: "26px 0 0", maxWidth: 560 }}>
              Nothing is charged for the room today, so nobody pays a whole share today. Your card guarantees the room, so each of the others puts down {money(trip.deposit)} to you. The agent moves it from their wallet into this one.
            </p>
            <p style={{ fontSize: 17, lineHeight: "28px", color: "var(--body)", margin: "16px 0 0", maxWidth: 560 }}>
              Your own key lets the agent do one thing: send {TOKEN.symbol} from this wallet, up to {money(cap)} a day, until {day(mine?.expiry ?? Math.floor(Date.now() / 1000) + 7 * 86400)}. It uses it only to send deposits back if the booking is cancelled. This wallet also carries the agent&apos;s public identity.
            </p>
          </>) : (<>
            <p style={{ fontSize: 17, lineHeight: "28px", color: "var(--body)", margin: "26px 0 0", maxWidth: 560 }}>
              Nothing is charged for the room today, so nobody pays a whole share today. Each traveller puts down {money(trip.deposit)} to the organiser, whose card guarantees the room. The agent moves it from your own wallet with a key you give it, and sends it back if the booking is cancelled.
            </p>
            <p style={{ fontSize: 17, lineHeight: "28px", color: "var(--body)", margin: "16px 0 0", maxWidth: 560 }}>
              The key can do one thing: send {TOKEN.symbol} from this wallet, up to {money(cap)} a day, until {day(mine?.expiry ?? Math.floor(Date.now() / 1000) + 7 * 86400)}. The cap is the deposit plus room for the network fee. It cannot touch anything else you own, and you can take it back whenever you like.
            </p>
          </>)}
        </div>

        <div style={{ paddingTop: 46 }}>
          {!mine && (places > 0 || (isOrganiser && !organiser)) && (
            <div style={{ display: "grid", gap: 14 }}>
              <input value={name} onChange={(e) => setName(e.target.value)} maxLength={40} placeholder={isOrganiser ? "Your name (you are the organiser)" : "Your name"} aria-label="Your name" style={{ height: 56, borderRadius: 999, border: "1px solid var(--line)", background: "transparent", padding: "0 24px", fontSize: 16.5, outline: 0 }} />
              <button type="button" disabled={!!busy || !canPasskey} onClick={() => join(false)} className="pill pill-accent" style={{ opacity: busy ? 0.55 : 1 }}>{busy === "join" ? "Working…" : wallet ? "Join with your wallet" : "Join with a passkey"} <Arrow /></button>
              {!wallet && <button type="button" disabled={!!busy || !canPasskey} onClick={() => join(true)} className="pill pill-ghost pill-sm" style={{ justifySelf: "start" }}>{busy === "find" ? "Looking…" : "I already have a TripSplit wallet"}</button>}
              <p style={{ fontSize: 14.5, lineHeight: 1.6, color: "var(--body)", margin: 0 }}>{canPasskey ? "Joining makes a wallet that only your device can sign for: no seed phrase, no extension. The passkey stays on your device." : "This browser has no passkeys, so it cannot make a wallet. Open the link in Safari, Chrome or Brave on a phone or laptop with a screen lock."}</p>
            </div>
          )}
          {mine && (
            <div style={{ display: "grid", gap: 0, borderTop: "1px solid var(--line)" }}>
              <Row n="01" title="Wallet" done>
                <a href={addressUrl(mine.wallet)} target="_blank" rel="noreferrer" style={{ textDecoration: "underline", textUnderlineOffset: 4 }}>{short(mine.wallet)}</a>
                <button type="button" onClick={() => copy("addr", mine.wallet)} className="mono" style={{ marginLeft: 14, color: "var(--accent-soft)" }}>{copied === "addr" ? "Copied" : "Copy address"}</button>
                {!ownWallet && <div style={{ color: "var(--accent-soft)", marginTop: 8, fontSize: 14.5 }}>This browser does not hold this wallet&apos;s passkey. Open the trip on the device you joined with.</div>}
              </Row>
              <Row n="02" title="Funds" done={mine.key === "granted" || funded}>
                {bal ? <>{bal.token.toFixed(2)} {TOKEN.symbol} and {bal.celo.toFixed(2)} CELO in the wallet.</> : "Reading the balance…"}
                {mine.key !== "granted" && need && <div style={{ marginTop: 8, color: funded ? "var(--body)" : "var(--ink)" }}>Giving the key costs about {need.token.toFixed(2)} {TOKEN.symbol} and {need.celo.toFixed(2)} CELO{mine.role === "traveller" ? `, and the deposit and its fee come to about ${(trip.deposit + 0.4).toFixed(2)} ${TOKEN.symbol} more` : ""}. {funded ? "That is covered." : `Send that to the address above on ${CHAIN_NAME}.`}</div>}
                {!MAINNET && mine.key !== "granted" && !funded && <div style={{ marginTop: 8, fontSize: 14.5, color: "var(--body)" }}>Test money is free: CELO from <a href="https://faucet.celo.org/celo-sepolia" target="_blank" rel="noreferrer" style={{ textDecoration: "underline" }}>Celo&apos;s faucet</a>, USDC from <a href="https://faucet.circle.com" target="_blank" rel="noreferrer" style={{ textDecoration: "underline" }}>Circle&apos;s</a>.</div>}
              </Row>
              <Row n="03" title="Key" done={mine.key === "granted"}>
                {mine.key === "granted" ? <>The agent holds a key: {TOKEN.symbol} transfers only, up to {money(cap)} a day, until {day(mine.expiry)}.</> : mine.key === "revoked" ? "You took the key back. The agent can no longer move anything from this wallet." : "The agent has no key to this wallet."}
                {mine.key === "revoked" && mine.stopped && <div style={{ marginTop: 10, color: "var(--ink)" }}>{mine.stopped.refused ? <>The agent then tried to move one cent with the old key, at {new Date(mine.stopped.at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}. It was refused: {mine.stopped.plain}</> : mine.stopped.plain}<span className="mono" style={{ display: "block", marginTop: 6, color: "rgba(248,244,235,0.55)", textTransform: "none", letterSpacing: 0 }}>What came back: {mine.stopped.said}</span></div>}
                <div style={{ display: "flex", flexWrap: "wrap", gap: 10, marginTop: 14 }}>
                  {mine.key !== "granted" && <button type="button" disabled={!!busy || !ownWallet || !funded} onClick={grant} className="pill pill-accent pill-sm" style={{ opacity: busy || !ownWallet || !funded ? 0.5 : 1 }}>{busy === "grant" ? "Working…" : mine.key === "revoked" ? "Give the key again" : "Give the agent a key"} <Arrow size={12} /></button>}
                  {mine.key === "granted" && <button type="button" disabled={!!busy || !ownWallet} onClick={revoke} className="pill pill-ghost pill-sm" style={{ opacity: busy || !ownWallet ? 0.5 : 1 }}>{busy === "revoke" ? "Working…" : "Take the key back"} <Arrow size={12} /></button>}
                  {mine.key === "revoked" && <button type="button" disabled={!!busy} onClick={() => tryStopped(mine.id)} className="pill pill-ghost pill-sm" style={{ opacity: busy ? 0.5 : 1 }}>{busy === "stopcheck" ? "Trying…" : "Make the agent try again"} <Arrow size={12} /></button>}
                  {mine.role === "organiser" && mine.key === "granted" && !mine.identity && <button type="button" disabled={!!busy || !ownWallet} onClick={identity} className="pill pill-ghost pill-sm" style={{ opacity: busy ? 0.5 : 1 }}>{busy === "identity" ? "Working…" : "Register the agent's identity"} <Arrow size={12} /></button>}
                </div>
                {mine.identity && <div className="mono" style={{ marginTop: 14, color: "var(--accent-soft)" }}>Agent #{mine.identity.agentId} in the ERC-8004 registry{mine.identity.hash ? <> · <a href={txUrl(mine.identity.hash)} target="_blank" rel="noreferrer" style={{ textDecoration: "underline" }}>transaction</a></> : null}</div>}
              </Row>
              {ownWallet && (
                <Row n="04" title="Leftovers" done={!!outDone}>
                  This wallet is yours, and so is whatever is left in it. You can send it to another address, such as your everyday wallet, at any time.
                  <div style={{ marginTop: 8, fontSize: 14.5, color: "var(--body)" }}>The network fee comes out of this wallet, so a little stays behind, and a balance smaller than the fee cannot be sent.{mine.key === "granted" && mine.money === "none" && mine.role === "traveller" ? " The agent has not collected your deposit yet. If you empty the wallet first, it will have nothing to collect." : ""}{mine.role === "organiser" && refundable > 0 ? " You are holding deposits that go back to the others if the booking is cancelled. Leave enough here for that." : ""}</div>
                  <input value={outTo} onChange={(e) => { setOutTo(e.target.value); setOutPlan(null); }} spellCheck={false} autoComplete="off" placeholder="Address to send to, 0x…" aria-label="Address to send what is left to" style={{ width: "100%", height: 48, marginTop: 14, borderRadius: 999, border: "1px solid var(--line)", background: "transparent", padding: "0 20px", fontSize: 14.5, fontFamily: "var(--font-mono, monospace)", outline: 0 }} />
                  {!outPlan && <div style={{ marginTop: 12 }}><button type="button" disabled={!!busy || !outTo.trim()} onClick={planOut} className="pill pill-ghost pill-sm" style={{ opacity: busy || !outTo.trim() ? 0.5 : 1 }}>{busy === "plan-out" ? "Working it out…" : "Send what's left to this address"} <Arrow size={12} /></button></div>}
                  {outPlan && (
                    <div style={{ marginTop: 14 }}>
                      <div>This sends {outPlan.token > 0 ? <>{outPlan.token.toFixed(2)} {TOKEN.symbol}{outPlan.celo > 0 ? " and " : ""}</> : null}{outPlan.celo > 0 ? <>{outPlan.celo.toFixed(4)} CELO</> : null} to {short(outTo.trim())}. The fee, at most {outPlan.fee.toFixed(outPlan.feeIn === "CELO" ? 4 : 2)} {outPlan.feeIn}, is taken from what stays.</div>
                      <div style={{ display: "flex", flexWrap: "wrap", gap: 10, marginTop: 12 }}>
                        <button type="button" disabled={!!busy} onClick={sendLeft} className="pill pill-accent pill-sm" style={{ opacity: busy ? 0.5 : 1 }}>{busy === "send-out" ? "Sending…" : "Yes, send it"} <Arrow size={12} /></button>
                        <button type="button" disabled={!!busy} onClick={() => setOutPlan(null)} className="pill pill-ghost pill-sm" style={{ opacity: busy ? 0.5 : 1 }}>Cancel</button>
                      </div>
                    </div>
                  )}
                  {outDone && <div className="mono" style={{ marginTop: 14, color: "var(--accent-soft)" }}>Sent {outDone.token > 0 ? `${outDone.token.toFixed(2)} ${TOKEN.symbol}${outDone.celo > 0 ? " and " : ""}` : ""}{outDone.celo > 0 ? `${outDone.celo.toFixed(4)} CELO` : ""} to {short(outDone.to)}{outDone.hash ? <> · <a href={txUrl(outDone.hash)} target="_blank" rel="noreferrer" style={{ textDecoration: "underline" }}>transaction</a></> : null}</div>}
                </Row>
              )}
            </div>
          )}
          {(log.length > 0 || error) && (
            <ul style={{ listStyle: "none", padding: 0, margin: "22px 0 0", display: "grid", gap: 8, fontSize: 15, lineHeight: 1.45 }}>
              {log.map((l, i) => (<motion.li key={i + l} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.4, ease: EASE }} style={{ display: "flex", gap: 10 }}><span style={{ color: "var(--accent)" }}>{String(i + 1).padStart(2, "0")}</span><span>{l}</span></motion.li>))}
              {error && <li role="alert" style={{ color: "var(--accent-soft)" }}>{error}</li>}
            </ul>
          )}
        </div>
      </section>

      {/* everyone on the trip: the template's dates and prices table */}
      <section id="shares" className="wrap" style={{ paddingBottom: 120, scrollMarginTop: 100 }}>
        <Eyebrow>Who is in <span className="dim">·</span> {trip.members.length} of {trip.travellers}</Eyebrow>
        <Lines className="display" style={{ fontSize: "clamp(46px, 7.2vw, 109px)", marginTop: 26 }} lines={[<>Deposits and <span className="serif">keys.</span></>]} />
        <div style={{ marginTop: 56, borderTop: "1px solid var(--line)" }}>
          {trip.members.map((m, i) => {
            return (
              <FadeUp key={m.id} delay={i * 0.06} className="share-row" style={{ display: "grid", gridTemplateColumns: "minmax(0, 1.7fr) minmax(0, 1.5fr) minmax(0, 1.3fr) auto", alignItems: "center", gap: 20, padding: "22px 0", borderBottom: "1px solid var(--line)" }}>
                <span style={{ fontSize: "clamp(26px, 2.7vw, 41px)", fontWeight: 600, letterSpacing: "-0.04em", lineHeight: 1.05 }}>{m.name}{m.id === mine?.id ? <span className="mono" style={{ marginLeft: 12, color: "var(--accent-soft)", verticalAlign: "middle" }}>You</span> : null}</span>
                <span style={{ fontSize: "clamp(17px, 1.4vw, 21px)", fontWeight: 600, letterSpacing: "-0.02em" }}>
                  {m.role === "organiser" ? <>Card guarantees the room <span className="mono" style={{ opacity: 0.6, marginLeft: 8 }}>Organiser</span></> : m.money === "paid" ? <>{money(trip.deposit)} deposit paid</> : m.money === "refunded" ? <>{money(trip.deposit)} sent back</> : <>{money(trip.deposit)} deposit due</>}
                  {m.txs.map((x) => (<a key={x.hash} href={txUrl(x.hash)} target="_blank" rel="noreferrer" className="mono" style={{ display: "block", marginTop: 6, color: "var(--accent-soft)", textDecoration: "underline", textUnderlineOffset: 4 }}>{x.kind === "collect" ? "Paid" : "Sent back"} · {x.codes?.includes(TAG) ? "tagged" : "tag not read"} · {short(x.hash)}</a>))}
                  {m.note && <span style={{ display: "block", marginTop: 6, fontSize: 14, fontWeight: 400, color: "var(--accent-soft)" }}>{m.note}</span>}
                  {m.key === "revoked" && m.revokeTx && <a href={txUrl(m.revokeTx)} target="_blank" rel="noreferrer" className="mono" style={{ display: "block", marginTop: 6, color: "var(--accent-soft)", textDecoration: "underline", textUnderlineOffset: 4 }}>Key taken back · {short(m.revokeTx)}</a>}
                  {m.key === "revoked" && m.stopped?.refused && <span style={{ display: "block", marginTop: 6, fontSize: 14, fontWeight: 400, color: "var(--accent-soft)" }}>The agent last tried the old key at {new Date(m.stopped.at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })} and was refused</span>}
                  {m.key === "revoked" && isOrganiser && <button type="button" disabled={!!busy} onClick={() => tryStopped(m.id)} className="mono" style={{ display: "block", marginTop: 8, color: "var(--ink)", textDecoration: "underline", textUnderlineOffset: 4, background: "none", border: 0, padding: 0, cursor: "pointer", opacity: busy ? 0.5 : 1 }}>{busy === "stopcheck" ? "Trying…" : "Make the agent try the old key"}</button>}
                </span>
                <span className="mono" style={{ color: m.key === "granted" ? "var(--accent-soft)" : "rgba(248,244,235,0.55)" }}>{m.key === "granted" ? `Key: ${money(fromUnits(m.cap))} a day, to ${day(m.expiry)}` : m.key === "revoked" ? "Key taken back" : "No key yet"}</span>
                <a href={addressUrl(m.wallet)} target="_blank" rel="noreferrer" className="pill pill-ghost pill-sm" style={{ justifySelf: "end", minWidth: 132 }}>{short(m.wallet)} <Arrow size={12} /></a>
              </FadeUp>
            );
          })}
          {Array.from({ length: Math.max(0, places) }, (_, i) => (
            <div key={i} className="share-row" style={{ display: "grid", gridTemplateColumns: "minmax(0, 1.7fr) minmax(0, 1.5fr) minmax(0, 1.3fr) auto", alignItems: "center", gap: 20, padding: "22px 0", borderBottom: "1px solid var(--line)", opacity: 0.5 }}>
              <span style={{ fontSize: "clamp(26px, 2.7vw, 41px)", fontWeight: 600, letterSpacing: "-0.04em", lineHeight: 1.05 }}>Open place</span>
              <span style={{ fontSize: "clamp(17px, 1.4vw, 21px)", fontWeight: 600 }}>{money(trip.deposit)} deposit due</span>
              <span className="mono">Waiting for a traveller</span><span />
            </div>
          ))}
        </div>
        <p style={{ fontSize: 14.5, lineHeight: 1.6, color: "var(--body)", marginTop: 22, maxWidth: 720 }}>Every row is read from {CHAIN_NAME}. A key is checked on the wallet itself, and each transfer is read back with Celo&apos;s attribution library to confirm it carries the tag <span style={{ color: "var(--ink)" }}>{TAG}</span>.</p>
      </section>

      {/* the organiser's controls */}
      {isOrganiser && (
        <section className="wrap" style={{ paddingBottom: 140 }}>
          <Eyebrow>Organiser <span className="dim">·</span> only you see this</Eyebrow>
          <Lines className="display" style={{ fontSize: "clamp(40px, 5.6vw, 84px)", marginTop: 26, lineHeight: 0.95 }} lines={[<>Run the <span className="serif">split.</span></>]} />
          <div style={{ marginTop: 40, display: "grid", gap: 0, borderTop: "1px solid var(--line)", maxWidth: 900 }}>
            <Row n="01" title="Invite" done={places <= 0}>
              Send this link to the {trip.travellers - 1 === 1 ? "other traveller" : `other ${trip.travellers - 1} travellers`}. They join from their own phone.
              <div style={{ marginTop: 12 }}><button type="button" onClick={() => copy("link", window.location.href.split("#")[0])} className="pill pill-ghost pill-sm">{copied === "link" ? "Copied" : "Copy the trip link"} <Arrow size={12} /></button></div>
            </Row>
            <Row n="02" title="Hotel" done={trip.booking.status === "booked"}>
              {trip.booking.status === "booked" ? `Marked as booked on ${day(trip.booking.at!)}.` : trip.booking.status === "cancelled" ? `Marked as cancelled on ${day(trip.booking.at!)}.` : trip.booking.status === "dry-run" ? "The agent reached the final step in a dry run. Nothing is booked." : "The room is not booked yet."}
              <div style={{ display: "flex", flexWrap: "wrap", gap: 10, marginTop: 12 }}>
                {trip.booking.status !== "booked" && <button type="button" disabled={!!busy} onClick={() => setBooking("booked")} className="pill pill-ghost pill-sm">Mark as booked</button>}
                {trip.booking.status !== "cancelled" && <button type="button" disabled={!!busy} onClick={() => setBooking("cancelled")} className="pill pill-ghost pill-sm">Mark as cancelled</button>}
              </div>
            </Row>
            <Row n="03" title="Deposits" done={payable === 0 && refundable > 0}>
              {!organiser ? "Take your own place first, so deposits have somewhere to go." : payable ? `${payable} ${payable === 1 ? "traveller has" : "travellers have"} given the agent a key and not paid yet.` : refundable ? `${refundable} ${refundable === 1 ? "deposit is" : "deposits are"} in your wallet.` : "No traveller has given the agent a key yet."}
              <div style={{ display: "flex", flexWrap: "wrap", gap: 10, marginTop: 12 }}>
                <button type="button" disabled={!!busy || !organiser || !payable} onClick={() => organise("collect")} className="pill pill-accent pill-sm" style={{ opacity: busy || !organiser || !payable ? 0.5 : 1 }}>{busy === "collect" ? "Collecting…" : "Collect deposits"} <Arrow size={12} /></button>
                <button type="button" disabled={!!busy || !refundable || organiser?.key !== "granted"} onClick={() => organise("refund")} className="pill pill-ghost pill-sm" style={{ opacity: busy || !refundable || organiser?.key !== "granted" ? 0.5 : 1 }}>{busy === "refund" ? "Sending back…" : "Send deposits back"} <Arrow size={12} /></button>
              </div>
              {refundable > 0 && organiser?.key !== "granted" && <div style={{ marginTop: 10, fontSize: 14.5, color: "var(--body)" }}>To send deposits back, give the agent a key to your own wallet above.</div>}
            </Row>
            <Row n="04" title="Flights" done={!!trip.flights}>
              The agent can check flights to {trip.city} for {day(trip.check_in)}. It buys the search from buy, Celo&apos;s service marketplace, and pays for that one request over x402 from your wallet, under its key.
              {trip.flights && (
                <div style={{ marginTop: 12, padding: "14px 16px", border: "1px solid var(--line)", borderRadius: 14 }}>
                  <div>{trip.flights.origin} to {trip.flights.destination}, {day(trip.flights.date)}: {trip.flights.cheapest ? <>cheapest of {trip.flights.found} is {trip.flights.cheapest.price}{trip.flights.cheapest.airline ? ` with ${trip.flights.cheapest.airline}` : ""}{trip.flights.cheapest.stops === 0 ? ", direct" : trip.flights.cheapest.stops ? `, ${trip.flights.cheapest.stops} ${trip.flights.cheapest.stops === 1 ? "stop" : "stops"}` : ""}.</> : "the search came back with no priced flights."}</div>
                  <div className="mono" style={{ marginTop: 8, fontSize: 12, letterSpacing: "0.04em", textTransform: "uppercase", color: "rgba(248,244,235,0.62)" }}>
                    Paid {usd3(trip.flights.price)} in {trip.flights.token} over x402 · {trip.flights.tx ? <a href={txUrl(trip.flights.tx)} target="_blank" rel="noreferrer" style={{ textDecoration: "underline" }}>{short(trip.flights.tx)}</a> : "no receipt returned"} · {trip.flights.codes?.includes(TAG) ? "tagged" : "settled by Celo's facilitator, which adds no tag"}
                  </div>
                </div>
              )}
              {organiser?.key !== "granted" ? <div style={{ marginTop: 10, fontSize: 14.5, color: "var(--body)" }}>Give the agent a key to your own wallet above first. It pays from there.</div> : (
                <>
                  <div style={{ display: "flex", flexWrap: "wrap", gap: 10, marginTop: 12, alignItems: "center" }}>
                    <input value={fly.from} onChange={(e) => { setFly({ ...fly, from: e.target.value.replace(/[^A-Za-z]/g, "").slice(0, 3).toUpperCase() }); setFlyQuote(null); }} placeholder="From, e.g. ABV" aria-label="Airport code you fly from" className="mono" style={{ width: 150, height: 40, borderRadius: 999, border: "1px solid var(--line)", background: "transparent", color: "var(--ink)", padding: "0 16px", fontSize: 13 }} />
                    <input value={flyTo} onChange={(e) => { setFly({ ...fly, to: e.target.value.replace(/[^A-Za-z]/g, "").slice(0, 3).toUpperCase() }); setFlyQuote(null); }} placeholder="To, e.g. LOS" aria-label="Airport code you fly to" className="mono" style={{ width: 150, height: 40, borderRadius: 999, border: "1px solid var(--line)", background: "transparent", color: "var(--ink)", padding: "0 16px", fontSize: 13 }} />
                    {!flyQuote && <button type="button" disabled={!!busy || fly.from.length !== 3 || flyTo.length !== 3} onClick={flyPrice} className="pill pill-ghost pill-sm" style={{ opacity: busy || fly.from.length !== 3 || flyTo.length !== 3 ? 0.5 : 1 }}>{busy === "fly-price" ? "Asking…" : "See the price"} <Arrow size={12} /></button>}
                  </div>
                  {last.startsWith("fly") && (busy || error) && <div role={error ? "alert" : "status"} style={{ marginTop: 10, fontSize: 14.5, color: error ? "var(--accent-soft)" : "var(--body)" }}>{error ?? log.at(-1) ?? "Working…"}</div>}
                  {flyQuote && (
                    <div style={{ marginTop: 12 }}>
                      <div>One search, {flyQuote.origin} to {flyQuote.destination} on {day(flyQuote.date)}, costs {usd3(flyQuote.price)} in {TOKEN.symbol}. It goes from your wallet {short(flyQuote.payer)} to buy at {short(flyQuote.seller)}, and Celo&apos;s x402 facilitator settles it. Nothing is paid until you press the button.</div>
                      {!flyQuote.allowed && <div style={{ marginTop: 8, color: "var(--body)", fontSize: 14.5 }}>Your wallet has not yet allowed the agent&apos;s key to pay for data. One passkey confirmation sets that, for this key and {TOKEN.symbol} only. It does not raise the key&apos;s daily cap.{!ownWallet || mine?.role !== "organiser" ? " Open this page on the device that holds your wallet's passkey to do it." : ""}</div>}
                      <div style={{ display: "flex", flexWrap: "wrap", gap: 10, marginTop: 12 }}>
                        {!flyQuote.allowed && <button type="button" disabled={!!busy || !ownWallet || mine?.role !== "organiser"} onClick={flyAllow} className="pill pill-accent pill-sm" style={{ opacity: busy || !ownWallet || mine?.role !== "organiser" ? 0.5 : 1 }}>{busy === "fly-allow" ? "Working…" : "Let the key pay for data"} <Arrow size={12} /></button>}
                        {flyQuote.allowed && <button type="button" disabled={!!busy} onClick={flyPay} className="pill pill-accent pill-sm" style={{ opacity: busy ? 0.5 : 1 }}>{busy === "fly-pay" ? "Paying…" : `Pay ${usd3(flyQuote.price)} and search`} <Arrow size={12} /></button>}
                        <button type="button" disabled={!!busy} onClick={() => setFlyQuote(null)} className="pill pill-ghost pill-sm" style={{ opacity: busy ? 0.5 : 1 }}>Cancel</button>
                      </div>
                    </div>
                  )}
                </>
              )}
            </Row>
          </div>
        </section>
      )}
    </>
  );
}

function Row({ n, title, done, children }: { n: string; title: string; done?: boolean; children: React.ReactNode }) {
  return (
    <div style={{ display: "grid", gridTemplateColumns: "44px 110px minmax(0, 1fr)", gap: 14, padding: "22px 0", borderBottom: "1px solid var(--line)", alignItems: "start" }}>
      <span className="mono" style={{ color: done ? "var(--accent)" : "rgba(248,244,235,0.5)" }}>{n}</span>
      <span style={{ fontSize: 19, fontWeight: 600, letterSpacing: "-0.02em" }}>{title}</span>
      <div style={{ fontSize: 16, lineHeight: 1.5 }}>{children}</div>
    </div>
  );
}
