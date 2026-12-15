"use client";

import React, { useEffect, useId, useRef, useState } from "react";
import { decimalToAmericanInt } from "../access-guard";
import { ownHandleFor, usePlatformCore } from "../platform-provider";
import type { JournalEntry } from "../types";
import { MaestroIcon } from "./MaestroPrimitives";
import { TopLayerModalDialog } from "./TopLayerModalDialog";
import { renderWinningTicketPng, type WinningAspect, type WinningTicketContent } from "./winning-ticket";

function americanLabel(decimal: number): string {
  const a = decimalToAmericanInt(decimal);
  return a > 0 ? `+${a}` : `−${Math.abs(a)}`;
}

export function winningContentFromEntry(
  entry: JournalEntry,
  aspect: WinningAspect,
  handle: string,
  referralCode: string | null,
): WinningTicketContent {
  const isParlay =
    entry.origin === "Parlay Combinado" ||
    entry.pickKind === "parlay" ||
    (Array.isArray(entry.parlayLegs) && entry.parlayLegs.length > 1);
  const richLegs =
    isParlay && Array.isArray(entry.parlayLegs) && entry.parlayLegs.length > 0
      ? entry.parlayLegs
          .map((leg) => {
            const match = leg.matchLabel?.trim() ?? "";
            const pick = (leg.pickLabel ?? leg.selection ?? leg.pickId).trim();
            return match ? `${match}: ${pick}` : pick;
          })
          .filter(Boolean)
      : null;
  return {
    aspect,
    kind: isParlay ? "parlay" : "pick",
    leagueLabel: entry.leagueLabel || (isParlay ? "Parlay" : ""),
    matchLabel: entry.matchLabel,
    legs:
      richLegs && richLegs.length > 0
        ? richLegs
        : isParlay
          ? entry.pickLabel.split(/\s+(?:\+|·)\s+/).filter(Boolean)
          : [entry.pickLabel],
    decimal: entry.userDecimal,
    american: americanLabel(entry.userDecimal),
    units: entry.units,
    profitUnits: entry.units * (entry.userDecimal - 1),
    sealedLabel: entry.sealedAtIso
      ? new Intl.DateTimeFormat("es-MX", {
          day: "numeric",
          month: "short",
          year: "numeric",
          timeZone: "America/Mexico_City",
        }).format(new Date(entry.sealedAtIso))
      : entry.sealedAt,
    handle: `@${handle}`,
    link: referralCode ? `pitchlab.mx/i/${referralCode}` : "pitchlab.mx",
  };
}

export function WinningTicketDialog({
  entry,
  onClose,
}: {
  entry: JournalEntry | null;
  onClose: () => void;
}): React.JSX.Element | null {
  const { viewerIdentity, viewerRole } = usePlatformCore();
  const [aspect, setAspect] = useState<WinningAspect>("4:5");
  const [url, setUrl] = useState<string | null>(null);
  const [blob, setBlob] = useState<Blob | null>(null);
  const [error, setError] = useState("");
  const colorRef = useRef<HTMLDivElement>(null);
  const titleId = `pl-win-title${useId().replace(/:/g, "")}`;
  const handle = ownHandleFor(viewerIdentity, viewerRole);

  useEffect(() => {
    if (!entry || !colorRef.current) return;
    let alive = true;
    let objectUrl: string | null = null;
    setError("");
    renderWinningTicketPng(
      winningContentFromEntry(entry, aspect, handle, viewerIdentity?.referralCode ?? null),
      colorRef.current,
    )
      .then((b) => {
        if (!alive) return;
        objectUrl = URL.createObjectURL(b);
        setBlob(b);
        setUrl(objectUrl);
      })
      .catch(() => alive && setError("No se pudo crear la imagen en este navegador."));
    return () => {
      alive = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [entry, aspect, handle, viewerIdentity?.referralCode]);

  if (!entry) return null;
  const isWinningParlay =
    entry.origin === "Parlay Combinado" ||
    entry.pickKind === "parlay" ||
    (Array.isArray(entry.parlayLegs) && entry.parlayLegs.length > 1);
  const fileName = `pitchlab-${isWinningParlay ? "parlay" : "pick"}-ganado.png`;
  const file = blob ? new File([blob], fileName, { type: "image/png" }) : null;
  const canShareFile =
    typeof navigator !== "undefined" && Boolean(file && navigator.canShare?.({ files: [file] }));

  const download = () => {
    if (!url) return;
    const a = document.createElement("a");
    a.href = url;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    a.remove();
  };

  const share = async () => {
    if (!file) return;
    try {
      await navigator.share({ files: [file], text: "Lo vi primero en PitchLab" });
    } catch (err) {
      if ((err as DOMException)?.name !== "AbortError") download();
    }
  };

  return (
    <TopLayerModalDialog open onClose={onClose} ariaLabelledBy={titleId} maxWidth="34rem">
      <div ref={colorRef} className="pl-win-dialog">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 id={titleId} className="m-0 text-lg font-extrabold">
              Comparte tu boleto ganador
            </h2>
            <p className="m-0 text-xs" style={{ color: "var(--pl-text-muted)" }}>
              Una imagen lista para Instagram, X o WhatsApp.
            </p>
          </div>
          <button
            type="button"
            className="pl-btn-glass min-h-11 min-w-11 px-2.5 shrink-0 inline-flex items-center justify-center"
            onClick={onClose}
            aria-label="Cerrar"
          >
            <MaestroIcon name="x" size={14} />
          </button>
        </div>

        <div className="seg-well w-fit" role="group" aria-label="Formato de la imagen">
          {(
            [
              { id: "4:5", label: "4:5 · Publicación" },
              { id: "9:16", label: "9:16 · Historia" },
            ] as const
          ).map((o) => (
            <button
              key={o.id}
              type="button"
              className="seg-btn !min-h-[44px] sm:!min-h-[34px] !px-3 text-xs"
              aria-pressed={aspect === o.id}
              onClick={() => setAspect(o.id)}
            >
              {o.label}
            </button>
          ))}
        </div>

        <div className={`pl-win-preview ${aspect === "9:16" ? "is-tall" : ""}`.trim()}>
          {url ? (
            <img src={url} alt={`Boleto ganador: ${entry.pickLabel}`} loading="lazy" decoding="async" />
          ) : error ? (
            <p className="m-0 text-sm" role="alert">
              {error}
            </p>
          ) : (
            <span className="pl-cortex-skeleton w-full" aria-label="Creando imagen">
              <span style={{ width: "100%", height: "100%" }} />
            </span>
          )}
        </div>

        <div className="flex flex-wrap justify-end gap-2">
          <button type="button" className="pl-btn-glass text-sm min-h-11 sm:min-h-10 px-4 inline-flex items-center gap-1.5" onClick={download} disabled={!url}>
            <MaestroIcon name="download" size={14} />
            <span>Descargar PNG</span>
          </button>
          {canShareFile ? (
            <button type="button" className="pl-btn-primary text-sm min-h-11 sm:min-h-10 px-4 inline-flex items-center gap-1.5" onClick={share}>
              <MaestroIcon name="share" size={14} />
              <span>Compartir</span>
            </button>
          ) : null}
        </div>
      </div>
    </TopLayerModalDialog>
  );
}
