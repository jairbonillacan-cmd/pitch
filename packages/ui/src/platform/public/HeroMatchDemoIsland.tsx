"use client";

import React, { useState } from "react";
import { asLeagueId } from "@pitchlab/contracts/client";
import { ProbSplit, PublicLeagueBadge, PublicTeamBadge } from "../../public-badges";
import { useMediaQuery } from "../hooks";
import type { LandingHeroLeagueCard } from "./landing-builders";
import { compareUserOddsInput, formatPctOneDecimal } from "./odds-comparison";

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
