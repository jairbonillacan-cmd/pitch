import React from "react";
import { EditorialCard } from "../../components/ui/primitives";
import { PRECISION_BUCKETS } from "../spacetime-catalog";
import type { LandingFinishedResultItem } from "./landing-builders";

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
      meta={hasObserved ? `${validResults.length} picks terminados` : "Por rango de probabilidad"}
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
                  : "Real: se publica con los primeros picks calificados"}
              </span>
            </span>
          ) : null}
        </div>
      </div>
    </EditorialCard>
  );
}
