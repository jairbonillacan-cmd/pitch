import React from "react";
import {
  getLeagueEmblemPath,
  getResolvedTeamEmblem,
  hasLeagueAsset,
} from "@pitchlab/sports-assets";
import {
  EditorialCard,
  EditorialKpiStrip,
  type EditorialKpiItem,
} from "../../components/ui/primitives";
import { ProbSplit, PublicLeagueBadge, PublicTeamBadge } from "../../public-badges";
import { computeModelCalibration } from "../calibration-math";
import {
  LazyCalibrationCurveChart as CalibrationCurveChart,
  LazyCalibrationHonestyLab as CalibrationHonestyLab,
} from "./LazyCalibrationIslands";
import {
  CORTEX_SAMPLE_QUOTE,
  INITIAL_SOCIAL_POSTS,
  MEMBERSHIP_SPEC,
  PRECISION_BUCKETS,
  SPACETIME_ENGINES,
  SPACETIME_METRICS_HEADLINE,
  SPACETIME_VS_TIPSTER_ROWS,
  TIPSTER_CREATORS,
} from "../spacetime-catalog";
import type { PlatformGame } from "../types";
import {
  HeroMatchDemoIsland,
  PricingCardIsland,
} from "./LandingCoreIslands";
import {
  SpeiTransferPricingIsland,
  UltraPassCardStageIsland,
} from "./LandingClientIslands";
import {
  ClosingCtaSection,
  PublicSiteShell,
  type PublicNavPath,
} from "./PublicSiteShell";
import { ResultadosEditorialBoard } from "./ResultadosEditorialBoard";
import {
  DEFAULT_FEATURED_COMMUNITY_PICK,
  buildFeaturedCommunityPick,
  buildFinishedResultItems,
  buildHeroLeagueCards,
  buildParlayDemoData,
  formatFairAmericanFromProb,
  formatFairDecimalFromProb,
  formatPctEs,
  type LandingFeaturedCommunityPick,
  type LandingFinishedResultItem,
  type LandingHeroLeagueCard,
  type LandingParlayDemoData,
} from "./landing-builders";
import { FaqSection } from "./LandingFaqSection";

export {
  ClosingCtaSection,
  FaqSection,
  MEMBERSHIP_SPEC,
  PublicSiteShell,
  buildFeaturedCommunityPick,
  buildFinishedResultItems,
  buildHeroLeagueCards,
  buildParlayDemoData,
  formatFairAmericanFromProb,
  formatFairDecimalFromProb,
};
export type {
  LandingFeaturedCommunityPick,
  LandingFinishedResultItem,
  LandingHeroLeagueCard,
  LandingParlayDemoData,
  PublicNavPath,
};

export function HowItWorksSection({
  variant = "teaser",
}: {
  variant?: "teaser" | "page";
}): React.JSX.Element {
  return (
    <section id="como-se-lee" className="pl-lp-section">
      <div className="pl-lp-wrap pl-lp-stack">
        <div className="pl-lp-section-head pl-lp-section-head--center">
          <p className="pl-lp-eyebrow">Cómo se lee</p>
          <h2 className="pl-lp-h2 text-balance">Tres números, en este orden.</h2>
          <p className="pl-lp-lede text-pretty">
            Siempre igual en cada partido, para que lo leas en segundos.
          </p>
        </div>

        <ol className="pl-lp-steps">
          <li>
            <span className="pl-lp-step-idx num">01</span>
            <p className="pl-lp-step-fig pl-lp-step-fig--ok num">72.3 %</p>
            <div className="pl-lp-step-body">
              <h3 className="pl-lp-step-title text-balance">La probabilidad</h3>
              <p className="pl-lp-step-desc text-pretty">
                Qué tan seguido pasaría ese resultado si el partido se jugara muchas veces, según el modelo.
              </p>
            </div>
          </li>

          <li>
            <span className="pl-lp-step-idx num">02</span>
            <p className="pl-lp-step-fig num">−261</p>
            <div className="pl-lp-step-body">
              <h3 className="pl-lp-step-title text-balance">El momio justo</h3>
              <p className="pl-lp-step-desc text-pretty">
                Lo que debería pagar ese resultado sin el margen de la casa. Es la probabilidad escrita como momio.
              </p>
            </div>
          </li>

          <li>
            <span className="pl-lp-step-idx num">03</span>
            <p className="pl-lp-step-fig num">
              −200{" "}
              <span className="pl-lp-step-delta">
                +5.6 pts
              </span>
            </p>
            <div className="pl-lp-step-body">
              <h3 className="pl-lp-step-title text-balance">Tu momio contra el justo</h3>
              <p className="pl-lp-step-desc text-pretty">
                Escribe el momio de tu casa y ves si paga más o menos que lo justo. La decisión y el monto son tuyos.
              </p>
            </div>
          </li>
        </ol>

        {variant === "teaser" ? (
          <a
            className="pl-lp-more pl-lp-more--center"
            href="/#hoy"
          >
            Ir al comparador{" "}
            <span className="pl-lp-arr" aria-hidden="true">
              →
            </span>
          </a>
        ) : null}
      </div>
    </section>
  );
}

