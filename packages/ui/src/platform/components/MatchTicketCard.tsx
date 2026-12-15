"use client";

import React, { useState } from "react";
import {
  canonicalGameHref,
  canonicalTeamHref,
  formatOddsCaptureEs,
  sportHasDraw,
  sportScoringUnit,
} from "@pitchlab/contracts/client";
import { getCachedTeamColors, loadTeamColors } from "@pitchlab/sports-assets/client";
import { Button, buttonVariants } from "../../components/ui/primitives";
import { LeagueBadge, ProbSplit, TeamBadge } from "../../sports-badges";
import {
  formatEdgePts,
  formatOddsValue,
  isPickUnlocked,
  pickReferenceDecimal,
} from "../access-guard";
import { shortDateLabel } from "../club/home/home-model";
import { useSafeEffect } from "../hooks/useSafeEffect";
import {
  useIsPickInParlay,
  useJournalEntries,
  usePlatformActions,
  usePlatformCore,
} from "../platform-provider";
import type { MatchPick, PlatformGame } from "../types";
import { publicEngineLabel } from "../engine-label";
import { CrestPedestal, MaestroIcon } from "./MaestroPrimitives";

export const MultiPickRow = React.memo(function MultiPickRow({
  pick,
  gameStatus,
  compact = false,
  userDecimalOverride = null,
}: {
  pick: MatchPick;
  gameStatus: "NS" | "FT" | "LIVE";
  compact?: boolean;
  userDecimalOverride?: number | null;
}): React.JSX.Element {
  const { viewerRole, oddsFormat, hasAccountSession, upgradeHref } = usePlatformCore();
  const { addPickToParlay, removePickFromParlay, openComposer, openShareTicket, navigateTo } =
    usePlatformActions();
  const journal = useJournalEntries();
  const inParlay = useIsPickInParlay(pick.id);

  const unlocked = isPickUnlocked(pick, gameStatus, viewerRole);

  if (!unlocked) {
    return (
      <div
        className="pl-ticket-pick-row flex flex-wrap items-center justify-between gap-3"
        data-locked-pick=""
      >
        <div className="space-y-1 min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="pl-pill">{pick.categoryLabel}</span>
          </div>
          <div className="locked-redact text-sm font-bold" aria-hidden="true">
            Selección oculta
          </div>
          <p
            className="m-0 text-xs font-semibold inline-flex items-center gap-1.5"
            style={{ color: "var(--pl-brand)" }}
          >
            <MaestroIcon name="lock" size={12} />
            <span>Con Pase PitchLab Ultra</span>
          </p>
        </div>

        <a
          href={upgradeHref}
          onClick={(e) => {
            e.preventDefault();
            navigateTo(upgradeHref);
          }}
          className={buttonVariants({ variant: "primary", size: "sm" })}
        >
          <MaestroIcon name="unlock" size={13} />
          <span>{hasAccountSession ? "Activar Pase Ultra" : "Desbloquear 7d gratis"}</span>
        </a>
      </div>
    );
  }

  const riskBadgeClass =
    pick.risk === "conservador"
      ? "pl-pill pl-pill--success"
      : pick.risk === "arriesgado"
        ? "pl-pill pl-pill--warning"
        : "pl-pill pl-pill--brand";

  const isSealed = journal.some((j) => j.pickId === pick.id);

  const hasLiveUserOdds =
    typeof userDecimalOverride === "number" &&
    Number.isFinite(userDecimalOverride) &&
    userDecimalOverride > 1;
  const effectiveMarketDecimal = hasLiveUserOdds ? userDecimalOverride : pick.marketDecimal;
  const effectiveEdgePts = hasLiveUserOdds
    ? (pick.p - 1 / userDecimalOverride) * 100
    : pick.edgePts;

  return (
    <div
      className="pl-ticket-pick-row space-y-2.5"
      data-unlocked-pick={pick.id}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className={riskBadgeClass} title={publicEngineLabel(pick.engineName)}>
            {pick.categoryLabel}
          </span>
          {pick.isDailyOpenPromo ? (
            <span className="pl-pill pl-pill--info inline-flex items-center gap-1">
              <MaestroIcon name="sparkles" size={11} />
              <span>Pick gratis del día</span>
            </span>
          ) : null}
          {pick.isTipsterWeeklyOpen ? (
            <span className="pl-pill pl-pill--info inline-flex items-center gap-1">
              <MaestroIcon name="crown" size={11} />
              <span>Pick semanal (ejemplo)</span>
            </span>
          ) : null}
          {gameStatus === "FT" && pick.result ? (
            <span
              className={`inline-flex items-center gap-1 ${
                pick.result === "hit" ? "pl-pill pl-pill--success" : "pl-pill pl-pill--danger"
              }`}
            >
              <MaestroIcon name={pick.result === "hit" ? "check" : "x"} size={11} />
              <span>{pick.result === "hit" ? "Acertado" : "Fallado"}</span>
            </span>
          ) : null}
        </div>
      </div>

      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <div className={compact ? "min-w-0 basis-full" : "min-w-0 flex-1"}>
          <p className="m-0 text-base font-extrabold">{pick.label}</p>
          {!compact ? (
            <p
              className="m-0 mt-0.5 text-xs leading-relaxed"
              style={{ color: "var(--pl-text-secondary)" }}
            >
              {pick.rationale}
            </p>
          ) : null}
        </div>

        <div
          className={`flex items-center gap-3.5 num ${compact ? "w-full justify-between" : "shrink-0"}`}
        >
          <div className="text-right">
            <span className="block text-[11px]" style={{ color: "var(--pl-text-muted)" }}>
              Probabilidad
            </span>
            <strong className="text-sm font-extrabold" style={{ color: "var(--pl-brand)" }}>
              {(pick.p * 100).toFixed(1)} %
            </strong>
          </div>
          <div className="text-right">
            <span className="block text-[11px]" style={{ color: "var(--pl-text-muted)" }}>
              {hasLiveUserOdds
                ? "Justa / Tu momio"
                : effectiveMarketDecimal === null
                  ? "Momio justo"
                  : "Justa / Casa"}
            </span>
            <strong className="text-sm font-bold">
              {formatOddsValue(pick.fairDecimal, oddsFormat)}
              {effectiveMarketDecimal === null ? null : (
                <> / {formatOddsValue(effectiveMarketDecimal, oddsFormat)}</>
              )}
            </strong>
            {!hasLiveUserOdds && effectiveMarketDecimal !== null && pick.marketCapturedAtUtc ? (
              <time
                dateTime={pick.marketCapturedAtUtc}
                className="block text-[11px] leading-tight"
                style={{ color: "var(--pl-text-muted)" }}
                data-pick-odds-captured=""
              >
                {formatOddsCaptureEs(pick.marketCapturedAtUtc)}
              </time>
            ) : null}
          </div>
          {effectiveEdgePts !== null ? (
            <div className="text-right">
              <span className="block text-[11px]" style={{ color: "var(--pl-text-muted)" }}>
                {hasLiveUserOdds ? "Tu ventaja" : "Ventaja"}
              </span>
              <strong
                className="text-sm font-extrabold"
                style={{
                  color: effectiveEdgePts >= 0 ? "var(--pl-success)" : "var(--pl-warning)",
                }}
              >
                {formatEdgePts(effectiveEdgePts)}
              </strong>
            </div>
          ) : null}
        </div>
      </div>

      {gameStatus !== "FT" ? (
        <div className="flex flex-wrap items-center justify-end gap-2 pt-1.5 hairline-t">
          <div className="flex flex-wrap items-center gap-1.5">
            {gameStatus !== "LIVE" ? (
              <Button
                variant="secondary"
                size="sm"
                aria-pressed={inParlay}
                onClick={() => (inParlay ? removePickFromParlay(pick.id) : addPickToParlay(pick))}
                data-add-parlay={pick.id}
              >
                <MaestroIcon name={inParlay ? "check" : "plus"} size={12} />
                <span>{inParlay ? "En Parlay" : "Parlay"}</span>
              </Button>
            ) : null}
            <Button
              variant="secondary"
              size="sm"
              onClick={() => openComposer(pick)}
            >
              <MaestroIcon name={isSealed ? "check" : "ticket"} size={12} />
              <span>{isSealed ? "Sellado" : "Sellar"}</span>
            </Button>
            <Button
              variant="secondary"
              size="sm"
              aria-label={`Compartir boleto de ${pick.label}`}
              onClick={() =>
                openShareTicket({
                  kind: pick.isTipsterWeeklyOpen ? "tipster" : "pick",
                  title: pick.matchLabel,
                  subtitle: `${pick.leagueLabel} · ${pick.kickoffLocal}`,
                  leagueLabel: pick.leagueLabel,
                  pickLabel: pick.label,
                  probability: pick.p,
                  fairDecimal: pick.fairDecimal,
                  marketDecimal: effectiveMarketDecimal ?? pick.fairDecimal,
                  units: pick.suggestedUnits,
                  gameStatus,
                  promoCode: pick.isTipsterWeeklyOpen ? "SOFIA5" : undefined,
                  pickSlug: pick.tipsterSlug ?? pick.id,
                })
              }
            >
              <MaestroIcon name="share" size={12} />
              <span>Boleto</span>
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  );
});

export const MatchTicketCard = React.memo(function MatchTicketCard({
  game,
  featured = false,
  onSelectGame,
}: {
  game: PlatformGame;
  featured?: boolean;
  onSelectGame?: (game: PlatformGame) => void;
}): React.JSX.Element {
  const { viewerRole, oddsFormat, hasAccountSession, upgradeHref } = usePlatformCore();
  const { setAuraFromGame, addPickToParlay, openComposer, navigateTo } = usePlatformActions();

  const hasDraw = sportHasDraw(game.sport);
  const unit = sportScoringUnit(game.sport);
  const hasForecast = game.hasForecast !== false && Boolean(game.x12 && game.projection);
  const isFinished = game.status === "FT" && game.score !== undefined;
  const mainPick = game.picks[0];
  const unlockedMain = mainPick ? isPickUnlocked(mainPick, game.status, viewerRole) : false;
  const studioHref = canonicalGameHref(game.league, game);

  const [teamColorsPair, setTeamColorsPair] = useState<readonly [string, string]>(() => [
    getCachedTeamColors(game.league, game.home.slug)?.[0] ?? "var(--pl-aura-default-home)",
    getCachedTeamColors(game.league, game.away.slug)?.[0] ?? "var(--pl-aura-default-away)",
  ]);

  useSafeEffect(() => {
    let cancelled = false;
    const cachedHome = getCachedTeamColors(game.league, game.home.slug)?.[0];
    const cachedAway = getCachedTeamColors(game.league, game.away.slug)?.[0];
    if (cachedHome || cachedAway) {
      setTeamColorsPair([
        cachedHome ?? "var(--pl-aura-default-home)",
        cachedAway ?? "var(--pl-aura-default-away)",
      ]);
      return undefined;
    }
    void Promise.all([
      loadTeamColors(game.league, game.home.slug),
      loadTeamColors(game.league, game.away.slug),
    ])
      .then(([homePair, awayPair]) => {
        if (cancelled) return;
        setTeamColorsPair([
          homePair?.[0] ?? "var(--pl-aura-default-home)",
          awayPair?.[0] ?? "var(--pl-aura-default-away)",
        ]);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [game.league, game.home.slug, game.away.slug]);

  const homePrimary = teamColorsPair[0];
  const awayPrimary = teamColorsPair[1];

  const [ph, pd, pa] = game.x12 ?? [0, 0, 0];
  const splitProbs = hasDraw ? [ph, pd, pa] : [ph, pa];
  const splitLabels = hasDraw
    ? [game.home.shortName, "Empate", game.away.shortName]
    : [game.home.shortName, game.away.shortName];

  const inParlay = useIsPickInParlay(mainPick?.id);

  const shortEngineLabel = publicEngineLabel(
    mainPick
      ? mainPick.engineName
      : game.sport === "american-football"
        ? "Minkowski"
        : game.sport === "basketball"
          ? "NBA"
          : game.sport === "ice-hockey"
            ? "NHL"
            : "Tachyon",
  );

  const handleOpenStudio = (e: React.MouseEvent<HTMLAnchorElement>) => {
    e.preventDefault();
    setAuraFromGame(game);
    if (onSelectGame) {
      onSelectGame(game);
      return;
    }
    navigateTo(studioHref);
  };

  return (
    <article
      className={`pl-ticket-card ${featured ? "is-featured" : ""}`.trim()}
      data-game-card={game.id}
      onMouseEnter={() => setAuraFromGame(game)}
    >
      <div className="space-y-3 min-w-0">
        <div className="flex flex-wrap items-center justify-between gap-1.5 text-xs">
          <span
            className="inline-flex items-center gap-1.5 font-bold min-w-0 truncate"
            style={{ color: "var(--pl-text-secondary)" }}
          >
            <LeagueBadge
              league={game.league}
              label={game.leagueLabel}
              logoUrl={game.leagueLogoUrl}
              size={15}
            />
            <span className="truncate">
              {game.leagueLabel} · {shortDateLabel(game.dayId)} ·{" "}
              {isFinished ? "Finalizado FT" : game.kickoffLocal}
            </span>
          </span>

          <div className="flex items-center gap-1 shrink-0">
            <span className="pl-pill text-[11px] inline-flex items-center gap-1">
              <MaestroIcon name="cpu" size={11} />
              <span>{shortEngineLabel}</span>
            </span>
            {isFinished && mainPick?.result ? (
              <span
                className={`inline-flex items-center gap-1 ${
                  mainPick.result === "hit" ? "pl-pill pl-pill--success" : "pl-pill pl-pill--danger"
                }`}
              >
                <MaestroIcon name={mainPick.result === "hit" ? "check" : "x"} size={11} />
                <span>{mainPick.result === "hit" ? "Ganado" : "Perdido"}</span>
              </span>
            ) : null}
          </div>
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <CrestPedestal size="sm" glowColor={homePrimary}>
                <TeamBadge
                  league={game.league}
                  slug={game.home.slug}
                  name={game.home.name}
                  logoUrl={game.home.logoUrl}
                  size={24}
                />
              </CrestPedestal>
              <div className="min-w-0">
                <p className="m-0 text-sm font-bold truncate">
                  <a
                    href={canonicalTeamHref(game.league, game.home.slug)}
                    onClick={(e) => {
                      e.preventDefault();
                      navigateTo(canonicalTeamHref(game.league, game.home.slug));
                    }}
                    className="pl-team-link"
                    title={`Ver perfil de ${game.home.name}`}
                  >
                    {game.home.name}
                  </a>
                </p>
                <span className="block text-xs" style={{ color: "var(--pl-text-muted)" }}>
                  {game.home.record}
                </span>
              </div>
            </div>
            <strong className="num text-base font-extrabold shrink-0">
              {isFinished ? game.score?.home : hasForecast ? `${(ph * 100).toFixed(1)} %` : "—"}
            </strong>
          </div>

          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <CrestPedestal size="sm" glowColor={awayPrimary}>
                <TeamBadge
                  league={game.league}
                  slug={game.away.slug}
                  name={game.away.name}
                  logoUrl={game.away.logoUrl}
                  size={24}
                />
              </CrestPedestal>
              <div className="min-w-0">
                <p className="m-0 text-sm font-bold truncate">
                  <a
                    href={canonicalTeamHref(game.league, game.away.slug)}
                    onClick={(e) => {
                      e.preventDefault();
                      navigateTo(canonicalTeamHref(game.league, game.away.slug));
                    }}
                    className="pl-team-link"
                    title={`Ver perfil de ${game.away.name}`}
                  >
                    {game.away.name}
                  </a>
                </p>
                <span className="block text-xs" style={{ color: "var(--pl-text-muted)" }}>
                  {game.away.record}
                </span>
              </div>
            </div>
            <strong className="num text-base font-extrabold shrink-0">
              {isFinished ? game.score?.away : hasForecast ? `${(pa * 100).toFixed(1)} %` : "—"}
            </strong>
          </div>
        </div>

        {hasForecast && game.projection ? (
          <div className="space-y-2">
            {!isFinished ? (
              <div className="flex items-center justify-between gap-2 text-xs num">
                {unlockedMain ? (
                  <span className="pl-pill pl-pill--info inline-flex items-center gap-1">
                    <MaestroIcon name="sparkles" size={11} />
                    <span>
                      Proy. {game.projection.home.toFixed(unit.decimals)} –{" "}
                      {game.projection.away.toFixed(unit.decimals)}
                    </span>
                  </span>
                ) : (
                  <span className="pl-pill inline-flex items-center gap-1">
                    <MaestroIcon name="lock" size={11} />
                    <span>Solo socios</span>
                  </span>
                )}
                <span style={{ color: "var(--pl-text-muted)" }}>{game.picks.length} picks</span>
              </div>
            ) : null}

            <ProbSplit probabilities={splitProbs} labels={splitLabels} showLabels />
          </div>
        ) : !isFinished ? (
          <div
            className="rounded-xl px-3 py-2 text-xs"
            style={{ background: "var(--pl-surface-elevated)", color: "var(--pl-text-muted)" }}
            data-empty-forecast=""
          >
            Sin pronóstico publicado para este partido.
          </div>
        ) : null}

        <div className="ticket-perf" />

        {mainPick && unlockedMain ? (
          <div className="flex items-center justify-between gap-2 text-xs">
            <div className="min-w-0">
              <span
                className="block font-bold text-[11px]"
                style={{ color: "var(--pl-brand)" }}
              >
                {mainPick.isDailyOpenPromo
                  ? "Pick abierto del día"
                  : mainPick.isTipsterWeeklyOpen
                    ? "Pick Semanal @sofia_nfl"
                    : "Pick principal"}
              </span>
              <strong className="block text-sm truncate">{mainPick.label}</strong>
            </div>
            <div className="text-right num shrink-0">
              <strong
                className="block text-sm"
                style={{
                  color:
                    mainPick.edgePts === null
                      ? "var(--pl-brand)"
                      : mainPick.edgePts >= 0
                        ? "var(--pl-success)"
                        : "var(--pl-text-muted)",
                }}
              >
                {mainPick.edgePts === null
                  ? `${(mainPick.p * 100).toFixed(0)} %`
                  : formatEdgePts(mainPick.edgePts)}
              </strong>
              <span style={{ color: "var(--pl-text-muted)" }}>
                {formatOddsValue(pickReferenceDecimal(mainPick), oddsFormat)}
              </span>
              {mainPick.marketDecimal !== null && mainPick.marketCapturedAtUtc ? (
                <time
                  dateTime={mainPick.marketCapturedAtUtc}
                  className="block text-[11px] leading-tight"
                  style={{ color: "var(--pl-text-muted)" }}
                >
                  {formatOddsCaptureEs(mainPick.marketCapturedAtUtc)}
                </time>
              ) : null}
            </div>
          </div>
        ) : mainPick ? (
          <div className="flex items-center justify-between gap-2 text-xs" data-card-locked="">
            <div className="min-w-0">
              <span
                className="inline-flex items-center gap-1.5 font-bold"
                style={{ color: "var(--pl-brand)" }}
              >
                <MaestroIcon name="lock" size={12} />
                <span>Picks listos para socios</span>
              </span>
              <span className="locked-redact block mt-0.5" aria-hidden="true">
                Pick principal oculto
              </span>
            </div>
            <span className="pl-pill shrink-0">Pase PitchLab Ultra</span>
          </div>
        ) : (
          <div className="text-xs" style={{ color: "var(--pl-text-muted)" }} data-empty-picks="">
            Sin picks publicados en este snapshot.
          </div>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 pt-2 hairline-t">
        <a
          href={studioHref}
          onClick={handleOpenStudio}
          className={buttonVariants({ variant: "secondary", size: "sm" })}
        >
          <span>Ver partido ({game.picks.length} picks)</span>
          <MaestroIcon name="arrowRight" size={13} />
        </a>

        {!isFinished && mainPick && unlockedMain ? (
          <div className="flex flex-wrap items-center gap-1.5">
            <Button
              variant="secondary"
              size="sm"
              onClick={() => addPickToParlay(mainPick)}
            >
              <MaestroIcon name={inParlay ? "check" : "plus"} size={12} />
              <span>{inParlay ? "En Parlay" : "Parlay"}</span>
            </Button>
            <Button
              variant="primary"
              size="sm"
              onClick={() => openComposer(mainPick)}
            >
              <MaestroIcon name="ticket" size={12} />
              <span>Sellar</span>
            </Button>
          </div>
        ) : !isFinished && mainPick && !unlockedMain ? (
          <a
            href={upgradeHref}
            onClick={(e) => {
              e.preventDefault();
              navigateTo(upgradeHref);
            }}
            className={buttonVariants({ variant: "primary", size: "sm" })}
          >
            <MaestroIcon name="unlock" size={12} />
            <span>{hasAccountSession ? "Activar Pase Ultra" : "7d gratis"}</span>
          </a>
        ) : null}
      </div>
    </article>
  );
});
