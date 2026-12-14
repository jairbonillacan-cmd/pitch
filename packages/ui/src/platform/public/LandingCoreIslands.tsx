"use client";

import React, { useId, useState } from "react";
import { asLeagueId, parseStrictFiniteNumber } from "@pitchlab/contracts/client";
import { ProbSplit, PublicLeagueBadge, PublicTeamBadge } from "../../public-badges";
import { useMediaQuery } from "../hooks";
import {
  MEMBERSHIP_SPEC,
  ULTRA_LANDING_FEATURES,
} from "../membership-spec";
import { LensGlowOrbs } from "../components/MaestroIcon";
import { CountUpNumber } from "./CountUpNumber";
import { formatFairAmericanFromProb, formatFairDecimalFromProb } from "./fair-odds";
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
}

function FormPills({
  form,
  teamName,
}: {
  form?: readonly ("G" | "E" | "P")[];
  teamName: string;
}): React.JSX.Element | null {
  if (!form || form.length === 0) return null;
  return (
    <span className="pl-clean-form">
      <span className="sr-only">
        Últimos {form.length} partidos de {teamName}: {form.join(", ")}
      </span>
      {form.map((res, idx) => (
        <span key={`${teamName}-${idx}`} className="pl-clean-form-pill" data-res={res} aria-hidden="true">
          {res}
        </span>
      ))}
    </span>
  );
}

function MatchForecast({ card }: { card: LandingHeroLeagueCard }): React.JSX.Element {
  const inputId = "tu-momio";
  const favorite = card.splitProbabilities.indexOf(card.mostProbable.p);
  const tied = card.splitProbabilities.lastIndexOf(card.mostProbable.p) !== favorite;
  const [outcome, setOutcome] = useState(favorite);
  const [oddsInput, setOddsInput] = useState("");
  const probability = card.splitProbabilities[outcome] ?? card.mostProbable.p;
  const comparison = compareUserOddsInput(probability, oddsInput);
  const resultId = `${inputId}-res`;
  return (
    <>
      <div className="pl-clean-match" aria-live="polite" aria-atomic="true">
        <p className="pl-clean-match-meta">
          {card.status === "FT" && <strong className="pl-clean-status-badge">Partido finalizado · Pronóstico previo</strong>}
          {card.status === "LIVE" && <strong className="pl-clean-status-badge pl-clean-status-badge--live">En juego · Pronóstico previo</strong>}
          <span className="pl-clean-meta-line">{card.roundLabel} · <span>{card.whenLabel}</span></span>
        </p>
        <div className="pl-clean-teams">
          {card.splitProbabilities.map((chance, index) => {
            const team = index === 0 ? card.home : index === card.splitLabels.length - 1 ? card.away : null;
            return (
              <div key={card.splitLabels[index]} data-favorite={!tied && index === favorite}>
                {team ? (
                  <>
                    <PublicTeamBadge league={card.league} slug={team.slug} name={team.name} emblemSrc={team.emblemSrc} size={76} decorative />
                    <strong>{team.name}</strong>
                    <small className="num">{team.note.replace(/^\d+ PJ · (.+)\/p$/, "$1/partido")}</small>
                    <FormPills form={team.form} teamName={team.name} />
                  </>
                ) : <small>Empate</small>}
                <b className="num">{formatPctOneDecimal(chance)}</b>
              </div>
            );
          })}
          <i aria-hidden="true">VS</i>
        </div>
        <ProbSplit probabilities={card.splitProbabilities} labels={card.splitLabels} />
        <div className="pl-clean-verdict">
          <h3>
            {tied
              ? "Sin un favorito claro"
              : card.mostProbable.label === "Empate"
                ? "El empate es el resultado más probable"
                : `Favorito: ${card.splitLabels[favorite]}`}
          </h3>
          {card.projection ? (
            <span className="pl-clean-proj-chip num">
              Proy. {card.projection.home}–{card.projection.away} {card.projection.unitLabel}
            </span>
          ) : null}
        </div>
        {card.cortexHighlight ? (
          <p className="pl-clean-cortex-line">
            <span className="pl-clean-cortex-tag">Cortex IA</span>
            <span>{card.cortexHighlight}</span>
          </p>
        ) : null}
      </div>
      <div className="pl-clean-odds">
        <div className="pl-clean-odds-head">
          <h3>Compara tu momio</h3>
          <span className="pl-clean-odds-hint num">{formatPctOneDecimal(probability)}</span>
        </div>
        <div role="group" aria-label="Elegir resultado para comparar" className="pl-clean-outcomes">
          {card.splitLabels.map((label, index) => (
            <button
              type="button"
              key={label}
              aria-pressed={index === outcome}
              onClick={() => {
                if (index !== outcome) setOddsInput("");
                setOutcome(index);
              }}
            >
              <span>{label}</span>
            </button>
          ))}
        </div>
        <div className="pl-clean-quote">
          <div className="pl-clean-quote-fair" aria-live="polite" aria-atomic="true">
            <span>Momio justo</span>
            <strong className="num">{formatFairAmericanFromProb(probability)} <small>/ {formatFairDecimalFromProb(probability)}</small></strong>
          </div>
          <label htmlFor={inputId}>
            Tu momio <span className="sr-only">para {card.splitLabels[outcome]}</span>
            <input
              id={inputId}
              className="num"
              type="text"
              inputMode="text"
              enterKeyHint="done"
              autoComplete="off"
              value={oddsInput}
              onChange={(event) => setOddsInput(event.target.value)}
              placeholder="−110 o 1.90"
              aria-invalid={comparison.kind === "invalid"}
              aria-describedby={resultId}
            />
          </label>
        </div>
        <p id={resultId} className="num pl-clean-odds-res" data-tone={comparison.tone} data-kind={comparison.kind} aria-live="polite">
          {comparison.kind === "empty" ? "Escribe el momio de tu casa de apuestas para ver si paga más o menos que el justo." : comparison.text}
        </p>
      </div>
    </>
  );
}

