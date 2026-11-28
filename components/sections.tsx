"use client";
import { AnimatePresence, motion, useMotionValueEvent, useReducedMotion, useScroll } from "motion/react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { REPO, proofs, rules, run, steps, trips } from "@/lib/content";
import { Arrow, EASE, Eyebrow, FadeUp, Lines, Photo, RequestBar, StepLine } from "./ui";

const S = ({ children }: { children: React.ReactNode }) => <span className="serif">{children}</span>;

/* ---------- 1. Hero ---------- */
export function Hero() {
  const [active, setActive] = useState(2);
  const [tick, setTick] = useState(0);
  useEffect(() => { const id = setTimeout(() => { setActive((a) => (a + 1) % steps.length); setTick((t) => t + 1); }, 6000); return () => clearTimeout(id); }, [active, tick]);
  const s = steps[active]; const next = steps[(active + 1) % steps.length];
  return (
    <section id="top" className="hero" style={{ position: "relative", minHeight: "max(100vh, 760px)", overflow: "hidden" }}>
      <Photo name="hero" position="center 40%" shade="linear-gradient(180deg, rgba(12,18,16,0.72) 0%, rgba(12,18,16,0.38) 34%, rgba(12,18,16,0.62) 68%, rgba(12,18,16,0.96) 100%)" />
      <div className="wrap hero-inner" style={{ position: "relative", paddingTop: "clamp(150px, 23.7vh, 206px)" }}>
        <FadeUp style={{ display: "flex", alignItems: "center", gap: 14, flexWrap: "wrap" }}>
          <span className="mono" style={{ background: "var(--accent)", color: "var(--ink-dark)", borderRadius: 999, padding: "4px 12px" }}>Agent for group trips</span>
          <span className="mono">Books by card · Splits on Celo · Limits you set</span>
        </FadeUp>
        <Lines as="h1" className="display" delay={0.1} style={{ fontSize: "clamp(54px, 8.3vw, 126px)", marginTop: 26 }} lines={["Book together.", <S key="s">Pay your share.</S>]} />
        <FadeUp delay={0.3} style={{ marginTop: "clamp(28px, 4.4vh, 40px)" }}><RequestBar /></FadeUp>
      </div>

      <FadeUp delay={0.45} className="hero-card glass" style={{ position: "absolute", right: "var(--pad)", top: "clamp(170px, 27vh, 234px)", width: 330, minHeight: 330, padding: "22px 22px 14px", display: "flex", flexDirection: "column" }}>
        <div className="mono" style={{ display: "flex", justifyContent: "space-between" }}><span>Step 0{active + 1} / 0{steps.length}</span><span style={{ color: "var(--accent-soft)" }}>{s.short}</span></div>
        <AnimatePresence mode="wait">
          <motion.div key={s.key} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={{ duration: 0.45, ease: EASE }} style={{ flex: 1 }}>
            <div style={{ fontSize: 27, fontWeight: 600, lineHeight: 1.1, letterSpacing: "-0.035em", marginTop: 18 }}>{s.title}</div>
            <p style={{ fontSize: 15, lineHeight: "22.5px", margin: "12px 0 0" }}>{s.body}</p>
            <div className="mono" style={{ color: "var(--accent-soft)", marginTop: 12, letterSpacing: "0.13em" }}>{s.meta}</div>
          </motion.div>
        </AnimatePresence>
        <button type="button" onClick={() => setActive((active + 1) % steps.length)} className="zoom-host" style={{ display: "flex", alignItems: "center", gap: 12, textAlign: "left", background: "rgba(248,244,235,0.08)", borderRadius: 12, padding: 8, marginTop: 14 }}>
          <span style={{ position: "relative", width: 54, height: 40, borderRadius: 8, overflow: "hidden", flex: "none" }}><Photo name={next.photo} zoom shade="none" /></span>
          <span style={{ flex: 1 }}><span className="mono" style={{ display: "block", opacity: 0.7 }}>Next · Step 0{((active + 1) % steps.length) + 1}</span><span style={{ fontSize: 14.5, fontWeight: 600 }}>{next.title}</span></span>
          <Arrow />
        </button>
        <Link href="/trip" className="link" style={{ fontSize: 13.5, marginTop: 12, alignSelf: "flex-start" }}>See a trip</Link>
      </FadeUp>

      <FadeUp delay={0.55} className="wrap hero-line" style={{ position: "absolute", left: 0, right: 0, bottom: 34 }}>
        <StepLine active={active} onPick={(i) => { setActive(i); setTick((t) => t + 1); }} items={steps.map((st, i) => ({ top: `Step ${i + 1}`, name: st.title }))}
          label={<div className="mono" style={{ display: "flex", justifyContent: "space-between" }}><span>The run, step by step</span><span className="hide-sm">Pick a step to read it</span></div>} />
      </FadeUp>
    </section>
  );
}

