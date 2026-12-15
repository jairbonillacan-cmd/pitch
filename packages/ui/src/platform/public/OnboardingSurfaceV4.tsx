"use client";

import React, { useCallback, useMemo, useState } from "react";
import { asLeagueId, type LeagueId } from "@pitchlab/contracts/client";
import { LeagueBadge } from "../../sports-badges";
import {
  StandaloneBetaPinSlot,
  useAuthSurfaceRuntime,
} from "../auth-runtime-context";
import { LensGlowOrbs, MaestroIcon } from "../components/MaestroIcon";
import { useSafeEffect } from "../hooks";
import {
  useOptionalPlatformActions,
  useOptionalPlatformCore,
} from "../platform-contexts";
import type { OddsFormat, RiskBand, ViewerRole } from "../types";
import { PublicSiteShell } from "./PublicSiteShell";
import { flushSignupDetails } from "./signup-helpers";
import {
  StandaloneToastViewport,
  useStandaloneToast,
  type StandaloneToastTone,
} from "./standalone-toast";

const POPULAR_MX_LEAGUE_IDS: readonly string[] = [
  "liga-mx",
  "nfl",
  "premier-league",
  "champions-league",
  "laliga",
  "nba",
  "mlb",
  "nhl",
];

const PREFS_STORAGE_KEY = "pl-prefs-v1";
const DEFAULT_UNIT_MXN = 250;

export interface OnboardingLeagueOption {
  readonly league: LeagueId;
  readonly label: string;
  readonly logoUrl?: string;
}

const FALLBACK_POPULAR_MX_LEAGUES: readonly OnboardingLeagueOption[] = Object.freeze([
  { league: asLeagueId("liga-mx"), label: "Liga MX" },
  { league: asLeagueId("nfl"), label: "NFL" },
  { league: asLeagueId("premier-league"), label: "Premier League" },
  { league: asLeagueId("champions-league"), label: "Champions League" },
  { league: asLeagueId("laliga"), label: "LaLiga" },
  { league: asLeagueId("nba"), label: "NBA" },
  { league: asLeagueId("mlb"), label: "MLB" },
  { league: asLeagueId("nhl"), label: "NHL" },
]);