export function LandingMatchdayIsland({ cards, parlayDemo, results }: {
  cards: readonly LandingHeroLeagueCard[];
  parlayDemo: LandingParlayDemoData;
  results: readonly LandingFinishedResultItem[];
}): React.JSX.Element {
  const [selectedIndex, setSelectedIndex] = useState(0);
  const active = cards[selectedIndex] ?? cards[0];
  return (
    <>
      <section id="hoy" className="pl-matchday" aria-labelledby="pl-matchday-title">
        <div className="pl-lp-wrap">
          <h2 id="pl-matchday-title" className="sr-only">Análisis de partidos</h2>
          <div className="pl-clean-workbench">
            {cards.length > 1 ? (
              <div role="group" aria-label="Elegir liga" className="pl-clean-leagues">
                {cards.map((card, index) => (
                  <button key={card.league} type="button" aria-pressed={active === card} onClick={() => setSelectedIndex(index)}>
                    <PublicLeagueBadge league={card.league} label={card.leagueLabel} emblemSrc={card.leagueEmblemSrc} size={30} decorative />
                    <span>{card.leagueShort}<small>{card.home.name} vs. {card.away.name}</small></span>
                  </button>
                ))}
              </div>
            ) : null}
            <div className="pl-matchday-analysis">
              {active ? <MatchForecast key={active.league} card={active} /> : <p className="pl-clean-empty-msg">Por ahora no hay partidos para analizar.</p>}
            </div>
          </div>
        </div>
      </section>
      <FeatureShowcaseIsland parlayDemo={parlayDemo} results={results} heroCard={active} />
    </>
  );
}