/* ---------- 2. Statement ---------- */
const Chip = ({ name }: { name: string }) => (<span aria-hidden="true" style={{ position: "relative", display: "inline-block", width: "1.55em", height: "0.78em", borderRadius: 999, overflow: "hidden", verticalAlign: "-0.04em", margin: "0 0.08em" }}><Photo name={name} shade="none" /></span>);
const U = ({ children }: { children: React.ReactNode }) => <span style={{ boxShadow: "inset 0 -0.07em 0 var(--accent)" }}>{children}</span>;

export function Statement() {
  const stats: [string, string][] = [["469", "Rooms matched in Lagos"], ["US$60", "The room it booked for real"], ["0", "Card numbers the agent saw"]];
  return (
    <section className="statement" style={{ position: "relative", display: "grid", gridTemplateColumns: "minmax(0, 1.62fr) minmax(0, 1fr)", minHeight: "clamp(720px, 88vw, 1336px)" }}>
      <div className="wrap" style={{ paddingTop: 60, paddingBottom: 110, paddingRight: 40, display: "flex", flexDirection: "column" }}>
        <FadeUp><Eyebrow>01 / 05 <span className="dim">·</span> Why TripSplit</Eyebrow></FadeUp>
        <FadeUp delay={0.1}>
          <p style={{ fontSize: "clamp(30px, 4.3vw, 66px)", fontWeight: 600, lineHeight: 1.12, letterSpacing: "-0.04em", margin: "44px 0 0" }}>
            TripSplit is an agent for group trips. It finds <Chip name="chip-room" /> <U>one room</U>, books it <Chip name="chip-card" /> <U>by card</U> and collects <Chip name="chip-city" /> <U>each share</U> in stablecoins, <span className="serif" style={{ fontSize: "1.08em", lineHeight: 1, color: "rgba(248,244,235,0.6)" }}>inside a limit you set.</span>
          </p>
        </FadeUp>
        <div style={{ marginTop: "auto", paddingTop: 80 }}>
          <div style={{ position: "relative", height: 1, background: "var(--accent)", width: "min(100%, 760px)" }} />
          <div className="stats" style={{ display: "grid", gridTemplateColumns: "repeat(3, minmax(0, 1fr))", width: "min(100%, 760px)" }}>
            {stats.map(([n, l], i) => (
              <FadeUp key={l} delay={i * 0.06} style={{ position: "relative", paddingTop: 34 }}>
                <span style={{ position: "absolute", left: 0, top: -5, width: 9, height: 9, borderRadius: 99, background: "var(--accent)" }} />
                <div style={{ fontSize: "clamp(40px, 4.8vw, 72px)", fontWeight: 600, letterSpacing: "-0.045em", lineHeight: 1 }}>{n}</div>
                <div className="mono" style={{ color: "var(--accent-soft)", marginTop: 14, paddingRight: 12 }}>{l}</div>
              </FadeUp>
            ))}
          </div>
          <Link href="#run" className="link" style={{ marginTop: 56 }}>How it works <Arrow /></Link>
        </div>
      </div>
      <div className="statement-photo" style={{ position: "relative", minHeight: 420 }}>
        <Photo name="statement" shade="linear-gradient(90deg, rgba(12,18,16,1) 0%, rgba(12,18,16,0.2) 26%, rgba(12,18,16,0.1) 70%, rgba(12,18,16,0.75) 100%)" />
        <div className="mono" style={{ position: "absolute", top: 62, left: 0, right: "var(--pad)", display: "flex", alignItems: "center", gap: 12 }}><span style={{ flex: 1, height: 1, background: "var(--accent)", maxWidth: 40, marginLeft: "auto" }} /><span>The room, somewhere warm · 21:40</span></div>
      </div>
    </section>
  );
}

