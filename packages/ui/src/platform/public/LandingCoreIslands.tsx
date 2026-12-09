"use client";

import React, { useId, useState } from "react";
import { asLeagueId, parseStrictFiniteNumber } from "@pitchlab/contracts/client";
import { ProbSplit, PublicLeagueBadge, PublicTeamBadge } from "../../public-badges";
import { useMediaQuery } from "../hooks";
import {
  MEMBERSHIP_SPEC,
  ULTRA_LANDING_FEATURES,
} from "../spacetime-catalog";
import { LensGlowOrbs } from "../components/MaestroIcon";
import { CountUpNumber } from "./CountUpNumber";
import type {
  LandingFinishedResultItem,
  LandingHeroLeagueCard,
  LandingParlayDemoData,
} from "./landing-builders";

export interface OddsComparisonResult {
  kind: "empty" | "invalid" | "valid";
  tone: "muted" | "positive" | "negative";
  colorVar: string;
  impliedProbability: number | null;
  diffPts: number | null;
  text: string;
}

export function formatPctOneDecimal(p: number): string {
  return `${(p * 100).toFixed(1)} %`;
}

function formatMxnAmount(amount: number): string {
  return String(Math.round(amount)).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}

export function compareUserOddsInput(
  mostProbableP: number,
  rawInput: string,
): OddsComparisonResult {
  const trimmed = String(rawInput ?? "").trim();
  if (!trimmed) {
    return {
      kind: "empty",
      tone: "muted",
      colorVar: "var(--pl-text-muted)",
      impliedProbability: null,
      diffPts: null,
      text: "Escribe el momio de tu casa (americano o decimal) para compararlo.",
    };
  }
  const normalized = trimmed.replace(/^[\u2212\u2013]/, "-").replace(",", ".");
  if (!/^[+-]?\d+(?:\.\d+)?$/.test(normalized)) {
    return {
      kind: "invalid",
      tone: "muted",
      colorVar: "var(--pl-text-muted)",
      impliedProbability: null,
      diffPts: null,
      text: "Escribe un momio válido, como \u2212200, +150 o 1.50.",
    };
  }
  const value = parseStrictFiniteNumber(normalized);
  if (value === null) {
    return {
      kind: "invalid",
      tone: "muted",
      colorVar: "var(--pl-text-muted)",
      impliedProbability: null,
      diffPts: null,
      text: "Escribe un momio válido, como \u2212200, +150 o 1.50.",
    };
  }
  const hasExplicitSign = /^[+-]/.test(normalized);
  let implied: number | null = null;

  if (hasExplicitSign) {
    if (value <= -100) {
      implied = -value / (-value + 100);
    } else if (value >= 100) {
      implied = 100 / (value + 100);
    }
  } else if (value >= 1.01 && value <= 99) {
    implied = 1 / value;
  } else if (value >= 100 && value <= 10000 && Number.isInteger(value)) {
    implied = 100 / (value + 100);
  }
  if (implied === null || !(implied > 0 && implied < 1)) {
    return {
      kind: "invalid",
      tone: "muted",
      colorVar: "var(--pl-text-muted)",
      impliedProbability: null,
      diffPts: null,
      text: "Escribe un momio válido, como \u2212200, +150 o 1.50.",
    };
  }
  const diff = (mostProbableP - implied) * 100;
  const impLabel = (implied * 100).toFixed(1);
  const absDiffLabel = Math.abs(diff).toFixed(1);
  if (diff >= 0) {
    return {
      kind: "valid",
      tone: "positive",
      colorVar: "var(--pl-success)",
      impliedProbability: implied,
      diffPts: diff,
      text: `Probabilidad implícita ${impLabel} %. Tu momio paga más que el justo: +${absDiffLabel} pts.`,
    };
  }
  return {
    kind: "valid",
    tone: "negative",
    colorVar: "var(--pl-text-secondary)",
    impliedProbability: implied,
    diffPts: diff,
    text: `Probabilidad implícita ${impLabel} %. Tu momio paga menos que el justo: \u2212${absDiffLabel} pts.`,
  };
}
const FALLBACK_DEMO_CARD: LandingHeroLeagueCard = {
  league: asLeagueId("liga-mx"),
  leagueShort: "Liga MX",
  leagueLabel: "Liga MX",
  leagueEmblemSrc: "/brand/sports/liga-mx/r1/svg/liga-mx.svg",
  roundLabel: "Liga MX · Ejemplo ilustrativo",
  whenLabel: "Sáb · 17:00",
  home: {
    slug: "queretaro",
    name: "Querétaro",
    note: "Local",
    emblemSrc: "/brand/sports/liga-mx/r1/svg/queretaro.svg",
  },
  away: {
    slug: "monterrey",
    name: "Monterrey",
    note: "Visitante",
    emblemSrc: "/brand/sports/liga-mx/r1/svg/monterrey.svg",
  },
  splitProbabilities: [0.28, 0.25, 0.47],
  splitLabels: ["Querétaro", "Empate", "Monterrey"],
  mostProbable: {
    label: "Monterrey gana",
    p: 0.47,
    fairAmerican: "+113",
    fairDecimal: "2.13",
  },
  otherMarkets: [
    { label: "Monterrey o empate", p: 0.72, fairAmerican: "\u2212257" },
    { label: "Más de 1.5 goles", p: 0.78, fairAmerican: "\u2212355" },
    { label: "Ambos anotan", p: 0.56, fairAmerican: "\u2212127" },
  ],
};
export interface HeroMatchDemoIslandProps {
  cards: readonly LandingHeroLeagueCard[];
  inputId?: string;
  containerId?: string;
  maxLeagues?: number;
  variant?: "clean";
}
export function HeroMatchDemoIsland({
  cards,
  inputId = "tu-momio",
  containerId = "hoy",
  maxLeagues = 4,
  variant,
}: HeroMatchDemoIslandProps): React.JSX.Element {
  const visibleCards = cards.length > 0 ? cards.slice(0, maxLeagues) : [FALLBACK_DEMO_CARD];
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [oddsInput, setOddsInput] = useState("-200");
  const isCompactViewport = useMediaQuery("(max-width: 720px)", false);
  const teamBadgeSize = isCompactViewport ? 36 : 48;
  const safeIndex = selectedIndex < visibleCards.length ? selectedIndex : 0;
  const active = visibleCards[safeIndex] ?? FALLBACK_DEMO_CARD;
  const comparison = compareUserOddsInput(active.mostProbable.p, oddsInput);
  const resultId = `${inputId}-res`;
  const resModifier =
    comparison.tone === "positive"
      ? "pl-lp-odds-res--pos"
      : comparison.tone === "negative"
        ? "pl-lp-odds-res--neg"
        : "";
  if (variant === "clean") {
    if (cards.length === 0) {
      return (
        <div id={containerId} className="pl-clean-comparator">
          <p>No hay partidos publicados para comparar en este momento.</p>
        </div>
      );
    }
    return (
      <div id={containerId} className="pl-clean-comparator">
        {visibleCards.length > 1 ? (
          <div role="group" aria-label="Elegir liga" className="pl-clean-leagues">
            {visibleCards.map((card, index) => (
              <button
                key={card.league}
                type="button"
                aria-pressed={index === safeIndex}
                onClick={() => setSelectedIndex(index)}
              >
                {card.leagueShort}
              </button>
            ))}
          </div>
        ) : null}
        <div className="pl-clean-match" key={`${active.league}-match`}>
          <p className="pl-clean-match-meta">{active.roundLabel} · {active.whenLabel}</p>
          <div className="pl-clean-teams">
            {[active.home, active.away].map((team) => (
              <div key={team.slug}>
                <PublicTeamBadge
                  league={active.league}
                  slug={team.slug}
                  name={team.name}
                  emblemSrc={team.emblemSrc}
                  size={36}
                  decorative
                />
                <strong>{team.name}</strong>
              </div>
            ))}
          </div>
        </div>
        <div className="pl-clean-prediction" key={`${active.league}-prediction`}>
          <div>
            <p>Lo más probable</p>
            <strong>{active.mostProbable.label}</strong>
          </div>
          <div className="pl-clean-stat num">
            <strong>{formatPctOneDecimal(active.mostProbable.p)}</strong>
            <p>Justo {active.mostProbable.fairAmerican}</p>
          </div>
        </div>
        <div className="pl-clean-split" key={`${active.league}-split`}>
          <ProbSplit probabilities={active.splitProbabilities} labels={active.splitLabels} showLabels />
        </div>
        <div className="pl-clean-odds">
          <div>
            <label htmlFor={inputId}>Tu momio</label>
            <input
              id={inputId}
              className="num"
              type="text"
              inputMode="text"
              value={oddsInput}
              onChange={(event) => setOddsInput(event.target.value)}
              placeholder="−200"
              aria-describedby={resultId}
            />
          </div>
          <p id={resultId} className="num" data-tone={comparison.tone} style={{ color: comparison.colorVar }} aria-live="polite">
            {comparison.text}
          </p>
        </div>
      </div>
    );
  }
  return (
    <div id={containerId} className="pl-lp-hero-device-stage">
      <div className="pl-lp-hero-floating-summary glass-card glass-ring">
        <div className="pl-lp-hero-floating-head">
          <span className="pl-lp-live-dot" aria-hidden="true" />
          <span className="pl-lp-hero-floating-title">
            Pulso auditado · 5 motores
          </span>
          <span className="pl-lp-hero-floating-badge num">Ejemplo</span>
        </div>
        <div className="pl-lp-hero-floating-metrics num">
          <div>
            <span className="pl-lp-hero-floating-val pl-lp-hero-floating-val--ok">
              +12.05 u
            </span>
            <span className="pl-lp-hero-floating-sub">Saldo acumulado</span>
          </div>
          <div>
            <span className="pl-lp-hero-floating-val">61.9 %</span>
            <span className="pl-lp-hero-floating-sub">Aciertos publicados</span>
          </div>
        </div>
        <div className="pl-lp-hero-floating-chips num" aria-hidden="true">
          <span className="pl-lp-mini-chip pl-lp-mini-chip--hit">✓ +1.50 u</span>
          <span className="pl-lp-mini-chip pl-lp-mini-chip--hit">✓ +0.91 u</span>
          <span className="pl-lp-mini-chip pl-lp-mini-chip--miss">✕ −1.00 u</span>
        </div>
      </div>
      <div className="pl-lp-card pl-lp-demo-card glass-lens glass-ring glass-ring--featured">
        {visibleCards.length > 1 ? (
          <div role="group" aria-label="Elegir liga" className="pl-lp-league-tabs">
            {visibleCards.map((card, index) => (
              <button
                key={card.league}
                type="button"
                className="pl-lp-tab"
                aria-pressed={index === safeIndex}
                onClick={() => setSelectedIndex(index)}
              >
                <PublicLeagueBadge
                  league={card.league}
                  label={card.leagueLabel}
                  emblemSrc={card.leagueEmblemSrc}
                  size={18}
                />
                <span>{card.leagueShort}</span>
              </button>
            ))}
          </div>
        ) : null}
        <div className="pl-lp-match-meta">
          <span>{active.roundLabel}</span>
          <span className="num">{active.whenLabel}</span>
        </div>
        <div className="pl-lp-teams">
          <div className="pl-lp-team">
            <PublicTeamBadge
              league={active.league}
              slug={active.home.slug}
              name={active.home.name}
              emblemSrc={active.home.emblemSrc}
              size={teamBadgeSize}
              decorative
            />
            <div style={{ minWidth: 0 }}>
              <p className="pl-lp-team-name">{active.home.name}</p>
              <p className="pl-lp-team-note num">{active.home.note}</p>
            </div>
          </div>
          <span className="pl-lp-vs">vs</span>
          <div className="pl-lp-team pl-lp-team--away">
            <div style={{ minWidth: 0 }}>
              <p className="pl-lp-team-name">{active.away.name}</p>
              <p className="pl-lp-team-note num">{active.away.note}</p>
            </div>
            <PublicTeamBadge
              league={active.league}
              slug={active.away.slug}
              name={active.away.name}
              emblemSrc={active.away.emblemSrc}
              size={teamBadgeSize}
              decorative
            />
          </div>
        </div>
        <div className="pl-lp-most-box">
          <div style={{ minWidth: 0 }}>
            <p className="pl-lp-most-kicker">Lo más probable</p>
            <p className="pl-lp-most-label">{active.mostProbable.label}</p>
            <p className="pl-lp-most-sub num">
              Momio justo{" "}
              <strong style={{ color: "var(--pl-text)" }}>
                {active.mostProbable.fairAmerican}
              </strong>{" "}
              · decimal {active.mostProbable.fairDecimal}
            </p>
          </div>
          <p className="pl-lp-most-prob num">
            {formatPctOneDecimal(active.mostProbable.p)}
          </p>
        </div>
        <div>
          <ProbSplit
            probabilities={active.splitProbabilities}
            labels={active.splitLabels}
            showLabels
          />
        </div>
        {active.otherMarkets.length > 0 ? (
          <div className="pl-lp-markets">
            <p className="pl-lp-markets-title">Otros mercados de este partido</p>
            {active.otherMarkets.map((row) => (
              <div key={row.label} className="pl-lp-market-row">
                <span style={{ fontWeight: 600, minWidth: 0 }}>{row.label}</span>
                <span className="pl-lp-market-bar" aria-hidden="true">
                  <span
                    className="pl-lp-market-fill"
                    style={{
                      width: `${Math.min(100, Math.max(4, Math.round(row.p * 100)))}%`,
                    }}
                  />
                </span>
                <span className="num" style={{ textAlign: "right", fontWeight: 700 }}>
                  {formatPctOneDecimal(row.p)}
                </span>
                <span
                  className="num"
                  style={{ textAlign: "right", color: "var(--pl-text-muted)" }}
                >
                  {row.fairAmerican}
                </span>
              </div>
            ))}
          </div>
        ) : null}
        <div className="pl-lp-odds-box">
          <label htmlFor={inputId} className="pl-lp-odds-label">
            Tu momio para{" "}
            <strong style={{ color: "var(--pl-text)" }}>
              {active.mostProbable.label}
            </strong>
          </label>
          <input
            id={inputId}
            className="pl-lp-odds-input num"
            type="text"
            inputMode="decimal"
            value={oddsInput}
            onChange={(event) => setOddsInput(event.target.value)}
            placeholder="−200"
            aria-describedby={resultId}
          />
          <p
            id={resultId}
            className={`pl-lp-odds-res ${resModifier} num`.trim()}
            style={{ color: comparison.colorVar }}
            aria-live="polite"
          >
            {comparison.text}
          </p>
        </div>
        <p className="pl-lp-demo-engines-foot">
          Consenso activo: Tachyon · Singularity · Minkowski · Geodesic · Cortex IA
        </p>
      </div>
    </div>
  );
}
interface ShowcasePillar {
  id: string;
  title: string;
  description: string;
  icon: "target" | "layers" | "bolt" | "shield";
}
const SHOWCASE_PILLARS: readonly ShowcasePillar[] = [
  {
    id: "momio-justo",
    title: "Probabilidad y momio justo",
    description:
      "Compara el precio de tu casa con la probabilidad del modelo.",
    icon: "target",
  },
  {
    id: "parlays-sin-choques",
    title: "Parlays sin contradicciones",
    description:
      "Combina de 2 a 6 selecciones y descubre cuáles son compatibles.",
    icon: "layers",
  },
  {
    id: "match-center-vivo",
    title: "Avisos de tus partidos",
    description:
      "Vigila un partido y recibe un aviso antes del inicio.",
    icon: "bolt",
  },
  {
    id: "historial-integro",
    title: "Bitácora verificable",
    description:
      "Revisa qué se pronosticó antes del partido y cómo se calificó.",
    icon: "shield",
  },
];
function ShowcasePillarIcon({ icon }: { icon: ShowcasePillar["icon"] }): React.JSX.Element {
  switch (icon) {
    case "target":
      return (
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <circle cx="12" cy="12" r="9" />
          <circle cx="12" cy="12" r="5" />
          <circle cx="12" cy="12" r="1.5" fill="currentColor" />
        </svg>
      );
    case "layers":
      return (
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M12 3l8 4.5-8 4.5-8-4.5L12 3z" />
          <path d="M4 12l8 4.5 8-4.5" />
          <path d="M4 16.5L12 21l8-4.5" />
        </svg>
      );
    case "bolt":
      return (
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M13 2L4 14h7l-1 8 9-12h-7l1-8z" />
        </svg>
      );
    case "shield":
      return (
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M12 3l7 3v5c0 4.5-3 8.2-7 9.5-4-1.3-7-5-7-9.5V6l7-3z" />
          <path d="M9 12l2 2 4-4" />
        </svg>
      );
  }
}
export function FeatureShowcaseIsland({
  parlayDemo,
  results = [],
  heroCard,
}: {
  parlayDemo: LandingParlayDemoData;
  results?: readonly LandingFinishedResultItem[];
  heroCard?: LandingHeroLeagueCard;
}): React.JSX.Element {
  const [activeIndex, setActiveIndex] = useState(0);
  const stageId = useId();
  const result = results[0];
  return (
    <section id="que-obtienes" className="pl-clean-section" aria-labelledby="pl-clean-features">
      <div className="pl-lp-wrap">
        <header className="pl-clean-heading">
          <h2 id="pl-clean-features">¿Qué obtienes?</h2>
          <p>Investiga un partido, compara el momio y sigue tus decisiones en una sola app.</p>
        </header>
        <div className="pl-clean-showcase">
          <div className="pl-clean-showcase-stage" id={stageId}>
            {activeIndex === 0 ? (
              <figure className="pl-clean-market-captures">
                <img
                  src="/landing/feature-odds.webp"
                  width={816}
                  height={491}
                  alt="Comparador de PitchLab con un momio ingresado para Tigres vs. América"
                  loading="lazy"
                  decoding="async"
                />
                <img
                  className="pl-clean-market-goals"
                  src="/landing/feature-expected-goals.webp"
                  width={502}
                  height={586}
                  alt="Goles esperados y probabilidades de Tigres vs. América"
                  loading="lazy"
                  decoding="async"
                />
              </figure>
            ) : null}
            {activeIndex === 1 ? (
              <div className="pl-clean-preview">
                <p className="pl-clean-proof">Armador de parlay</p>
                <h3>Selecciones compatibles</h3>
                <ul>
                  {parlayDemo.legs.map((leg) => (
                    <li key={leg.label}><strong>{leg.label}</strong><span>{leg.matchLabel}</span></li>
                  ))}
                  <li>
                    <strong className="pl-clean-warning">{parlayDemo.blockedLeg.label} · Bloqueada</strong>
                    <span>Contradice «{parlayDemo.blockedLeg.conflictWithLabel}».</span>
                  </li>
                </ul>
              </div>
            ) : null}
            {activeIndex === 2 ? (
              <div className="pl-clean-preview">
                <p className="pl-clean-proof">Avisos</p>
                <h3>Tu partido está por empezar</h3>
                <ul>
                  {heroCard ? (
                    <li><strong>{heroCard.home.name} vs {heroCard.away.name}</strong><span>{heroCard.leagueShort} · {heroCard.whenLabel}</span></li>
                  ) : null}
                  <li><strong>Partido vigilado</strong><span>Aviso 60 minutos antes del inicio.</span></li>
                </ul>
              </div>
            ) : null}
            {activeIndex === 3 ? (
              <div className="pl-clean-preview">
                <p className="pl-clean-proof">Bitácora</p>
                <h3>Pronóstico registrado antes del partido</h3>
                {result ? (
                  <ul>
                    <li><strong>{result.pickLabel}</strong><span>{result.metaLabel}</span></li>
                    <li><strong>Resultado registrado</strong><span>{result.scoreLabel}</span></li>
                    <li><strong>Calificación</strong><span>{result.hit ? "Se cumplió" : "No se cumplió"}</span></li>
                  </ul>
                ) : <p>Aún no hay resultados publicados para mostrar.</p>}
              </div>
            ) : null}
          </div>
          <div className="pl-clean-showcase-controls" role="group" aria-label="Herramientas incluidas">
            {SHOWCASE_PILLARS.map((pillar, index) => (
              <button
                key={pillar.id}
                type="button"
                aria-pressed={index === activeIndex}
                aria-controls={stageId}
                onClick={() => setActiveIndex(index)}
              >
                <ShowcasePillarIcon icon={pillar.icon} />
                <span><strong>{pillar.title}</strong><span>{pillar.description}</span></span>
              </button>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}

export function PricingCardIsland({
  hasSession = false,
  animated = false,
  layout = "single",
}: {
  hasSession?: boolean;
  animated?: boolean;
  layout?: "single" | "compare";
} = {}): React.JSX.Element {
  const [billing, setBilling] = useState<"monthly" | "annual">("monthly");
  const selectBilling = (next: "monthly" | "annual") => {
    setBilling(next);
    if (typeof window !== "undefined") {
      window.dispatchEvent(new CustomEvent("pitchlab:pricing-cycle", { detail: next }));
    }
  };
  const isAnnual = billing === "annual";
  const amount = isAnnual ? MEMBERSHIP_SPEC.annualMxn : MEMBERSHIP_SPEC.monthlyMxn;
  const amountLabel = formatMxnAmount(amount);
  const noteLabel = isAnnual
    ? `MXN al año · equivale a $${MEMBERSHIP_SPEC.annualMonthlyEquivalentMxn} al mes · IVA incluido`
    : "MXN al mes · IVA incluido · cancela cuando quieras";
  const planTitle =
    animated && MEMBERSHIP_SPEC.name.endsWith("Ultra") ? (
      <>
        {MEMBERSHIP_SPEC.name.slice(0, -"Ultra".length)}
        <span className="pl-lp-ultra-word">Ultra</span>
      </>
    ) : (
      MEMBERSHIP_SPEC.name
    );
  if (layout === "compare") {
    return (
      <div className="pl-lp-pricing-compare-wrap">
        <div className="pl-lp-billing-center">
          <div
            role="group"
            aria-label="Periodo de pago"
            className="pl-lp-billing-toggle pl-lp-billing-toggle--centered"
          >
            <button
              type="button"
              className="pl-lp-tab"
              aria-pressed={!isAnnual}
              onClick={() => selectBilling("monthly")}
            >
              Mensual
            </button>
            <button
              type="button"
              className="pl-lp-tab"
              aria-pressed={isAnnual}
              onClick={() => selectBilling("annual")}
            >
              Anual (Ahorras {MEMBERSHIP_SPEC.annualSavingsPct} %)
            </button>
          </div>
        </div>
        <div className="pl-lp-pricing-compare-grid">
          <article className="pl-lp-card pl-lp-pricing-card pl-lp-pricing-card--free glass-card glass-ring">
            <div className="pl-lp-pricing-plan-head">
              <h3 className="pl-lp-plan-name">Gratis</h3>
            </div>
            <div>
              <p className="pl-lp-price-figure num">
                <span className="pl-lp-price-currency">$</span>
                <span className="pl-lp-price-amount">0</span>
              </p>
              <p className="pl-lp-price-note">
                Sin registro · para probar el estándar antes de entrar al club
              </p>
            </div>
            <ul className="pl-lp-features">
              {[
                "Partido destacado por liga",
                "Probabilidades del modelo",
                "Comparador de momio justo",
                "Metodología de los cinco motores",
                "Muestra del historial público",
              ].map((item) => (
                <li key={item} className="pl-lp-row" style={{ alignItems: "flex-start" }}>
                  <svg
                    width="18"
                    height="18"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                    style={{ flex: "none", color: "var(--pl-text-muted)", marginTop: 2 }}
                  >
                    <path d="M5 12l5 5 9-10" pathLength={1} />
                  </svg>
                  <span>{item}</span>
                </li>
              ))}
            </ul>
            <a className="pl-lp-btn pl-lp-btn--full pl-lp-btn-ghost" href="#hoy">
              Explorar comparador gratis
            </a>
            <p className="pl-lp-pricing-foot">
              Acceso libre a la vista previa pública.
            </p>
          </article>
          <article className="pl-lp-card pl-lp-pricing-card pl-lp-pricing-card--featured glass-lens glass-ring glass-ring--featured">
            <div className="pl-lp-pricing-plan-head">
              <h3 className="pl-lp-plan-name">{planTitle}</h3>
              <span className="pl-lp-pill pl-lp-pill--brand">7 días gratis</span>
            </div>
            <div>
              <p className="pl-lp-price-figure num">
                <span className="pl-lp-price-currency">$</span>
                <span className="pl-lp-price-amount" key={billing}>{amountLabel}</span>
              </p>
              <p className="pl-lp-price-note num">{noteLabel}</p>
            </div>
            <ul className="pl-lp-features">
              {ULTRA_LANDING_FEATURES.map((feature) => (
                <li key={feature} className="pl-lp-row" style={{ alignItems: "flex-start" }}>
                  <svg
                    width="18"
                    height="18"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                    style={{ flex: "none", color: "var(--pl-success)", marginTop: 2 }}
                  >
                    <path d="M5 12l5 5 9-10" pathLength={1} />
                  </svg>
                  <span>{feature}</span>
                </li>
              ))}
              <li className="pl-lp-row" style={{ alignItems: "flex-start" }}>
                <svg
                  width="18"
                  height="18"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                  style={{ flex: "none", color: "var(--pl-brand)", marginTop: 2 }}
                >
                  <path d="M5 12l5 5 9-10" pathLength={1} />
                </svg>
                <span>
                  Programa de referidos: cuando un amigo activa su pase, los dos suman{" "}
                  {MEMBERSHIP_SPEC.referralBothRewardDays} días sin costo.
                </span>
              </li>
            </ul>
            <a
              className="pl-lp-btn pl-lp-btn--full pl-lp-btn-primary"
              href={hasSession ? "/app/account?tab=plan" : "/signup"}
            >
              {hasSession ? "Administrar o activar plan" : "Empezar 7 días gratis"}{" "}
              <span className="pl-lp-arr" aria-hidden="true">
                →
              </span>
            </a>
            <p className="pl-lp-pricing-foot">
              Sin tarjeta para la prueba · al terminar no se cobra nada si no eliges pagar
            </p>
          </article>
        </div>
      </div>
    );
  }
  return (
    <div className="pl-lp-card pl-lp-pricing-card glass-lens glass-ring glass-ring--featured">
      {animated ? (
        <LensGlowOrbs
          primaryColor="var(--pl-brand)"
          secondaryColor="var(--brand-accent)"
          subtle
        />
      ) : null}
      <div
        role="group"
        aria-label="Periodo de pago"
        className="pl-lp-billing-toggle"
      >
        <button
          type="button"
          className="pl-lp-tab"
          aria-pressed={!isAnnual}
          onClick={() => selectBilling("monthly")}
        >
          Mensual
        </button>
        <button
          type="button"
          className="pl-lp-tab"
          aria-pressed={isAnnual}
          onClick={() => selectBilling("annual")}
        >
          Anual · ahorras 4 meses
        </button>
      </div>
      <div>
        <p style={{ margin: "0 0 8px", fontWeight: 700, fontSize: 18 }}>
          {planTitle}
        </p>
        <p className="pl-lp-price-figure num">
          <span className="pl-lp-price-currency">$</span>
          <span className="pl-lp-price-amount">
            {animated ? (
              <CountUpNumber
                value={amount}
                decimals={0}
                delayMs={240}
                durationMs={700}
                format={formatMxnAmount}
              />
            ) : (
              amountLabel
            )}
          </span>
        </p>
        <p
          key={animated ? billing : undefined}
          className={animated ? "num pl-lp-price-note-live" : "num"}
          style={{ margin: "8px 0 0", fontSize: 14, color: "var(--pl-text-muted)" }}
        >
          {noteLabel}
        </p>
      </div>
      <ul className="pl-lp-features">
        {ULTRA_LANDING_FEATURES.map((feature) => (
          <li
            key={feature}
            className="pl-lp-row"
            style={{ alignItems: "flex-start" }}
          >
            <svg
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
              style={{ flex: "none", color: "var(--pl-success)", marginTop: 2 }}
            >
              <path d="M5 12l5 5 9-10" pathLength={1} />
            </svg>
            <span>{feature}</span>
          </li>
        ))}
      </ul>
      <a
        className="pl-lp-btn pl-lp-btn--full pl-lp-btn-primary"
        href={hasSession ? "/app/account?tab=plan" : "/signup"}
      >
        {hasSession ? "Administrar o activar plan" : "Empezar 7 días gratis"}{" "}
        <span className="pl-lp-arr" aria-hidden="true">
          →
        </span>
      </a>
      <p className="pl-lp-pricing-foot">
        Sin tarjeta para la prueba · al terminar no se cobra nada si no eliges pagar
      </p>
    </div>
  );
}
