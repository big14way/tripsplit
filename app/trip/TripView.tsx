"use client";
import { AnimatePresence, motion } from "motion/react";
import { useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { dryRun, steps } from "@/lib/content";
import { Arrow, EASE, Eyebrow, FadeUp, Lines, Photo, StepLine } from "@/components/ui";

type Trip = { city: string | null; country: string | null; check_in: string | null; check_out: string | null; travellers: number | null; budget_per_person_usd: number | null; missing: string[]; question: string | null };
const fmt = (d: string | null) => (d ? new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", timeZone: "UTC" }).format(new Date(d + "T00:00:00Z")) : null);
const nightsBetween = (a: string | null, b: string | null) => (a && b ? Math.max(1, Math.round((Date.parse(b) - Date.parse(a)) / 86400000)) : null);
const money = (n: number) => `$${n.toFixed(2)}`;
type Room = { hotel: string; room: string | null; address: string | null; total: number; totalText: string; schedule: string | null; cancellation: string | null; each: number; travellers: number; foundAt: string; matched: number | null; rank: number; overBudget?: boolean };
type Search = { status: "idle" | "running" | "done" | "error"; log: string[]; room?: Room; error?: string };

export default function TripView() {
  const q = useSearchParams();
  const where = q.get("where") ?? "Lagos", when = q.get("when") ?? "12 Dec, 2 nights", people = q.get("people") ?? "3 people";
  const message = `A room in ${where}. When: ${when}. Travellers: ${people}.`;
  const [state, setState] = useState<{ status: "loading" | "ok" | "error"; trip?: Trip; error?: string }>({ status: "loading" });
  const [step, setStep] = useState(1);
  const [search, setSearch] = useState<Search>({ status: "idle", log: [] });
  const [granted, setGranted] = useState<Record<number, boolean>>({ 0: true });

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
      setSearch({ status: "running", log: [] }); setStep(1);
      try {
        const res = await fetch("/api/search", { method: "POST", signal: ctl.signal, headers: { "content-type": "application/json" }, body: JSON.stringify({ city: trip.city, country: trip.country, check_in: trip.check_in, check_out: trip.check_out, travellers: trip.travellers, budget_per_person_usd: trip.budget_per_person_usd }) });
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
              <a href="#shares" className="pill pill-accent">See the split <Arrow /></a>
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
                {search.status === "running" && <li style={{ opacity: 0.6 }}>This takes about a minute: it is driving a real browser.</li>}
              </ul>
            </div>
          )}
          {live && room && (
            <p style={{ margin: "18px 0 0", color: "var(--ink)" }}>Found live: {room.room ? `the ${room.room} at ` : ""}{room.hotel}{room.address ? `, ${room.address}` : ""}. {room.totalText} for the stay, which is {money(room.each)} each. {room.schedule ?? "No payment today."} {room.cancellation ?? ""}{room.overBudget ? " This is the cheapest room that passed the rules, and it is over the budget you gave." : ""}</p>
          )}
          {search.status === "error" && <p style={{ margin: "18px 0 0", color: "var(--accent-soft)" }}>{search.error} The figures below fall back to the room from our dry run on {dryRun.date}: the {dryRun.room} at {dryRun.hotel}, {money(dryRun.total)}.</p>}
          {search.status === "idle" && state.status !== "loading" && <p style={{ margin: "18px 0 0" }}>Until a search runs, the figures on this page are the room from our dry run on {dryRun.date}: the {dryRun.room} at {dryRun.hotel} in {dryRun.city}, {money(dryRun.total)} for one night.</p>}
          <p style={{ margin: "18px 0 0" }}>The search only reads. Booking the room and collecting the shares are not connected to this page yet.</p>
        </div>
      </section>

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
        <Lines className="display" style={{ fontSize: "clamp(46px, 7.2vw, 109px)", marginTop: 26 }} lines={[<>Shares and <span className="serif">limits.</span></>]} />
        <div style={{ marginTop: 56, borderTop: "1px solid var(--line)" }}>
          {names.map((name, i) => {
            const on = !!granted[i];
            return (
              <FadeUp key={name} delay={i * 0.06} className="share-row" style={{ display: "grid", gridTemplateColumns: "minmax(0, 2.1fr) minmax(0, 1.3fr) minmax(0, 1.2fr) auto", alignItems: "center", gap: 20, padding: "22px 0", borderBottom: "1px solid var(--line)" }}>
                <span style={{ fontSize: "clamp(26px, 2.7vw, 41px)", fontWeight: 600, letterSpacing: "-0.04em", lineHeight: 1.05 }}>{name}</span>
                <span style={{ fontSize: "clamp(18px, 1.5vw, 22px)", fontWeight: 600, letterSpacing: "-0.02em", fontVariantNumeric: "tabular-nums" }}>{i === 0 ? money(total) : money(share)} <span className="mono" style={{ opacity: 0.6, marginLeft: 8 }}>{i === 0 ? "On the card" : "Their share"}</span></span>
                <span className="mono" style={{ color: on ? "var(--accent-soft)" : "rgba(248,244,235,0.55)" }}>{on ? `Limit ${money(i === 0 ? 1 : limit)} a day` : "No key granted"}</span>
                <button type="button" onClick={() => setGranted((g) => ({ ...g, [i]: !on }))} className={`pill pill-sm ${on ? "pill-ghost" : "pill-accent"}`} style={{ justifySelf: "end", minWidth: 132 }}>{on ? "Revoke" : "Grant key"} <Arrow size={12} /></button>
              </FadeUp>
            );
          })}
        </div>
        <p style={{ fontSize: 14.5, lineHeight: 1.6, color: "var(--body)", marginTop: 22, maxWidth: 640 }}>This table is a preview: the buttons show how granting and revoking will work, and no wallet is connected yet. The real version ran on Celo&apos;s test network with three wallets, where each limit also had to cover the agent&apos;s own fees.</p>
      </section>
    </>
  );
}