/* ---------- 3. Example trips (the template's "leaving soon" carousel) ---------- */
export function Trips() {
  const [active, setActive] = useState(2); // start on the middle card, as the template does
  const t = trips[active]; const W = 334, WA = 398, GAP = 24;
  const before = active * (W + GAP);
  const go = (d: number) => setActive((a) => (a + d + trips.length) % trips.length);
  return (
    <section id="trips" style={{ paddingTop: 91, paddingBottom: 130, overflow: "hidden" }}>
      <div className="wrap">
        <FadeUp style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <Eyebrow>02 / 05 <span className="dim">·</span> Example trips</Eyebrow>
          <Link href="#rules" className="link" style={{ fontSize: 14 }}>The rules <Arrow /></Link>
        </FadeUp>
        <Lines className="display" style={{ fontSize: "clamp(56px, 11.4vw, 172px)", marginTop: 30 }} lines={[<>Trips to try <S>first.</S></>]} />
      </div>

      <div style={{ position: "relative", height: 600, marginTop: 14 }}>
        <div style={{ position: "absolute", left: "50%", top: 0, display: "flex", gap: GAP, alignItems: "flex-end", height: 580, transform: `translateX(${-(before + WA / 2)}px)`, transition: "transform 0.7s cubic-bezier(0.4, 0, 0.2, 1)" }}>
          {trips.map((tr, i) => {
            const on = i === active;
            return (
              <button key={tr.slug} type="button" onClick={() => setActive(i)} className="zoom-host" aria-label={tr.title}
                style={{ position: "relative", flex: "none", width: on ? WA : W, height: on ? 580 : 520, borderRadius: 20, overflow: "hidden", textAlign: "left", opacity: on ? 1 : 0.82, transition: "width 0.7s cubic-bezier(0.4,0,0.2,1), height 0.7s cubic-bezier(0.4,0,0.2,1), opacity 0.3s ease" }}>
                <Photo name={tr.photo} zoom shade="linear-gradient(180deg, rgba(12,18,16,0.5) 0%, rgba(12,18,16,0.05) 35%, rgba(12,18,16,0.88) 100%)" />
                <span className="mono eyebrow" style={{ position: "absolute", left: 22, top: 22 }}>{tr.people} <span className="dim">·</span> {tr.country}</span>
                <span style={{ position: "absolute", left: 22, right: 22, bottom: 26, fontSize: "clamp(30px, 2.7vw, 41px)", fontWeight: 600, lineHeight: 1, letterSpacing: "-0.04em" }}>{tr.title}</span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="wrap">
        <FadeUp style={{ display: "flex", justifyContent: "center", marginTop: -36, position: "relative", zIndex: 2 }}>
          <div className="bar" style={{ width: "min(100%, 720px)" }}>
            {([["Nights", t.nights], ["Budget", t.budget], ["From", t.from], ["Group", t.people]] as const).map(([l, v]) => (<div key={l} className="bar-field"><span className="mono" style={{ color: "var(--muted)" }}>{l}</span><span className="val">{v}</span></div>))}
            <Link href={`/trip?${new URLSearchParams({ where: t.where, when: t.when, people: t.people })}`} className="pill pill-accent">Try this trip <Arrow /></Link>
          </div>
        </FadeUp>
        <div style={{ marginTop: 44 }}>
          <StepLine active={active} onPick={setActive} items={trips.map((tr) => ({ top: tr.from, name: tr.place }))}
            label={<div className="mono" style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}><span>Example requests <span style={{ color: "var(--accent-soft)", marginLeft: 10 }}>0{active + 1} / 0{trips.length}</span></span><span style={{ display: "flex", gap: 10, alignItems: "center" }}><span className="hide-sm" style={{ marginRight: 8 }}>Pick a photograph</span><button type="button" className="round-btn" aria-label="Previous trip" onClick={() => go(-1)}><span style={{ display: "inline-flex", rotate: "180deg" }}><Arrow /></span></button><button type="button" className="round-btn" aria-label="Next trip" onClick={() => go(1)}><Arrow /></button></span></div>} />
        </div>
        <p style={{ maxWidth: 440, fontSize: 16, lineHeight: 1.6, color: "var(--body)", marginTop: 44 }}>These are example requests, not offers. When you ask, the agent searches live and only accepts a room that passes every rule below.</p>
      </div>
    </section>
  );
}

/* ---------- 4. The rules (the template's destinations list) ---------- */
export function Rules() {
  const [active, setActive] = useState(0);
  return (
    <section id="rules" style={{ position: "relative", minHeight: "max(100vh, 760px)", overflow: "hidden" }}>
      <Photo name="rules" shade="linear-gradient(90deg, rgba(12,18,16,0.92) 0%, rgba(12,18,16,0.62) 45%, rgba(12,18,16,0.82) 100%)" />
      <div className="wrap rules-grid" style={{ position: "relative", display: "grid", gridTemplateColumns: "minmax(0, 1.5fr) minmax(0, 1fr)", gap: 40, paddingTop: 60, paddingBottom: 70, minHeight: "max(100vh, 760px)" }}>
        <div>
          <FadeUp><Eyebrow>03 / 05 <span className="dim">·</span> The rules</Eyebrow></FadeUp>
          <div style={{ marginTop: 38 }}>
            {rules.map((r, i) => {
              const on = i === active;
              return (
                <FadeUp key={r.name} delay={i * 0.06}>
                  <button type="button" onMouseEnter={() => setActive(i)} onFocus={() => setActive(i)} onClick={() => setActive(i)} style={{ display: "flex", alignItems: "center", gap: 22, textAlign: "left", width: "100%" }}>
                    <span className="mono" style={{ width: 28, color: on ? "var(--accent-soft)" : "rgba(248,244,235,0.5)", transition: "color 0.3s ease" }}>0{i + 1}</span>
                    <span style={{ fontSize: "clamp(36px, 6vw, 92px)", fontWeight: 600, letterSpacing: "-0.05em", lineHeight: 1.04, color: on ? "var(--ink)" : "#a9a69b", transition: "color 0.3s ease", whiteSpace: "nowrap" }}>{r.name}</span>
                    <span className="hide-sm" style={{ display: "flex", flexDirection: "column", gap: 8, opacity: on ? 1 : 0, translate: on ? "0 0" : "-8px 0", transition: "opacity 0.3s ease, translate 0.5s var(--ease)" }}>
                      <span className="mono">{r.when}</span>
                      <span style={{ width: 32, height: 32, borderRadius: 99, background: "var(--accent)", color: "var(--ink-dark)", display: "inline-flex", alignItems: "center", justifyContent: "center" }}><Arrow size={12} /></span>
                    </span>
                  </button>
                </FadeUp>
              );
            })}
          </div>
        </div>
        <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", textAlign: "right" }}>
          <Lines className="display" style={{ fontSize: "clamp(34px, 3.7vw, 56px)", lineHeight: 1, letterSpacing: "-0.04em" }} lines={["Five rules,", <>one <S>promise.</S></>]} />
          <FadeUp delay={0.15}><p style={{ maxWidth: 400, fontSize: 16, lineHeight: 1.6, margin: "22px 0 0" }}>The model reads your request. It does not get a vote on your money. These rules are ordinary code, and the agent stops if one of them fails.</p></FadeUp>
          <div style={{ marginTop: "auto", paddingTop: 60, width: "min(100%, 360px)", textAlign: "left" }}>
            <div className="mono"><span style={{ color: "var(--accent-soft)" }}>0{active + 1}</span> / 0{rules.length}</div>
            <div style={{ position: "relative", display: "flex", justifyContent: "space-between", margin: "16px 0 18px" }}>
              <span style={{ position: "absolute", left: 0, right: 0, top: 6, height: 1, background: "var(--line)" }} />
              {rules.map((r, i) => (<button key={r.name} type="button" aria-label={r.name} onClick={() => setActive(i)} style={{ position: "relative", width: 13, height: 13, borderRadius: 99, border: "1.5px solid var(--ink)", background: i === active ? "var(--accent)" : "var(--canvas)", borderColor: i === active ? "var(--accent)" : "var(--ink)", transition: "background-color 0.3s ease, border-color 0.3s ease" }} />))}
            </div>
            <AnimatePresence mode="wait"><motion.p key={active} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.4, ease: EASE }} style={{ fontSize: 16, lineHeight: 1.55, margin: 0, minHeight: 76 }}>{rules[active].body}</motion.p></AnimatePresence>
          </div>
        </div>
      </div>
    </section>
  );
}

/* ---------- 5. One trip, step by step (the template's sticky "day with us") ---------- */
export function Run() {
  const ref = useRef<HTMLDivElement>(null);
  const [idx, setIdx] = useState(0);
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start start", "end end"] });
  useMotionValueEvent(scrollYProgress, "change", (p) => setIdx(Math.min(run.length - 1, Math.max(0, Math.floor(p * run.length)))));
  const reduce = useReducedMotion();
  const jump = (i: number) => { const el = ref.current; if (!el) return; const top = el.getBoundingClientRect().top + window.scrollY; const span = el.offsetHeight - window.innerHeight; window.scrollTo({ top: top + (span * (i + 0.5)) / run.length, behavior: reduce ? "auto" : "smooth" }); };
  const r = run[idx];
  return (
    <section id="run" ref={ref} style={{ height: `${run.length * 76}vh`, position: "relative" }}>
      <div className="run-sticky" style={{ position: "sticky", top: 0, height: "100vh", minHeight: 640, display: "grid", gridTemplateColumns: "minmax(0, 0.92fr) minmax(0, 1fr)", overflow: "hidden" }}>
        <div className="wrap" style={{ paddingTop: "clamp(110px, 17vh, 150px)", paddingRight: 30 }}>
          <Eyebrow>04 / 05 <span className="dim">·</span> One trip, start to finish</Eyebrow>
          <Lines className="display" style={{ fontSize: "clamp(44px, 7vw, 106px)", marginTop: 28 }} lines={["From request", <>to <S>settled.</S></>]} />
          <p style={{ maxWidth: 420, fontSize: 16, lineHeight: 1.6, color: "var(--body)", marginTop: 30 }}>Every trip runs the same five steps. These are the ones we have actually run: a real booking on Booking.com and a three-wallet test on Celo&apos;s test network.</p>
        </div>
        <div style={{ position: "relative" }}>
          {run.map((x, i) => (<div key={x.n} style={{ position: "absolute", inset: 0, opacity: i === idx ? 1 : 0, transition: "opacity 0.9s ease" }}><Photo name={x.photo} shade="linear-gradient(180deg, rgba(12,18,16,0.35) 0%, rgba(12,18,16,0.3) 40%, rgba(12,18,16,0.94) 100%)" /></div>))}
          <div style={{ position: "relative", height: "100%", padding: "0 var(--pad) 0 clamp(20px, 2.6vw, 40px)", display: "flex", flexDirection: "column" }}>
            <div className="display" aria-hidden="true" style={{ fontSize: "clamp(120px, 16.5vw, 250px)", lineHeight: 0.8, letterSpacing: "-0.05em", marginTop: "clamp(84px, 11vh, 104px)", overflow: "hidden", height: "0.82em" }}>
              <AnimatePresence mode="popLayout" initial={false}><motion.span key={r.n} style={{ display: "block" }} initial={{ y: reduce ? 0 : "100%" }} animate={{ y: 0 }} exit={{ y: reduce ? 0 : "-100%" }} transition={{ duration: 0.7, ease: EASE }}>{r.n}</motion.span></AnimatePresence>
            </div>
            <div style={{ marginTop: "auto", paddingBottom: "clamp(150px, 22vh, 190px)", maxWidth: 520 }}>
              <Eyebrow>Step {r.n} / 0{run.length}</Eyebrow>
              <AnimatePresence mode="wait"><motion.div key={r.n} initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.5, ease: EASE }}>
                <div style={{ fontSize: "clamp(28px, 3vw, 45px)", fontWeight: 600, letterSpacing: "-0.04em", lineHeight: 1.05, marginTop: 16 }}>{r.title}</div>
                <p style={{ fontSize: 17, lineHeight: 1.55, margin: "14px 0 0" }}>{r.body}</p>
              </motion.div></AnimatePresence>
            </div>
          </div>
        </div>
        <div className="wrap" style={{ position: "absolute", left: 0, right: 0, bottom: 30 }}>
          <StepLine active={idx} onPick={jump} items={run.map((x) => ({ top: `Step ${x.n}`, name: x.title.replace(/^It /, "").replace(/^./, (c) => c.toUpperCase()) }))} label={<div className="mono">The run, step by step</div>} />
        </div>
      </div>
    </section>
  );
}

