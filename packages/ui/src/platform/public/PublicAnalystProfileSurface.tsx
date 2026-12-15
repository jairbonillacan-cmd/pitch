"use client";

import React, { Suspense, lazy, useCallback, useMemo, useRef, useState } from "react";
import type { PublicMemberProfile } from "@pitchlab/contracts/client";
import {
  Button,
  EditorialCard,
  EditorialEmptyState,
  SofascoreCard,
} from "../../components/ui/primitives";
import { formatOddsValue } from "../access-guard";
import { useAuthSurfaceRuntime } from "../auth-runtime-context";
import type { BadgeView } from "../badges";
import {
  FeaturedBadgeRow,
  ProfileBadgesSection,
} from "../club/badges/ProfileBadges";
import { TipsterVerifiedBadge } from "../components/BadgePrimitives";
import { MaestroIcon } from "../components/MaestroIcon";
import { Avatar } from "../components/UserAvatar";
import { useSafeEffect } from "../hooks";
import {
  useOptionalPlatformActions,
  useOptionalPlatformCore,
} from "../platform-contexts";
import type { PublicRecordPayload, PublicRecordView } from "../record-stats";
import type { OddsFormat } from "../types";
import { PublicSiteShell } from "./PublicSiteShell";
import {
  StandaloneToastViewport,
  useStandaloneToast,
  type StandaloneToastTone,
} from "./standalone-toast";

const SHORT_DATE_MX = new Intl.DateTimeFormat("es-MX", {
  day: "numeric",
  month: "short",
  timeZone: "America/Mexico_City",
});

function formatJoinedShortDate(iso?: string): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return SHORT_DATE_MX.format(d).replace(/\./g, "");
}

async function sharePublicProfileUrl(
  url: string,
  title: string,
  onCopied: () => void,
  onError: () => void,
): Promise<void> {
  const absolute =
    typeof window !== "undefined" ? new URL(url, window.location.origin).toString() : url;
  try {
    if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
      await navigator.share({ title, url: absolute });
      return;
    }
    await navigator.clipboard.writeText(absolute);
    onCopied();
  } catch (err) {
    if (err instanceof DOMException && err.name === "AbortError") return;
    onError();
  }
}

function formatSignedUnits(u: number): string {
  if (Object.is(u, -0) || u === 0) return "0.00u";
  return u > 0 ? `+${u.toFixed(2)}u` : `−${Math.abs(u).toFixed(2)}u`;
}

function formatSignedPct(v: number): string {
  if (Math.abs(v) < 0.0005) return "0.0 %";
  return v > 0 ? `+${v.toFixed(1)} %` : `−${Math.abs(v).toFixed(1)} %`;
}

function hasExpandedRecordDetails(view: PublicRecordView | null): boolean {
  if (!view) return false;
  const hasMonths = Boolean(view.months && (view.months.best || view.months.worst));
  return Boolean(
    hasMonths ||
      (view.curve && view.curve.length > 0) ||
      (view.byLeague && view.byLeague.length > 0) ||
      (view.byMarket && view.byMarket.length > 0) ||
      (view.settledPicks && view.settledPicks.length > 0),
  );
}

const LazyPublicRecordPreviewCard = lazy(() =>
  import("../club/record/PublicRecordSections").then((mod) => ({
    default: mod.PublicRecordPreviewCard,
  })),
);

interface DeferredReceiptProps {
  readonly handle: string;
  readonly publicRecord: PublicRecordPayload | null;
  readonly onNavigate: (href: string) => void;
  readonly onNotify: (message: string, tone?: "default" | "success" | "warning") => void;
}

const LazyProfileVerificationReceipt = lazy(() =>
  import("../club/community-ui").then((mod) => ({
    default: function DeferredProfileVerificationReceipt({
      handle,
      publicRecord,
      onNavigate,
      onNotify,
    }: DeferredReceiptProps): React.JSX.Element {
      const receipt = useMemo(
        () => mod.buildPublicProfileReceipt(handle, publicRecord),
        [handle, publicRecord],
      );
      return (
        <mod.ProfileVerificationReceipt
          handle={handle}
          receiptPayload={receipt.payload}
          settledCount={receipt.settled}
          isPrivate={receipt.isPrivate}
          onNavigate={onNavigate}
          onNotify={onNotify}
        />
      );
    },
  })),
);

