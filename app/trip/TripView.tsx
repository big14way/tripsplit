"use client";
import { AnimatePresence, motion } from "motion/react";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { CHAIN_NAME, TOKEN } from "@/lib/chain";
import { dryRun, steps } from "@/lib/content";
import { Arrow, EASE, Eyebrow, FadeUp, Lines, Photo, StepLine } from "@/components/ui";

type Trip = { city: string | null; country: string | null; check_in: string | null; check_out: string | null; travellers: number | null; budget_per_person_usd: number | null; missing: string[]; question: string | null };
const fmt = (d: string | null) => (d ? new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", timeZone: "UTC" }).format(new Date(d + "T00:00:00Z")) : null);
const nightsBetween = (a: string | null, b: string | null) => (a && b ? Math.max(1, Math.round((Date.parse(b) - Date.parse(a)) / 86400000)) : null);
const money = (n: number) => `$${n.toFixed(2)}`;
type Room = { url: string | null; hotel: string; room: string | null; address: string | null; total: number; totalText: string; schedule: string | null; cancellation: string | null; each: number; travellers: number; foundAt: string; matched: number | null; rank: number; overBudget?: boolean };
type Booking = { status: "idle" | "running" | "done" | "error"; log: string[]; error?: string; code?: string | null; result?: { status: string; note?: string | null; testCard: boolean; cardAsked: boolean; totalText: string; hotel: string } };
type Vault = { mode: "dry-run" | "live" | "dry-run-no-card" | "unavailable"; card: { brand: string; last4: string } | null; cardSaved?: boolean; missingDetails: string[]; needsCode: boolean };
type Search = { status: "idle" | "running" | "done" | "error"; log: string[]; room?: Room; error?: string };

export default function TripView() {
  const q = useSearchParams();
  const where = q.get("where") ?? "Lagos", when = q.get("when") ?? "12 Dec, 2 nights", people = q.get("people") ?? "3 people";
  const message = `A room in ${where}. When: ${when}. Travellers: ${people}.`;
  const [state, setState] = useState<{ status: "loading" | "ok" | "error"; trip?: Trip; error?: string }>({ status: "loading" });
  const [step, setStep] = useState(1);
  const [search, setSearch] = useState<Search>({ status: "idle", log: [] });
  const [booking, setBooking] = useState<Booking>({ status: "idle", log: [] });
  const [vault, setVault] = useState<Vault | null>(null);
  const [code, setCode] = useState("");
  useEffect(() => { fetch("/api/book").then((r) => r.json()).then(setVault).catch(() => setVault({ mode: "unavailable", card: null, missingDetails: [], needsCode: false })); }, []);
  const router = useRouter();
  const [deposit, setDeposit] = useState("");
  const [opening, setOpening] = useState<{ busy: boolean; error?: string }>({ busy: false });

  useEffect(() => {
    let off = false; setState({ status: "loading" });
    fetch("/api/understand", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ message }) })
      .then(async (r) => { const j = await r.json(); if (off) return; if (r.ok) setState({ status: "ok", trip: j.trip }); else setState({ status: "error", error: j.error }); })
      .catch(() => !off && setState({ status: "error", error: "The agent is not reachable right now." }));
    return () => { off = true; };
  }, [message]);

  const trip = state.trip;
  const ready = state.status === "ok" && trip && !trip.missing.length && trip.city && trip.check_in && trip.check_out && trip.travellers;
  const searchKey = ready ? JSON.stringify([trip.city, trip.country, trip.check_in, trip.check_out, trip.travellers, trip.budget_per_person_usd]) : "";

  // Live search: the agent's browser steps arrive as they happen.
  useEffect(() => {
    if (!searchKey || !trip) return;
    const ctl = new AbortController();
    const timer = setTimeout(async () => {
      setSearch({ status: "running", log: [] }); setStep(1); setBooking({ status: "idle", log: [] });
      try {
        const ask = () => fetch("/api/search", { method: "POST", signal: ctl.signal, headers: { "content-type": "application/json" }, body: JSON.stringify({ city: trip.city, country: trip.country, check_in: trip.check_in, check_out: trip.check_out, travellers: trip.travellers, budget_per_person_usd: trip.budget_per_person_usd }) });
        let res = await ask();
        // The agent has one browser. If it is still closing the last session, wait and ask again.
        for (let tries = 0; res.status === 429 && tries < 36; tries++) { if (tries === 1) setSearch((s) => ({ ...s, log: ["The agent has one browser and it is on another search. Waiting for it (up to three minutes)"] })); await new Promise((r) => setTimeout(r, 5000)); if (ctl.signal.aborted) return; res = await ask(); }
        const reader = res.body!.getReader(); const dec = new TextDecoder(); let buf = "";
        for (;;) {
          const { value, done } = await reader.read(); if (done) break;
          buf += dec.decode(value, { stream: true });
          const lines = buf.split("\n"); buf = lines.pop() ?? "";
          for (const l of lines) {
            if (!l.trim()) continue; const ev = JSON.parse(l);
            if (ev.text) setSearch((s) => ({ ...s, log: [...s.log, ev.text] }));
            if (ev.step === "terms") setStep(2);
            if (ev.result) setSearch((s) => ({ ...s, status: "done", room: ev.result }));
            if (ev.error) setSearch((s) => ({ ...s, status: "error", error: ev.error }));
          }
        }
        setSearch((s) => (s.status === "running" ? { ...s, status: "error", error: "The search ended without a result." } : s));
      } catch { if (!ctl.signal.aborted) setSearch((s) => ({ ...s, status: "error", error: "The agent's browser could not be reached." })); }
    }, 350);
    return () => { clearTimeout(timer); ctl.abort(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchKey]);

  async function approve() {
    const r = search.room; if (!r?.url || !trip) return;
    setBooking({ status: "running", log: [] }); setStep(3);
    try {
      const res = await fetch("/api/book", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ url: r.url, hotel: r.hotel, room: r.room, approvedTotal: r.total, check_in: trip.check_in, check_out: trip.check_out, travellers: trip.travellers, code }) });
      const reader = res.body!.getReader(); const dec = new TextDecoder(); let buf = "";
      for (;;) {
        const { value, done } = await reader.read(); if (done) break;
        buf += dec.decode(value, { stream: true });
        const lines = buf.split("\n"); buf = lines.pop() ?? "";
        for (const l of lines) {
          if (!l.trim()) continue; const ev = JSON.parse(l);
          if (ev.text) setBooking((s) => ({ ...s, log: [...s.log, ev.text] }));
          if (ev.result) setBooking((s) => ({ ...s, status: "done", result: ev.result }));
          if (ev.error) setBooking((s) => ({ ...s, status: "error", error: ev.error, code: ev.code ?? null }));
        }
      }
      setBooking((s) => (s.status === "running" ? { ...s, status: "error", error: "The booking step ended without an answer. Nothing was booked." } : s));
    } catch { setBooking((s) => ({ ...s, status: "error", error: "The agent's browser could not be reached. Nothing was booked." })); }
  }

  const room = search.room;
  const live = !!room;
  const total = room?.total ?? dryRun.total;
  const cancelBy = room?.cancellation?.replace(/^Free cancellation before\s*/i, "") || dryRun.cancelBy;
  const n = Math.min(8, Math.max(1, trip?.travellers ?? (parseInt(people, 10) || 3)));
  const nights = nightsBetween(trip?.check_in ?? null, trip?.check_out ?? null);
  const share = total / n;
  const limit = Math.ceil((share + 1) * 2) / 2; // share plus room for the agent's own fees
  const city = trip?.city ?? where;
  const names = useMemo(() => Array.from({ length: n }, (_, i) => (i === 0 ? "You, the organiser" : `Traveller ${i + 1}`)), [n]);
  const suggested = Math.max(0.5, Math.round(share * 0.05 * 2) / 2); // about 5% of a share, in half dollars
  const depositNow = deposit === "" ? suggested : Number(deposit);

  // Opens a trip the others can join from their own phones. Only a record is made: no wallet or card is touched.
  async function openSplit() {
    if (!room || !trip) return;
    setOpening({ busy: true });
    try {
      const r = await fetch("/api/trips", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ city, check_in: trip.check_in, check_out: trip.check_out, travellers: n, deposit: depositNow, room: { hotel: room.hotel, room: room.room, total: room.total, totalText: room.totalText, cancellation: room.cancellation } }) });
      const j = await r.json(); if (!r.ok) { setOpening({ busy: false, error: j.error }); return; }
      localStorage.setItem(`tripsplit:org:${j.id}`, j.organiserToken);
      const st = booking.result?.status;
      if (st === "booked" || st === "dry-run") await fetch(`/api/trips/${j.id}/booking`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ organiserToken: j.organiserToken, status: st }) }).catch(() => {});
      router.push(`/t/${j.id}`);
    } catch { setOpening({ busy: false, error: "The trip could not be opened. Try again." }); }
  }
  const s = steps[step];

  const understood = state.status === "loading" ? "Reading your request…" : state.status === "error" ? "The agent could not read that request." : trip?.missing.length ? "The agent needs one more thing from you." :
    `${nights ?? "A few"} ${nights === 1 ? "night" : "nights"} in ${city}${trip?.check_in ? ` from ${fmt(trip.check_in)}` : ""} for ${n} ${n === 1 ? "traveller" : "travellers"}${trip?.budget_per_person_usd ? `, under $${trip.budget_per_person_usd} each` : ""}.`;

  return (
    <>
      {/* hero: the template's tour page hero, with the room in place of the tour */}
      <section style={{ position: "relative", minHeight: "max(100vh, 720px)", display: "flex", alignItems: "flex-end", overflow: "hidden" }}>
        <Photo name="trip-hero" shade="linear-gradient(180deg, rgba(12,18,16,0.7) 0%, rgba(12,18,16,0.25) 40%, rgba(12,18,16,0.95) 100%)" />
        <div className="wrap" style={{ position: "relative", width: "100%", paddingBottom: 66, paddingTop: 160 }}>
          <FadeUp><Eyebrow>Trip <span className="dim">·</span> {city} <span className="dim">·</span> {n} {n === 1 ? "traveller" : "travellers"}</Eyebrow></FadeUp>
          <Lines as="h1" className="display" delay={0.1} style={{ fontSize: "clamp(48px, 7.6vw, 115px)", marginTop: 24 }} lines={[<>A room in <span className="serif">{city}.</span></>]} />
          <FadeUp delay={0.3} style={{ marginTop: 40 }}>
            <div className="bar" style={{ width: "min(100%, 760px)" }}>
              {([["Room", search.status === "running" ? "Searching…" : money(total)], ["Each", search.status === "running" ? "…" : money(share)], ["Cancel by", search.status === "running" ? "…" : cancelBy], ["Pay today", "$0.00"]] as const).map(([l, v]) => (<div key={l} className="bar-field"><span className="mono" style={{ color: "var(--muted)" }}>{l}</span><span className="val">{v}</span></div>))}
              <a href={live ? "#approve" : "#shares"} className="pill pill-accent">{live ? "Review and approve" : "See the split"} <Arrow /></a>
            </div>
          </FadeUp>
        </div>
      </section>

      {/* what the agent understood */}
      <section className="wrap trip-two" style={{ display: "grid", gridTemplateColumns: "minmax(0, 1.4fr) minmax(0, 1fr)", gap: "clamp(30px, 5vw, 76px)", paddingTop: 110, paddingBottom: 120 }}>
        <div>
          <Eyebrow>The request <span className="dim">·</span> read by Claude Haiku</Eyebrow>
          <AnimatePresence mode="wait">
            <motion.p key={understood} initial={{ opacity: 0, y: 12 }} animate={{ opacity: state.status === "loading" ? 0.5 : 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.5, ease: EASE }} style={{ fontSize: "clamp(28px, 3vw, 45px)", fontWeight: 600, lineHeight: 1.06, letterSpacing: "-0.04em", margin: "32px 0 0" }}>{understood}</motion.p>
          </AnimatePresence>
        </div>
        <div style={{ fontSize: 17, lineHeight: "28px", color: "var(--body)", paddingTop: 50 }}>
          {state.status === "error" && <p style={{ margin: 0, color: "var(--accent-soft)" }}>{state.error} You can still read how a trip runs below.</p>}
          {state.status === "ok" && trip?.question && <p style={{ margin: 0, color: "var(--ink)" }}>{trip.question}</p>}
          {state.status === "ok" && !trip?.question && <p style={{ margin: 0 }}>You typed “{where}”, “{when}” and “{people}”. The agent turned that into a city, two dates and a head count, and it would ask if anything were missing.</p>}
          {state.status === "loading" && <p style={{ margin: 0 }}>The agent is turning what you typed into a city, two dates and a head count.</p>}
          {(search.status === "running" || search.log.length > 0) && (
            <div style={{ margin: "22px 0 0", borderTop: "1px solid var(--line)", paddingTop: 18 }}>
              <div className="mono eyebrow" style={{ color: "var(--ink)" }}>{search.status === "running" ? "The agent is searching now" : "What the agent just did"}</div>
              <ul style={{ listStyle: "none", padding: 0, margin: "14px 0 0", display: "grid", gap: 8, fontSize: 15, lineHeight: 1.45 }}>
                {search.log.map((l, i) => (<motion.li key={i + l} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.4, ease: EASE }} style={{ display: "flex", gap: 10 }}><span style={{ color: "var(--accent)" }}>{String(i + 1).padStart(2, "0")}</span><span>{l}</span></motion.li>))}
                {search.status === "running" && <li style={{ opacity: 0.6 }}>This takes one to three minutes: it is driving a real browser and reading each hotel's terms.</li>}
              </ul>
            </div>
          )}
          {live && room && (
            <p style={{ margin: "18px 0 0", color: "var(--ink)" }}>Found live: {room.room ? `the ${room.room} at ` : ""}{room.hotel}{room.address ? `, ${room.address}` : ""}. {room.totalText} for the stay, which is {money(room.each)} each. {room.schedule ?? "No payment today."} {room.cancellation ?? ""}{room.overBudget ? " This is the cheapest room that passed the rules, and it is over the budget you gave." : ""}</p>
          )}
          {search.status === "error" && <p style={{ margin: "18px 0 0", color: "var(--accent-soft)" }}>{search.error} No live room was found this time. The figures on this page are only an example, from a dry run on {dryRun.date}: the {dryRun.room} at {dryRun.hotel}, {money(dryRun.total)}. Reload to search again.</p>}
          {search.status === "idle" && state.status !== "loading" && <p style={{ margin: "18px 0 0" }}>Until a search runs, the figures on this page are the room from our dry run on {dryRun.date}: the {dryRun.room} at {dryRun.hotel} in {dryRun.city}, {money(dryRun.total)} for one night.</p>}
          <p style={{ margin: "18px 0 0" }}>The search only reads. Nothing of yours is used until you approve below.</p>
        </div>
      </section>

      {/* the decision: shown once the agent has a room that passed the rules */}
      {live && room && (
        <section id="approve" className="wrap" style={{ paddingBottom: 120, scrollMarginTop: 110 }}>
          <Eyebrow>The decision <span className="dim">·</span> yours</Eyebrow>
          <Lines className="display" style={{ fontSize: "clamp(40px, 5.6vw, 84px)", marginTop: 26, lineHeight: 0.95 }} lines={[<>Book it for <span className="serif">{room.totalText}?</span></>]} />
          <p style={{ fontSize: "clamp(18px, 1.52vw, 23px)", lineHeight: 1.4, letterSpacing: "-0.015em", maxWidth: 760, margin: "26px 0 0" }}>{room.room ? `${room.room}, ` : ""}{room.hotel}. {money(room.each)} each for {n} {n === 1 ? "traveller" : "travellers"}. {room.schedule ?? "No payment today."} {room.cancellation ?? ""}</p>
          <FadeUp style={{ marginTop: 34, display: "flex", flexWrap: "wrap", gap: 14, alignItems: "center" }}>
            <div className="bar" style={{ width: "min(100%, 820px)" }}>
              {([["Total", room.totalText], ["Pay today", "$0.00"], ["Card", vault?.card ? `Ending ${vault.card.last4}` : vault?.cardSaved ? "The organiser's" : "None saved"], ["Mode", vault?.mode === "live" ? "Real booking" : "Dry run"]] as const).map(([l, v]) => (<div key={l} className="bar-field"><span className="mono" style={{ color: "var(--muted)" }}>{l}</span><span className="val">{v}</span></div>))}
              <button type="button" onClick={approve} disabled={booking.status === "running" || !room.url || vault?.mode === "unavailable" || (vault?.needsCode && code.length < 8)} className="pill pill-accent" style={{ opacity: booking.status === "running" || !room.url ? 0.55 : 1 }}>{booking.status === "running" ? "Working…" : booking.status === "done" ? "Run it again" : "Approve"} <Arrow /></button>
            </div>
            {vault?.needsCode && <input value={code} onChange={(e) => setCode(e.target.value)} type="password" autoComplete="off" placeholder="Organiser's code" aria-label="Organiser's code" style={{ height: 56, borderRadius: 999, border: "1px solid var(--line)", background: "transparent", padding: "0 22px", width: 220, outline: 0 }} />}
          </FadeUp>
          <p className="mono" style={{ color: "var(--accent-soft)", marginTop: 18, maxWidth: 820, textTransform: "none", letterSpacing: "0.02em", fontSize: 13, lineHeight: 1.6 }}>
            {vault?.mode === "live" ? "This makes a real booking in your name, with your saved card as the guarantee. Nothing is charged today, and it can be cancelled free before the date above. Agent Vault checks the total against your spending limit before it types the card." : vault?.mode === "dry-run-no-card" ? "Dry run: the agent goes to the final step, leaves the card form empty and stops before “Complete booking”." : vault?.mode === "unavailable" ? "Agent Vault is not reachable, so the booking step is switched off." : "Dry run: Agent Vault types its test card, never yours, and the agent stops before “Complete booking”. Nothing is booked."}
            {vault?.missingDetails.length ? ` Missing in Agent Vault: ${vault.missingDetails.join(", ").replace(/_/g, " ")}.` : ""}
          </p>
          {(booking.status !== "idle") && (
            <div style={{ marginTop: 30, borderTop: "1px solid var(--line)", paddingTop: 22, maxWidth: 820 }}>
              <div className="mono eyebrow">{booking.status === "running" ? "The agent is at the hotel's checkout now" : "What the agent just did"}</div>
              <ul style={{ listStyle: "none", padding: 0, margin: "16px 0 0", display: "grid", gap: 10, fontSize: 16, lineHeight: 1.45 }}>
                {booking.log.map((l, i) => (<motion.li key={i + l} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.4, ease: EASE }} style={{ display: "flex", gap: 12 }}><span className="mono" style={{ color: "var(--accent)" }}>{String(i + 1).padStart(2, "0")}</span><span>{l}</span></motion.li>))}
                {booking.status === "running" && <li style={{ opacity: 0.6, fontSize: 15 }}>{vault?.mode === "live" ? "A few minutes. Keep your Agent Vault dashboard or email open: it may ask you for the card's security code or a bank check, and the agent waits for you." : "About a minute."}</li>}
              </ul>
              {booking.status === "done" && booking.result && (
                <p style={{ fontSize: "clamp(20px, 1.9vw, 28px)", fontWeight: 600, letterSpacing: "-0.03em", lineHeight: 1.2, margin: "24px 0 0" }}>
                  {booking.result.status === "dry-run" ? "Stopped before “Complete booking”. Nothing is booked, and nothing can be charged." : booking.result.status === "booked" ? "Booked. Booking.com emails the confirmation to you; the agent cannot read the page after a card is typed. Cancel free before the date above." : booking.result.status === "needs-you" ? `Your bank's check was not finished, so the agent stopped. ${booking.result.note ?? ""} Check your email before trying again.` : booking.result.status === "rejected" ? "Booking.com did not take the booking. Nothing is booked." : "The agent clicked “Complete booking” once and could not confirm the result. Your card number reached Booking.com. Check your email for a confirmation before doing anything else."}
                </p>
              )}
              {booking.status === "error" && <p style={{ fontSize: booking.code === "limit_reached" ? "clamp(20px, 1.9vw, 28px)" : 18, fontWeight: booking.code === "limit_reached" ? 600 : 400, letterSpacing: booking.code === "limit_reached" ? "-0.03em" : undefined, lineHeight: 1.25, color: booking.code === "limit_reached" ? "var(--ink)" : "var(--accent-soft)", margin: "22px 0 0" }}>{booking.error}</p>}
            </div>
          )}
        </section>
      )}

      {/* the run, as the template's day card */}
      <section className="wrap" style={{ paddingBottom: 120 }}>
        <Eyebrow>The run <span className="dim">·</span> 6 steps</Eyebrow>
        <Lines className="display" style={{ fontSize: "clamp(46px, 7.2vw, 109px)", marginTop: 26 }} lines={["The run,", <>step by <span className="serif">step.</span></>]} />
        <FadeUp style={{ position: "relative", borderRadius: 24, overflow: "hidden", marginTop: 56, minHeight: "clamp(420px, 44vw, 660px)", display: "flex", alignItems: "flex-end" }}>
          {steps.map((x, i) => (<div key={x.key} style={{ position: "absolute", inset: 0, opacity: i === step ? 1 : 0, transition: "opacity 0.9s ease" }}><Photo name={x.photo} shade="linear-gradient(180deg, rgba(12,18,16,0.3) 0%, rgba(12,18,16,0.3) 40%, rgba(12,18,16,0.92) 100%)" /></div>))}
          <div aria-hidden="true" style={{ position: "absolute", right: "clamp(20px, 4vw, 60px)", top: "clamp(20px, 3vw, 44px)", fontSize: "clamp(110px, 17vw, 260px)", fontWeight: 600, lineHeight: 0.8, letterSpacing: "-0.05em", color: "transparent", WebkitTextStroke: "1.5px rgba(248,244,235,0.85)" }}>0{step + 1}</div>
          <AnimatePresence mode="wait">
            <motion.div key={s.key} initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.5, ease: EASE }} style={{ position: "relative", padding: "clamp(24px, 3.4vw, 52px)", maxWidth: 620 }}>
              <div className="mono">Step 0{step + 1} / 0{steps.length} <span style={{ color: "var(--accent-soft)", marginLeft: 12 }}>{s.short}</span></div>
              <h3 style={{ fontSize: "clamp(34px, 3.9vw, 59px)", fontWeight: 600, letterSpacing: "-0.045em", lineHeight: 1.05, margin: "16px 0 0" }}>{s.title}</h3>
              <p style={{ fontSize: 17, lineHeight: 1.55, margin: "14px 0 0" }}>{s.body}</p>
              <div className="mono" style={{ color: "var(--accent-soft)", marginTop: 16 }}>{s.meta}</div>
            </motion.div>
          </AnimatePresence>
        </FadeUp>
        <div style={{ marginTop: 34 }}><StepLine active={step} onPick={setStep} items={steps.map((x, i) => ({ top: `Step ${i + 1}`, name: x.title }))} /></div>
      </section>

      {/* what the agent may and may not do: the template's included / not included lists */}
      <section className="wrap" style={{ paddingBottom: 130 }}>
        <Eyebrow>What you are agreeing to</Eyebrow>
        <Lines className="display" style={{ fontSize: "clamp(46px, 7.2vw, 109px)", marginTop: 26 }} lines={[<>What it <span className="serif">may do.</span></>]} />
        <div className="trip-lists" style={{ display: "grid", gridTemplateColumns: "minmax(0, 1.4fr) minmax(0, 1fr)", gap: "clamp(30px, 6vw, 90px)", marginTop: 60 }}>
          {([["It may", true, ["Search Booking.com through Agent Vault’s browser", "Fill in your name, email and phone from tokens", "Have Agent Vault type the card, inside the card’s limit", "Move each share, up to that traveller’s daily cap"]], ["It may not", false, ["See your card number or your password", "Book a prepaid or non-refundable room", "Send more than a cap, or anything after it expires", "Give itself a standing approval on your wallet"]]] as const).map(([label, yes, rows]) => (
            <div key={label}>
              <div className="mono" style={{ opacity: 0.6, paddingBottom: 16, borderBottom: "1px solid var(--line)" }}>{label}</div>
              {rows.map((row, i) => (
                <FadeUp key={row} delay={i * 0.06} style={{ display: "flex", alignItems: "center", gap: 18, minHeight: 67, padding: "14px 0", borderBottom: "1px solid var(--line)", fontSize: yes ? "clamp(18px, 1.52vw, 23px)" : "clamp(16px, 1.2vw, 18px)", letterSpacing: "-0.015em", lineHeight: 1.3, color: yes ? "var(--ink)" : "var(--body)" }}>
                  <span style={{ width: 26, height: 26, borderRadius: 99, flex: "none", display: "inline-flex", alignItems: "center", justifyContent: "center", background: yes ? "var(--accent)" : "transparent", border: yes ? "none" : "1.5px solid rgba(248,244,235,0.6)", color: yes ? "var(--ink-dark)" : "var(--ink)" }}>
                    <svg width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden="true">{yes ? <path d="M2.5 6.2 5 8.6l4.5-5" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" /> : <path d="M3 6h6" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />}</svg>
                  </span>
                  {row}
                </FadeUp>
              ))}
            </div>
          ))}
        </div>
      </section>

      {/* shares and limits: the template's dates and prices table */}
      <section id="shares" className="wrap" style={{ paddingBottom: 140, scrollMarginTop: 100 }}>
        <Eyebrow>Who pays what</Eyebrow>
        <Lines className="display" style={{ fontSize: "clamp(46px, 7.2vw, 109px)", marginTop: 26 }} lines={[<>Shares and <span className="serif">deposits.</span></>]} />
        <div style={{ marginTop: 56, borderTop: "1px solid var(--line)" }}>
          {names.map((name, i) => (
            <FadeUp key={name} delay={i * 0.06} className="share-row" style={{ display: "grid", gridTemplateColumns: "minmax(0, 2.1fr) minmax(0, 1.4fr) minmax(0, 1.5fr)", alignItems: "center", gap: 20, padding: "22px 0", borderBottom: "1px solid var(--line)" }}>
              <span style={{ fontSize: "clamp(26px, 2.7vw, 41px)", fontWeight: 600, letterSpacing: "-0.04em", lineHeight: 1.05 }}>{name}</span>
              <span style={{ fontSize: "clamp(18px, 1.5vw, 22px)", fontWeight: 600, letterSpacing: "-0.02em", fontVariantNumeric: "tabular-nums" }}>{money(share)} <span className="mono" style={{ opacity: 0.6, marginLeft: 8 }}>At the hotel</span></span>
              <span className="mono" style={{ color: "var(--accent-soft)" }}>{i === 0 ? "Card guarantees the room" : `${money(depositNow > 0 ? depositNow : suggested)} deposit now, in ${TOKEN.symbol}`}</span>
            </FadeUp>
          ))}
        </div>
        <div className="trip-two" style={{ display: "grid", gridTemplateColumns: "minmax(0, 1.4fr) minmax(0, 1fr)", gap: "clamp(30px, 5vw, 76px)", marginTop: 44 }}>
          <p style={{ fontSize: 17, lineHeight: "28px", color: "var(--body)", margin: 0, maxWidth: 620 }}>
            This room is paid at the hotel, so nobody pays a whole share today. Your card guarantees it, so each of the others puts down a small deposit to you. The agent moves it from their own wallet on {CHAIN_NAME}, under a key they give it and can take back, and sends it back if the booking is cancelled.
          </p>
          <div style={{ display: "grid", gap: 14, alignContent: "start" }}>
            <div className="bar" style={{ width: "100%" }}>
              <div className="bar-field"><label className="mono" htmlFor="deposit">Deposit each, $</label><input id="deposit" inputMode="decimal" value={deposit} placeholder={suggested.toFixed(2)} onChange={(e) => setDeposit(e.target.value.replace(/[^0-9.]/g, "").slice(0, 6))} /></div>
              <button type="button" onClick={openSplit} disabled={!live || n < 2 || opening.busy || !(depositNow >= 0.05)} className="pill pill-accent" style={{ opacity: !live || n < 2 || opening.busy ? 0.55 : 1 }}>{opening.busy ? "Opening…" : "Open the split"} <Arrow /></button>
            </div>
            <p style={{ fontSize: 14.5, lineHeight: 1.6, color: "var(--body)", margin: 0 }}>{opening.error ? <span style={{ color: "var(--accent-soft)" }}>{opening.error}</span> : !live ? "Once the agent has found a room, you can open the split and send the link to the others." : n < 2 ? "A split needs at least two travellers." : "Opening the split gives you a link for the others. Nothing moves until each traveller gives the agent a key."}</p>
          </div>
        </div>
      </section>
    </>
  );
}
