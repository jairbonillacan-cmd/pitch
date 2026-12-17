"use client";

import React from "react";
import { SofascoreCard } from "../../components/ui/primitives";
import { formatOddsValue } from "../access-guard";
import type { PublicRecordView } from "../record-stats";
import type { OddsFormat } from "../types";

export function formatSignedUnits(u: number): string {
  if (Object.is(u, -0) || u === 0) return "0.00u";
  return u > 0 ? `+${u.toFixed(2)}u` : `−${Math.abs(u).toFixed(2)}u`;
}

export function formatSignedPctValue(v: number, digits = 1): string {
  if (Math.abs(v) < 0.0005) return `0.${"0".repeat(digits)} %`;
  return v > 0 ? `+${v.toFixed(digits)} %` : `−${Math.abs(v).toFixed(digits)} %`;
}

export function formatShortIsoDay(day: string | null | undefined): string {
  if (!day) return "";
  const d = new Date(`${day.slice(0, 10)}T12:00:00Z`);
  if (Number.isNaN(d.getTime())) return day;
  return new Intl.DateTimeFormat("es-MX", { day: "numeric", month: "short", timeZone: "UTC" })
    .format(d)
    .replace(".", "");
}

interface PublicRecordStatItem {
  readonly key: string;
  readonly label: string;
  readonly value: string;
  readonly sub: string;
  readonly tone?: "pos" | "neg";
}

function buildPublicRecordStatItems(
  view: PublicRecordView,
  oddsFormat: OddsFormat,
): PublicRecordStatItem[] {
  const statItems: PublicRecordStatItem[] = [];

  if (view.netUnits !== null) {
    statItems.push({
      key: "netUnits",
      label: "Saldo",
      value: formatSignedUnits(view.netUnits),
      sub: "En unidades",
      tone: view.netUnits > 0 ? "pos" : view.netUnits < 0 ? "neg" : undefined,
    });
  }
  if (view.wonLost !== null) {
    statItems.push({
      key: "wonLost",
      label: "Ganados y perdidos",
      value: `${view.wonLost.won}G – ${view.wonLost.lost}P`,
      sub: `${view.wonLost.settled} cerrados`,
    });
  }
  if (view.hitRatePct !== null) {
    statItems.push({
      key: "hitRate",
      label: "Acierto",
      value: `${view.hitRatePct.toFixed(1)} %`,
      sub: "Sobre cerrados",
    });
  }
  if (view.yieldPct !== null) {
    statItems.push({
      key: "yield",
      label: "Rendimiento",
      value: formatSignedPctValue(view.yieldPct),
      sub: "Sobre unidades jugadas",
      tone: view.yieldPct > 0 ? "pos" : view.yieldPct < 0 ? "neg" : undefined,
    });
  }
  if (view.roiPct !== null) {
    statItems.push({
      key: "roi",
      label: "Retorno sobre banca",
      value: formatSignedPctValue(view.roiPct),
      sub: "En unidades (sin pesos)",
      tone: view.roiPct > 0 ? "pos" : view.roiPct < 0 ? "neg" : undefined,
    });
  }
  if (view.avgClvPct !== null) {
    statItems.push({
      key: "clv",
      label: "Ventaja promedio",
      value: formatSignedPctValue(view.avgClvPct),
      sub: "CLV contra momio justo",
      tone: view.avgClvPct > 0 ? "pos" : view.avgClvPct < 0 ? "neg" : undefined,
    });
  }
  if (view.avgOddsDecimal !== null) {
    statItems.push({
      key: "avgOdds",
      label: "Momio promedio",
      value: formatOddsValue(view.avgOddsDecimal, oddsFormat),
      sub: "Picks cerrados",
    });
  }
  if (view.streaks !== null) {
    const cur = view.streaks.current;
    const curLabel =
      cur.kind === "won"
        ? `${cur.length}G seguidos`
        : cur.kind === "lost"
          ? `${cur.length}P seguidos`
          : "—";
    statItems.push({
      key: "streaks",
      label: "Racha",
      value: curLabel,
      sub: `Mejor racha: ${view.streaks.bestWin}G`,
      tone: cur.kind === "won" ? "pos" : cur.kind === "lost" ? "neg" : undefined,
    });
  }

  return statItems;
}

export interface PublicRecordSummaryCardProps {
  readonly handle: string;
  readonly hidden: boolean;
  readonly settled: number;
  readonly view: PublicRecordView | null;
  readonly oddsFormat: OddsFormat;
  readonly isPreview?: boolean;
  readonly hasExtraBlocks?: boolean;
  readonly children?: React.ReactNode;
}

export function PublicRecordSummaryCard({
  handle,
  hidden,
  settled,
  view,
  oddsFormat,
  isPreview = false,
  hasExtraBlocks = false,
  children,
}: PublicRecordSummaryCardProps): React.JSX.Element {
  if (hidden || !view) {
    return (
      <div data-public-record-state="hidden">
        <SofascoreCard
          as="div"
          title={isPreview ? "Así ven los demás tu récord" : "Récord privado"}
          meta={<span className="pl-pill">Privado</span>}
        >
          <p className="pl-rec-hint [text-wrap:pretty]">
            {isPreview
              ? `Con el interruptor principal apagado, nadie ve el récord ni los picks de @${handle} en su perfil.`
              : `@${handle} eligió mantener su récord en privado.`}
          </p>
        </SofascoreCard>
      </div>
    );
  }

  const statItems = buildPublicRecordStatItems(view, oddsFormat);
  const hasAnyBlock = statItems.length > 0 || hasExtraBlocks;

  return (
    <div data-public-record-state="visible">
      <SofascoreCard
        as="div"
        title={isPreview ? "Así ven los demás tu récord" : `Récord público de @${handle}`}
        meta={<span className="pl-pill pl-pill--success">Público</span>}
      >
        <div className="space-y-3.5">
          <p className="pl-rec-card-meta">
            @{handle} · {settled} {settled === 1 ? "pick cerrado" : "picks cerrados"} · cero montos
            en pesos
          </p>

          {!hasAnyBlock ? (
            <p className="pl-rec-hint [text-wrap:pretty]">
              {settled === 0
                ? "Todavía no hay picks cerrados para mostrar."
                : isPreview
                  ? "Apagaste todos los datos individuales: tu perfil se ve activo, pero sin cifras del récord."
                  : `@${handle} mantiene estas cifras en privado.`}
            </p>
          ) : null}

          {statItems.length > 0 ? (
            <dl className="pl-rec-pub-grid num">
              {statItems.map((item) => (
                <div key={item.key} className="pl-rec-pub-stat">
                  <dt className="pl-rec-pub-dt">{item.label}</dt>
                  <dd
                    className={[
                      "pl-rec-pub-dd",
                      item.tone === "pos"
                        ? "pl-rec-pos"
                        : item.tone === "neg"
                          ? "pl-rec-neg"
                          : "",
                    ]
                      .filter(Boolean)
                      .join(" ")}
                  >
                    {item.value}
                  </dd>
                  <dd className="pl-rec-pub-sub">{item.sub}</dd>
                </div>
              ))}
            </dl>
          ) : null}

          {children}
        </div>
      </SofascoreCard>
    </div>
  );
}
