"use client";

import React, { useCallback, useMemo, useState } from "react";
import { formatOddsCaptureEs } from "@pitchlab/contracts/client";
import { getCachedTeamColors, loadTeamColors } from "@pitchlab/sports-assets/client";
import { LeagueBadge, TeamBadge } from "../../sports-badges";
import { formatEdgePts, formatOddsValue } from "../access-guard";
import { useAuthSurfaceRuntime } from "../auth-runtime-context";
import { LensGlowOrbs, MaestroIcon } from "../components/MaestroIcon";
import { CrestPedestal, ExampleBadge } from "../components/MaestroPrimitives";
import { useSafeEffect } from "../hooks";
import {
  useOptionalPlatformActions,
  useOptionalPlatformCore,
} from "../platform-contexts";
import { TIPSTER_CREATORS } from "../tipster-creators";
import type { OddsFormat, PlatformGame, ViewerRole } from "../types";
import { PublicSiteShell } from "./PublicSiteShell";
import { resolveSignupInvite } from "./signup-helpers";
import {
  StandaloneToastViewport,
  useStandaloneToast,
  type StandaloneToastTone,
} from "./standalone-toast";

const EMPTY_GAMES: readonly PlatformGame[] = [];

export interface PublicSharedPickSurfaceProps {
  pickSlug: string;
  inviteCode?: string | null;
  hasSession?: boolean;
  games?: readonly PlatformGame[];
  viewerRole?: ViewerRole;
  oddsFormat?: OddsFormat;
  month1NoCardMode?: boolean;
  hasAccountSession?: boolean;
  homeColor?: string;
  awayColor?: string;
}