/* ---------- 6. Proof (the template's cream reviews section, with evidence instead of quotes) ---------- */
export function Proof() {
  const [active, setActive] = useState(0);
  const p = proofs[active]; const go = (d: number) => setActive((a) => (a + d + proofs.length) % proofs.length);
  return (
    <section id="proof" className="on-paper proof" style={{ background: "var(--paper)", color: "var(--ink-dark)", display: "grid", gridTemplateColumns: "minmax(0, 0.72fr) minmax(0, 1fr)", minHeight: "clamp(640px, 60vw, 907px)" }}>
      <div style={{ position: "relative", color: "var(--ink)", minHeight: 420 }}>
        <Photo name="proof" shade="linear-gradient(180deg, rgba(12,18,16,0.7) 0%, rgba(12,18,16,0.2) 45%, rgba(12,18,16,0.8) 100%)" />
        <div className="wrap" style={{ position: "relative", height: "100%", display: "flex", flexDirection: "column", justifyContent: "space-between", paddingTop: 56, paddingBottom: 40 }}>
          <Lines className="display" style={{ fontSize: "clamp(40px, 5vw, 76px)", lineHeight: 0.95 }} lines={["What is", <S key="p">proven.</S>]} />
          <div style={{ display: "flex", alignItems: "flex-end", gap: 18 }}>
            <span className="display" style={{ fontSize: "clamp(84px, 10vw, 150px)", lineHeight: 0.8 }}>4<span style={{ opacity: 0.5 }}>/5</span></span>
            <span className="mono" style={{ paddingBottom: 6 }}><span style={{ color: "var(--accent)" }}>Run for real</span><br />One still to do</span>
          </div>
        </div>
      </div>
      <div style={{ padding: "56px var(--pad) 44px clamp(24px, 4vw, 60px)", display: "flex", flexDirection: "column" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <span className="mono" style={{ color: "var(--muted)" }}>Proof <span style={{ color: "var(--ink-dark)" }}>0{active + 1}</span> / 0{proofs.length}</span>
          <span style={{ display: "flex", gap: 10 }}><button type="button" className="round-btn" aria-label="Previous proof" onClick={() => go(-1)}><span style={{ display: "inline-flex", rotate: "180deg" }}><Arrow /></span></button><button type="button" className="round-btn" aria-label="Next proof" onClick={() => go(1)}><Arrow /></button></span>
        </div>
        <AnimatePresence mode="wait">
          <motion.div key={active} initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.5, ease: EASE }} style={{ marginTop: 44 }}>
            <div className="mono" style={{ color: "var(--accent)" }}>{p.by}</div>
            <p style={{ fontSize: "clamp(26px, 3.05vw, 46px)", fontWeight: 600, lineHeight: 1.12, letterSpacing: "-0.035em", margin: "18px 0 0", maxWidth: 760 }}>{p.text}</p>
            <a href={p.href} target="_blank" rel="noreferrer" style={{ display: "flex", alignItems: "center", gap: 14, marginTop: 34 }}>
              <span style={{ width: 44, height: 44, borderRadius: 99, background: "var(--ink-dark)", color: "var(--paper)", display: "inline-flex", alignItems: "center", justifyContent: "center", flex: "none" }}><span style={{ display: "inline-flex", rotate: "-45deg" }}><Arrow /></span></span>
              <span><span className="link" style={{ display: "inline-flex" }}>See the evidence</span><span className="mono" style={{ display: "block", color: "var(--muted)", marginTop: 4 }}>{p.detail}</span></span>
            </a>
          </motion.div>
        </AnimatePresence>
        <div style={{ marginTop: "auto", paddingTop: 56 }}>
          <StepLine active={active} onPick={setActive} items={proofs.map((x, i) => ({ top: `0${i + 1}`, name: x.who }))} />
          <p style={{ fontSize: 13.5, color: "var(--muted)", marginTop: 26, maxWidth: 520 }}>Every line here links to the record or the transaction behind it. The two wallets in the mainnet run both belong to the builder, and we say so.</p>
        </div>
      </div>
    </section>
  );
}

