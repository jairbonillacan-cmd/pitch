"use client";

import React, { useRef, useState } from "react";
import { getLogoPath } from "@pitchlab/sports-assets/brand";
import {
  canRevealPickOnShare,
  formatOddsValue,
  getSessionWatermark,
} from "../access-guard";
import { useSafeEffect } from "../hooks";
import { triggerHaptic } from "../navigation-helpers";
import {
  useModalOverlayState,
  usePlatformActions,
  usePlatformCore,
} from "../platform-contexts";
import type { ShareTicketLegItem, ShareTicketPayload } from "../platform-storage";
import type { OddsFormat } from "../types";
import { MaestroIcon } from "./MaestroIcon";
import {
  downloadTicketPng,
  type TicketRasterContent,
  type TicketTone,
} from "./share-ticket-raster";
import { TopLayerModalDialog } from "./TopLayerModalDialog";

function formatSignedUnitsLabel(units: number): string {
  const clean = Math.round(units * 100) / 100;
  return `${clean >= 0 ? "+" : "−"}${Math.abs(clean).toFixed(2)}u`;
}

function resolveToneCssColor(tone: TicketTone): string {
  if (tone === "success") return "var(--share-card-success)";
  if (tone === "danger") return "var(--share-card-danger)";
  if (tone === "warning") return "var(--share-card-warning)";
  return "var(--share-card-secondary)";
}

function resolveShareTicketStatus(
  ticket: ShareTicketPayload,
  showExpandedLegs: boolean,
  revealSelection: boolean,
  isTipsterPromo: boolean,
): { label: string; shortPill: string; tone: TicketTone; icon: "check" | "x" | "push-void" | "shield" | "lock" } {
  const st = ticket.settlementStatus;
  if (st === "won") {
    return {
      label: showExpandedLegs ? "Parlay ganado · Verificado" : "Pick ganado · Verificado",
      shortPill: "Ganado",
      tone: "success",
      icon: "check",
    };
  }
  if (st === "lost") {
    return {
      label: showExpandedLegs
        ? ticket.legSummaryLabel
          ? `Parlay perdido · ${ticket.legSummaryLabel}`
          : "Parlay perdido"
        : "Pick cerrado · Perdido",
      shortPill: "Perdido",
      tone: "danger",
      icon: "x",
    };
  }
  if (st === "push") {
    return {
      label: showExpandedLegs ? "Parlay empatado · Push" : "Pick cerrado · Push",
      shortPill: "Push",
      tone: "neutral",
      icon: "push-void",
    };
  }
  if (showExpandedLegs) {
    return {
      label: ticket.legSummaryLabel ? `Parlay · ${ticket.legSummaryLabel}` : "Parlay · PitchLab",
      shortPill: ticket.gameStatus === "LIVE" ? "En vivo" : "Activo",
      tone: "success",
      icon: "shield",
    };
  }
  if (revealSelection) {
    return {
      label: isTipsterPromo
        ? (ticket.originBadge ?? "Pick abierto de la semana")
        : "Resultado final verificado",
      shortPill: isTipsterPromo ? "Abierto" : "Verificado",
      tone: "success",
      icon: "shield",
    };
  }
  return {
    label: "Protección prepartido",
    shortPill: "Sellado",
    tone: "warning",
    icon: "lock",
  };
}

function formatTicketLegMetrics(
  leg: ShareTicketLegItem,
  oddsFormat: OddsFormat,
): { probLabel: string; oddsLabel: string; tone: TicketTone } {
  const statusTone: TicketTone =
    leg.status === "won"
      ? "success"
      : leg.status === "lost"
        ? "danger"
        : leg.status === "push"
          ? "neutral"
          : "success";
  const probLabel =
    leg.p !== null && Number.isFinite(leg.p)
      ? `${(leg.p * 100).toFixed(1)} %`
      : leg.status === "won"
        ? "Cumplida"
        : leg.status === "lost"
          ? "Fallada"
          : leg.status === "push"
            ? "Push"
            : "Activa";
  const oddsLabel =
    leg.fairDecimal !== null && Number.isFinite(leg.fairDecimal) && leg.fairDecimal > 1
      ? `Justo ${formatOddsValue(leg.fairDecimal, oddsFormat)}`
      : "";
  return { probLabel, oddsLabel, tone: statusTone };
}