function PublicRecordSummaryCard({
  handle,
  hidden,
  settled,
  view,
  oddsFormat,
  hasDeferredDetails,
}: {
  readonly handle: string;
  readonly hidden: boolean;
  readonly settled: number;
  readonly view: PublicRecordView | null;
  readonly oddsFormat: OddsFormat;
  readonly hasDeferredDetails: boolean;
}): React.JSX.Element {
  if (hidden || !view) {
    return (
      <div data-public-record-state="hidden">
        <SofascoreCard
          as="div"
          title="Récord privado"
          meta={<span className="pl-pill">Privado</span>}
        >
          <p className="pl-rec-hint [text-wrap:pretty]">
            @{handle} eligió mantener su récord en privado.
          </p>
        </SofascoreCard>
      </div>
    );
  }

  const statItems: Array<{
    key: string;
    label: string;
    value: string;
    sub: string;
    tone?: "pos" | "neg";
  }> = [];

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
      value: formatSignedPct(view.yieldPct),
      sub: "Sobre unidades jugadas",
      tone: view.yieldPct > 0 ? "pos" : view.yieldPct < 0 ? "neg" : undefined,
    });
  }
  if (view.roiPct !== null) {
    statItems.push({
      key: "roi",
      label: "Retorno sobre banca",
      value: formatSignedPct(view.roiPct),
      sub: "En unidades (sin pesos)",
      tone: view.roiPct > 0 ? "pos" : view.roiPct < 0 ? "neg" : undefined,
    });
  }
  if (view.avgClvPct !== null) {
    statItems.push({
      key: "clv",
      label: "Ventaja promedio",
      value: formatSignedPct(view.avgClvPct),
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

  return (
    <div data-public-record-state="visible">
      <SofascoreCard
        as="div"
        title={`Récord público de @${handle}`}
        meta={<span className="pl-pill pl-pill--success">Público</span>}
      >
        <div className="space-y-3.5">
          <p className="pl-rec-card-meta">
            @{handle} · {settled} {settled === 1 ? "pick cerrado" : "picks cerrados"} · cero montos
            en pesos
          </p>

          {statItems.length === 0 && !hasDeferredDetails ? (
            <p className="pl-rec-hint [text-wrap:pretty]">
              {settled === 0
                ? "Todavía no hay picks cerrados para mostrar."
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
        </div>
      </SofascoreCard>
    </div>
  );
}

function VerificationReceiptFallback(): React.JSX.Element {
  return (
    <SofascoreCard
      as="section"
      density="compact"
      title="Recibo verificable"
      meta={
        <span className="pl-prof-receipt-badge num">
          <MaestroIcon name="shield" size={12} />
          SHA-256
        </span>
      }
      className="pl-prof-receipt-card"
    >
      <div className="pl-prof-receipt" style={{ minBlockSize: "64px" }} />
    </SofascoreCard>
  );
}

export interface PublicAnalystProfileSurfaceProps {
  profile: PublicMemberProfile;
  publicRecord: PublicRecordPayload | null;
  badges?: { public: BadgeView[]; featured: BadgeView[] } | null;
  hasSession?: boolean;
  hasAccountSession?: boolean;
  signupHref?: string;
  oddsFormat?: OddsFormat;
}

export function PublicAnalystProfileSurface({
  profile,
  publicRecord,
  badges = null,
  hasSession = false,
  hasAccountSession: hasAccountSessionProp,
  signupHref = "/signup",
  oddsFormat: oddsFormatProp,
}: PublicAnalystProfileSurfaceProps): React.JSX.Element {
  const platformCore = useOptionalPlatformCore();
  const platformActions = useOptionalPlatformActions();
  const authRuntime = useAuthSurfaceRuntime(platformCore?.accountsEnabled);
  const { toast, showToast, dismissToast } = useStandaloneToast();
  const [localOddsFormat, setLocalOddsFormat] = useState<OddsFormat>("american");
  const receiptAnchorRef = useRef<HTMLDivElement | null>(null);
  const [showReceipt, setShowReceipt] = useState<boolean>(false);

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

  useSafeEffect(() => {
    if (showReceipt || typeof window === "undefined") return;
    const node = receiptAnchorRef.current;
    if (!node || typeof IntersectionObserver === "undefined") {
      setShowReceipt(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          observer.disconnect();
          setShowReceipt(true);
        }
      },
      { rootMargin: "240px 0px" },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [showReceipt]);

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

  const oddsFormat = oddsFormatProp ?? platformCore?.oddsFormat ?? localOddsFormat;
  const hasAccountSession =
    hasAccountSessionProp ?? platformCore?.hasAccountSession ?? false;
  const sessionActive = hasSession || hasAccountSession;
  const joined = formatJoinedShortDate(profile.joinedAt);
  const initials =
    profile.displayName
      .split(/\s+/)
      .map((word) => word[0])
      .join("")
      .slice(0, 2)
      .toUpperCase() || profile.handle.slice(0, 2).toUpperCase();

  const featuredBadges = useMemo(
    () => (badges?.featured ?? []).slice(0, 3),
    [badges?.featured],
  );

  const recordHidden = Boolean(publicRecord?.hidden);
  const recordSettled = publicRecord && !publicRecord.hidden ? publicRecord.settled : 0;
  const recordView = publicRecord && !publicRecord.hidden ? publicRecord.view : null;
  const recordHasDetails = hasExpandedRecordDetails(recordView);

  const onShare = (): void => {
    void sharePublicProfileUrl(
      `/u/${profile.handle}`,
      `${profile.displayName} (@${profile.handle}) en PitchLab`,
      () => pushToast("Copiamos el enlace público del perfil.", "success"),
      () => pushToast("No pudimos compartir el perfil.", "warning"),
    );
  };

  const primaryHref = sessionActive ? `/app/u/${profile.handle}` : signupHref;
  const handleInternalClick =
    (href: string) => (e: React.MouseEvent<HTMLAnchorElement>): void => {
      if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) {
        return;
      }
      e.preventDefault();
      navigateTo(href);
    };

  return (
    <PublicSiteShell hasSession={sessionActive}>
      <div
        className="pl-page-enter pl-prof pl-prof--public"
        data-public-profile-page={profile.handle}
      >
        <EditorialCard as="section" className="pl-prof-head-card">
          <div className="pl-prof-editorial-head">
            <div className="pl-prof-editorial-identity">
              <Avatar
                avatarUrl={profile.avatarUrl}
                initials={initials}
                gradVar="var(--avatar-grad-3)"
                size={72}
                className="pl-prof-avatar"
              />
              <div className="pl-prof-editorial-copy">
                <div className="pl-prof-name-row">
                  <h1 id="pl-public-prof-name" className="pl-prof-name">
                    {profile.displayName}
                  </h1>
                  {profile.isTipster ? (
                    <TipsterVerifiedBadge className="pl-prof-seal" />
                  ) : (
                    <span className="pl-prof-role">Socio</span>
                  )}
                  {featuredBadges.length > 0 ? (
                    <FeaturedBadgeRow badges={featuredBadges} />
                  ) : null}
                </div>

                <p className="pl-prof-handle">@{profile.handle}</p>
                {profile.bio ? <p className="pl-prof-bio">{profile.bio}</p> : null}

                <div className="pl-prof-meta num">
                  {typeof profile.followers === "number" ? (
                    <span>
                      <strong>{profile.followers}</strong>{" "}
                      {profile.followers === 1 ? "seguidor" : "seguidores"}
                    </span>
                  ) : null}
                  {typeof profile.following === "number" ? (
                    <span>
                      <strong>{profile.following}</strong> siguiendo
                    </span>
                  ) : null}
                  {joined ? (
                    <span className="pl-prof-meta-icon">
                      <MaestroIcon name="calendar" size={14} />
                      {joined}
                    </span>
                  ) : null}
                  {profile.xUsername ? (
                    <a
                      className="pl-profile-x-link"
                      href={`https://x.com/${encodeURIComponent(profile.xUsername)}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label={`@${profile.xUsername} en X, abre en otra pestaña`}
                    >
                      @{profile.xUsername} en X
                    </a>
                  ) : null}
                </div>
              </div>
            </div>

            <div className="pl-prof-actions">
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={onShare}
                aria-label="Copiar enlace público del perfil"
              >
                <MaestroIcon name="share" size={16} />
                <span>Compartir</span>
              </Button>
              <Button
                variant="primary"
                size="sm"
                render={<a href={primaryHref} onClick={handleInternalClick(primaryHref)} />}
              >
                {sessionActive ? "Ver en PitchLab" : "7 días gratis"}
              </Button>
            </div>
          </div>
        </EditorialCard>

        <section aria-label="Récord sellado">
          {publicRecord === null ? (
            <EditorialCard title="Récord sellado" meta="En unidades">
              <EditorialEmptyState
                title={`@${profile.handle} todavía no tiene picks cerrados publicados`}
                description="Todas las cifras públicas se expresan en unidades, sin montos en pesos."
              />
            </EditorialCard>
          ) : recordHasDetails ? (
            <Suspense
              fallback={
                <PublicRecordSummaryCard
                  handle={profile.handle}
                  hidden={recordHidden}
                  settled={recordSettled}
                  view={recordView}
                  oddsFormat={oddsFormat}
                  hasDeferredDetails
                />
              }
            >
              <LazyPublicRecordPreviewCard
                handle={profile.handle}
                hidden={recordHidden}
                settled={recordSettled}
                view={recordView}
                oddsFormat={oddsFormat}
                summaryOnly={false}
              />
            </Suspense>
          ) : (
            <PublicRecordSummaryCard
              handle={profile.handle}
              hidden={recordHidden}
              settled={recordSettled}
              view={recordView}
              oddsFormat={oddsFormat}
              hasDeferredDetails={false}
            />
          )}
        </section>

        <div ref={receiptAnchorRef}>
          {showReceipt ? (
            <Suspense fallback={<VerificationReceiptFallback />}>
              <LazyProfileVerificationReceipt
                handle={profile.handle}
                publicRecord={publicRecord}
                onNavigate={navigateTo}
                onNotify={pushToast}
              />
            </Suspense>
          ) : (
            <VerificationReceiptFallback />
          )}
        </div>

        {badges?.public.length ? (
          <ProfileBadgesSection isOwn={false} publicBadges={badges.public} />
        ) : null}

        <EditorialCard as="section" className="pl-prof-public-cta">
          <div className="pl-prof-public-cta-row">
            <div className="pl-prof-public-cta-copy">
              <h2 className="pl-prof-public-cta-title">
                Récord sellado antes del inicio del partido
              </h2>
              <p className="pl-prof-public-cta-desc">
                Todas las cifras se calculan en unidades (sin montos en pesos). Los picks abiertos
                y el detalle completo del modelo se desbloquean con acceso al club.
              </p>
            </div>
            <Button
              variant="primary"
              size="default"
              render={<a href={primaryHref} onClick={handleInternalClick(primaryHref)} />}
            >
              <MaestroIcon name="shield" size={16} />
              <span>
                {sessionActive ? "Abrir perfil en el club" : "Probar 7 días sin tarjeta"}
              </span>
            </Button>
          </div>
        </EditorialCard>
      </div>
      {!platformActions ? (
        <StandaloneToastViewport toast={toast} onDismiss={dismissToast} />
      ) : null}
    </PublicSiteShell>
  );
}
