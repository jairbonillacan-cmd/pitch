"use client";

import React, { useState } from "react";
import { ProbSplit, PublicLeagueBadge, PublicTeamBadge } from "../../public-badges";
import { FeatureShowcaseIsland } from "./FeatureShowcaseIsland";
import { formatFairAmericanFromProb, formatFairDecimalFromProb } from "./fair-odds";
import type {
  LandingFinishedResultItem,
  LandingHeroLeagueCard,
  LandingParlayDemoData,
} from "./landing-builders";
import { compareUserOddsInput, formatPctOneDecimal } from "./odds-comparison";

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
        {form.length === 1
          ? `Último partido de ${teamName}`
          : `Últimos ${form.length} partidos de ${teamName}`}
        : {form.join(", ")}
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
          <span className="pl-clean-meta-line">
            {card.roundLabel ? (
              <>
                {card.roundLabel}
                {card.whenLabel ? " · " : null}
              </>
            ) : null}
            {card.whenLabel ? <span>{card.whenLabel}</span> : null}
          </span>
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