export function ShareTicketModal(): React.JSX.Element | null {
  const { shareTicket } = useModalOverlayState();
  const {
    viewerRole,
    oddsFormat,
    viewerIdentity,
    memberReferralsSnapshot,
  } = usePlatformCore();
  const { closeShareTicket, pushToast } = usePlatformActions();
  const [aspect, setAspect] = useState<"4:5" | "9:16">("4:5");
  const [copyState, setCopyState] = useState<"idle" | "copied" | "error">("idle");
  const ticketRef = useRef<HTMLDivElement>(null);

  useSafeEffect(() => {
    setCopyState("idle");
  }, [shareTicket]);

  if (!shareTicket) return null;

  const isTipsterPromo = shareTicket.kind === "tipster";
  const revealSelection = canRevealPickOnShare(
    shareTicket.gameStatus,
    viewerRole,
    isTipsterPromo,
  );
  const showExpandedLegs = Boolean(
    shareTicket.legs &&
      shareTicket.legs.length > 0 &&
      (revealSelection || shareTicket.revealLegs),
  );
  const topLegIndices = (() => {
    if (!showExpandedLegs || !shareTicket.legs || shareTicket.legs.length < 3) {
      return new Set<number>();
    }
    const ranked = shareTicket.legs
      .map((leg, idx) => ({ idx, p: leg.p }))
      .filter(
        (item): item is { idx: number; p: number } =>
          item.p !== null && Number.isFinite(item.p),
      );
    if (ranked.length < 3) {
      return new Set<number>();
    }
    const highlightCount = shareTicket.legs.length >= 4 ? 2 : 1;
    ranked.sort((a, b) => b.p - a.p || a.idx - b.idx);
    return new Set(ranked.slice(0, highlightCount).map((r) => r.idx));
  })();
  const isSettledTicket = Boolean(
    shareTicket.settlementStatus && shareTicket.settlementStatus !== "pending",
  );
  const statusInfo = resolveShareTicketStatus(
    shareTicket,
    showExpandedLegs,
    revealSelection,
    isTipsterPromo,
  );
  const watermark = getSessionWatermark(viewerRole, viewerIdentity);
  const slug = shareTicket.pickSlug || (isTipsterPromo ? "sofia-sem" : "");
  const codeParam =
    shareTicket.promoCode ||
    memberReferralsSnapshot?.referralCode ||
    viewerIdentity?.referralCode ||
    "";
  const sharePath = slug
    ? `/p/${encodeURIComponent(slug)}${codeParam ? `?code=${encodeURIComponent(codeParam)}` : ""}`
    : codeParam
      ? `/i/${encodeURIComponent(codeParam)}`
      : "/precio";

  const handleCopyShareLink = async () => {
    const shareUrl =
      typeof window !== "undefined"
        ? `${window.location.origin}${sharePath}`
        : `https://pitchlab.mx${sharePath}`;
    try {
      if (!navigator.clipboard?.writeText) {
        throw new Error("no_clipboard");
      }
      await navigator.clipboard.writeText(shareUrl);
      triggerHaptic(8);
      setCopyState("copied");
      pushToast(
        codeParam
          ? "Enlace del boleto copiado con tu código."
          : "Enlace del boleto copiado.",
        "success",
      );
    } catch (err) {
      void err;
      setCopyState("error");
      pushToast("No se pudo copiar automáticamente. Selecciona y copia el enlace.", "warning");
    }
  };

  const settledSummaryLeft =
    shareTicket.marketDecimal > 1
      ? formatOddsValue(shareTicket.marketDecimal, oddsFormat)
      : formatOddsValue(shareTicket.fairDecimal, oddsFormat);
  const settledSummaryRight =
    shareTicket.netUnits !== null && shareTicket.netUnits !== undefined
      ? formatSignedUnitsLabel(shareTicket.netUnits)
      : (shareTicket.legSummaryLabel ?? `${shareTicket.legs?.length ?? 0}`);
  const pendingFairValue =
    oddsFormat === "american"
      ? `${formatOddsValue(shareTicket.fairDecimal, "american")} (${shareTicket.fairDecimal.toFixed(2)})`
      : `${shareTicket.fairDecimal.toFixed(2)} (${formatOddsValue(shareTicket.fairDecimal, "american")})`;
  const pendingProbValue = `${(shareTicket.probability * 100).toFixed(1)} %`;

  const handleDownloadTicket = () => {
    const card = ticketRef.current;
    if (!card) return;
    const units = `${shareTicket.units.toFixed(1)}u`;
    const footerLine = shareTicket.promoCode
      ? `Código ${shareTicket.promoCode} · 5 días gratis`
      : codeParam
        ? `Prueba PitchLab 7 días gratis · /i/${codeParam}`
        : "Prueba PitchLab 7 días gratis";
    const base = {
      aspect,
      leagueLabel: shareTicket.leagueLabel,
      title: shareTicket.title,
      subtitle: shareTicket.subtitle,
      units,
      footerLine,
      footerSub: "pitchlab.mx · Solo +18 · Unidades simuladas",
      watermark,
    };
    const content: TicketRasterContent = showExpandedLegs && shareTicket.legs
      ? {
          ...base,
          badge: statusInfo.label,
          badgeTone: statusInfo.tone,
          mainLine: isSettledTicket
            ? settledSummaryLeft
            : `${formatOddsValue(shareTicket.fairDecimal, oddsFormat)}`,
          detailLine: isSettledTicket
            ? `Balance ${settledSummaryRight}`
            : `Probabilidad ${pendingProbValue}`,
          summaryLeftLabel: isSettledTicket ? "CUOTA SELLADA" : "MOMIO JUSTO",
          summaryLeftValue: isSettledTicket ? settledSummaryLeft : pendingFairValue,
          summaryRightLabel: isSettledTicket
            ? shareTicket.netUnits !== null && shareTicket.netUnits !== undefined
              ? "RESULTADO"
              : "SELECCIONES"
            : "PROBABILIDAD",
          summaryRightValue: isSettledTicket ? settledSummaryRight : pendingProbValue,
          summaryTone: isSettledTicket ? statusInfo.tone : undefined,
          legs: shareTicket.legs.map((leg, idx) => {
            const metrics = formatTicketLegMetrics(leg, oddsFormat);
            return {
              rank: idx + 1,
              label: leg.label,
              subLabel: leg.matchLabel,
              probLabel: metrics.probLabel,
              oddsLabel: metrics.oddsLabel,
              highlight: topLegIndices.has(idx),
              status: leg.status,
            };
          }),
        }
      : revealSelection
      ? {
          ...base,
          badge: statusInfo.label,
          badgeTone: statusInfo.tone,
          mainLine: shareTicket.pickLabel,
          detailLine:
            isSettledTicket &&
            shareTicket.netUnits !== null &&
            shareTicket.netUnits !== undefined
              ? `Cuota ${formatOddsValue(shareTicket.marketDecimal, oddsFormat)} · ${formatSignedUnitsLabel(shareTicket.netUnits)}`
              : `Probabilidad ${pendingProbValue} · Momio ${formatOddsValue(shareTicket.marketDecimal, oddsFormat)} (justo ${formatOddsValue(shareTicket.fairDecimal, oddsFormat)})`,
        }
      : {
          ...base,
          badge: "Protección prepartido",
          badgeTone: "warning",
          mainLine: `Pick registrado en PitchLab · ${(shareTicket.probability * 100).toFixed(0)} % de probabilidad`,
          detailLine: "La selección exacta se desbloquea en el inicio.",
        };
    const fileName = `pitchlab-boleto-${aspect === "9:16" ? "9x16" : "4x5"}.png`;
    downloadTicketPng(content, card, fileName).then(
      (mode) => {
        triggerHaptic(8);
        pushToast(
          mode === "shared"
            ? `Boleto ${aspect === "9:16" ? "1080×1920" : "1080×1350"} listo para compartir.`
            : `Boleto ${aspect === "9:16" ? "1080×1920" : "1080×1350"} descargado.`,
          "success",
        );
      },
      () => pushToast("No se pudo generar la imagen del boleto.", "danger"),
    );
  };

  const modalSubtitle = showExpandedLegs
    ? [
        `${shareTicket.legs?.length ?? 0} selecciones`,
        shareTicket.leagueLabel,
        shareTicket.legSummaryLabel,
      ]
        .filter(Boolean)
        .join(" · ")
    : !revealSelection
      ? "Oculta la selección hasta el inicio del partido."
      : shareTicket.subtitle;

  return (
    <TopLayerModalDialog
      open={Boolean(shareTicket)}
      onClose={closeShareTicket}
      ariaLabelledBy="share-modal-title"
      maxWidth="34rem"
    >
      <div className="pl-share-modal">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 id="share-modal-title" className="m-0 text-base font-extrabold">
              Comparte tu boleto
            </h2>
            <p
              className="m-0 text-xs mt-0.5 truncate"
              style={{ color: "var(--pl-text-muted)" }}
            >
              {modalSubtitle}
            </p>
          </div>
          <button
            type="button"
            className="pl-btn-glass min-h-11 min-w-11 px-2.5 shrink-0 inline-flex items-center justify-center"
            aria-label="Cerrar vista de boleto"
            onClick={closeShareTicket}
          >
            <MaestroIcon name="x" size={15} />
          </button>
        </div>

        <div className="seg-well w-fit" role="group" aria-label="Formato de historia">
          <button
            type="button"
            className="seg-btn !min-h-[44px] sm:!min-h-[34px] !px-3.5 text-xs"
            aria-pressed={aspect === "4:5"}
            onClick={() => setAspect("4:5")}
          >
            4:5 · Publicación
          </button>
          <button
            type="button"
            className="seg-btn !min-h-[44px] sm:!min-h-[34px] !px-3.5 text-xs"
            aria-pressed={aspect === "9:16"}
            onClick={() => setAspect("9:16")}
          >
            9:16 · Historia
          </button>
        </div>

        <div
          className={`share-ticket-card pl-share-ticket ${aspect === "9:16" ? "is-tall" : ""}`.trim()}
          data-share-ticket=""
          data-share-aspect={aspect}
          ref={ticketRef}
        >
          <div className="flex items-center justify-between gap-2">
            <img
              src={getLogoPath("horizontal", "dark")}
              alt="PitchLab"
              loading="lazy"
              decoding="async"
              className="h-5 w-auto object-contain"
            />
            <div className="flex items-center gap-1.5 min-w-0">
              {isSettledTicket ? (
                <span
                  className="rounded-full px-2 py-0.5 text-[10px] font-extrabold whitespace-nowrap"
                  style={{
                    background: `color-mix(in oklab, ${resolveToneCssColor(statusInfo.tone)} 16%, transparent)`,
                    color: resolveToneCssColor(statusInfo.tone),
                  }}
                >
                  {statusInfo.shortPill}
                </span>
              ) : null}
              <span
                className="rounded-full px-2.5 py-0.5 text-[11px] font-bold num truncate"
                style={{
                  background: "var(--share-card-surface)",
                  color: "var(--share-card-fg)",
                }}
              >
                {shareTicket.leagueLabel}
              </span>
            </div>
          </div>

          {shareTicket.tipsterHandle ? (
            <div
              className="inline-flex w-fit items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-bold"
              style={{
                background: "var(--share-card-surface)",
                color: "var(--share-card-accent)",
              }}
            >
              <MaestroIcon name="crown" size={12} />
              <span>@{shareTicket.tipsterHandle} · Perfil oficial</span>
            </div>
          ) : null}

          <div>
            <h3 className="m-0 text-base font-extrabold leading-snug">
              {shareTicket.title}
            </h3>
            <p
              className="m-0 text-xs mt-1 leading-relaxed"
              style={{ color: "var(--share-card-muted)" }}
            >
              {shareTicket.legSummaryLabel && shareTicket.sealedAtLabel
                ? `${shareTicket.legSummaryLabel} · ${shareTicket.sealedAtLabel}`
                : shareTicket.subtitle}
            </p>
          </div>

          <div className="ticket-perf pl-ticket-perf" />

          {showExpandedLegs && shareTicket.legs ? (
            <div className="space-y-2.5" data-share-multi-legs="">
              <ol className="pl-share-legs" role="list" aria-label="Selecciones del boleto">
                {shareTicket.legs.map((leg, idx) => {
                  const isTop = topLegIndices.has(idx);
                  const metrics = formatTicketLegMetrics(leg, oddsFormat);
                  const isWonLeg = leg.status === "won";
                  const isLostLeg = leg.status === "lost";
                  const isPushLeg = leg.status === "push";
                  const legClass = isWonLeg
                    ? "pl-share-leg is-won"
                    : isLostLeg
                      ? "pl-share-leg is-lost"
                      : isPushLeg
                        ? "pl-share-leg is-push"
                        : isTop
                          ? "pl-share-leg is-most-likely"
                          : "pl-share-leg";
                  const rankClass = isWonLeg
                    ? "pl-share-leg-rank is-won num"
                    : isLostLeg
                      ? "pl-share-leg-rank is-lost num"
                      : isPushLeg
                        ? "pl-share-leg-rank is-push num"
                        : isTop
                          ? "pl-share-leg-rank is-top num"
                          : "pl-share-leg-rank num";
                  const rightColor = isWonLeg
                    ? "var(--share-card-success)"
                    : isLostLeg
                      ? "var(--share-card-danger)"
                      : isPushLeg
                        ? "var(--share-card-muted)"
                        : isTop
                          ? "var(--share-card-success)"
                          : "var(--share-card-accent)";

                  return (
                    <li key={`${idx}-${leg.label}`} className={legClass}>
                      <span className={rankClass} aria-hidden="true">
                        {isWonLeg ? (
                          <MaestroIcon name="check" size={12} />
                        ) : isLostLeg ? (
                          <MaestroIcon name="x" size={12} />
                        ) : isPushLeg ? (
                          "—"
                        ) : (
                          idx + 1
                        )}
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <strong className="text-xs font-extrabold truncate">{leg.label}</strong>
                          {isTop ? (
                            <span
                              className="inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 text-[10px] font-extrabold"
                              style={{
                                background:
                                  "color-mix(in oklab, var(--share-card-success) 18%, transparent)",
                                color: "var(--share-card-success)",
                              }}
                            >
                              <MaestroIcon name="check" size={10} />
                              <span>Más probable</span>
                            </span>
                          ) : null}
                        </div>
                        <span
                          className="block text-[11px] truncate"
                          style={{ color: "var(--share-card-muted)" }}
                        >
                          {leg.matchLabel}
                        </span>
                      </div>
                      <div className="text-right shrink-0 num">
                        <span
                          className="block text-xs font-extrabold"
                          style={{ color: rightColor }}
                        >
                          {metrics.probLabel}
                        </span>
                        {metrics.oddsLabel ? (
                          <span
                            className="block text-[10px]"
                            style={{ color: "var(--share-card-muted)" }}
                          >
                            {metrics.oddsLabel}
                          </span>
                        ) : null}
                      </div>
                    </li>
                  );
                })}
              </ol>

              <div
                className="pl-share-summary num"
                style={{
                  borderColor: isSettledTicket
                    ? resolveToneCssColor(statusInfo.tone)
                    : "var(--share-card-accent)",
                }}
              >
                <div>
                  <span
                    className="block text-[10px] font-bold uppercase tracking-wide"
                    style={{ color: "var(--share-card-muted)" }}
                  >
                    {isSettledTicket ? "Cuota · Stake" : "Momio justo"}
                  </span>
                  <strong className="text-base font-extrabold">
                    {isSettledTicket
                      ? `${settledSummaryLeft} · ${shareTicket.units.toFixed(1)}u`
                      : pendingFairValue}
                  </strong>
                </div>
                <div className="text-right">
                  <span
                    className="block text-[10px] font-bold uppercase tracking-wide"
                    style={{ color: "var(--share-card-muted)" }}
                  >
                    {isSettledTicket
                      ? shareTicket.netUnits !== null && shareTicket.netUnits !== undefined
                        ? "Balance"
                        : "Estado"
                      : "Probabilidad"}
                  </span>
                  <strong
                    className="text-base font-extrabold"
                    style={{
                      color: isSettledTicket
                        ? resolveToneCssColor(statusInfo.tone)
                        : "var(--share-card-success)",
                    }}
                  >
                    {isSettledTicket ? settledSummaryRight : pendingProbValue}
                  </strong>
                </div>
              </div>
            </div>
          ) : revealSelection ? (
            <div
              className="rounded-xl p-3.5 space-y-1.5"
              style={{
                background: "var(--share-card-surface)",
                border: `1px solid ${resolveToneCssColor(statusInfo.tone)}`,
              }}
            >
              <div className="flex items-center justify-between gap-2 text-xs">
                <span
                  style={{ color: resolveToneCssColor(statusInfo.tone) }}
                  className="font-bold inline-flex items-center gap-1.5"
                >
                  <MaestroIcon name={statusInfo.icon} size={13} />
                  {statusInfo.label}
                </span>
                <span className="num font-extrabold">
                  {shareTicket.units.toFixed(1)}u
                </span>
              </div>
              <p className="m-0 text-base font-extrabold">
                {shareTicket.pickLabel}
              </p>
              <p
                className="m-0 text-xs num"
                style={{ color: "var(--share-card-secondary)" }}
              >
                {isSettledTicket &&
                shareTicket.netUnits !== null &&
                shareTicket.netUnits !== undefined
                  ? `Cuota ${formatOddsValue(shareTicket.marketDecimal, oddsFormat)} · Balance ${formatSignedUnitsLabel(shareTicket.netUnits)}`
                  : `Probabilidad ${pendingProbValue} · Momio ${formatOddsValue(shareTicket.marketDecimal, oddsFormat)} (justo ${formatOddsValue(shareTicket.fairDecimal, oddsFormat)})`}
              </p>
            </div>
          ) : (
            <div
              className="rounded-xl p-3.5 space-y-1.5"
              style={{
                background: "var(--share-card-surface)",
                border: "1px solid var(--share-card-border)",
              }}
              data-sealed-prekickoff=""
            >
              <div className="flex items-center justify-between gap-2 text-xs">
                <span
                  style={{ color: "var(--share-card-warning)" }}
                  className="font-bold inline-flex items-center gap-1.5"
                >
                  <MaestroIcon name="lock" size={13} />
                  Selección protegida
                </span>
                <span className="num font-extrabold">
                  {shareTicket.units.toFixed(1)}u
                </span>
              </div>
              <p className="m-0 text-sm font-bold">
                Pick registrado en PitchLab · {(shareTicket.probability * 100).toFixed(0)} % de probabilidad
              </p>
              <p
                className="m-0 text-xs leading-relaxed"
                style={{ color: "var(--share-card-muted)" }}
              >
                Se muestra al iniciar el partido.
              </p>
            </div>
          )}

          {aspect === "9:16" && (shareTicket.bookLabel || shareTicket.sealedAtLabel) ? (
            <div
              className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl text-[11px] num"
              style={{
                background: "var(--share-card-surface)",
                color: "var(--share-card-secondary)",
              }}
            >
              <span>{shareTicket.bookLabel ? `Casa · ${shareTicket.bookLabel}` : "Registro PitchLab"}</span>
              <span>{shareTicket.sealedAtLabel ?? `${shareTicket.units.toFixed(1)}u`}</span>
            </div>
          ) : null}

          <div className="ticket-perf pl-ticket-perf" />

          <div className="pl-share-footer-card">
            <div className="flex items-center justify-between gap-2">
              <span
                className="font-extrabold truncate"
                style={{ color: "var(--share-card-fg)" }}
              >
                {shareTicket.promoCode
                  ? `Código ${shareTicket.promoCode} · 5 días gratis`
                  : "Prueba PitchLab 7 días gratis"}
              </span>
              <span className="num font-bold whitespace-nowrap shrink-0 text-[10px] opacity-80">
                {watermark}
              </span>
            </div>
            <span className="block mt-0.5 text-[11px]" style={{ color: "var(--share-card-muted)" }}>
              pitchlab.mx · Solo +18 · Unidades simuladas
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2.5 pt-1">
          <span
            className="text-xs"
            style={{ color: copyState === "error" ? "var(--pl-warning)" : "var(--pl-text-muted)" }}
            role={copyState === "error" ? "status" : undefined}
          >
            {copyState === "error"
              ? `No se pudo acceder al portapapeles. Enlace: pitchlab.mx${sharePath}`
              : copyState === "copied"
                ? "Enlace copiado al portapapeles."
                : "Formato 4:5 o 9:16 listo para compartir."}
          </span>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              className="pl-btn-glass min-h-11 sm:min-h-9 text-xs inline-flex items-center gap-1.5"
              onClick={handleDownloadTicket}
            >
              <MaestroIcon name="download" size={14} />
              Descargar PNG
            </button>
            <button
              type="button"
              autoFocus
              className="pl-btn-primary min-h-11 sm:min-h-9 text-xs inline-flex items-center gap-1.5"
              onClick={() => void handleCopyShareLink()}
            >
              <MaestroIcon name={copyState === "copied" ? "check" : "copy"} size={14} />
              {copyState === "copied"
                ? "Enlace copiado"
                : codeParam
                  ? "Copiar enlace con código"
                  : "Copiar enlace"}
            </button>
          </div>
        </div>
      </div>
    </TopLayerModalDialog>
  );
}