export function PublicSharedPickSurface({
  pickSlug,
  inviteCode = null,
  hasSession = false,
  games: gamesProp,
  viewerRole: viewerRoleProp,
  oddsFormat: oddsFormatProp,
  month1NoCardMode: month1NoCardModeProp,
  hasAccountSession: hasAccountSessionProp,
  homeColor: homeColorProp,
  awayColor: awayColorProp,
}: PublicSharedPickSurfaceProps): React.JSX.Element {
  const platformCore = useOptionalPlatformCore();
  const platformActions = useOptionalPlatformActions();
  const authRuntime = useAuthSurfaceRuntime(platformCore?.accountsEnabled);
  const { toast, showToast, dismissToast } = useStandaloneToast();
  const [localOddsFormat, setLocalOddsFormat] = useState<OddsFormat>("american");
  const [resolvedColors, setResolvedColors] = useState<{
    readonly home: string | null;
    readonly away: string | null;
  }>({ home: null, away: null });

  const games = gamesProp ?? platformCore?.dataset.games ?? EMPTY_GAMES;
  const viewerRole = viewerRoleProp ?? platformCore?.viewerRole ?? "visitor";
  const oddsFormat = oddsFormatProp ?? platformCore?.oddsFormat ?? localOddsFormat;
  const month1NoCardMode =
    month1NoCardModeProp ?? platformCore?.month1NoCardMode ?? true;
  const hasAccountSession =
    hasAccountSessionProp ?? platformCore?.hasAccountSession ?? false;

  useSafeEffect(() => {
    if (oddsFormatProp || platformCore || typeof window === "undefined") return;
    try {
      const saved = window.localStorage.getItem("pl-odds-fmt");
      if (saved === "decimal" || saved === "american") {
        setLocalOddsFormat(saved);
      }
    } catch (err) {
      void err;
    }
  }, [oddsFormatProp, platformCore]);

  const matchedCreator =
    TIPSTER_CREATORS.find((c) => c.weeklyPickSlug === pickSlug) ?? null;

  const targetGame = useMemo(
    () =>
      games.find((g) =>
        g.picks.some(
          (p) =>
            p.tipsterSlug === pickSlug ||
            (viewerRole !== "visitor" && p.id === pickSlug),
        ),
      ) ??
      games.find((g) => g.picks.some((p) => Boolean(p.isTipsterWeeklyOpen))) ??
      games.find((g) => g.status !== "FT") ??
      games[0],
    [games, pickSlug, viewerRole],
  );

  useSafeEffect(() => {
    if (!targetGame || (homeColorProp && awayColorProp)) return;
    let cancelled = false;
    void Promise.all([
      homeColorProp ? Promise.resolve(null) : loadTeamColors(targetGame.league, targetGame.home.slug),
      awayColorProp ? Promise.resolve(null) : loadTeamColors(targetGame.league, targetGame.away.slug),
    ])
      .then(([homePair, awayPair]) => {
        if (cancelled) return;
        setResolvedColors({
          home: homePair?.[0] ?? null,
          away: awayPair?.[0] ?? null,
        });
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [awayColorProp, homeColorProp, targetGame]);

  const unlockedPick =
    targetGame?.picks.find(
      (p) =>
        p.tipsterSlug === pickSlug ||
        (viewerRole !== "visitor" && p.id === pickSlug),
    ) ??
    targetGame?.picks.find((p) => Boolean(p.isTipsterWeeklyOpen) && !p.isRedacted) ??
    targetGame?.picks.find((p) => !p.isRedacted);

  const otherPicks = useMemo(
    () =>
      targetGame && unlockedPick
        ? targetGame.picks.filter((p) => p.id !== unlockedPick.id)
        : [],
    [targetGame, unlockedPick],
  );

  const homeColor =
    homeColorProp ??
    resolvedColors.home ??
    (targetGame ? getCachedTeamColors(targetGame.league, targetGame.home.slug)?.[0] : null) ??
    "var(--pl-orb-violet)";
  const awayColor =
    awayColorProp ??
    resolvedColors.away ??
    (targetGame ? getCachedTeamColors(targetGame.league, targetGame.away.slug)?.[0] : null) ??
    "var(--pl-orb-emerald)";

  const navigateTo = useCallback(
    (href: string) => {
      if (platformActions) {
        platformActions.navigateTo(href);
        return;
      }
      authRuntime.navigateTo(href);
    },
    [authRuntime, platformActions],
  );

  const pushToast = useCallback(
    (text: string, tone: StandaloneToastTone = "default") => {
      if (platformActions) {
        platformActions.pushToast(text, tone);
        return;
      }
      showToast(text, tone);
    },
    [platformActions, showToast],
  );

  const effectivePromoCode = inviteCode ?? matchedCreator?.promoCode ?? null;
  const inviteInfo = effectivePromoCode ? resolveSignupInvite(effectivePromoCode) : null;
  const freeDays = inviteInfo?.freeDays ?? matchedCreator?.freeDays ?? 7;
  const signupTarget = effectivePromoCode
    ? `/signup?code=${encodeURIComponent(effectivePromoCode)}`
    : "/signup";
  const canRevealUnlockedPick = Boolean(
    unlockedPick &&
      (Boolean(matchedCreator) || !unlockedPick.isRedacted || viewerRole !== "visitor"),
  );

  return (
    <PublicSiteShell hasSession={hasSession || hasAccountSession}>
      <div className="pl-page-enter max-w-3xl mx-auto px-4 sm:px-6 pt-8 sm:pt-10 space-y-6">
        <article className="share-ticket-card glass-ring glass-ring--featured p-6 sm:p-8 space-y-5">
          <LensGlowOrbs primaryColor={homeColor} secondaryColor={awayColor} />

          <div className="relative z-10 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span
                className="inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold"
                style={{
                  background: "var(--share-card-surface)",
                  border: "1px solid var(--share-card-border)",
                  color: "var(--share-card-success)",
                }}
              >
                <MaestroIcon name={canRevealUnlockedPick ? "unlock" : "lock"} size={13} />
                <span>
                  {matchedCreator
                    ? "Pick abierto de la semana · Tipster Oficial"
                    : "Boleto compartido · Club PitchLab"}
                </span>
              </span>
              <span className="num text-xs font-bold" style={{ color: "var(--share-card-muted)" }}>
                pitchlab.mx/p/{matchedCreator?.weeklyPickSlug ?? pickSlug}
              </span>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-4">
              {matchedCreator ? (
                <div className="flex items-center gap-3.5">
                  <span
                    className="w-12 h-12 rounded-full inline-flex items-center justify-center text-base font-extrabold shrink-0 avatar-ring"
                    style={{
                      background: matchedCreator.avatarGradVar,
                      color: "var(--share-card-fg)",
                    }}
                  >
                    {matchedCreator.avatarInitials}
                  </span>
                  <div>
                    <h1 className="m-0 text-xl sm:text-2xl font-extrabold tracking-tight">
                      {matchedCreator.name} (@{matchedCreator.handle})
                    </h1>
                    {matchedCreator.isExample ? <ExampleBadge className="mt-1" /> : null}
                    <p
                      className="m-0 mt-0.5 text-xs num font-semibold"
                      style={{ color: "var(--share-card-success)" }}
                    >
                      Récord: {matchedCreator.verifiedUnits} ·{" "}
                      {matchedCreator.settledCount} picks liquidados
                    </p>
                  </div>
                </div>
              ) : (
                <div>
                  <h1 className="m-0 text-xl sm:text-2xl font-extrabold tracking-tight">
                    {targetGame
                      ? `${targetGame.home.name} vs ${targetGame.away.name}`
                      : "Pick compartido de PitchLab"}
                  </h1>
                  <p
                    className="m-0 mt-0.5 text-xs font-semibold"
                    style={{ color: "var(--share-card-secondary)" }}
                  >
                    Boleto público verificado de PitchLab.
                  </p>
                </div>
              )}

              {effectivePromoCode ? (
                <button
                  type="button"
                  onClick={() => {
                    try {
                      void navigator.clipboard?.writeText(effectivePromoCode);
                    } catch (err) {
                      void err;
                    }
                    pushToast(
                      `Código ${effectivePromoCode} copiado (${freeDays} días gratis).`,
                      "success",
                    );
                  }}
                  className="inline-flex min-h-11 sm:min-h-0 items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold cursor-pointer"
                  style={{
                    background: "var(--share-card-surface)",
                    border: "1px solid var(--share-card-border)",
                    color: "var(--share-card-fg)",
                  }}
                >
                  <MaestroIcon name="copy" size={13} />
                  <span>
                    Código {effectivePromoCode} ({freeDays}d gratis)
                  </span>
                </button>
              ) : null}
            </div>

            <div className="ticket-perf" />

            {targetGame && unlockedPick ? (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="inline-flex items-center gap-2 font-bold">
                    <LeagueBadge
                      league={targetGame.league}
                      label={targetGame.leagueLabel}
                      size={20}
                    />
                    <span>
                      {targetGame.leagueLabel} · {targetGame.round} · {targetGame.kickoffLocal}
                    </span>
                  </span>
                  <span
                    className="rounded-full px-2.5 py-0.5 font-bold"
                    style={{
                      background: "var(--share-card-surface)",
                      color: "var(--share-card-accent)",
                    }}
                  >
                    {unlockedPick.categoryLabel}
                  </span>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 py-1">
                  <div className="flex items-center gap-3">
                    <CrestPedestal glowColor={homeColor} size="sm">
                      <TeamBadge
                        league={targetGame.league}
                        slug={targetGame.home.slug}
                        name={targetGame.home.name}
                        size={28}
                      />
                    </CrestPedestal>
                    <div>
                      <strong className="block text-sm sm:text-base font-extrabold">
                        {targetGame.home.name}
                      </strong>
                      <span className="text-xs num" style={{ color: "var(--share-card-muted)" }}>
                        {targetGame.home.record}
                      </span>
                    </div>
                  </div>

                  <span
                    className="text-xs font-bold"
                    style={{ color: "var(--share-card-muted)" }}
                  >
                    VS
                  </span>

                  <div className="flex items-center gap-3">
                    <div className="text-right">
                      <strong className="block text-sm sm:text-base font-extrabold">
                        {targetGame.away.name}
                      </strong>
                      <span className="text-xs num" style={{ color: "var(--share-card-muted)" }}>
                        {targetGame.away.record}
                      </span>
                    </div>
                    <CrestPedestal glowColor={awayColor} size="sm">
                      <TeamBadge
                        league={targetGame.league}
                        slug={targetGame.away.slug}
                        name={targetGame.away.name}
                        size={28}
                      />
                    </CrestPedestal>
                  </div>
                </div>

                {canRevealUnlockedPick ? (
                  <div
                    className="rounded-2xl p-4 sm:p-5 space-y-2.5"
                    style={{
                      background: "var(--share-card-surface)",
                      border: "1px solid var(--share-card-border)",
                    }}
                    data-unlocked-pick={unlockedPick.id}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span
                        className="font-extrabold inline-flex items-center gap-1.5"
                        style={{ color: "var(--share-card-success)" }}
                      >
                        <MaestroIcon name="check" size={14} />
                        <span>
                          {matchedCreator ? "PICK ABIERTO DE LA SEMANA" : "PICK COMPARTIDO"}
                        </span>
                      </span>
                    </div>

                    <p className="m-0 text-xl sm:text-2xl font-extrabold tracking-tight">
                      {unlockedPick.label}
                    </p>

                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs num">
                      <span style={{ color: "var(--share-card-secondary)" }}>
                        Probabilidad Suite:{" "}
                        <strong style={{ color: "var(--share-card-accent)" }}>
                          {(unlockedPick.p * 100).toFixed(1)} %
                        </strong>{" "}
                        · Momio justo{" "}
                        <strong>{formatOddsValue(unlockedPick.fairDecimal, oddsFormat)}</strong>
                      </span>
                      {unlockedPick.marketDecimal !== null ? (
                        <strong style={{ color: "var(--share-card-success)" }}>
                          Momio {formatOddsValue(unlockedPick.marketDecimal, oddsFormat)} (
                          {formatEdgePts(unlockedPick.edgePts)})
                          {unlockedPick.marketCapturedAtUtc ? (
                            <span
                              className="font-normal"
                              style={{ color: "var(--share-card-secondary)" }}
                            >
                              {" · "}
                              <time dateTime={unlockedPick.marketCapturedAtUtc}>
                                {formatOddsCaptureEs(unlockedPick.marketCapturedAtUtc)}
                              </time>
                            </span>
                          ) : null}
                        </strong>
                      ) : null}
                    </div>

                    {matchedCreator ? (
                      <p
                        className="m-0 pt-1 text-xs leading-relaxed"
                        style={{ color: "var(--share-card-secondary)" }}
                      >
                        “{matchedCreator.weeklyPickThesis}”
                      </p>
                    ) : null}
                  </div>
                ) : (
                  <div
                    className="rounded-2xl p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3 text-xs"
                    style={{
                      background: "var(--share-card-surface)",
                      border: "1px solid var(--share-card-border)",
                    }}
                    data-locked-pick=""
                  >
                    <span
                      className="font-bold inline-flex items-center gap-1.5"
                      style={{ color: "var(--share-card-accent)" }}
                    >
                      <MaestroIcon name="lock" size={14} />
                      <span>{unlockedPick.categoryLabel} · Seleccionado en Pase Ultra</span>
                    </span>
                    <span className="locked-redact font-extrabold" aria-hidden="true">
                      RESERVADO PASE PITCHLAB ULTRA
                    </span>
                  </div>
                )}

                <div className="ticket-perf" />

                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <h2
                      className="m-0 text-xs sm:text-sm font-extrabold"
                      style={{ color: "var(--share-card-secondary)" }}
                    >
                      Otros {otherPicks.length} picks de este partido
                    </h2>
                    <span className="text-xs num" style={{ color: "var(--share-card-muted)" }}>
                      {viewerRole === "visitor" ? "Protegidos" : "Socio activo"}
                    </span>
                  </div>

                  <div className="space-y-2">
                    {otherPicks.map((lp) => {
                      const isOpen = viewerRole !== "visitor" && !lp.isRedacted;
                      if (isOpen) {
                        return (
                          <div
                            key={lp.id}
                            className="rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs"
                            style={{
                              background: "var(--share-card-surface)",
                              border: "1px solid var(--share-card-border)",
                            }}
                          >
                            <span className="font-bold">
                              {lp.categoryLabel}: <strong>{lp.label}</strong>
                            </span>
                            <span className="num" style={{ color: "var(--share-card-success)" }}>
                              {(lp.p * 100).toFixed(1)} % ·{" "}
                              {formatOddsValue(lp.fairDecimal, oddsFormat)}
                            </span>
                          </div>
                        );
                      }

                      return (
                        <div
                          key={lp.id}
                          className="rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs"
                          style={{
                            background: "var(--share-card-surface)",
                            border: "1px solid var(--share-card-border)",
                          }}
                          data-locked-pick=""
                        >
                          <span
                            className="font-bold inline-flex items-center gap-1.5"
                            style={{ color: "var(--share-card-accent)" }}
                          >
                            <MaestroIcon name="lock" size={13} />
                            <span>{lp.categoryLabel}</span>
                          </span>
                          <span
                            className="locked-redact font-extrabold"
                            aria-hidden="true"
                          >
                            RESERVADO PASE PITCHLAB ULTRA
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            ) : null}

            <div className="ticket-perf" />

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
              <div className="text-xs space-y-0.5">
                <strong className="block text-sm" style={{ color: "var(--share-card-fg)" }}>
                  {effectivePromoCode
                    ? `Código ${effectivePromoCode} · ${freeDays} días gratis de Pase PitchLab Ultra`
                    : `${freeDays} días gratis de Pase PitchLab Ultra`}
                </strong>
                <span style={{ color: "var(--share-card-secondary)" }}>
                  {month1NoCardMode
                    ? "Todos los picks de cada partido y el armador de parlays, sin tarjeta."
                    : "Todos los picks de cada partido y el armador de parlays."}
                </span>
              </div>

              <a
                href={signupTarget}
                onClick={(e) => {
                  e.preventDefault();
                  navigateTo(signupTarget);
                }}
                className="inline-flex items-center justify-center gap-2 rounded-xl px-5 min-h-11 text-xs sm:text-sm font-extrabold no-underline shrink-0"
                style={{
                  background: "var(--share-card-fg)",
                  color: "var(--share-card-bg)",
                }}
              >
                <span>
                  {effectivePromoCode
                    ? `Canjear ${effectivePromoCode} · ${freeDays}d gratis`
                    : `Probar ${freeDays}d gratis`}
                </span>
                <MaestroIcon name="arrowRight" size={15} />
              </a>
            </div>
          </div>
        </article>
      </div>
      {!platformActions ? (
        <StandaloneToastViewport toast={toast} onDismiss={dismissToast} />
      ) : null}
    </PublicSiteShell>
  );
}
