"use client";

import React, { useId, useState } from "react";
import { PublicTeamBadge } from "../../public-badges";
import { formatFairAmericanFromProb } from "./fair-odds";
import type {
  LandingFinishedResultItem,
  LandingHeroLeagueCard,
  LandingParlayDemoData,
} from "./landing-builders";
import { formatPctOneDecimal } from "./odds-comparison";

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
  const result = results[0];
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
                <h3>Pronóstico registrado antes del partido</h3>
                {result ? (
                  <span className={`pl-clean-tag ${result.hit ? "pl-clean-tag--ok" : "pl-clean-tag--miss"}`}>
                    {result.hit ? "Se cumplió" : "No se cumplió"}
                  </span>
                ) : null}
              </div>
              {result ? (
                <ul className="pl-clean-receipt-list">
                  <li>
                    <div className="pl-clean-preview-match">
                      <PublicTeamBadge league={result.league} slug={result.home.slug} name={result.home.name} emblemSrc={result.home.emblemSrc} size={22} decorative />
                      <PublicTeamBadge league={result.league} slug={result.away.slug} name={result.away.name} emblemSrc={result.away.emblemSrc} size={22} decorative />
                      <strong>{result.pickLabel}</strong>
                    </div>
                    <span className="num">{formatPctOneDecimal(result.p)} · justo {result.fairAmerican}</span>
                  </li>
                  <li><strong>Marcador final</strong><span className="num">{result.scoreLabel}</span></li>
                  <li><strong>Jornada</strong><span>{result.metaLabel}</span></li>
                </ul>
              ) : <p className="pl-clean-empty-msg">Aún no hay resultados publicados para mostrar.</p>}
            </div>
          ) : null}
        </div>
      </div>
    </section>
  );
}