export function HeroMatchDemoIsland({
  cards,
  inputId = "tu-momio",
  containerId = "hoy",
  maxLeagues = 4,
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
  return (
    <div id={containerId} className="pl-lp-hero-device-stage">
      <div className="pl-lp-hero-floating-summary glass-card glass-ring">
        <div className="pl-lp-hero-floating-head">
          <span className="pl-lp-live-dot" aria-hidden="true" />
          <span className="pl-lp-hero-floating-title">
            Lectura de los 5 motores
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
    id: "analisis",
    title: "Análisis",
    description: "Revisa las probabilidades y el momio justo de cada pronóstico.",
    icon: "target",
  },
  {
    id: "parlays-sin-choques",
    title: "Parlays",
    description: "Combina de 2 a 6 selecciones. Te avisamos si se contradicen.",
    icon: "layers",
  },
  {
    id: "match-center-vivo",
    title: "Avisos",
    description: "Recibe un recordatorio una hora antes del partido.",
    icon: "bolt",
  },
  {
    id: "historial-integro",
    title: "Bitácora",
    description: "Contrasta el pronóstico original con el marcador final.",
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
function buildLiveParlayFromHero(
  heroCard?: LandingHeroLeagueCard,
): LandingParlayDemoData | null {
  if (!heroCard || heroCard.otherMarkets.length === 0) return null;
  const matchLabel = `${heroCard.home.name} vs. ${heroCard.away.name}`;
  const secondary =
    heroCard.otherMarkets.find((market) =>
      /^(más|menos|ambos)/i.test(market.label),
    ) ?? heroCard.otherMarkets[heroCard.otherMarkets.length - 1];
  if (!secondary) return null;
  const favIsHome = heroCard.mostProbable.label
    .toLowerCase()
    .includes(heroCard.home.name.toLowerCase());
  const blockedTeam = favIsHome ? heroCard.away.name : heroCard.home.name;
  const blockedLabel = `${blockedTeam} gana`;
  const combinedProbability = Math.max(
    0.02,
    Math.min(0.95, heroCard.mostProbable.p * secondary.p),
  );
  return {
    isExample: false,
    legs: [
      {
        league: heroCard.league,
        teamSlug: favIsHome ? heroCard.home.slug : heroCard.away.slug,
        teamName: favIsHome ? heroCard.home.name : heroCard.away.name,
        label: heroCard.mostProbable.label,
        matchLabel,
        p: heroCard.mostProbable.p,
      },
      {
        league: heroCard.league,
        teamSlug: heroCard.home.slug,
        teamName: heroCard.home.name,
        label: secondary.label,
        matchLabel,
        p: secondary.p,
      },
    ],
    blockedLeg: {
      label: blockedLabel,
      conflictWithLabel: heroCard.mostProbable.label,
    },
    combinedProbability,
    fairAmerican: formatFairAmericanFromProb(combinedProbability),
    note: "El constructor bloquea selecciones contradictorias del mismo partido antes de combinarlas.",
  };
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
  const recentRecord = results.slice(0, 4);
  const liveParlay = parlayDemo.isExample
    ? buildLiveParlayFromHero(heroCard)
    : parlayDemo;
  return (
    <section id="que-obtienes" className="pl-clean-section" aria-labelledby="pl-clean-features">
      <div className="pl-lp-wrap pl-clean-showcase">
        <div>
          <header className="pl-clean-heading">
            <h2 id="pl-clean-features">Herramientas para tus picks</h2>
          </header>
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
                <strong>{pillar.title}</strong>
                <span>{pillar.description}</span>
              </button>
            ))}
          </div>
        </div>
          <div className="pl-clean-showcase-stage" id={stageId} aria-live="polite">
            <p>{SHOWCASE_PILLARS[activeIndex]?.description}</p>
            {activeIndex === 0 ? (
              <div className="pl-clean-preview">
                {heroCard ? (
                  <>
                    <div className="pl-clean-preview-head">
                      <div className="pl-clean-preview-match">
                        <PublicTeamBadge league={heroCard.league} slug={heroCard.home.slug} name={heroCard.home.name} emblemSrc={heroCard.home.emblemSrc} size={24} decorative />
                        <PublicTeamBadge league={heroCard.league} slug={heroCard.away.slug} name={heroCard.away.name} emblemSrc={heroCard.away.emblemSrc} size={24} decorative />
                        <h3>{heroCard.home.name} vs. {heroCard.away.name}</h3>
                      </div>
                      <span className="pl-clean-tag">{heroCard.leagueShort}</span>
                    </div>
                    <table>
                      <thead><tr><th>Pronóstico</th><th>Probabilidad</th><th>Momio justo</th></tr></thead>
                      <tbody>
                        {[heroCard.mostProbable, ...heroCard.otherMarkets].map((market, idx) => (
                          <tr key={market.label} data-lead={idx === 0 ? "true" : undefined}>
                            <th scope="row">{market.label}</th>
                            <td className="num">
                              <span aria-hidden="true"><span style={{ width: `${market.p * 100}%` }} /></span>
                              {formatPctOneDecimal(market.p)}
                            </td>
                            <td className="num"><span className="pl-clean-odds-chip">{market.fairAmerican}</span></td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </>
                ) : <p className="pl-clean-empty-msg">No hay mercados publicados por ahora.</p>}
              </div>
            ) : null}
            {activeIndex === 1 ? (
              <div className="pl-clean-preview">
                <div className="pl-clean-preview-head">
                  <h3>Selecciones compatibles</h3>
                  {liveParlay ? (
                    <span className="pl-clean-tag num">
                      {formatPctOneDecimal(liveParlay.combinedProbability)} · {liveParlay.fairAmerican}
                    </span>
                  ) : null}
                </div>
                {!liveParlay ? <p className="pl-clean-empty-msg">No hay combinaciones disponibles por ahora.</p> : (
                  <>
                    <ul className="pl-clean-slip-list">
                      {liveParlay.legs.map((leg) => (
                        <li key={leg.label} className="pl-clean-slip-row">
                          <div className="pl-clean-slip-main">
                            <span className="pl-clean-badge pl-clean-badge--ok" aria-hidden="true">✓</span>
                            <div>
                              <strong>{leg.label}</strong>
                              <span>{leg.matchLabel}</span>
                            </div>
                          </div>
                          <span className="pl-clean-slip-prob num">{formatPctOneDecimal(leg.p)}</span>
                        </li>
                      ))}
                      <li className="pl-clean-slip-row pl-clean-slip-row--blocked">
                        <div className="pl-clean-slip-main">
                          <span className="pl-clean-badge pl-clean-badge--warn" aria-hidden="true">✕</span>
                          <div>
                            <strong className="pl-clean-warning">{liveParlay.blockedLeg.label} · Bloqueada</strong>
                            <span>Contradice «{liveParlay.blockedLeg.conflictWithLabel}».</span>
                          </div>
                        </div>
                      </li>
                    </ul>
                    <p className="pl-clean-preview-foot">{liveParlay.note}</p>
                  </>
                )}
              </div>
            ) : null}
            {activeIndex === 2 ? (
              <div className="pl-clean-preview">
                <div className="pl-clean-preview-head">
                  <h3>Recordatorio de partido</h3>
                  <span className="pl-clean-tag">60 min antes</span>
                </div>
                <ul className="pl-clean-alert-list">
                  {!heroCard ? (
                    <li>Cuando se publique la jornada, elige un partido para recibir avisos.</li>
                  ) : heroCard.status === "FT" || heroCard.status === "LIVE" ? (
                    <li>Este partido ya empezó. Puedes activar avisos para los siguientes.</li>
                  ) : (
                    <li className="pl-clean-alert-card">
                      <div className="pl-clean-alert-top">
                        <div className="pl-clean-preview-match">
                          <PublicTeamBadge league={heroCard.league} slug={heroCard.home.slug} name={heroCard.home.name} emblemSrc={heroCard.home.emblemSrc} size={24} decorative />
                          <PublicTeamBadge league={heroCard.league} slug={heroCard.away.slug} name={heroCard.away.name} emblemSrc={heroCard.away.emblemSrc} size={24} decorative />
                          <strong>{heroCard.home.name} vs. {heroCard.away.name}</strong>
                        </div>
                        <span className="pl-clean-alert-time num">{heroCard.whenLabel}</span>
                      </div>
                      <p className="pl-clean-alert-body num">
                        {heroCard.leagueShort} · Lo más probable: <strong>{heroCard.mostProbable.label}</strong> ({formatPctOneDecimal(heroCard.mostProbable.p)} · justo {heroCard.mostProbable.fairAmerican})
                      </p>
                    </li>
                  )}
                </ul>
              </div>
            ) : null}
            {activeIndex === 3 ? (
              <div className="pl-clean-preview">
                <div className="pl-clean-preview-head">
                  <h3>Pronósticos registrados antes del partido</h3>
                  {recentRecord.length > 0 ? <span className="pl-clean-tag">Por fecha</span> : null}
                </div>
                {recentRecord.length > 0 ? (
                  <>
                    <ul className="pl-clean-slip-list">
                      {recentRecord.map((item) => (
                        <li key={item.id} className="pl-clean-slip-row pl-clean-record-row">
                          <div className="pl-clean-slip-main">
                            <span className={`pl-clean-badge ${item.hit ? "pl-clean-badge--ok" : "pl-clean-badge--miss"}`} aria-hidden="true">
                              {item.hit ? "✓" : "✕"}
                            </span>
                            <div>
                              <strong>{item.pickLabel}</strong>
                              <span className="num">{formatPctOneDecimal(item.p)} · justo {item.fairAmerican}</span>
                              <span className="num">{item.scoreLabel} · {item.metaLabel}</span>
                            </div>
                          </div>
                          <span className={`pl-clean-tag ${item.hit ? "pl-clean-tag--ok" : "pl-clean-tag--miss"}`}>
                            {item.hit ? "Se cumplió" : "No se cumplió"}
                          </span>
                        </li>
                      ))}
                    </ul>
                    <p className="pl-clean-preview-foot">Los más recientes, se hayan cumplido o no. Lo publicado antes del inicio no se edita.</p>
                  </>
                ) : <p className="pl-clean-empty-msg">Aún no hay resultados publicados para mostrar.</p>}
                <a className="pl-clean-preview-link" href="/resultados">
                  Ver todos los resultados <span aria-hidden="true">→</span>
                </a>
              </div>
            ) : null}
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
  layout?: "single" | "compare" | "landing";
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
  if (layout !== "single") {
    const landing = layout === "landing";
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
              {landing ? `Anual · Ahorra ${MEMBERSHIP_SPEC.annualSavingsPct} %` : `Anual (Ahorras ${MEMBERSHIP_SPEC.annualSavingsPct} %)`}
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
                {landing ? "Sin cuenta" : "Vista previa pública"}
              </p>
            </div>
            <ul className="pl-lp-features">
              {(landing ? ["Un partido por liga", "Estadísticas y probabilidades", "Metodología e historial público"] : [
                "Partido destacado por liga",
                "Probabilidades del modelo",
                "Comparador de momio justo",
                "Metodología de los cinco motores",
                "Muestra del historial público",
              ]).map((item) => (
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
              {landing ? "Ver la jornada" : "Explorar comparador gratis"}
            </a>
            {landing ? null : (
              <p className="pl-lp-pricing-foot">
                Sin cuenta ni tarjeta.
              </p>
            )}
          </article>
          <article className="pl-lp-card pl-lp-pricing-card pl-lp-pricing-card--featured glass-lens glass-ring glass-ring--featured">
            <div className="pl-lp-pricing-plan-head">
              <h3 className="pl-lp-plan-name">{planTitle}</h3>
              {landing ? null : <span className="pl-lp-pill pl-lp-pill--brand">7 días gratis</span>}
            </div>
            <div>
              <p className="pl-lp-price-figure num">
                <span className="pl-lp-price-currency">$</span>
                <span className="pl-lp-price-amount" key={billing}>{amountLabel}</span>
              </p>
              <p className="pl-lp-price-note num" aria-live="polite">
                {landing ? (isAnnual ? `Al año · $${MEMBERSHIP_SPEC.annualMonthlyEquivalentMxn} al mes` : "Al mes") : noteLabel}
              </p>
            </div>
            <ul className="pl-lp-features">
              {(landing ? ["Análisis de Cortex IA para toda la jornada", "Parlays de 2 a 6 selecciones", "Comunidad e historial de tipsters"] : ULTRA_LANDING_FEATURES).map((feature) => (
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
                  {landing ? "Si invitas a un amigo y activa su pase, los dos suman" : "Programa de referidos: cuando un amigo activa su pase, los dos suman"}{" "}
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
              {landing ? "Sin tarjeta ni cobros automáticos." : "Sin tarjeta para la prueba · al terminar no se cobra nada si no eliges pagar"}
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