/* ---------- 7. Final call to action ---------- */
export function Cta() {
  return (
    <section id="plan" style={{ position: "relative", minHeight: "max(100vh, 720px)", overflow: "hidden", display: "flex", flexDirection: "column" }}>
      <Photo name="cta" shade="linear-gradient(180deg, rgba(12,18,16,1) 0%, rgba(12,18,16,0.55) 30%, rgba(12,18,16,0.6) 70%, rgba(12,18,16,1) 100%)" />
      <div className="wrap" style={{ position: "relative", flex: 1, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", textAlign: "center", paddingTop: 120, paddingBottom: 60 }}>
        <FadeUp><Eyebrow>05 / 05 <span className="dim">·</span> Plan a trip</Eyebrow></FadeUp>
        <Lines className="display" style={{ fontSize: "clamp(52px, 8.4vw, 127px)", marginTop: 26 }} lines={["Tell it where.", <>It does the <S>rest.</S></>]} />
        <FadeUp delay={0.2} className="cta-row" style={{ display: "flex", gap: 14, alignItems: "center", justifyContent: "center", flexWrap: "wrap", marginTop: 44, width: "100%" }}>
          <RequestBar />
          <a href={REPO} target="_blank" rel="noreferrer" className="pill pill-ghost" style={{ height: 72, padding: "0 28px" }}>View the code <span className="mono" style={{ opacity: 0.7 }}>GitHub</span></a>
        </FadeUp>
      </div>
      <div className="wrap" style={{ position: "relative" }}>
        <div className="mono" style={{ display: "flex", justifyContent: "space-between", gap: 20, flexWrap: "wrap", borderTop: "1px solid var(--line)", padding: "20px 0 26px" }}>
          <span className="eyebrow">Built for Agents Open for Business</span><span>Celo · Agent Vault · Altana</span>
        </div>
      </div>
    </section>
  );
}
