import React from "react";
import {
  EditorialCard,
  EditorialKpiStrip,
  type EditorialKpiItem,
} from "../../components/ui/primitives";
import {
  CORTEX_SAMPLE_QUOTE,
  SPACETIME_ENGINES,
  SPACETIME_METRICS_HEADLINE,
  SPACETIME_VS_TIPSTER_ROWS,
} from "../spacetime-catalog";
import { CalibrationCard } from "./CalibrationCard";
import { ClosingCtaSection, PublicSiteShell } from "./PublicSiteShell";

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
      delta: `${SPACETIME_METRICS_HEADLINE.holdoutTestMatches} de prueba`,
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
      delta: "Solo datos previos al inicio",
      tone: "positive",
    },
    {
      id: "calib",
      label: "Contra el momio de cierre",
      value: SPACETIME_METRICS_HEADLINE.closingLineBeatPct,
      delta: `Desvío de calibración ${SPACETIME_METRICS_HEADLINE.calibrationError}`,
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
                ? "Qué hace cada motor y cómo se probó."
                : "Cinco motores. Cada uno probado con partidos que no vio."}
            </h2>
            <p className="pl-ed-subcopy">
              Un tipster opina. Aquí cada pick sale de cinco motores propios probados contra el
              mercado antes de publicarse, y su evidencia está a la vista.
            </p>
          </div>
          <span className="pl-ed-badge pl-ed-badge--ok">
            <span className="pl-ed-badge-dot" aria-hidden="true" />
            <span>Probados con la temporada 2024–25</span>
          </span>
        </div>

        <EditorialKpiStrip items={kpiItems} className="pl-ed-kpi-4" />

        <div className="pl-ed-table-stack">
          <EditorialCard
            title="Los cinco motores"
            meta={`${SPACETIME_ENGINES.length} activos`}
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
                  Los cinco motores de PitchLab y cómo se probaron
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
                              {engine.shortName}
                            </span>
                            <span className="pl-ed-engine-sub">{engine.roleLabel}</span>
                            {variant === "page" ? (
                              <span className="pl-ed-engine-sub num">
                                {engine.domain}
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

          <EditorialCard title="Cortex IA lo explica en claro" meta="Solo datos de los motores">
            <div className="pl-ed-stack">
              <blockquote className="pl-ed-quote">{CORTEX_SAMPLE_QUOTE}</blockquote>
              <p className="pl-ed-subcopy">
                Solo resume los números que entregan Tachyon, Singularity, Minkowski y Geodesic. Si
                falta un dato clave o una alineación, lo dice.
              </p>
              <div className="pl-ed-actions">
                {variant === "teaser" ? (
                  <a className="pl-ed-link-btn" href="/motores">
                    Conoce los motores →
                  </a>
                ) : (
                  <>
                    <a className="pl-ed-link-btn" href="/resultados">
                      Ver resultados
                    </a>
                    <a className="pl-ed-link-btn" href="/verificacion">
                      Verificar un recibo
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
            <p className="pl-ed-eyebrow">Motores</p>
            <h1 className="pl-ed-title">
              Cinco motores. Cada uno probado con partidos que no vio.
            </h1>
            <p className="pl-ed-lede">
              Cada motor tiene una tarea: medir la fuerza de cada equipo, cruzarla con el mercado
              sin margen, marcar dónde hay ventaja y explicarlo en lenguaje claro.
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
                Verificar un recibo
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
              En{" "}
              <span className="num">{SPACETIME_METRICS_HEADLINE.activeLeaguesCount}</span> ligas
              publicamos de{" "}
              <span className="num">{SPACETIME_METRICS_HEADLINE.picksPerMatchRange}</span> picks
              por partido y los calificamos al terminar.
            </p>
            <div className="pl-ed-actions">
              <a className="pl-ed-link-btn" href="/resultados">
                Ver resultados
              </a>
              <a className="pl-ed-link-btn" href="/verificacion">
                Verificar un recibo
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