function writeStandaloneUnitMxn(clamped: number): void {
  try {
    const raw = window.localStorage.getItem(PREFS_STORAGE_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : null;
    const base =
      parsed && typeof parsed === "object" && !Array.isArray(parsed)
        ? (parsed as Record<string, unknown>)
        : { v: 1 };
    window.localStorage.setItem(
      PREFS_STORAGE_KEY,
      JSON.stringify({ ...base, v: 1, unitMxn: clamped }),
    );
  } catch (err) {
    void err;
  }
}

export interface OnboardingSurfaceV4Props {
  hasSession?: boolean;
  leagues?: readonly OnboardingLeagueOption[];
  accountsEnabled?: boolean;
  hasAccountSession?: boolean;
  isServerRedactedForVisitor?: boolean;
  viewerRole?: ViewerRole;
}

export function OnboardingSurfaceV4({
  hasSession = false,
  leagues: leaguesProp,
  accountsEnabled: accountsEnabledProp,
  hasAccountSession: hasAccountSessionProp,
  isServerRedactedForVisitor: isServerRedactedProp,
  viewerRole: viewerRoleProp,
}: OnboardingSurfaceV4Props = {}): React.JSX.Element {
  const platformCore = useOptionalPlatformCore();
  const platformActions = useOptionalPlatformActions();
  const authRuntime = useAuthSurfaceRuntime(
    accountsEnabledProp ?? platformCore?.accountsEnabled,
  );
  const { toast, showToast, dismissToast } = useStandaloneToast();

  const [localFavoriteLeagues, setLocalFavoriteLeagues] = useState<LeagueId[]>([]);
  const [localRiskPreference, setLocalRiskPreference] = useState<RiskBand>("medio");
  const [localOddsFormat, setLocalOddsFormat] = useState<OddsFormat>("american");
  const [localUnitMxn, setLocalUnitMxn] = useState<number>(DEFAULT_UNIT_MXN);

  const accountsEnabled =
    accountsEnabledProp ?? platformCore?.accountsEnabled ?? authRuntime.accountsEnabled;
  const hasAccountSession =
    hasAccountSessionProp ?? platformCore?.hasAccountSession ?? false;
  const isServerRedactedForVisitor =
    isServerRedactedProp ?? Boolean(platformCore?.rawDataset.isServerRedactedForVisitor);
  const viewerRole = viewerRoleProp ?? platformCore?.viewerRole ?? "visitor";

  const favoriteLeagues = platformCore ? platformCore.favoriteLeagues : localFavoriteLeagues;
  const riskPreference = platformCore ? platformCore.riskPreference : localRiskPreference;
  const oddsFormat = platformCore ? platformCore.oddsFormat : localOddsFormat;
  const unitMxn = platformCore ? platformCore.unitMxn : localUnitMxn;

  const [showAllLeagues, setShowAllLeagues] = useState<boolean>(false);
  const [showOptionalSettings, setShowOptionalSettings] = useState<boolean>(false);

  const { popularLeagues, extraLeagues, totalLeagueCount } = useMemo(() => {
    const providedLeagues = leaguesProp ?? platformCore?.dataset.leagues ?? [];
    const sourceLeagues: readonly OnboardingLeagueOption[] =
      providedLeagues.length > 0 ? providedLeagues : FALLBACK_POPULAR_MX_LEAGUES;
    const byId = new Map(sourceLeagues.map((lg) => [String(lg.league), lg]));
    const popular: OnboardingLeagueOption[] = [];
    const popularSet = new Set<string>();
    for (const id of POPULAR_MX_LEAGUE_IDS) {
      const match = byId.get(id);
      if (match) {
        popular.push(match);
        popularSet.add(id);
      }
    }
    if (popular.length === 0) {
      return {
        popularLeagues: sourceLeagues.slice(0, 8),
        extraLeagues: sourceLeagues.slice(8),
        totalLeagueCount: sourceLeagues.length,
      };
    }
    return {
      popularLeagues: popular,
      extraLeagues: sourceLeagues.filter((lg) => !popularSet.has(String(lg.league))),
      totalLeagueCount: sourceLeagues.length,
    };
  }, [leaguesProp, platformCore?.dataset.leagues]);

  useSafeEffect(() => {
    if (platformCore || typeof window === "undefined") return;
    try {
      const savedFmt = window.localStorage.getItem("pl-odds-fmt");
      if (savedFmt === "decimal" || savedFmt === "american") {
        setLocalOddsFormat(savedFmt);
      }
      const savedRisk = window.localStorage.getItem("pl-risk-pref");
      if (
        savedRisk === "conservador" ||
        savedRisk === "medio" ||
        savedRisk === "arriesgado"
      ) {
        setLocalRiskPreference(savedRisk);
      }
      const rawFav = window.localStorage.getItem("pl-fav-leagues");
      if (rawFav) {
        const known = new Set<string>([
          "liga-mx",
          "nfl",
          "nba",
          "nhl",
          "premier-league",
          "laliga",
          "bundesliga",
          "serie-a",
          "ligue-1",
          ...(leaguesProp ?? []).map((lg) => lg.league),
        ]);
        const parsed: unknown = JSON.parse(rawFav);
        if (Array.isArray(parsed)) {
          const valid = parsed.filter(
            (id): id is LeagueId => typeof id === "string" && known.has(id),
          );
          if (valid.length > 0) {
            setLocalFavoriteLeagues(Array.from(new Set(valid)));
          }
        }
      }
      const rawPrefs = window.localStorage.getItem(PREFS_STORAGE_KEY);
      if (rawPrefs) {
        const parsedPrefs: unknown = JSON.parse(rawPrefs);
        if (parsedPrefs && typeof parsedPrefs === "object" && !Array.isArray(parsedPrefs)) {
          const rawUnit = (parsedPrefs as { unitMxn?: unknown }).unitMxn;
          if (typeof rawUnit === "number" && Number.isFinite(rawUnit) && rawUnit >= 10) {
            setLocalUnitMxn(Math.min(100_000, Math.round(rawUnit)));
          }
        }
      }
    } catch (err) {
      void err;
    }
  }, [leaguesProp, platformCore]);

  const setFavoriteLeagues = useCallback(
    (next: LeagueId[]) => {
      if (platformActions) {
        platformActions.setFavoriteLeagues(next);
        return;
      }
      setLocalFavoriteLeagues(next);
      try {
        window.localStorage.setItem("pl-fav-leagues", JSON.stringify(next));
      } catch (err) {
        void err;
      }
    },
    [platformActions],
  );

  const setRiskPreference = useCallback(
    (next: RiskBand) => {
      if (platformActions) {
        platformActions.setRiskPreference(next);
        return;
      }
      setLocalRiskPreference(next);
      try {
        window.localStorage.setItem("pl-risk-pref", next);
      } catch (err) {
        void err;
      }
    },
    [platformActions],
  );

  const setOddsFormat = useCallback(
    (next: OddsFormat) => {
      if (platformActions) {
        platformActions.setOddsFormat(next);
        return;
      }
      setLocalOddsFormat(next);
      try {
        window.localStorage.setItem("pl-odds-fmt", next);
      } catch (err) {
        void err;
      }
    },
    [platformActions],
  );

  const setUnitMxn = useCallback(
    (unit: number) => {
      if (platformActions) {
        platformActions.setUnitMxn(unit);
        return;
      }
      if (!Number.isFinite(unit) || unit < 10) return;
      const clamped = Math.min(100_000, Math.round(unit));
      setLocalUnitMxn(clamped);
      writeStandaloneUnitMxn(clamped);
    },
    [platformActions],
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

  const openBetaPin = useCallback(
    (targetPath?: string) => {
      if (platformActions) {
        platformActions.openBetaPin(targetPath);
        return;
      }
      authRuntime.openBetaPin(targetPath);
    },
    [authRuntime, platformActions],
  );

  const visibleLeagues = showAllLeagues ? [...popularLeagues, ...extraLeagues] : popularLeagues;
  const activeFavoriteLeagues = useMemo<readonly LeagueId[]>(
    () =>
      favoriteLeagues.length > 0
        ? favoriteLeagues
        : popularLeagues.slice(0, 3).map((lg) => lg.league),
    [favoriteLeagues, popularLeagues],
  );

  useSafeEffect(() => {
    if (!accountsEnabled || typeof window === "undefined") return;
    let cancelled = false;
    const finishSignup = async () => {
      try {
        const trial = window.sessionStorage.getItem("pitchlab.signup.trial");
        window.sessionStorage.removeItem("pitchlab.signup.trial");
        if (trial === "concedida" || trial === "ya_usada" || trial === "apagada") {
          return { status: "saved", trial } as const;
        }
      } catch (err) {
        void err;
      }
      return flushSignupDetails();
    };
    void finishSignup().then((result) => {
      if (cancelled) return;
      if (result.status === "saved" && result.trial === "concedida") {
        pushToast("Tu prueba de 7 días ya está activa.", "success");
      } else if (result.status === "saved" && result.trial === "ya_usada") {
        pushToast("Este correo ya usó su prueba gratis.", "warning");
      } else if (result.status === "handle_taken") {
        pushToast("Ese usuario lo acaba de tomar alguien más. Elige otro.", "warning");
        navigateTo("/signup?paso=2&via=cuenta");
      } else if (result.status === "underage") {
        pushToast("PitchLab es solo para mayores de 18.", "warning");
        navigateTo("/");
      } else if (result.status === "error") {
        pushToast("No pudimos guardar tus datos. Te los pediremos de nuevo al entrar.", "warning");
      }
    });
    return () => {
      cancelled = true;
    };
  }, [accountsEnabled, navigateTo, pushToast]);

  const [unitBankrollAck, setUnitBankrollAck] = useState<boolean>(true);
  const canFinish = hasAccountSession || unitBankrollAck;

  const toggleLeague = (lg: LeagueId) => {
    if (activeFavoriteLeagues.includes(lg)) {
      if (activeFavoriteLeagues.length > 1) {
        setFavoriteLeagues(activeFavoriteLeagues.filter((x) => x !== lg));
      }
    } else {
      setFavoriteLeagues([...activeFavoriteLeagues, lg]);
    }
  };

  const handleFinish = () => {
    if (favoriteLeagues.length === 0 && activeFavoriteLeagues.length > 0) {
      setFavoriteLeagues([...activeFavoriteLeagues]);
    }
    pushToast(
      `Perfil guardado (${activeFavoriteLeagues.length} ligas · 1.0u = $${unitMxn} MXN simulados).`,
      "success",
    );
    if (accountsEnabled) {
      navigateTo("/app");
      return;
    }
    if (viewerRole === "visitor" && isServerRedactedForVisitor) {
      openBetaPin("/app");
      return;
    }
    if (isServerRedactedForVisitor) {
      openBetaPin("/app");
      return;
    }
    navigateTo("/app");
  };

  return (
    <PublicSiteShell hasSession={hasSession || hasAccountSession}>
      <div className="pl-page-enter max-w-3xl mx-auto px-4 sm:px-6 pt-8 sm:pt-10">
        <section className="glass-lens glass-ring glass-ring--featured relative overflow-hidden rounded-2xl p-6 sm:p-8 space-y-6">
          <LensGlowOrbs
            primaryColor="var(--pl-orb-violet)"
            secondaryColor="var(--pl-orb-sky)"
            subtle
          />

          <div className="relative z-10 space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="pl-pill pl-pill--brand">
                <MaestroIcon name="sliders" size={13} />
                <span>Configura tu cuenta</span>
              </span>
              <span className="text-xs font-semibold num" style={{ color: "var(--pl-text-muted)" }}>
                {activeFavoriteLeagues.length} ligas activas · 1.0u = ${unitMxn} MXN
              </span>
            </div>

            <div className="space-y-1">
              <h1 className="m-0 text-2xl sm:text-3xl font-extrabold tracking-tight">
                Elige tus ligas y tu estilo
              </h1>
              <p className="m-0 text-sm" style={{ color: "var(--pl-text-secondary)" }}>
                Con esto ordenamos tus partidos, alertas y parlays.
              </p>
            </div>

            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="m-0 text-base font-extrabold">
                  1. Elige tus ligas prioritarias
                </h2>
                <span className="text-xs font-medium" style={{ color: "var(--pl-text-muted)" }}>
                  Las más seguidas primero
                </span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5" data-onboarding-leagues="">
                {visibleLeagues.map((lg) => {
                  const active = activeFavoriteLeagues.includes(lg.league);
                  return (
                    <button
                      key={lg.league}
                      type="button"
                      data-league-id={lg.league}
                      aria-pressed={active}
                      onClick={() => toggleLeague(lg.league)}
                      className="glass-ring rounded-xl p-3 min-h-11 text-left flex items-center justify-between gap-2 cursor-pointer border-0"
                      style={{
                        background: active
                          ? "var(--pl-surface-active)"
                          : "var(--pl-surface)",
                        color: "var(--pl-text)",
                      }}
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <LeagueBadge league={lg.league} label={lg.label} logoUrl={lg.logoUrl} size={20} />
                        <span className="text-xs font-bold truncate">{lg.label}</span>
                      </span>
                      {active ? (
                        <MaestroIcon
                          name="check"
                          size={14}
                          style={{ color: "var(--pl-success)" }}
                        />
                      ) : null}
                    </button>
                  );
                })}
              </div>
              {extraLeagues.length > 0 ? (
                <div className="pt-0.5">
                  <button
                    type="button"
                    aria-expanded={showAllLeagues}
                    data-onboarding-toggle-leagues=""
                    onClick={() => setShowAllLeagues((prev) => !prev)}
                    className="pl-btn-glass glass-ring text-xs min-h-11 px-3.5"
                  >
                    <span>
                      {showAllLeagues
                        ? "Mostrar solo las populares"
                        : `Ver todas las competencias (${totalLeagueCount})`}
                    </span>
                    <MaestroIcon
                      name="chevronDown"
                      size={13}
                      style={{
                        transform: showAllLeagues ? "rotate(180deg)" : undefined,
                        transition: "transform 160ms ease",
                      }}
                    />
                  </button>
                </div>
              ) : null}
            </div>

            <div className="ticket-perf" />

            <div className="space-y-2.5">
              <h2 className="m-0 text-base font-extrabold">
                2. Formato de momio
              </h2>
              <div
                className="seg-well glass-ring w-full"
                role="group"
                aria-label="Formato preferido de momio"
              >
                <button
                  type="button"
                  className="seg-btn flex-1 justify-center min-h-11 text-xs"
                  aria-pressed={oddsFormat === "american"}
                  onClick={() => setOddsFormat("american")}
                >
                  Americano −110
                </button>
                <button
                  type="button"
                  className="seg-btn flex-1 justify-center min-h-11 text-xs"
                  aria-pressed={oddsFormat === "decimal"}
                  onClick={() => setOddsFormat("decimal")}
                >
                  Decimal 1.91
                </button>
              </div>
            </div>

            <details
              className="glass-ring rounded-xl overflow-hidden"
              data-onboarding-optional=""
              open={showOptionalSettings}
              onToggle={(event) => setShowOptionalSettings(event.currentTarget.open)}
              style={{ background: "var(--pl-surface)" }}
            >
              <summary
                className="list-none [&::-webkit-details-marker]:hidden flex items-center gap-2.5 min-h-11 px-4 py-3 cursor-pointer select-none text-sm font-bold"
                style={{ color: "var(--pl-text)" }}
              >
                <MaestroIcon
                  name="chevronRight"
                  size={14}
                  style={{
                    transform: showOptionalSettings ? "rotate(90deg)" : undefined,
                    transition: "transform 160ms ease",
                  }}
                />
                <span>Ajustes opcionales: perfil de riesgo y unidades</span>
              </summary>

              <div
                className="p-4 pt-3 space-y-5 border-t"
                style={{ borderColor: "var(--pl-border)" }}
              >
                <div className="space-y-3">
                  <h3 className="m-0 text-sm font-extrabold">
                    Tu perfil de riesgo predeterminado
                  </h3>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    {(
                      [
                        {
                          id: "conservador",
                          title: "Conservador",
                          desc: "Alta probabilidad (~72–86 %), dobles oportunidades y líneas protegidas.",
                        },
                        {
                          id: "medio",
                          title: "Balanceado Medio",
                          desc: "Picks de 56–71 % con algo de ventaja sobre el momio.",
                        },
                        {
                          id: "arriesgado",
                          title: "Agresivo · Valor",
                          desc: "Momios altos (+105 o más) donde el modelo ve valor.",
                        },
                      ] as Array<{ id: RiskBand; title: string; desc: string }>
                    ).map((opt) => {
                      const active = riskPreference === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          aria-pressed={active}
                          onClick={() => setRiskPreference(opt.id)}
                          className="glass-ring rounded-xl p-4 min-h-11 text-left space-y-1.5 cursor-pointer border-0"
                          style={{
                            background: active
                              ? "var(--pl-surface-active)"
                              : "var(--pl-surface-elevated)",
                            color: "var(--pl-text)",
                          }}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <strong className="text-sm font-bold">{opt.title}</strong>
                            {active ? (
                              <MaestroIcon
                                name="check"
                                size={14}
                                style={{ color: "var(--pl-success)" }}
                              />
                            ) : null}
                          </div>
                          <p
                            className="m-0 text-xs leading-relaxed"
                            style={{ color: "var(--pl-text-secondary)" }}
                          >
                            {opt.desc}
                          </p>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="space-y-2">
                  <h3 className="m-0 text-sm font-extrabold">
                    Cuánto vale 1 unidad (MXN)
                  </h3>
                  <p
                    className="m-0 text-xs leading-relaxed"
                    style={{ color: "var(--pl-text-secondary)" }}
                  >
                    Una unidad (1u) es tu tamaño base de apuesta para llevar control y comparar
                    resultados sin mostrar dinero real.
                  </p>
                  <div
                    className="seg-well glass-ring w-full"
                    role="group"
                    aria-label="Cuánto vale 1 unidad en pesos mexicanos"
                  >
                    {[100, 250, 500, 1000].map((amount) => (
                      <button
                        key={amount}
                        type="button"
                        className="seg-btn flex-1 justify-center min-h-11 num text-xs"
                        aria-pressed={unitMxn === amount}
                        onClick={() => setUnitMxn(amount)}
                      >
                        ${amount.toLocaleString("es-MX")}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </details>

            <div
              className="glass-ring rounded-xl p-4 space-y-2.5 text-xs"
              style={{
                background: "var(--pl-surface)",
                color: "var(--pl-text-secondary)",
              }}
            >
              <p className="m-0 leading-relaxed">
                PitchLab es un servicio de análisis deportivo. Las bitácoras usan{" "}
                <strong>unidades simuladas (0.5u a 5.0u)</strong>, no dinero. No aceptamos apuestas
                ni garantizamos resultados.
              </p>
              {!hasAccountSession ? (
                <div className="flex items-start gap-2.5 pt-1">
                  <input
                    id="onboarding-age-check"
                    type="checkbox"
                    checked={unitBankrollAck}
                    onChange={(e) => setUnitBankrollAck(e.target.checked)}
                    className="mt-0.5 cursor-pointer"
                  />
                  <label
                    htmlFor="onboarding-age-check"
                    className="font-bold cursor-pointer"
                    style={{ color: "var(--pl-text)" }}
                  >
                    Confirmo que soy mayor de 18 años (+18) y acepto las reglas de integridad de la
                    comunidad.
                  </label>
                </div>
              ) : null}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <a
                href="/"
                onClick={(e) => {
                  e.preventDefault();
                  navigateTo("/");
                }}
                className="pl-btn-glass glass-ring text-xs min-h-11"
              >
                <MaestroIcon name="arrowLeft" size={14} />
                <span>Volver al inicio</span>
              </a>
              <button
                type="button"
                disabled={!canFinish}
                className="pl-btn-primary min-h-11 px-6 text-sm"
                onClick={handleFinish}
              >
                <span>
                  {hasAccountSession
                    ? "Guardar preferencias y entrar al Club"
                    : "Guardar preferencias y continuar"}
                </span>
                <MaestroIcon name="check" size={15} />
              </button>
            </div>
          </div>
        </section>
      </div>
      {!platformActions ? (
        <>
          <StandaloneBetaPinSlot
            open={authRuntime.betaPinOpen}
            onClose={authRuntime.closeBetaPin}
            onSubmitPin={authRuntime.handleSubmitBetaPin}
          />
          <StandaloneToastViewport toast={toast} onDismiss={dismissToast} />
        </>
      ) : null}
    </PublicSiteShell>
  );
}

export const OnboardingSurface = OnboardingSurfaceV4;