export function EnginesSection({
  variant = "teaser",
}: {
  variant?: "teaser" | "page";
}): React.JSX.Element {
  const kpiItems: EditorialKpiItem[] = [
    {
      id: "historical",
      label: "Partidos históricos en los motores",
      value: SPACETIME_METRICS_HEADLINE.historicalMatches,
      delta: `${SPACETIME_METRICS_HEADLINE.holdoutTestMatches} prueba`,
      tone: "brand",
    },
    {
      id: "vars",
      label: "Variables por partido",
      value: SPACETIME_METRICS_HEADLINE.variablesPerMatch,
      delta: `${SPACETIME_METRICS_HEADLINE.telemetryPoints} registros`,
    },
    {
      id: "leak",
      label: "Datos posteriores al partido",
      value: SPACETIME_METRICS_HEADLINE.postMatchData,
      delta: "Sin fuga temporal",
      tone: "positive",
    },
    {
      id: "calib",
      label: variant === "page" ? "Calibración · CLV" : "Error de calibración",
      value: SPACETIME_METRICS_HEADLINE.calibrationError,
      delta: `CLV ${SPACETIME_METRICS_HEADLINE.closingLineBeatPct}`,
      tone: "positive",
    },
  ];

  return (
    <section id="motores" className="pl-lp-section">
      <div className="pl-lp-wrap pl-ed-stack">
        <div className="pl-ed-head-row">
          <div className="pl-ed-head-copy">
            <p className="pl-ed-eyebrow">Los motores</p>
            <h2 className="pl-ed-h2">
              {variant === "page"
                ? "Arquitectura y pruebas fuera de muestra."
                : "Cinco motores. Cada uno probado con partidos que no vio."}
            </h2>
            <p className="pl-ed-subcopy">
              Un tipster opina. Aquí cada pick sale de cinco motores propios probados contra el
              mercado antes de publicarse, y su evidencia está a la vista.
            </p>
          </div>
          <span className="pl-ed-badge pl-ed-badge--ok">
            <span className="pl-ed-badge-dot" aria-hidden="true" />
            <span>Validación fuera de muestra · 2024–25</span>
          </span>
        </div>

        <EditorialKpiStrip items={kpiItems} className="pl-ed-kpi-4" />

        <div className="pl-ed-table-stack">
          <EditorialCard
            title="Cinco motores propietarios de PitchLab"
            meta={`${SPACETIME_ENGINES.length} modelos activos`}
          >
            <div
              className="pl-sf-table-wrap"
              tabIndex={0}
              role="region"
              aria-labelledby="pl-ed-engines-caption"
              data-pl-sf-table=""
            >
              <table className="pl-sf-table">
                <caption id="pl-ed-engines-caption" className="sr-only">
                  Arquitectura de los cinco motores Spacetime de PitchLab y su validación fuera de
                  muestra
                </caption>
                <thead>
                  <tr>
                    <th scope="col" className="pl-sf-th is-sticky-col">
                      Motor
                    </th>
                    <th scope="col" className="pl-sf-th">
                      Qué analiza
                    </th>
                    <th scope="col" className="pl-sf-th is-end num">
                      Evidencia fuera de muestra
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {SPACETIME_ENGINES.map((engine) => (
                    <tr key={engine.key} className="pl-sf-tr">
                      <th scope="row" className="pl-sf-td is-sticky-col" data-label="Motor">
                        <div className="pl-ed-engine-cell">
                          <span aria-hidden="true" className="pl-ed-engine-mono num">
                            {engine.mono}
                          </span>
                          <div className="pl-ed-engine-meta">
                            <span className="pl-ed-engine-name">
                              {engine.shortName}{" "}
                              <span className="pl-ed-engine-sub num">{engine.version}</span>
                            </span>
                            <span className="pl-ed-engine-sub">{engine.roleLabel}</span>
                            {variant === "page" ? (
                              <span className="pl-ed-engine-sub num">
                                {engine.pillar} · {engine.domain}
                              </span>
                            ) : null}
                          </div>
                        </div>
                      </th>
                      <td className="pl-sf-td" data-label="Qué analiza">
                        <p className="pl-ed-engine-reads">{engine.readsText}</p>
                        {variant === "page" ? (
                          <p className="pl-ed-engine-cadence num">{engine.retrainCadence}</p>
                        ) : null}
                      </td>
                      <td className="pl-sf-td is-end num" data-label="Evidencia">
                        <div className="pl-ed-proof-cell">
                          <span
                            className={`pl-ed-proof-fig num${engine.proofTone === "ok" ? " is-ok" : ""}`}
                          >
                            {engine.proofFigure}
                          </span>
                          <span className="pl-ed-proof-ctx num">{engine.proofContext}</span>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="pl-ed-table-foot">
              <p className="pl-ed-muted">
                Cifras de la temporada de prueba, con partidos que los motores no usaron para
                aprender. El acierto pasado no garantiza resultados futuros.
              </p>
            </div>
          </EditorialCard>
        </div>

        <div className="pl-ed-split">
          <div className="pl-ed-table-stack">
            <EditorialCard title="PitchLab contra un tipster típico" meta="Comparativa directa">
              <div
                className="pl-sf-table-wrap"
                tabIndex={0}
                role="region"
                aria-labelledby="pl-lp-vs-caption"
                data-pl-sf-table=""
              >
                <table className="pl-sf-table">
                  <caption id="pl-lp-vs-caption" className="sr-only">
                    Comparativa entre PitchLab y un tipster típico
                  </caption>
                  <thead>
                    <tr>
                      <th scope="col" className="pl-sf-th is-sticky-col">
                        Criterio
                      </th>
                      <th scope="col" className="pl-sf-th">
                        PitchLab
                      </th>
                      <th scope="col" className="pl-sf-th">
                        Tipster típico
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {SPACETIME_VS_TIPSTER_ROWS.map((row) => (
                      <tr key={row.criterion} className="pl-sf-tr">
                        <th scope="row" className="pl-sf-td is-sticky-col" data-label="Criterio">
                          {row.criterion}
                        </th>
                        <td className="pl-sf-td num" data-label="PitchLab">
                          <strong>{row.pitchlab}</strong>
                        </td>
                        <td className="pl-sf-td" data-label="Tipster típico">
                          <span className="pl-ed-muted">{row.tipster}</span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </EditorialCard>
          </div>

          <EditorialCard title="Cortex IA lo explica en claro" meta="Cero datos inventados">
            <div className="pl-ed-stack">
              <blockquote className="pl-ed-quote">{CORTEX_SAMPLE_QUOTE}</blockquote>
              <p className="pl-ed-subcopy">
                Solo resume los números que entregan Tachyon, Singularity, Minkowski y Geodesic. Si
                falta un dato clave o una alineación, lo indica explícitamente.
              </p>
              <div className="pl-ed-actions">
                {variant === "teaser" ? (
                  <a className="pl-ed-link-btn" href="/motores">
                    Conoce los motores →
                  </a>
                ) : (
                  <>
                    <a className="pl-ed-link-btn" href="/resultados">
                      Ver resultados FT
                    </a>
                    <a className="pl-ed-link-btn" href="/verificacion">
                      Verificar huella SHA-256
                    </a>
                  </>
                )}
              </div>
            </div>
          </EditorialCard>
        </div>
      </div>
    </section>
  );
}

function matchesPrecisionBucket(bucketId: string, p: number): boolean {
  switch (bucketId) {
    case "shield":
      return p >= 0.72;
    case "core":
      return p >= 0.6 && p < 0.72;
    case "balanced":
      return p >= 0.5 && p < 0.6;
    case "value":
      return p < 0.5;
    default:
      return false;
  }
}

export function CalibrationCard({
  results,
}: {
  results?: readonly LandingFinishedResultItem[];
} = {}): React.JSX.Element {
  const validResults = (results ?? []).filter(
    (item) => Number.isFinite(item.p) && item.p > 0 && item.p < 1,
  );

  const rows = PRECISION_BUCKETS.map((bucket) => {
    const bandItems =
      validResults.length > 0
        ? validResults.filter((item) => matchesPrecisionBucket(bucket.id, item.p))
        : [];
    if (bandItems.length > 0) {
      const meanP =
        bandItems.reduce((acc, item) => acc + item.p, 0) / bandItems.length;
      const hits = bandItems.filter((item) => item.hit).length;
      const actualRate = hits / bandItems.length;
      return {
        id: bucket.id,
        shortLabel: bucket.shortLabel,
        rangeLabel: bucket.rangeLabel,
        announcedPct: Math.round(meanP * 100),
        actualPct: Math.round(actualRate * 100),
        sampleCount: bandItems.length,
      };
    }

    return {
      id: bucket.id,
      shortLabel: bucket.shortLabel,
      rangeLabel: bucket.rangeLabel,
      announcedPct: Math.round(bucket.promisedMeanP * 100),
      actualPct:
        bucket.actualHitRate !== null ? Math.round(bucket.actualHitRate * 100) : null,
      sampleCount: bucket.auditedPicksCount,
    };
  });

  const hasObserved = rows.some((row) => row.actualPct !== null);
  const hasPending = rows.some((row) => row.actualPct === null);

  return (
    <EditorialCard
      title="Probabilidad anunciada contra resultado real"
      meta={hasObserved ? `${validResults.length} picks FT` : "Bandas calibradas"}
    >
      <div className="pl-ed-stack">
        <p className="pl-ed-subcopy">
          Si decimos 70 %, esos picks deberían cumplirse cerca de 7 de cada 10 veces.
        </p>

        <div className="pl-ed-calib-bars">
          {rows.map((row) => (
            <div key={row.id} className="pl-ed-calib-row">
              <div className="pl-ed-calib-top">
                <span className="pl-ed-calib-name">{row.shortLabel}</span>
                <span className="pl-ed-calib-nums num">
                  {row.actualPct !== null && row.sampleCount !== null
                    ? `Anunciado ${row.announcedPct} % · Real ${row.actualPct} % (${row.sampleCount})`
                    : `Referencia ${row.announcedPct} % · Pendiente de muestra`}
                </span>
              </div>
              <div className="pl-ed-flat-track" aria-hidden="true">
                <span
                  className="pl-ed-flat-fill"
                  style={{ width: `${row.announcedPct}%` }}
                />
              </div>
              {row.actualPct !== null ? (
                <div className="pl-ed-flat-track" aria-hidden="true">
                  <span
                    className="pl-ed-flat-fill pl-ed-flat-fill--actual"
                    style={{ width: `${row.actualPct}%` }}
                  />
                </div>
              ) : (
                <div className="pl-ed-flat-pending" aria-hidden="true" />
              )}
            </div>
          ))}
        </div>

        <div className="pl-ed-calib-legend">
          <span className="pl-ed-calib-key">
            <span aria-hidden="true" className="pl-ed-swatch" />
            <span>Anunciado</span>
          </span>
          {hasObserved ? (
            <span className="pl-ed-calib-key">
              <span aria-hidden="true" className="pl-ed-swatch pl-ed-swatch--ok" />
              <span>Real cumplido</span>
            </span>
          ) : null}
          {hasPending ? (
            <span className="pl-ed-calib-key">
              <span aria-hidden="true" className="pl-ed-swatch pl-ed-swatch--dashed" />
              <span>
                {hasObserved
                  ? "Sin muestra en esta banda"
                  : "Real: se publica con los primeros picks auditados"}
              </span>
            </span>
          ) : null}
        </div>
      </div>
    </EditorialCard>
  );
}

function ParlayDemoCard({
  parlayDemo,
  showLink = true,
}: {
  parlayDemo: LandingParlayDemoData;
  showLink?: boolean;
}): React.JSX.Element {
  return (
    <div className="pl-lp-card pl-lp-panel glass-card glass-ring">
      <div className="pl-lp-card-head">
        <p className="pl-lp-card-title">Tu parlay</p>
        <div className="pl-lp-pill-group">
          {parlayDemo.isExample ? (
            <span className="pl-lp-pill" data-example-badge="">
              Ejemplo
            </span>
          ) : null}
          <span className="pl-lp-pill num">
            {parlayDemo.legs.length} selecciones
          </span>
        </div>
      </div>

      <div className="pl-lp-parlay-legs">
        {parlayDemo.legs.map((leg) => (
          <div
            key={`${leg.matchLabel}-${leg.label}`}
            className="pl-lp-parlay-leg"
          >
            <PublicTeamBadge
              league={leg.league}
              slug={leg.teamSlug}
              name={leg.teamName}
              emblemSrc={
                getResolvedTeamEmblem(leg.league, leg.teamSlug, { editorialOnly: true }).src
              }
              size={32}
              decorative
            />
            <div className="pl-lp-parlay-leg-copy">
              <p className="pl-lp-parlay-leg-title">{leg.label}</p>
              <p className="pl-lp-parlay-leg-sub">{leg.matchLabel}</p>
            </div>
            <span className="pl-lp-parlay-leg-pct num">
              {formatPctEs(leg.p)}
            </span>
          </div>
        ))}

        <div className="pl-lp-parlay-leg pl-lp-parlay-leg--blocked">
          <span aria-hidden="true" className="pl-lp-ban-circle">
            <svg
              width="14"
              height="14"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              aria-hidden="true"
            >
              <circle cx="12" cy="12" r="9" />
              <path d="M5.6 5.6l12.8 12.8" />
            </svg>
          </span>
          <div className="pl-lp-parlay-leg-copy">
            <p className="pl-lp-parlay-leg-title pl-lp-strike">
              {parlayDemo.blockedLeg.label}
            </p>
            <p className="pl-lp-parlay-leg-conflict">
              Choca con «{parlayDemo.blockedLeg.conflictWithLabel}»
            </p>
          </div>
          <span className="pl-lp-parlay-blocked-tag">Bloqueada</span>
        </div>
      </div>

      <div className="pl-lp-parlay-total">
        <div>
          <p className="pl-lp-parlay-sum-label">Probabilidad combinada</p>
          <p className="pl-lp-parlay-sum-pct num">
            {formatPctEs(parlayDemo.combinedProbability)}
          </p>
        </div>
        <div className="pl-lp-parlay-sum-right">
          <p className="pl-lp-parlay-sum-label">Momio justo</p>
          <p className="pl-lp-parlay-sum-fair num">{parlayDemo.fairAmerican}</p>
        </div>
      </div>

      <p className="pl-lp-parlay-note text-pretty">{parlayDemo.note}</p>

      {showLink ? (
        <a className="pl-lp-more" href="/#que-obtienes">
          Así funciona el armador{" "}
          <span className="pl-lp-arr" aria-hidden="true">
            →
          </span>
        </a>
      ) : null}
    </div>
  );
}

function CommunitySampleCard({
  featuredPick = DEFAULT_FEATURED_COMMUNITY_PICK,
  showLink = true,
  id,
}: {
  featuredPick?: LandingFeaturedCommunityPick;
  showLink?: boolean;
  id?: string;
}): React.JSX.Element {
  const sofia = TIPSTER_CREATORS[0]!;
  const isWashingtonSample = featuredPick.matchLabel
    .toLowerCase()
    .includes("washington");
  const commentText = isWashingtonSample
    ? "Washington llega con la línea más amplia de la semana. El modelo le da margen para cubrir."
    : sofia.weeklyPickThesis;

  return (
    <div
      id={id}
      className="pl-lp-card pl-lp-panel glass-card glass-ring"
    >
      <div className="pl-lp-card-head">
        <p className="pl-lp-card-title">Comunidad de socios</p>
        <span className="pl-lp-pill" data-example-badge="">
          Ejemplo
        </span>
      </div>

      <article className="pl-lp-social-post">
        <span aria-hidden="true" className="pl-lp-social-avatar">
          {sofia.avatarInitials}
        </span>
        <div className="pl-lp-post-body">
          <p className="pl-lp-post-author">
            <strong>{sofia.name}</strong>{" "}
            <span>@{sofia.handle} · Tipster verificada</span>
          </p>
          <p className="pl-lp-post-text text-pretty">{commentText}</p>

          <div className="pl-lp-social-pick">
            <PublicTeamBadge
              league={featuredPick.league}
              slug={featuredPick.teamSlug}
              name={featuredPick.teamName}
              emblemSrc={
                getResolvedTeamEmblem(featuredPick.league, featuredPick.teamSlug, {
                  editorialOnly: true,
                }).src
              }
              size={32}
              decorative
            />
            <div className="pl-lp-post-pick-main">
              <p className="pl-lp-post-pick-label">{featuredPick.pickLabel}</p>
              <p className="pl-lp-post-pick-match">{featuredPick.matchLabel}</p>
            </div>
            <div className="pl-lp-post-pick-odds">
              <p className="pl-lp-post-pick-pct num">
                {formatPctEs(featuredPick.p)}
              </p>
              <p className="pl-lp-post-pick-fair num">
                justo {featuredPick.fairAmerican}
              </p>
            </div>
          </div>

          <p className="pl-lp-post-stamp num">
            Publicado antes del partido · no se puede editar
          </p>
        </div>
      </article>

      <div className="pl-lp-community-foot">
        <p className="pl-lp-check-row">
          <svg
            width="16"
            height="16"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
            className="pl-lp-check-icon"
          >
            <path d="M5 12l5 5 9-10" />
          </svg>
          <span>Récord de cada tipster calculado por PitchLab, no por ellos.</span>
        </p>
        <p className="pl-lp-check-row">
          <svg
            width="16"
            height="16"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
            className="pl-lp-check-icon"
          >
            <path d="M5 12l5 5 9-10" />
          </svg>
          <span>Sin spam: solo escriben socios con su pase activo.</span>
        </p>
        {showLink ? (
          <a className="pl-lp-more" href="/signup">
            Crear cuenta y abrir el tablero{" "}
            <span className="pl-lp-arr" aria-hidden="true">
              →
            </span>
          </a>
        ) : null}
      </div>
    </div>
  );
}

export function PricingSection({
  variant = "teaser",
  hasSession = false,
}: {
  variant?: "teaser" | "page";
  hasSession?: boolean;
}): React.JSX.Element {
  const isPage = variant === "page";
  return (
    <section
      id="precio"
      className={isPage ? "pl-lp-section pl-lp-section--top" : "pl-lp-section"}
    >
      {isPage ? (
        <div
          className="pl-lp-wrap pl-lp-pricing-grid"
          style={{ position: "relative", zIndex: 1 }}
        >
          <div className="pl-lp-pricing-copy">
            <p className="pl-lp-eyebrow">Precio</p>
            <h1 className="pl-lp-h1 pl-lp-h1--page text-balance">
              Un solo pase. Todo incluido.
            </h1>
            <p className="pl-lp-lede text-pretty">
              Pase PitchLab Ultra: todos los partidos, todos los mercados, parlays y comunidad. IVA incluido y CFDI bajo solicitud.
            </p>
            <UltraPassCardStageIsland />
          </div>

          <PricingCardIsland hasSession={hasSession} animated layout="single" />
        </div>
      ) : (
        <div className="pl-lp-wrap pl-lp-stack">
          <div className="pl-lp-section-head pl-lp-section-head--center">
            <p className="pl-lp-eyebrow">Precio</p>
            <h2 className="pl-lp-h2 text-balance">Elige tu plan.</h2>
            <p className="pl-lp-lede text-pretty">
              Un solo pase desbloquea las 7 ligas, los 5 motores y el armador de parlays. IVA incluido y CFDI bajo solicitud.
            </p>
          </div>

          <PricingCardIsland hasSession={hasSession} layout="compare" />

          <div className="pl-lp-pricing-subfoot">
            <a className="pl-lp-more" href="/precio">
              Ver detalles completos del pase y pago SPEI{" "}
              <span className="pl-lp-arr" aria-hidden="true">
                →
              </span>
            </a>
          </div>
        </div>
      )}
    </section>
  );
}


export function ComoFuncionaPageSurface({
  heroCards,
  hasSession = false,
}: {
  heroCards: readonly LandingHeroLeagueCard[];
  hasSession?: boolean;
}): React.JSX.Element {
  return (
    <PublicSiteShell hasSession={hasSession}>
      <section className="pl-lp-section pl-lp-section--top">
        <div className="pl-lp-wrap pl-lp-stack">
          <div className="pl-lp-section-head" style={{ maxWidth: 720 }}>
            <p className="pl-lp-eyebrow">Cómo funciona</p>
            <h1 className="pl-lp-h1 pl-lp-h1--page text-balance">
              Tres números para leer cualquier partido.
            </h1>
            <p className="pl-lp-lede text-pretty">
              En cada encuentro ves qué resultado es más probable según los datos, cuál es su momio justo sin margen y cómo se compara con el momio de tu casa.
            </p>
            <div className="pl-lp-hero-ctas" style={{ marginTop: 8 }}>
              <a className="pl-lp-btn pl-lp-btn-primary" href={hasSession ? "/app" : "/signup"}>
                Probar 7 días gratis{" "}
                <span className="pl-lp-arr" aria-hidden="true">
                  →
                </span>
              </a>
              <a className="pl-lp-btn pl-lp-btn-ghost" href="#comparador">
                Probar el comparador
              </a>
            </div>
          </div>
        </div>
      </section>

      <HowItWorksSection variant="page" />

      <section id="comparador" className="pl-lp-section">
        <div className="pl-lp-wrap pl-lp-hero-grid">
          <div className="pl-lp-hero-copy">
            <p className="pl-lp-eyebrow">Comparador interactivo</p>
            <h2 className="pl-lp-h2 text-balance">Pon el momio de tu casa frente al justo.</h2>
            <p className="pl-lp-lede text-pretty">
              Acepta formato americano (−200, +150) o decimal (1.50). Al instante calculamos la probabilidad implícita y cuántos puntos paga de más o de menos.
            </p>
          </div>
          <HeroMatchDemoIsland
            cards={heroCards}
            inputId="tu-momio"
            containerId="comparador-card"
            maxLeagues={Math.max(4, heroCards.length)}
          />
        </div>
      </section>

      {heroCards.length > 0 ? (
        <section id="ejemplos-ligas" className="pl-lp-section">
          <div className="pl-lp-wrap pl-lp-stack">
            <div className="pl-lp-section-head">
              <p className="pl-lp-eyebrow">Ligas con datos reales</p>
              <h2 className="pl-lp-h2 text-balance">Un partido real por cada liga activa.</h2>
              <p className="pl-lp-lede text-pretty">
                La misma estructura aplica en fútbol y NFL: resultado más probable del partido, momio justo y mercados derivados.
              </p>
            </div>

            <div className="pl-lp-grid-2">
              {heroCards.map((card) => (
                <article
                  key={card.league}
                  className="pl-lp-card pl-lp-league-example glass-card glass-ring"
                >
                  <div className="pl-lp-match-meta">
                    <span className="pl-lp-inline-league">
                      <PublicLeagueBadge
                        league={card.league}
                        emblemSrc={
                          card.leagueEmblemSrc ??
                          (hasLeagueAsset(card.league)
                            ? getLeagueEmblemPath(card.league)
                            : null)
                        }
                        size={18}
                      />
                      <span>{card.roundLabel}</span>
                    </span>
                    <span className="num">{card.whenLabel}</span>
                  </div>

                  <div className="pl-lp-teams">
                    <div className="pl-lp-team">
                      <PublicTeamBadge
                        league={card.league}
                        slug={card.home.slug}
                        name={card.home.name}
                        emblemSrc={
                          card.home.emblemSrc ??
                          getResolvedTeamEmblem(card.league, card.home.slug, {
                            editorialOnly: true,
                          }).src
                        }
                        size={36}
                        decorative
                      />
                      <span className="pl-lp-team-name">{card.home.name}</span>
                    </div>
                    <span className="pl-lp-vs">vs</span>
                    <div className="pl-lp-team pl-lp-team--away">
                      <span className="pl-lp-team-name">{card.away.name}</span>
                      <PublicTeamBadge
                        league={card.league}
                        slug={card.away.slug}
                        name={card.away.name}
                        emblemSrc={
                          card.away.emblemSrc ??
                          getResolvedTeamEmblem(card.league, card.away.slug, {
                            editorialOnly: true,
                          }).src
                        }
                        size={36}
                        decorative
                      />
                    </div>
                  </div>

                  <div className="pl-lp-most-box">
                    <div className="pl-lp-most-copy">
                      <p className="pl-lp-most-kicker">Lo más probable</p>
                      <p className="pl-lp-most-label">{card.mostProbable.label}</p>
                      <p className="pl-lp-most-sub num">
                        Momio justo <strong>{card.mostProbable.fairAmerican}</strong> · decimal{" "}
                        {card.mostProbable.fairDecimal}
                      </p>
                    </div>
                    <p className="pl-lp-most-prob num">
                      {formatPctEs(card.mostProbable.p)}
                    </p>
                  </div>

                  <ProbSplit
                    probabilities={card.splitProbabilities}
                    labels={card.splitLabels}
                    showLabels
                  />
                </article>
              ))}
            </div>
          </div>
        </section>
      ) : null}

      <ClosingCtaSection hasSession={hasSession} />
    </PublicSiteShell>
  );
}

const PUBLIC_CALIBRATION_BANDS = [
  { minP: 0, maxP: 0.5 },
  { minP: 0.5, maxP: 0.6 },
  { minP: 0.6, maxP: 0.7 },
  { minP: 0.7, maxP: 0.8 },
  { minP: 0.8, maxP: 1.01 },
] as const;

function computePublicResultsSummary(
  results: readonly LandingFinishedResultItem[],
): {
  total: number;
  hits: number;
  hitRatePct: string | null;
  meanPredictedPct: string | null;
  brierScore: number | null;
  ece: number | null;
  uniqueLeagues: number;
} {
  const valid = results.filter((item) => Number.isFinite(item.p) && item.p > 0 && item.p < 1);
  const total = valid.length;
  const uniqueLeagues = new Set(results.map((item) => item.league)).size;
  if (total === 0) {
    return {
      total: results.length,
      hits: results.filter((item) => item.hit).length,
      hitRatePct: null,
      meanPredictedPct: null,
      brierScore: null,
      ece: null,
      uniqueLeagues,
    };
  }

  let hits = 0;
  let sumP = 0;
  let sumBrier = 0;
  for (const item of valid) {
    const y = item.hit ? 1 : 0;
    hits += y;
    sumP += item.p;
    sumBrier += (item.p - y) ** 2;
  }

  let weightedEce = 0;
  for (const band of PUBLIC_CALIBRATION_BANDS) {
    const inBand = valid.filter((item) => item.p >= band.minP && item.p < band.maxP);
    if (inBand.length === 0) continue;
    const bandHits = inBand.filter((item) => item.hit).length;
    const bandMean = inBand.reduce((acc, item) => acc + item.p, 0) / inBand.length;
    weightedEce += (inBand.length / total) * Math.abs(bandHits / inBand.length - bandMean);
  }

  return {
    total,
    hits,
    hitRatePct: ((hits / total) * 100).toFixed(1),
    meanPredictedPct: ((sumP / total) * 100).toFixed(1),
    brierScore: Math.round((sumBrier / total) * 1000) / 1000,
    ece: Math.round(weightedEce * 1000) / 1000,
    uniqueLeagues,
  };
}

export function MotoresPageSurface({
  hasSession = false,
}: {
  hasSession?: boolean;
} = {}): React.JSX.Element {
  return (
    <PublicSiteShell activePath="/motores" hasSession={hasSession}>
      <section className="pl-lp-section pl-lp-section--top">
        <div className="pl-lp-wrap pl-ed-page-head">
          <div className="pl-ed-head-copy">
            <p className="pl-ed-eyebrow">Motores Spacetime</p>
            <h1 className="pl-ed-title">
              Cinco motores. Cada uno probado con partidos que no vio.
            </h1>
            <p className="pl-ed-lede">
              Cada motor cumple una tarea distinta: medir fuerza deportiva pura, cruzarla con el
              mercado sin margen, filtrar ventaja real y explicarla en lenguaje claro.
            </p>
            <div className="pl-ed-actions">
              <a
                className="pl-ed-link-btn pl-ed-link-btn--primary"
                href={hasSession ? "/app" : "/signup"}
              >
                Probar 7 días gratis →
              </a>
              <a className="pl-ed-link-btn" href="/resultados">
                Ver resultados publicados
              </a>
              <a className="pl-ed-link-btn" href="/verificacion">
                Verificar recibo SHA-256
              </a>
            </div>
          </div>
        </div>
      </section>

      <EnginesSection variant="page" />

      <section id="calibracion" className="pl-lp-section">
        <div className="pl-lp-wrap pl-ed-split pl-ed-split--even">
          <div className="pl-ed-stack">
            <p className="pl-ed-eyebrow">Calibración</p>
            <h2 className="pl-ed-h2">La probabilidad anunciada se mide contra la realidad.</h2>
            <p className="pl-ed-lede">
              {SPACETIME_METRICS_HEADLINE.retrainSchedule}. En{" "}
              <span className="num">{SPACETIME_METRICS_HEADLINE.activeLeaguesCount}</span> ligas
              activas publicamos de{" "}
              <span className="num">{SPACETIME_METRICS_HEADLINE.picksPerMatchRange}</span> picks
              estructurados por partido.
            </p>
            <div className="pl-ed-actions">
              <a className="pl-ed-link-btn" href="/resultados">
                Explorar tabla pública FT
              </a>
              <a className="pl-ed-link-btn" href="/verificacion">
                Abrir verificador SHA-256
              </a>
            </div>
          </div>
          <CalibrationCard />
        </div>
      </section>

      <ClosingCtaSection hasSession={hasSession} />
    </PublicSiteShell>
  );
}

export const RESULTS_BOARD_PROJECTION_LIMIT = 85;
const RESULTS_FIRST_FOLD_COUNT = 20;

export function selectProjectedResultadosBoard<T extends { id: string; league: string }>(
  allResults: readonly T[],
  limit = RESULTS_BOARD_PROJECTION_LIMIT,
): T[] {
  if (allResults.length <= limit) return [...allResults];
  const indexById = new Map<string, number>();
  const pickedIds = new Set<string>();
  const pickedByLeague = new Map<string, number>();
  const selected: T[] = [];

  for (let i = 0; i < allResults.length; i += 1) {
    indexById.set(allResults[i]!.id, i);
  }

  for (const item of allResults.slice(0, RESULTS_FIRST_FOLD_COUNT)) {
    if (selected.length >= limit || pickedIds.has(item.id)) continue;
    pickedIds.add(item.id);
    pickedByLeague.set(item.league, (pickedByLeague.get(item.league) ?? 0) + 1);
    selected.push(item);
  }

  for (const item of allResults) {
    if (selected.length >= limit) break;
    if (pickedIds.has(item.id)) continue;
    if ((pickedByLeague.get(item.league) ?? 0) === 0) {
      pickedIds.add(item.id);
      pickedByLeague.set(item.league, 1);
      selected.push(item);
    }
  }

  for (const item of allResults) {
    if (selected.length >= limit) break;
    if (pickedIds.has(item.id)) continue;
    pickedIds.add(item.id);
    selected.push(item);
  }

  selected.sort((a, b) => (indexById.get(a.id) ?? 0) - (indexById.get(b.id) ?? 0));
  return selected;
}

export function ResultadosPageSurface({
  results,
  boardResults,
  hasSession = false,
}: {
  results: readonly LandingFinishedResultItem[];
  boardResults?: readonly LandingFinishedResultItem[];
  hasSession?: boolean;
}): React.JSX.Element {
  const stats = computePublicResultsSummary(results);
  const calibrationSummary = results.length > 0 ? computeModelCalibration(results) : null;
  const effectiveBoardResults = boardResults ?? results;
  const coveredLeagueCount = new Set(effectiveBoardResults.map((item) => item.league)).size;
  const kpiItems: EditorialKpiItem[] = [
    {
      id: "settled",
      label: "Partidos FT auditados",
      value: String(stats.total),
      delta: `${stats.uniqueLeagues} ${stats.uniqueLeagues === 1 ? "liga" : "ligas"}`,
    },
    {
      id: "hit-rate",
      label: "Tasa cumplida",
      value: stats.hitRatePct !== null ? `${stats.hitRatePct} %` : "—",
      delta: stats.meanPredictedPct !== null ? `Est. ${stats.meanPredictedPct} %` : undefined,
      tone: "positive",
    },
    {
      id: "ece-brier",
      label: "ECE · Brier",
      value:
        stats.ece !== null
          ? `${(stats.ece * 100).toFixed(1)} pp`
          : SPACETIME_METRICS_HEADLINE.calibrationError,
      delta: stats.brierScore !== null ? `Brier ${stats.brierScore.toFixed(3)}` : "Prueba 2024–25",
    },
    {
      id: "clv",
      label: "CLV fuera de muestra",
      value: SPACETIME_METRICS_HEADLINE.closingLineBeatPct,
      delta: `${SPACETIME_METRICS_HEADLINE.holdoutTestMatches} partidos`,
      tone: "brand",
    },
  ];

  return (
    <PublicSiteShell activePath="/resultados" hasSession={hasSession}>
      <section className="pl-lp-section pl-lp-section--top">
        <div className="pl-lp-wrap pl-ed-stack">
          <div className="pl-ed-page-head">
            <div className="pl-ed-head-row">
              <div className="pl-ed-head-copy">
                <p className="pl-ed-eyebrow">Historial íntegro</p>
                <h1 className="pl-ed-title">Lo que falló también se queda.</h1>
                <p className="pl-ed-lede">
                  Cada pick queda registrado antes del inicio del partido y se califica con el
                  marcador oficial al terminar. Nada se borra ni se edita después.
                </p>
              </div>
              <div className="pl-ed-actions">
                <a className="pl-ed-link-btn pl-ed-link-btn--primary" href="/verificacion">
                  Verificar recibo SHA-256 →
                </a>
                <a className="pl-ed-link-btn" href="/motores">
                  Cómo calculamos
                </a>
              </div>
            </div>

            <EditorialKpiStrip items={kpiItems} className="pl-ed-kpi-4" />
          </div>

          {effectiveBoardResults.length < results.length ? (
            <p className="pl-v4-sub m-0">
              Ventana interactiva: muestra reciente de{" "}
              <strong className="num">{effectiveBoardResults.length}</strong> partidos (
              <strong className="num">{coveredLeagueCount}</strong> ligas cubiertas) de{" "}
              <strong className="num">{results.length}</strong> registros auditados. Los indicadores
              y la curva superior cubren el historial completo.
            </p>
          ) : null}
          <ResultadosEditorialBoard results={effectiveBoardResults} />

          <div className="pl-ed-callout">
            <div className="pl-ed-callout-copy">
              <h2 className="pl-ed-h3">Auditoría criptográfica local (SHA-256)</h2>
              <p className="pl-ed-subcopy">
                Comprueba directamente en tu navegador que un recibo registrado antes del partido
                coincide con su huella SHA-256, sin enviar datos privados a ningún servidor.
              </p>
            </div>
            <a className="pl-ed-link-btn" href="/verificacion">
              Abrir verificador local →
            </a>
          </div>

          {calibrationSummary ? (
            <CalibrationCurveChart
              summaryOverride={calibrationSummary}
              title="Curva de calibración observada"
              subtitle="Comparación directa entre la probabilidad publicada antes del partido y el porcentaje real cumplido."
            />
          ) : null}

          <CalibrationHonestyLab settledCount={results.length} />
          <CalibrationCard results={results} />
        </div>
      </section>

      <ClosingCtaSection hasSession={hasSession} />
    </PublicSiteShell>
  );
}

const PARLAY_CONFLICT_EXAMPLES: ReadonlyArray<{
  firstSelection: string;
  secondSelection: string;
  rule: string;
}> = [
  {
    firstSelection: "Local gana / Local o empate",
    secondSelection: "Visitante gana",
    rule: "Bloqueado: resultados de lado opuesto en el mismo partido",
  },
  {
    firstSelection: "Más de 2.5 goles",
    secondSelection: "Menos de 2.5 goles",
    rule: "Bloqueado: totales opuestos sobre el mismo marcador",
  },
  {
    firstSelection: "Ambos anotan: Sí",
    secondSelection: "Ambos anotan: No",
    rule: "Bloqueado: condiciones mutuamente excluyentes",
  },
  {
    firstSelection: "2 selecciones del mismo partido",
    secondSelection: "3.ª selección del mismo partido",
    rule: "Bloqueado: máximo 2 selecciones compatibles por partido (SGP)",
  },
];

export function ParlaysPageSurface({
  parlayDemo,
  hasSession = false,
}: {
  parlayDemo: LandingParlayDemoData;
  hasSession?: boolean;
}): React.JSX.Element {
  return (
    <PublicSiteShell hasSession={hasSession}>
      <section className="pl-lp-section pl-lp-section--top">
        <div className="pl-lp-wrap pl-lp-stack">
          <div className="pl-lp-section-head" style={{ maxWidth: 720 }}>
            <p className="pl-lp-eyebrow">Armador de parlays</p>
            <h1 className="pl-lp-h1 pl-lp-h1--page text-balance">
              Arma parlays que tengan sentido.
            </h1>
            <p className="pl-lp-lede text-pretty">
              Combina de 2 a 6 selecciones entre distintas ligas o hasta 2 selecciones compatibles del mismo partido, con probabilidad conjunta ajustada por correlación.
            </p>
            <div className="pl-lp-hero-ctas" style={{ marginTop: 8 }}>
              <a className="pl-lp-btn pl-lp-btn-primary" href="/app/parlays">
                Abrir el armador{" "}
                <span className="pl-lp-arr" aria-hidden="true">
                  →
                </span>
              </a>
            </div>
          </div>
        </div>
      </section>

      <section className="pl-lp-section">
        <div className="pl-lp-wrap pl-lp-pricing-grid">
          <div className="pl-lp-pricing-copy">
            <p className="pl-lp-eyebrow">Correlación y reglas</p>
            <h2 className="pl-lp-h2 text-balance">De 2 a 6 selecciones, sin contradicciones.</h2>
            <p className="pl-lp-lede text-pretty">
              Cuando juntas dos mercados del mismo encuentro, sus probabilidades no son independientes. Geodesic ajusta la probabilidad combinada y bloquea choques lógicos antes de armar tu boleto.
            </p>
          </div>
          <ParlayDemoCard parlayDemo={parlayDemo} showLink={false} />
        </div>
      </section>

      <section id="choques-logicos" className="pl-lp-section">
        <div className="pl-lp-wrap pl-lp-stack">
          <div className="pl-lp-section-head">
            <p className="pl-lp-eyebrow">Protección lógica</p>
            <h2 className="pl-lp-h2 text-balance">Choques que el armador bloquea en automático.</h2>
          </div>

          <div className="pl-lp-card pl-lp-table-card glass-card glass-ring">
            <div
              className="pl-lp-table-scroll"
              tabIndex={0}
              role="region"
              aria-labelledby="pl-lp-conflicts-caption"
            >
              <table className="pl-lp-vs-table">
                <caption id="pl-lp-conflicts-caption">
                  Reglas de compatibilidad en el mismo partido
                </caption>
                <thead>
                  <tr>
                    <th scope="col">Selección en tu parlay</th>
                    <th scope="col">Selección que intentas sumar</th>
                    <th scope="col">Respuesta del motor</th>
                  </tr>
                </thead>
                <tbody>
                  {PARLAY_CONFLICT_EXAMPLES.map((row) => (
                    <tr key={row.firstSelection}>
                      <th scope="row">{row.firstSelection}</th>
                      <td>{row.secondSelection}</td>
                      <td>{row.rule}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </section>

      <ClosingCtaSection hasSession={hasSession} />
    </PublicSiteShell>
  );
}

export function ComunidadPageSurface({
  featuredPick,
  hasSession = false,
}: {
  featuredPick?: LandingFeaturedCommunityPick;
  hasSession?: boolean;
}): React.JSX.Element {
  const commissionPct = TIPSTER_CREATORS[0]?.commissionPct ?? 25;
  const promoFreeDays = TIPSTER_CREATORS[0]?.freeDays ?? 5;

  return (
    <PublicSiteShell hasSession={hasSession}>
      <section className="pl-lp-section pl-lp-section--top">
        <div className="pl-lp-wrap pl-lp-stack">
          <div className="pl-lp-section-head" style={{ maxWidth: 740 }}>
            <p className="pl-lp-eyebrow">Comunidad de socios</p>
            <h1 className="pl-lp-h1 pl-lp-h1--page text-balance">
              Récord calculado por PitchLab, nunca por quien publica.
            </h1>
            <p className="pl-lp-lede text-pretty">
              Solo escriben socios con su pase activo. Cada publicación queda registrada antes del partido y no acepta enlaces externos ni grupos de spam.
            </p>
            <div className="pl-lp-hero-ctas" style={{ marginTop: 8 }}>
              <a className="pl-lp-btn pl-lp-btn-primary" href={hasSession ? "/app" : "/signup"}>
                Probar 7 días gratis{" "}
                <span className="pl-lp-arr" aria-hidden="true">
                  →
                </span>
              </a>
              <a className="pl-lp-btn pl-lp-btn-ghost" href="#tipsters">
                ¿Eres tipster?
              </a>
            </div>
          </div>
        </div>
      </section>

      <section className="pl-lp-section">
        <div className="pl-lp-wrap pl-lp-stack">
          <div className="pl-lp-section-head">
            <p className="pl-lp-eyebrow">Vista previa de publicaciones</p>
            <h2 className="pl-lp-h2 text-balance">Conversación limpia, centrada en el partido.</h2>
            <p className="pl-lp-lede text-pretty">
              Las publicaciones y perfiles de abajo son ejemplos demostrativos de cómo se ve el muro de socios en PitchLab.
            </p>
          </div>

          <div className="pl-lp-panels">
            <CommunitySampleCard featuredPick={featuredPick} showLink={false} />

            <div className="pl-lp-card pl-lp-panel glass-card glass-ring">
              <div className="pl-lp-card-head">
                <p className="pl-lp-card-title">Muro de comunidad</p>
                <span className="pl-lp-pill" data-example-badge="">
                  Ejemplo
                </span>
              </div>
              <div className="pl-lp-feed-list">
                {INITIAL_SOCIAL_POSTS.slice(0, 3).map((post) => (
                  <article key={post.id} className="pl-lp-feed-item">
                    <div className="pl-lp-feed-item-head">
                      <p className="pl-lp-post-author">
                        <strong>{post.authorName}</strong>{" "}
                        <span>
                          @{post.authorHandle} · {post.roleBadge}
                        </span>
                      </p>
                      <span className="pl-lp-pill" data-example-badge="">
                        Ejemplo
                      </span>
                    </div>
                    <p className="pl-lp-post-text text-pretty">{post.body}</p>
                    <p className="pl-lp-post-stamp num">
                      {post.leagueLabel} · {post.pickBadge} · {post.verifiedRecord}
                    </p>
                  </article>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>

      <section id="tipsters" className="pl-lp-section">
        <div className="pl-lp-wrap pl-lp-stack">
          <div className="pl-lp-section-head">
            <p className="pl-lp-eyebrow">Programa Tipster Oficial</p>
            <h2 className="pl-lp-h2 text-balance">
              ¿Tienes comunidad deportiva? Audita tu récord con nosotros.
            </h2>
            <p className="pl-lp-lede text-pretty">
              Los Tipsters Oficiales comparten 1 pick abierto por semana, regalan{" "}
              <span className="num">{promoFreeDays}</span> días de prueba con su código y reciben{" "}
              <span className="num">{commissionPct} %</span> de comisión recurrente por cada referido con pase activo.
            </p>
          </div>

          <div className="pl-lp-grid-3">
            {TIPSTER_CREATORS.map((creator) => (
              <article
                key={creator.handle}
                className="pl-lp-card pl-lp-tipster-card glass-card glass-ring"
              >
                <div className="pl-lp-card-head">
                  <div className="pl-lp-tipster-id">
                    <span aria-hidden="true" className="pl-lp-social-avatar">
                      {creator.avatarInitials}
                    </span>
                    <div className="pl-lp-engine-titles">
                      <p className="pl-lp-engine-name">{creator.name}</p>
                      <p className="pl-lp-post-stamp">@{creator.handle}</p>
                    </div>
                  </div>
                  <span className="pl-lp-pill" data-example-badge="">
                    Ejemplo
                  </span>
                </div>
                <p className="pl-lp-post-text text-pretty">{creator.specialty}</p>
                <p className="pl-lp-post-stamp num">
                  Unidades verificadas: <strong>{creator.verifiedUnits}</strong> · Ventaja{" "}
                  {creator.clvAvg} · {creator.settledCount} picks calificados
                </p>
              </article>
            ))}
          </div>

          <div>
            <a className="pl-lp-btn pl-lp-btn-primary" href="/signup">
              Crear cuenta y solicitar perfil Tipster{" "}
              <span className="pl-lp-arr" aria-hidden="true">
                →
              </span>
            </a>
          </div>
        </div>
      </section>

      <ClosingCtaSection hasSession={hasSession} />
    </PublicSiteShell>
  );
}

export interface PrecioTransferRequestSummary {
  id: string;
  planInterval: "monthly" | "annual";
  amountCentavosMxn: number;
  reportedAmountCentavosMxn: number | null;
  amountMismatch: boolean;
  referralDiscountApplied: boolean;
  referenceCode: string;
  originBank: string | null;
  receiptReference: string | null;
  payerName: string | null;
  transferDate: string | null;
  userNote: string | null;
  status: "pending_review" | "approved" | "rejected" | "canceled";
  rejectionReason: string | null;
  reviewedAtIso: string | null;
  couponExpiresAtIso: string | null;
  couponRedeemedAtIso: string | null;
  awaitingCouponRedemption: boolean;
  createdAtIso: string;
  updatedAtIso: string;
}

export interface PrecioTransferContext {
  paymentMode: "transfer" | "stripe";
  accountsEnabled: boolean;
  viewerState: "guest" | "incomplete_signup" | "member" | "beta_preview";
  memberHandle: string | null;
  speiReferenceCode: string | null;
  bank: {
    configured: boolean;
    bank: string | null;
    beneficiary: string | null;
    clabe: string | null;
    clabeMasked: string | null;
    instructions: string | null;
    supportEmail: string;
  } | null;
  quotes: {
    monthlyCentavos: number;
    annualCentavos: number;
    referralDiscountApplied: boolean;
  };
  activePending: PrecioTransferRequestSummary | null;
  latestApproved: PrecioTransferRequestSummary | null;
  latestRejected: PrecioTransferRequestSummary | null;
  activePass: boolean;
}

export function PrecioPageSurface({
  hasSession = false,
  transferContext,
}: {
  hasSession?: boolean;
  transferContext?: PrecioTransferContext;
} = {}): React.JSX.Element {
  const effectiveContext: PrecioTransferContext = transferContext ?? {
    paymentMode: "transfer",
    accountsEnabled: true,
    viewerState: "guest",
    memberHandle: null,
    speiReferenceCode: null,
    bank: null,
    quotes: {
      monthlyCentavos: MEMBERSHIP_SPEC.monthlyMxn * 100,
      annualCentavos: MEMBERSHIP_SPEC.annualMxn * 100,
      referralDiscountApplied: false,
    },
    activePending: null,
    latestApproved: null,
    latestRejected: null,
    activePass: false,
  };

  return (
    <PublicSiteShell activePath="/precio" hasSession={hasSession} className="pl-lp--precio">
      <PricingSection variant="page" hasSession={hasSession} />

      <SpeiTransferPricingIsland context={effectiveContext} />

      <section id="referidos" className="pl-lp-section">
        <div className="pl-lp-wrap pl-lp-stack">
          <div className="pl-lp-section-head">
            <p className="pl-lp-eyebrow">Programa de referidos</p>
            <h2 className="pl-lp-h2 text-balance">Invita a tus amigos y los dos suman días.</h2>
            <p className="pl-lp-lede text-pretty">
              Cuando un amigo entra con tu código y paga su primer mes, los dos suman{" "}
              {MEMBERSHIP_SPEC.referralBothRewardDays} días en su pase.
            </p>
          </div>

          <ol className="pl-lp-steps">
            <li>
              <span className="pl-lp-step-idx num">01</span>
              <p className="pl-lp-step-fig num">7 días</p>
              <div className="pl-lp-step-body">
                <h3 className="pl-lp-step-title text-balance">Tu invitado prueba y ahorra</h3>
                <p className="pl-lp-step-desc text-pretty">
                  Recibe {MEMBERSHIP_SPEC.referralFriendBenefit}.
                </p>
              </div>
            </li>
            <li>
              <span className="pl-lp-step-idx num">02</span>
              <p className="pl-lp-step-fig pl-lp-step-fig--ok num">
                +{MEMBERSHIP_SPEC.referralBothRewardDays} días
              </p>
              <div className="pl-lp-step-body">
                <h3 className="pl-lp-step-title text-balance">Los dos suman tiempo</h3>
                <p className="pl-lp-step-desc text-pretty">
                  Al activar su primer mes pagado, los dos suman{" "}
                  {MEMBERSHIP_SPEC.referralBothRewardDays} días sin costo adicional.
                </p>
              </div>
            </li>
            <li>
              <span className="pl-lp-step-idx num">03</span>
              <p className="pl-lp-step-fig num">
                +{MEMBERSHIP_SPEC.referralAmbassadorBonusDays} días
              </p>
              <div className="pl-lp-step-body">
                <h3 className="pl-lp-step-title text-balance">Nivel Embajador</h3>
                <p className="pl-lp-step-desc text-pretty">
                  Al llegar a {MEMBERSHIP_SPEC.referralAmbassadorThreshold} amigos activos, sumas{" "}
                  {MEMBERSHIP_SPEC.referralAmbassadorBonusDays} días adicionales en tu cuenta.
                </p>
              </div>
            </li>
          </ol>
        </div>
      </section>

      <FaqSection />
      <ClosingCtaSection hasSession={hasSession} />
    </PublicSiteShell>
  );
}

