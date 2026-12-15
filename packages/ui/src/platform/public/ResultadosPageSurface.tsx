import React from "react";
import {
  EditorialKpiStrip,
  type EditorialKpiItem,
} from "../../components/ui/primitives";
import { computeModelCalibration } from "../calibration-math";
import { SPACETIME_METRICS_HEADLINE } from "../spacetime-catalog";
import { CalibrationCard } from "./CalibrationCard";
import {
  LazyCalibrationCurveChart as CalibrationCurveChart,
  LazyCalibrationHonestyLab as CalibrationHonestyLab,
} from "./LazyCalibrationIslands";
import { ClosingCtaSection, PublicSiteShell } from "./PublicSiteShell";
import { ResultadosEditorialBoard } from "./ResultadosEditorialBoard";
import type { LandingFinishedResultItem } from "./landing-builders";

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
      label: "Partidos calificados",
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
      label: "Desvío de calibración",
      value:
        stats.ece !== null
          ? `${(stats.ece * 100).toFixed(1)} pts`
          : SPACETIME_METRICS_HEADLINE.calibrationError,
      delta: stats.ece !== null ? "Anunciado contra real" : "Prueba 2024–25",
    },
    {
      id: "clv",
      label: "Contra el momio de cierre",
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
                  Verificar un recibo →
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
              Se muestran los{" "}
              <strong className="num">{effectiveBoardResults.length}</strong> partidos más recientes (
              <strong className="num">{coveredLeagueCount}</strong> ligas) de{" "}
              <strong className="num">{results.length}</strong>. Las cifras de arriba y la curva
              cubren el historial completo.
            </p>
          ) : null}
          <ResultadosEditorialBoard results={effectiveBoardResults} />

          <div className="pl-ed-callout">
            <div className="pl-ed-callout-copy">
              <h2 className="pl-ed-h3">Comprueba un recibo</h2>
              <p className="pl-ed-subcopy">
                Revisa en tu navegador que un recibo registrado antes del partido no se modificó.
                No se envía nada a nuestros servidores.
              </p>
            </div>
            <a className="pl-ed-link-btn" href="/verificacion">
              Abrir verificador →
            </a>
          </div>

          {calibrationSummary ? (
            <CalibrationCurveChart
              summaryOverride={calibrationSummary}
              title="Curva de calibración observada"
              subtitle="Probabilidad publicada antes del partido contra el porcentaje que se cumplió."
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
