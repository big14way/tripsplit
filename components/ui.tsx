"use client";
import { motion, useReducedMotion } from "motion/react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type CSSProperties, type ReactNode } from "react";
import { REPO, steps } from "@/lib/content";

export const EASE = [0.16, 0.84, 0.24, 1] as const;

export function Arrow({ size = 14 }: { size?: number }) {
  return (
    <svg className="arr" width={size} height={size} viewBox="0 0 14 14" fill="none" aria-hidden="true">
      <path d="M1.5 7h11M8 2.5 12.5 7 8 11.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

// Our own mark: a circle (the trip) cut by a line into unequal shares.
export function Logo({ size = 22 }: { size?: number }) {
  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 9, fontSize: size, fontWeight: 600, letterSpacing: "-0.04em" }}>
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <circle cx="12" cy="12" r="10.25" stroke="currentColor" strokeWidth="1.5" />
        <path d="M5.2 15.6h13.6M12 15.6v6" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
      </svg>
      TripSplit
    </span>
  );
}

export function Eyebrow({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <div className={`mono eyebrow ${className}`}>{children}</div>;
}

export function Photo({ name, shade, zoom, position, style }: { name: string; shade?: string; zoom?: boolean; position?: string; style?: CSSProperties }) {
  // a span, so a photo can sit inside a paragraph (the inline chips in the statement)
  return <span className={`photo ${zoom ? "photo-zoom" : ""}`} style={{ backgroundImage: `url(/photos/${name}.webp)`, backgroundPosition: position, ...(shade ? ({ "--shade": shade } as CSSProperties) : {}), ...style }} />;
}

export function FadeUp({ children, delay = 0, className, style }: { children: ReactNode; delay?: number; className?: string; style?: CSSProperties }) {
  const reduce = useReducedMotion();
  return (
    <motion.div className={className} style={style} initial={{ opacity: 0, y: reduce ? 0 : 24 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, margin: "0px 0px -10% 0px" }} transition={{ duration: 0.8, ease: EASE, delay }}>
      {children}
    </motion.div>
  );
}

// Headline lines slide up out of a mask, 60 ms apart, 1 s each: the template's signature move.
export function Lines({ lines, as: Tag = "h2", className, style, delay = 0 }: { lines: ReactNode[]; as?: "h1" | "h2" | "p"; className?: string; style?: CSSProperties; delay?: number }) {
  const reduce = useReducedMotion();
  return (
    <Tag className={className} style={style}>
      {lines.map((line, i) => (
        <span key={i} style={{ display: "block", overflow: "hidden", paddingBottom: "0.12em", marginBottom: "-0.12em" }}>
          <motion.span style={{ display: "block" }} initial={{ y: reduce ? 0 : "105%", opacity: reduce ? 0 : 1 }} whileInView={{ y: 0, opacity: 1 }} viewport={{ once: true }} transition={{ duration: 1, ease: EASE, delay: delay + i * 0.06 }}>
            {line}
          </motion.span>
        </span>
      ))}
    </Tag>
  );
}

export function StepLine({ items, active, onPick, label }: { items: { top: string; name: string }[]; active: number; onPick?: (i: number) => void; label?: ReactNode }) {
  const pct = items.length > 1 ? (active / items.length) * 100 : 0;
  return (
    <div>
      {label}
      <div className="stepline" style={{ marginTop: label ? 18 : 0 }}>
        <div className="stepline-track" />
        <div className="stepline-fill" style={{ width: `calc(${pct}% + 7px)` }} />
        <div className="stepline-items" style={{ gridTemplateColumns: `repeat(${items.length}, minmax(0, 1fr))` }}>
          {items.map((it, i) => (
            <button key={it.name + i} type="button" onClick={() => onPick?.(i)} className={`stepline-item ${i < active ? "done" : ""} ${i === active ? "on" : ""}`} aria-current={i === active}>
              <span className="stepline-dot" />
              <span className="mono">{it.top}</span>
              <span className="stepline-name">{it.name}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

export function RequestBar({ initial, cta = "Find a room" }: { initial?: { where?: string; when?: string; people?: string }; cta?: string }) {
  const router = useRouter();
  const [where, setWhere] = useState(initial?.where ?? "Lagos");
  const [when, setWhen] = useState(initial?.when ?? "12 Dec, 2 nights");
  const [people, setPeople] = useState(initial?.people ?? "3 people");
  return (
    <form className="bar" onSubmit={(e) => { e.preventDefault(); router.push(`/trip?${new URLSearchParams({ where, when, people })}`); }}>
      <div className="bar-field"><label className="mono" htmlFor="rb-where">Where</label><input id="rb-where" value={where} onChange={(e) => setWhere(e.target.value)} placeholder="City" /></div>
      <div className="bar-field"><label className="mono" htmlFor="rb-when">When</label><input id="rb-when" value={when} onChange={(e) => setWhen(e.target.value)} placeholder="Date, nights" /></div>
      <div className="bar-field"><label className="mono" htmlFor="rb-people">Travellers</label><input id="rb-people" value={people} onChange={(e) => setPeople(e.target.value)} placeholder="How many" /></div>
      <button type="submit" className="pill pill-accent">{cta} <Arrow /></button>
    </form>
  );
}

export function Nav() {
  const [solid, setSolid] = useState(false);
  useEffect(() => { const f = () => setSolid(window.scrollY > 24); f(); window.addEventListener("scroll", f, { passive: true }); return () => window.removeEventListener("scroll", f); }, []);
  return (
    <header className="wrap" style={{ position: "fixed", inset: "0 0 auto 0", zIndex: 50, height: 84, display: "flex", alignItems: "center", justifyContent: "space-between", background: solid ? "rgba(12,18,16,0.86)" : "transparent", backdropFilter: solid ? "blur(14px)" : "none", borderBottom: `1px solid ${solid ? "var(--line)" : "transparent"}`, transition: "background-color 0.3s ease, border-color 0.3s ease" }}>
      <Link href="/" aria-label="TripSplit home"><Logo /></Link>
      <nav style={{ display: "flex", alignItems: "center", gap: 34 }}>
        <span className="nav-links" style={{ display: "flex", gap: 34, fontSize: 15, fontWeight: 500 }}>
          <Link className="link" style={{ fontWeight: 500, fontSize: 15 }} href="/#trips">Trips</Link>
          <Link className="link" style={{ fontWeight: 500, fontSize: 15 }} href="/#rules">Rules</Link>
          <Link className="link" style={{ fontWeight: 500, fontSize: 15 }} href="/#run">How it works</Link>
          <Link className="link" style={{ fontWeight: 500, fontSize: 15 }} href="/#proof">Proof</Link>
          <a className="link" style={{ fontWeight: 500, fontSize: 15 }} href={REPO} target="_blank" rel="noreferrer">Code</a>
        </span>
        <Link href="/#plan" className="pill pill-light">Plan a trip</Link>
      </nav>
    </header>
  );
}

function LagosClock() {
  const [t, setT] = useState("");
  useEffect(() => { const f = () => setT(new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Africa/Lagos" }).format(new Date())); f(); const id = setInterval(f, 15000); return () => clearInterval(id); }, []);
  return <span suppressHydrationWarning>{t || "--:--"}</span>;
}

export function Footer() {
  const col = (title: string, links: [string, string][]) => (
    <div>
      <div className="mono" style={{ opacity: 0.55, marginBottom: 18 }}>{title}</div>
      <div style={{ display: "flex", flexDirection: "column", gap: 10, fontSize: 15 }}>
        {links.map(([label, href]) => (<a key={label} className="link" style={{ fontWeight: 400, fontSize: 15, alignSelf: "flex-start" }} href={href} {...(href.startsWith("http") ? { target: "_blank", rel: "noreferrer" } : {})}>{label}</a>))}
      </div>
    </div>
  );
  return (
    <footer style={{ background: "var(--canvas)", overflow: "hidden" }}>
      <div aria-hidden="true" className="display" style={{ fontSize: "clamp(96px, 27vw, 410px)", lineHeight: 0.74, letterSpacing: "-0.06em", whiteSpace: "nowrap", textAlign: "center", marginTop: "-0.2em", color: "var(--ink)", userSelect: "none" }}>TripSplit</div>
      <div className="wrap" style={{ paddingTop: 56, paddingBottom: 40 }}>
        <StepLine items={steps.map((s, i) => ({ top: `0${i + 1}`, name: s.short }))} active={steps.length} />
        <div className="footer-grid" style={{ display: "grid", gridTemplateColumns: "1.5fr 1fr 1fr 1fr 1.1fr", gap: 40, marginTop: 64 }}>
          <div>
            <div style={{ fontSize: 24, fontWeight: 600, letterSpacing: "-0.03em", lineHeight: 1.15, maxWidth: 260 }}>An agent for group trips</div>
            <div style={{ marginTop: 26, display: "grid", gridTemplateColumns: "104px 1fr", rowGap: 12, fontSize: 14.5, borderTop: "1px solid var(--line)", paddingTop: 16, maxWidth: 320 }}>
              <span className="mono" style={{ opacity: 0.55 }}>Code</span><a className="link" style={{ fontWeight: 400, fontSize: 14.5, justifySelf: "start" }} href={REPO} target="_blank" rel="noreferrer">github.com/big14way/tripsplit</a>
              <span className="mono" style={{ opacity: 0.55 }}>Status</span><span>Work in progress, built in the open</span>
              <span className="mono" style={{ opacity: 0.55 }}>Built for</span><span>Celo, Agents Open for Business</span>
            </div>
          </div>
          {col("Product", [["Example trips", "/#trips"], ["The rules", "/#rules"], ["How it works", "/#run"], ["What is proven", "/#proof"], ["Plan a trip", "/#plan"]])}
          {col("Built on", [["Agent Vault", "https://agentvault.io"], ["Altana", "https://altana.network"], ["Celo", "https://celo.org"], ["Claude Haiku", "https://www.anthropic.com/claude"]])}
          {col("Honest notes", [["What has been tested", `${REPO}#what-has-been-tested-so-far`], ["What has not", `${REPO}#honest-notes`], ["Photo credits", `${REPO}/blob/main/public/photos/CREDITS.md`]])}
          <div>
            <div className="mono" style={{ opacity: 0.55, marginBottom: 14 }}>Lagos · local time</div>
            <div style={{ fontSize: 56, fontWeight: 600, letterSpacing: "-0.04em", lineHeight: 1 }}><LagosClock /></div>
            <div className="mono eyebrow" style={{ marginTop: 18 }}>Built for Agents Open for Business</div>
          </div>
        </div>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 20, flexWrap: "wrap", marginTop: 64, paddingTop: 22, borderTop: "1px solid var(--line)", fontSize: 13.5, color: "var(--body)" }}>
          <span>© 2026 TripSplit. Photos from Unsplash, credited in the repo.</span>
          <a href="#top" className="pill pill-light pill-sm">Back to top <span style={{ display: "inline-flex", rotate: "-90deg" }}><Arrow size={12} /></span></a>
        </div>
      </div>
    </footer>
  );
}
