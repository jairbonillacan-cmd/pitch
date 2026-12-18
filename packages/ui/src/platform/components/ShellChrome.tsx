"use client";

import React, {
  Suspense,
  createContext,
  lazy,
  memo,
  useCallback,
  useContext,
  useId,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  getAvatarPreset,
  parseAvatarPresetRef,
  canonicalGameHref,
} from "@pitchlab/contracts/client";
import { BrandLogo } from "../../brand-logo";
import { ThemeToggle } from "../../primitives";
import { EmblemSurfaceProvider } from "../../sports-badges";
import { THEME_CHANGE_EVENT, applyThemeMode } from "../../theme-controller";
import { useSafeEffect } from "../hooks";
import { ensureLazyCss } from "../lazy-css-registry";
import { ProgressiveImage } from "./ProgressiveImage";
import { encodeForensicTag, getSessionWatermark } from "../access-guard";
import {
  ownHandleFor,
  useAuraColors,
  useJournalEntries,
  useModalOverlayState,
  useOptionalHomeNavFilter,
  useParlayState,
  usePlatformAccountMeta,
  usePlatformActions,
  usePlatformDataset,
  usePlatformDisplayPrefs,
  useToasts,
} from "../platform-provider";
import {
  ALL,
  buildHomeSportLeagues,
  gamesForSelection,
  matchesSportFilter,
  resolveHomeDay,
  todayId,
  type DaySelection,
  type LeagueFilter,
  type SportFilter,
} from "../club/home/home-model";
import { HomeLeagueStrip, HomeSportStrip } from "../club/home/HomeSportStrip";
import type { JournalEntry, OddsFormat, ViewerRole } from "../types";
import { MaestroIcon, type MaestroIconName } from "./MaestroIcon";
import { UltraTag, VerifiedBadge } from "./MaestroPrimitives";
import { NetworkAndSwBanners } from "./NetworkAndSwBanners";
import { NotificationBell } from "./NotificationInbox";
import { PanelErrorBoundary } from "./PanelErrorBoundary";
import { Avatar as UserAvatar } from "./UserAvatar";
import { useSheetSwipeDismiss } from "./use-sheet-swipe-dismiss";

const LazyRoleSimulatorBar = lazy(() =>
  import("./CoreOverlays").then((m) => ({ default: m.RoleSimulatorBar })),
);
const LazyToastViewport = lazy(() =>
  import("./CoreOverlays").then((m) => ({ default: m.ToastViewport })),
);

const LazyMobileParlaySheet = lazy(() =>
  import("./MobileParlaySheet").then((m) => ({ default: m.MobileParlaySheet })),
);
const LazyParlayFloatingDock = lazy(() =>
  import("./ParlayFloatingDock").then((m) => ({ default: m.ParlayFloatingDock })),
);
const LazyPickComposerModal = lazy(() =>
  import("./PickComposerModal").then((m) => ({ default: m.PickComposerModal })),
);
const LazyShareTicketModal = lazy(() =>
  import("./ShareTicketModal").then((m) => ({ default: m.ShareTicketModal })),
);
const loadCommandPalette = () => {
  ensureLazyCss("cmd-palette");
  return import("./CommandPaletteModal").then((m) => ({ default: m.CommandPaletteModal }));
};
const LazyCommandPaletteModal = lazy(loadCommandPalette);
const CMDK_IDLE_DELAY_MS = 600;
const CMDK_IDLE_TIMEOUT_MS = 2_500;
const CMDK_IDLE_FALLBACK_MS = 1_500;
function canIdlePrefetchCommandPalette(): boolean {
  if (typeof navigator === "undefined" || !("connection" in navigator)) return true;
  const connection: unknown = navigator.connection;
  if (typeof connection !== "object" || connection === null) return true;
  if ("saveData" in connection && connection.saveData === true) return false;
  if (
    "effectiveType" in connection &&
    (connection.effectiveType === "2g" || connection.effectiveType === "slow-2g")
  ) {
    return false;
  }
  return true;
}
let cmdkPreloaded = false;
function prepareCommandPalette() {
  ensureLazyCss("cmd-palette");
  if (cmdkPreloaded) return;
  cmdkPreloaded = true;
  void loadCommandPalette().catch((err) => {
    void err;
    cmdkPreloaded = false;
  });
}
const LazyBetaPinModal = lazy(() =>
  import("./BetaPinModal").then((m) => ({ default: m.BetaPinModal })),
);

function LazyParlayDockSlot(): React.JSX.Element | null {
  const { parlaySummary } = useParlayState();
  if (parlaySummary.legs.length === 0) return null;
  return (
    <PanelErrorBoundary
      variant="inline"
      title="No pudimos cargar el boleto flotante"
      resetKeys={[parlaySummary.legs.length]}
    >
      <Suspense fallback={null}>
        <LazyParlayFloatingDock />
      </Suspense>
    </PanelErrorBoundary>
  );
}

function LazyRoleSimulatorSlot({
  activePath,
}: {
  activePath?: string;
}): React.JSX.Element | null {
  const { allowRoleSimulation } = usePlatformAccountMeta();
  if (!allowRoleSimulation) return null;
  return (
    <PanelErrorBoundary
      variant="inline"
      title="No pudimos cargar el simulador de rol"
      resetKeys={[activePath ?? ""]}
    >
      <Suspense fallback={null}>
        <LazyRoleSimulatorBar activePath={activePath} />
      </Suspense>
    </PanelErrorBoundary>
  );
}

function LazyToastViewportSlot(): React.JSX.Element | null {
  const toasts = useToasts();
  const [everShown, setEverShown] = useState<boolean>(false);
  useSafeEffect(() => {
    if (toasts.length > 0 && !everShown) {
      setEverShown(true);
    }
  }, [everShown, toasts.length]);
  if (!everShown && toasts.length === 0) return null;
  return (
    <PanelErrorBoundary
      variant="inline"
      title="No pudimos mostrar las notificaciones"
      resetKeys={[toasts.length]}
    >
      <Suspense fallback={null}>
        <LazyToastViewport />
      </Suspense>
    </PanelErrorBoundary>
  );
}

function summarizeHeaderRecord(entries: readonly JournalEntry[]): {
  readonly settled: number;
  readonly won: number;
  readonly open: number;
  readonly netUnits: number;
} {
  let settled = 0;
  let won = 0;
  let open = 0;
  let netUnits = 0;
  for (const entry of entries) {
    if (entry.status === "pending") {
      open += 1;
      continue;
    }
    if (entry.status === "won") {
      settled += 1;
      won += 1;
      netUnits += entry.units * (entry.userDecimal - 1);
    } else if (entry.status === "lost") {
      settled += 1;
      netUnits -= entry.units;
    }
  }
  return { settled, won, open, netUnits };
}

function formatHeaderUnits(units: number): string {
  const rounded = Math.round(units * 10) / 10;
  if (rounded === 0) return "0.0u";
  return `${rounded > 0 ? "+" : "−"}${Math.abs(rounded).toFixed(1)}u`;
}

function LazyAppOverlays({ inClubApp }: { inClubApp: boolean }): React.JSX.Element {
  const { composerPick, shareTicket, cmdkOpen, betaPinOpen } = useModalOverlayState();
  const { requestFullShell } = usePlatformActions();
  const [cmdkMounted, setCmdkMounted] = useState(false);

  useSafeEffect(() => {
    if (!inClubApp || typeof window === "undefined") return undefined;
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        prepareCommandPalette();
      }
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [inClubApp]);

  useSafeEffect(() => {
    if (!inClubApp || cmdkPreloaded || typeof window === "undefined") return undefined;
    if (!canIdlePrefetchCommandPalette()) return undefined;
    let cancelled = false;
    let delayTimer: number | null = null;
    let idleHandle: number | null = null;
    let fallbackTimer: number | null = null;
    const run = () => {
      if (!cancelled && !cmdkPreloaded && canIdlePrefetchCommandPalette()) {
        prepareCommandPalette();
      }
    };
    const scheduleIdle = () => {
      if (cancelled || cmdkPreloaded) return;
      if (typeof window.requestIdleCallback === "function") {
        idleHandle = window.requestIdleCallback(run, { timeout: CMDK_IDLE_TIMEOUT_MS });
      } else {
        fallbackTimer = window.setTimeout(run, CMDK_IDLE_FALLBACK_MS);
      }
    };
    const armDelay = () => {
      if (cancelled || cmdkPreloaded || delayTimer !== null) return;
      delayTimer = window.setTimeout(scheduleIdle, CMDK_IDLE_DELAY_MS);
    };
    const waitForLoad = typeof document !== "undefined" && document.readyState !== "complete";
    if (waitForLoad) {
      window.addEventListener("load", armDelay, { once: true });
    } else {
      armDelay();
    }
    return () => {
      cancelled = true;
      if (waitForLoad) {
        window.removeEventListener("load", armDelay);
      }
      if (delayTimer !== null) {
        window.clearTimeout(delayTimer);
      }
      if (idleHandle !== null && typeof window.cancelIdleCallback === "function") {
        window.cancelIdleCallback(idleHandle);
      }
      if (fallbackTimer !== null) {
        window.clearTimeout(fallbackTimer);
      }
    };
  }, [inClubApp]);

  useSafeEffect(() => {
    if (!inClubApp || !cmdkOpen || typeof window === "undefined") return;
    prepareCommandPalette();
    let cancelled = false;
    let raf1: number | null = null;
    let raf2: number | null = null;
    let timer: number | null = null;
    const scheduleExtend = () => {
      timer = window.setTimeout(() => {
        if (!cancelled) requestFullShell();
      }, 280);
    };
    if (typeof window.requestAnimationFrame === "function") {
      raf1 = window.requestAnimationFrame(() => {
        if (cancelled) return;
        raf2 = window.requestAnimationFrame(() => {
          if (!cancelled) scheduleExtend();
        });
      });
    } else {
      scheduleExtend();
    }
    return () => {
      cancelled = true;
      if (raf1 !== null && typeof window.cancelAnimationFrame === "function") {
        window.cancelAnimationFrame(raf1);
      }
      if (raf2 !== null && typeof window.cancelAnimationFrame === "function") {
        window.cancelAnimationFrame(raf2);
      }
      if (timer !== null) {
        window.clearTimeout(timer);
      }
    };
  }, [inClubApp, cmdkOpen, requestFullShell]);

  useSafeEffect(() => {
    if (inClubApp && cmdkOpen && !cmdkMounted) {
      setCmdkMounted(true);
    }
  }, [inClubApp, cmdkOpen, cmdkMounted]);

  return (
    <PanelErrorBoundary
      variant="inline"
      title="No pudimos abrir el panel"
      resetKeys={[inClubApp, Boolean(composerPick), Boolean(shareTicket), cmdkOpen, betaPinOpen]}
    >
      <Suspense fallback={null}>
        {inClubApp && composerPick ? <LazyPickComposerModal /> : null}
        {inClubApp && shareTicket ? <LazyShareTicketModal /> : null}
        {inClubApp && (cmdkOpen || cmdkMounted) ? (
          <LazyCommandPaletteModal deferSecondaryOnMount />
        ) : null}
        {betaPinOpen ? <LazyBetaPinModal /> : null}
      </Suspense>
    </PanelErrorBoundary>
  );
}

function useDocumentTheme(): "dark" | "light" {
  const [theme, setTheme] = useState<"dark" | "light">("dark");
  useSafeEffect(() => {
    const root = document.documentElement;
    const read = () => setTheme(root.dataset.theme === "light" ? "light" : "dark");
    read();
    const obs = new MutationObserver(read);
    obs.observe(root, { attributes: true, attributeFilter: ["data-theme"] });
    window.addEventListener(THEME_CHANGE_EVENT, read);
    return () => {
      obs.disconnect();
      window.removeEventListener(THEME_CHANGE_EVENT, read);
    };
  }, []);
  return theme;
}

function applyTheme(next: "dark" | "light", syncServer = false): void {
  applyThemeMode(next, { persistStorage: true, syncServer });
}

function MenuSegment<T extends string>({
  labelledBy,
  value,
  onChange,
  options,
  dataAttr,
}: {
  labelledBy: string;
  value: T;
  onChange: (value: T) => void;
  options: ReadonlyArray<{ value: T; label: string; hint?: string; icon?: MaestroIconName }>;
  dataAttr?: string;
}): React.JSX.Element {
  return (
    <div
      className="pl-menu-seg"
      role="group"
      aria-labelledby={labelledBy}
      onKeyDown={(e) => {
        if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
        e.preventDefault();
        const i = options.findIndex((o) => o.value === value);
        const next = options[(i + (e.key === "ArrowRight" ? 1 : -1) + options.length) % options.length]!;
        onChange(next.value);
        const btn = e.currentTarget.querySelector<HTMLButtonElement>(`[data-value="${next.value}"]`);
        btn?.focus();
      }}
    >
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          data-value={o.value}
          aria-pressed={value === o.value}
          {...(dataAttr ? { [dataAttr]: o.value } : {})}
          onClick={() => onChange(o.value)}
        >
          {o.icon ? <MaestroIcon name={o.icon} size={14} /> : null}
          <span>{o.label}</span>
          {o.hint ? <small className="num">{o.hint}</small> : null}
        </button>
      ))}
    </div>
  );
}

function isClubAppRoute(path: string | undefined): boolean {
  return Boolean(path && (path === "/app" || path.startsWith("/app/")));
}

function FloatingQuickJumpBar({
  activePath,
}: {
  activePath?: string;
}): React.JSX.Element | null {
  const { rawDataset } = usePlatformDataset();
  const { allowRoleSimulation } = usePlatformAccountMeta();
  const { openBetaPin, navigateTo } = usePlatformActions();
  const [collapsed, setCollapsed] = useState<boolean>(true);
  const [clientPath, setClientPath] = useState<string>(activePath ?? "");

  useSafeEffect(() => {
    if (activePath) {
      setClientPath(activePath);
      return;
    }
    try {
      setClientPath(window.location.pathname);
    } catch (err) {
      void err;
    }
  }, [activePath]);

  const firstStudioHref = useMemo(() => {
    const firstUpcoming =
      rawDataset.games.find((g) => g.status !== "FT") ?? rawDataset.games[0];
    return firstUpcoming
      ? canonicalGameHref(firstUpcoming.league, firstUpcoming)
      : "/app";
  }, [rawDataset.games]);

  const items = useMemo(
    () => [
      { id: "landing", label: "1. Landing", href: "/" },
      { id: "signup", label: "2. Acceso $0", href: "/signup" },
      { id: "jornada", label: "3. Jornada", href: "/app" },
      { id: "picks", label: "4. Buscar picks", href: "/app/picks" },
      { id: "studio", label: "5. Estudio de Partido", href: firstStudioHref },
      { id: "parlays", label: "6. Parlays", href: "/app/parlays" },
      { id: "social", label: "7. Comunidad VIP", href: "/app/social" },
      { id: "tipster", label: "8. Portal Tipster", href: "/app/tipster" },
      { id: "referrals", label: "9. Referidos", href: "/app/account" },
      { id: "admin", label: "10. Admin", href: "/app/admin" },
    ],
    [firstStudioHref],
  );

  const handleJump = (targetHref: string) => {
    setClientPath(targetHref);
    if (targetHref.startsWith("/app") && rawDataset.isServerRedactedForVisitor) {
      openBetaPin(targetHref);
      return;
    }
    navigateTo(targetHref);
  };

  const isItemActive = (href: string, id: string) => {
    if (!clientPath) return false;
    if (id === "studio") {
      return clientPath.includes("/g/") || clientPath.includes("/games/");
    }
    return clientPath === href;
  };

  const effectivePath = activePath ?? clientPath;
  if (!allowRoleSimulation || !isClubAppRoute(effectivePath)) return null;

  return (
    <aside
      aria-label="Accesos rápidos"
      data-quick-jump-bar=""
      className="pl-quick-jump-bar glass-ring hidden lg:inline-flex lg:max-w-[calc(100vw-16rem)]"
    >
      {collapsed ? (
        <button
          type="button"
          className="seg-btn text-xs min-h-7 px-3 inline-flex items-center gap-1.5 font-bold"
          aria-expanded={false}
          aria-label="Accesos rápidos: mostrar"
          onClick={() => setCollapsed(false)}
        >
          <MaestroIcon name="sparkles" size={13} style={{ color: "var(--pl-brand)" }} />
          <span>Accesos rápidos</span>
          <MaestroIcon name="chevronRight" size={13} />
        </button>
      ) : (
        <>
          <span
            className="hidden xl:inline-flex items-center gap-1 pl-2 pr-1 text-[11px] font-extrabold shrink-0"
            style={{ color: "var(--pl-brand)" }}
          >
            <MaestroIcon name="sparkles" size={13} />
            <span>Accesos</span>
          </span>

          {items.map((item) => {
            const active = isItemActive(item.href, item.id);
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleJump(item.href)}
                data-active={active ? "true" : undefined}
                aria-current={active ? "page" : undefined}
                className="seg-btn text-[11px] min-h-7 px-2.5 shrink-0 whitespace-nowrap"
              >
                {item.label}
              </button>
            );
          })}

          <button
            type="button"
            className="pl-btn-glass rounded-full px-2 min-h-7 text-xs shrink-0"
            aria-expanded={true}
            aria-label="Ocultar accesos rápidos"
            onClick={() => setCollapsed(true)}
          >
            <MaestroIcon name="x" size={13} />
          </button>
        </>
      )}
    </aside>
  );
}

const StageMountedContext = createContext(false);
const ShellMountedContext = createContext(false);

export function AtmosphereStage(props: {
  children: React.ReactNode;
  activePath?: string;
}): React.JSX.Element {
  if (useContext(StageMountedContext)) return <>{props.children}</>;
  return (
    <StageMountedContext.Provider value>
      <AtmosphereStageImpl {...props} />
    </StageMountedContext.Provider>
  );
}

export interface ClubWorkspaceShellProps {
  activePath: string;
  children: React.ReactNode;
  initialHomeDay?: DaySelection;
  initialHomeToday?: string;
  initialHomeSport?: SportFilter;
  initialHomeLeague?: LeagueFilter;
}

export function ClubWorkspaceShell(props: ClubWorkspaceShellProps): React.JSX.Element {
  if (useContext(ShellMountedContext)) return <>{props.children}</>;
  return (
    <ShellMountedContext.Provider value>
      <ClubWorkspaceShellImpl {...props} />
    </ShellMountedContext.Provider>
  );
}

export function ClubLayoutShell({
  activePath,
  children,
}: {
  activePath: string;
  children: React.ReactNode;
}): React.JSX.Element {
  return (
    <AtmosphereStage activePath={activePath}>
      <ClubWorkspaceShell activePath={activePath}>{children}</ClubWorkspaceShell>
    </AtmosphereStage>
  );
}

function AtmosphereStageImpl({
  children,
  activePath,
}: {
  children: React.ReactNode;
  activePath?: string;
}): React.JSX.Element {
  const auraColors = useAuraColors();
  const [clientPath, setClientPath] = useState<string>(activePath ?? "");

  useSafeEffect(() => {
    if (activePath !== undefined) {
      setClientPath(activePath);
      return;
    }
    try {
      setClientPath(window.location.pathname);
    } catch (err) {
      void err;
    }
  }, [activePath]);

  const inClubApp = isClubAppRoute(activePath ?? clientPath);

  return (
    <EmblemSurfaceProvider surface={inClubApp ? "app" : "public"}>
      <div
        className="pl-stage"
        style={
          {
            "--home-color": auraColors[0],
            "--away-color": auraColors[1],
          } as React.CSSProperties
        }
      >
        <a className="skip-link" href="#main">
          Saltar al contenido principal
        </a>

        <div className="pl-atmo" aria-hidden="true">
          <div className="pl-atmo-canvas">
            <div className="pl-aura pl-aura--home" />
            <div className="pl-aura pl-aura--away" />
          </div>
          <div className="pl-atmo-scrim" />
        </div>

        <div className="relative z-10 pb-20 lg:pb-4">{children}</div>

        {inClubApp ? (
          <>
            <FloatingQuickJumpBar activePath={activePath} />
            {activePath !== "/app/parlays" ? <LazyParlayDockSlot /> : null}
            <LazyRoleSimulatorSlot activePath={activePath} />
          </>
        ) : null}
        <LazyAppOverlays inClubApp={inClubApp} />
        <NetworkAndSwBanners />
        <LazyToastViewportSlot />
      </div>
    </EmblemSurfaceProvider>
  );
}

export function PublicHeaderV4({
  activePath = "/",
}: {
  activePath?: string;
}): React.JSX.Element {
  const { viewerRole } = usePlatformAccountMeta();
  const { navigateTo } = usePlatformActions();

  const navItems = [
    { href: "/motores", label: "Motores" },
    { href: "/resultados", label: "Resultados" },
    { href: "/precio", label: "Precio" },
  ];

  return (
    <header className="sticky top-0 z-30 glass-nav-surface">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
        <div className="flex items-center gap-6">
          <a
            href="/"
            onClick={(e) => {
              e.preventDefault();
              navigateTo("/");
            }}
            className="inline-flex items-center gap-2 no-underline"
            aria-label="PitchLab, inicio"
          >
            <BrandLogo variant="horizontal" width={128} height={25} alt="PitchLab" />
          </a>

          <nav aria-label="Principal" className="hidden lg:flex items-center gap-1">
            {navItems.map((item) => {
              const active = activePath === item.href;
              return (
                <a
                  key={item.href}
                  href={item.href}
                  aria-current={active ? "page" : undefined}
                  onClick={(e) => {
                    e.preventDefault();
                    navigateTo(item.href);
                  }}
                  className="seg-btn"
                  data-active={active ? "true" : undefined}
                >
                  {item.label}
                </a>
              );
            })}
          </nav>
        </div>

        <div className="flex items-center gap-2">
          <ThemeToggle shape="pill" />

          {viewerRole !== "visitor" ? (
            <a
              href="/app"
              onClick={(e) => {
                e.preventDefault();
                navigateTo("/app");
              }}
              className="pl-btn-primary text-xs min-h-11 px-4 inline-flex items-center gap-1.5"
            >
              <span>Ir a la app</span>
              <MaestroIcon name="arrowRight" size={14} />
            </a>
          ) : (
            <>
              <a
                href="/login"
                onClick={(e) => {
                  e.preventDefault();
                  navigateTo("/login");
                }}
                className="pl-btn-glass text-xs min-h-11 px-3.5"
              >
                Entrar
              </a>
              <a
                href="/signup"
                onClick={(e) => {
                  e.preventDefault();
                  navigateTo("/signup");
                }}
                className="pl-btn-primary text-xs min-h-11 px-4 inline-flex items-center gap-1.5"
              >
                <span>Probar 7 días</span>
              </a>
            </>
          )}
        </div>
      </div>

      <nav
        aria-label="Secciones públicas móvil"
        className="lg:hidden flex items-center gap-1 px-4 pb-2.5 overflow-x-auto"
      >
        {navItems.map((item) => {
          const active = activePath === item.href;
          return (
            <a
              key={item.href}
              href={item.href}
              aria-current={active ? "page" : undefined}
              onClick={(e) => {
                e.preventDefault();
                navigateTo(item.href);
              }}
              className="seg-btn text-xs"
              data-active={active ? "true" : undefined}
            >
              {item.label}
            </a>
          );
        })}
      </nav>
    </header>
  );
}

export const PublicGlassHeader = PublicHeaderV4;

export function PublicFooterV4(): React.JSX.Element {
  const { navigateTo } = usePlatformActions();

  return (
    <footer className="relative z-10 mt-16 hairline-t py-10 px-4 sm:px-6">
      <div className="max-w-7xl mx-auto flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
        <div className="space-y-2 max-w-xl">
          <BrandLogo variant="horizontal" width={120} height={24} alt="PitchLab" lazy />
          <p className="m-0 text-xs" style={{ color: "var(--pl-text-muted)" }}>
            Información para decidir, no una garantía. PitchLab no acepta apuestas. Solo mayores de
            18.
          </p>
        </div>

        <nav aria-label="Pie" className="flex flex-wrap items-center gap-4 text-xs font-semibold">
          <a
            href="/motores"
            onClick={(e) => {
              e.preventDefault();
              navigateTo("/motores");
            }}
            className="no-underline hover:underline"
          >
            Motores
          </a>
          <a
            href="/resultados"
            onClick={(e) => {
              e.preventDefault();
              navigateTo("/resultados");
            }}
            className="no-underline hover:underline"
          >
            Resultados
          </a>
          <a
            href="/precio"
            onClick={(e) => {
              e.preventDefault();
              navigateTo("/precio");
            }}
            className="no-underline hover:underline"
          >
            Precio
          </a>
          <a href="/legal/terminos" className="no-underline hover:underline">
            Términos
          </a>
          <a href="/legal/privacidad" className="no-underline hover:underline">
            Aviso de privacidad
          </a>
          <a href="/legal/juego-responsable" className="no-underline hover:underline">
            Juego responsable
          </a>
          <a href="/legal/creditos" className="no-underline hover:underline">
            Créditos de datos
          </a>
        </nav>
      </div>
    </footer>
  );
}

interface PrimaryNavItem {
  href: string;
  label: string;
  icon: MaestroIconName;
  badgeKind?: "parlay" | "journal";
}

const PRIMARY_NAV_ITEMS: readonly PrimaryNavItem[] = [
  { href: "/app", label: "Hoy", icon: "calendar" },
  { href: "/app/picks", label: "Picks", icon: "target-picks" },
  { href: "/app/parlays", label: "Parlays", icon: "layers", badgeKind: "parlay" },
  { href: "/app/social", label: "Comunidad", icon: "users" },
  { href: "/app/lab", label: "Mi récord", icon: "ticket", badgeKind: "journal" },
];

const PICKS_SECTION_PATHS: ReadonlySet<string> = new Set([
  "/app/picks",
  "/app/props",
  "/app/momios",
  "/app/historial",
]);

function isPrimaryNavActive(itemHref: string, normalizedPath: string): boolean {
  if (itemHref === "/app/picks") {
    return PICKS_SECTION_PATHS.has(normalizedPath);
  }
  return normalizedPath === itemHref;
}

export const ACCOUNT_TAB_EVENT = "pl-account-tab";

interface ProfileMenuItem {
  href: string;
  label: string;
  icon: MaestroIconName;
  accountTab?: "referrals" | "plan" | "prefs" | "cfdi";
  trail?: React.ReactNode;
}
interface ProfileMenuGroup {
  label: string;
  items: ProfileMenuItem[];
}

const CLUB_FOOTER_LINKS = [
  { href: "/motores", label: "Motores" },
  { href: "/resultados", label: "Resultados" },
  { href: "/precio", label: "Precio" },
  { href: "/legal/terminos", label: "Términos" },
  { href: "/legal/privacidad", label: "Privacidad" },
  { href: "/legal/juego-responsable", label: "Juego responsable" },
  { href: "/legal/creditos", label: "Créditos de datos" },
] as const;

const ClubFooter = memo(function ClubFooter(): React.JSX.Element {
  const { navigateTo } = usePlatformActions();
  return (
    <footer className="pl-club-footer">
      <span>
        © {new Date().getFullYear()} PitchLab · Para mayores de 18 años. No somos casa de apuestas.
      </span>
      <nav aria-label="Enlaces del pie">
        {CLUB_FOOTER_LINKS.map((l) => (
          <a
            key={l.href}
            href={l.href}
            onClick={(e) => {
              e.preventDefault();
              navigateTo(l.href);
            }}
          >
            {l.label}
          </a>
        ))}
      </nav>
    </footer>
  );
});

interface ProfileMenuBodyProps {
  readonly activePath: string;
  readonly normalizedPath: string;
  readonly profileMenuId: string;
  readonly ownHandle: string;
  readonly profileHandle: string;
  readonly profileAvatarUrl: string | null;
  readonly showProfileAvatarImg: boolean;
  readonly profileInitials: string;
  readonly profileGrad: string;
  readonly onAvatarError: () => void;
  readonly onClose: () => void;
}

const ProfileMenuBody = memo(function ProfileMenuBody({
  activePath,
  normalizedPath,
  profileMenuId,
  ownHandle,
  profileHandle,
  profileAvatarUrl,
  showProfileAvatarImg,
  profileInitials,
  profileGrad,
  onAvatarError,
  onClose,
}: ProfileMenuBodyProps): React.JSX.Element {
  const {
    viewerRole,
    allowRoleSimulation,
    viewerIdentity,
    hasAccountSession,
    hasAccountSessionAuth,
    upgradeHref,
  } = usePlatformAccountMeta();
  const { oddsFormat } = usePlatformDisplayPrefs();
  const { setViewerRole, logoutSession, navigateTo, prefetchRoute, setOddsFormat } =
    usePlatformActions();
  const journal = useJournalEntries();
  const docTheme = useDocumentTheme();

  const ownProfileHref = `/app/u/${ownHandle}`;
  const ownRecord = useMemo(() => summarizeHeaderRecord(journal), [journal]);
  const showHeaderRecord =
    (viewerRole !== "tipster" || Boolean(viewerIdentity)) && ownRecord.settled > 0;
  const showHeaderOpen =
    (viewerRole !== "tipster" || Boolean(viewerIdentity)) && ownRecord.open > 0;
  const roleLabel =
    viewerRole === "tipster" ? "Tipster verificado" : viewerRole === "admin" ? "Admin" : "Socio";
  const profileSubline = viewerIdentity
    ? [viewerIdentity.displayName.trim(), roleLabel].filter(Boolean).join(" · ")
    : viewerRole === "tipster"
      ? "Sofía Méndez · Tipster verificado"
      : roleLabel;

  const profileMenuGroups = useMemo(() => {
    if (viewerRole === "visitor") {
      return [
        {
          label: "Ayuda",
          items: [
            { href: "/app/tech", label: "Cómo calculamos", icon: "cpu" },
            {
              href: "/app/juego-responsable",
              label: "Juego responsable",
              icon: "responsible-play",
            },
          ],
        },
      ] satisfies ProfileMenuGroup[];
    }
    const groups: ProfileMenuGroup[] = [
      {
        label: "Tu cuenta",
        items: [
          {
            href: "/app/account?tab=plan",
            label: "Mi plan Ultra",
            icon: "crown",
            accountTab: "plan",
          },
          {
            href: "/app/account?tab=referrals",
            label: "Invitar amigos",
            icon: "gift",
            accountTab: "referrals",
          },
          {
            href: "/app/account?tab=prefs",
            label: "Preferencias",
            icon: "settings",
            accountTab: "prefs",
          },
        ],
      },
    ];
    const roleItems: ProfileMenuItem[] = [];
    if (viewerRole === "tipster" || viewerRole === "admin") {
      roleItems.push({ href: "/app/tipster", label: "Portal tipster", icon: "star" });
    }
    if (viewerRole === "admin") {
      roleItems.push({ href: "/app/admin", label: "Consola", icon: "chart" });
    }
    if (roleItems.length > 0) groups.push({ label: "Herramientas", items: roleItems });
    groups.push({
      label: "Ayuda",
      items: [
        { href: "/app/tech", label: "Cómo calculamos", icon: "cpu" },
        {
          href: "/app/juego-responsable",
          label: "Juego responsable",
          icon: "responsible-play",
        },
      ],
    });
    return groups;
  }, [viewerRole]);

  return (
    <>
      {viewerRole === "visitor" && hasAccountSession && viewerIdentity ? (
        <div className="pl-profile-menu-head pl-profile-menu-head--visitor">
          <div className="flex items-start gap-3">
            <UserAvatar
              initials={viewerIdentity.initials}
              gradVar={profileGrad}
              avatarUrl={viewerIdentity.avatarUrl}
              size={40}
              loading="lazy"
              fetchPriority="low"
              className="pl-acct-avatar text-xs overflow-hidden"
            />
            <div className="min-w-0 flex-1">
              <strong className="pl-profile-menu-name" title={viewerIdentity.displayName}>
                {viewerIdentity.displayName}
              </strong>
              <span className="pl-profile-menu-sub">
                {[
                  viewerIdentity.handle ? `@${viewerIdentity.handle}` : "",
                  "Prueba finalizada",
                  "SIN PASE",
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </span>
            </div>
          </div>
          <div className="pl-profile-menu-ctas">
            <a
              href={upgradeHref}
              className="pl-profile-menu-cta pl-profile-menu-cta--primary"
              onClick={(e) => {
                e.preventDefault();
                onClose();
                navigateTo(upgradeHref);
              }}
            >
              Activar Pase Ultra
            </a>
            <a
              href="/app/account"
              className="pl-profile-menu-cta"
              onClick={(e) => {
                e.preventDefault();
                onClose();
                navigateTo("/app/account");
              }}
            >
              Mi cuenta
            </a>
          </div>
        </div>
      ) : viewerRole === "visitor" ? (
        <div className="pl-profile-menu-head pl-profile-menu-head--visitor">
          <div className="flex items-center gap-3">
            <span className="pl-acct-avatar pl-acct-avatar--empty size-10" aria-hidden="true">
              <MaestroIcon name="sparkles" size={18} />
            </span>
            <div className="min-w-0">
              <strong className="pl-profile-menu-name">Estás de visita</strong>
              <span className="pl-profile-menu-sub">Crea tu cuenta para registrar picks y seguir socios.</span>
            </div>
          </div>
          <div className="pl-profile-menu-ctas">
            <a
              href="/signup"
              className="pl-profile-menu-cta pl-profile-menu-cta--primary"
              onClick={(e) => {
                e.preventDefault();
                onClose();
                navigateTo("/signup");
              }}
            >
              Hazte socio
            </a>
            <a
              href="/login"
              className="pl-profile-menu-cta"
              onClick={(e) => {
                e.preventDefault();
                onClose();
                navigateTo("/login");
              }}
            >
              Entrar
            </a>
          </div>
        </div>
      ) : (
        <a
          href={ownProfileHref}
          className="pl-profile-menu-head pl-profile-menu-head--link"
          aria-current={normalizedPath === ownProfileHref ? "page" : undefined}
          onPointerEnter={() => prefetchRoute(ownProfileHref)}
          onTouchStart={() => prefetchRoute(ownProfileHref)}
          onClick={(e) => {
            e.preventDefault();
            onClose();
            navigateTo(ownProfileHref);
          }}
        >
          <span
            className="pl-acct-avatar size-10 text-xs"
            style={{ background: profileGrad }}
            aria-hidden="true"
          >
            {showProfileAvatarImg ? (
              <ProgressiveImage
                src={profileAvatarUrl!}
                alt=""
                width={40}
                height={40}
                loading="lazy"
                fetchPriority="low"
                decoding="async"
                className="pl-avatar-img"
                onError={onAvatarError}
              />
            ) : (
              profileInitials
            )}
          </span>
          <div className="min-w-0 flex-1">
            <div className="pl-profile-menu-name">
              <span className="truncate min-w-0" title={profileHandle}>
                {profileHandle}
              </span>
              {viewerRole === "tipster" ? <VerifiedBadge size={15} /> : null}
              <UltraTag />
            </div>
            <span className="pl-profile-menu-sub">{profileSubline}</span>
            {showHeaderRecord || showHeaderOpen ? (
              <span className="pl-profile-menu-head-record num">
                {showHeaderRecord ? (
                  <>
                    <span className={ownRecord.netUnits >= 0 ? "pl-tone-pos" : "pl-tone-neg"}>
                      {formatHeaderUnits(ownRecord.netUnits)}
                    </span>
                    <small>
                      {ownRecord.won} de {ownRecord.settled}
                    </small>
                  </>
                ) : null}
                {showHeaderOpen ? (
                  <span className="pl-profile-menu-count">
                    <i aria-hidden="true" />
                    {ownRecord.open} {ownRecord.open === 1 ? "abierto" : "abiertos"}
                  </span>
                ) : null}
              </span>
            ) : (
              <span className="pl-profile-menu-head-record">Ver perfil</span>
            )}
          </div>
          <MaestroIcon
            name="chevronRight"
            size={15}
            className="pl-profile-menu-head-chevron"
          />
        </a>
      )}

      {profileMenuGroups.map((group) => (
        <nav key={group.label} className="pl-profile-menu-group" aria-label={group.label}>
          {group.items.map((item) => (
            <a
              key={item.href}
              href={item.href}
              aria-current={activePath === item.href ? "page" : undefined}
              onClick={(e) => {
                e.preventDefault();
                onClose();
                if (item.accountTab) {
                  window.dispatchEvent(
                    new CustomEvent(ACCOUNT_TAB_EVENT, { detail: item.accountTab }),
                  );
                }
                navigateTo(item.href);
              }}
            >
              <MaestroIcon name={item.icon} size={17} />
              <span>{item.label}</span>
              {item.trail ?? null}
            </a>
          ))}
        </nav>
      ))}

      <div className="pl-profile-menu-group pl-profile-menu-settings">
        <div className="pl-profile-menu-setting">
          <span id={`${profileMenuId}-odds`}>Momio</span>
          <MenuSegment<OddsFormat>
            labelledBy={`${profileMenuId}-odds`}
            value={oddsFormat}
            onChange={setOddsFormat}
            options={[
              { value: "american", label: "Americano", hint: "−150" },
              { value: "decimal", label: "Decimal", hint: "1.67" },
            ]}
          />
        </div>
        <div className="pl-profile-menu-setting">
          <span id={`${profileMenuId}-theme`}>Tema</span>
          <MenuSegment<"dark" | "light">
            labelledBy={`${profileMenuId}-theme`}
            value={docTheme}
            onChange={(next) => applyTheme(next, hasAccountSessionAuth)}
            dataAttr="data-theme-option"
            options={[
              { value: "dark", label: "Oscuro", icon: "moon" },
              { value: "light", label: "Claro", icon: "sun" },
            ]}
          />
        </div>
        {allowRoleSimulation ? (
          <div className="pl-profile-menu-setting pl-profile-menu-setting--mobile-only">
            <span id={`${profileMenuId}-role`}>Rol</span>
            <MenuSegment<ViewerRole>
              labelledBy={`${profileMenuId}-role`}
              value={viewerRole}
              onChange={setViewerRole}
              options={[
                { value: "visitor", label: "Visita" },
                { value: "member", label: "Socio" },
                { value: "tipster", label: "Tipster" },
                { value: "admin", label: "Admin" },
              ]}
            />
          </div>
        ) : null}
      </div>

      {viewerRole !== "visitor" ? (
        <div className="pl-profile-menu-group pl-profile-menu-foot">
          <button
            type="button"
            className="pl-profile-menu-logout"
            onClick={() => {
              onClose();
              void logoutSession();
            }}
          >
            <MaestroIcon name="logout" size={17} />
            <span>Salir</span>
          </button>
        </div>
      ) : null}
    </>
  );
});

const ProfileMenuControl = memo(function ProfileMenuControl({
  activePath,
  normalizedPath,
}: {
  readonly activePath: string;
  readonly normalizedPath: string;
}): React.JSX.Element {
  const { viewerRole, viewerIdentity } = usePlatformAccountMeta();
  const profileTriggerRef = useRef<HTMLButtonElement>(null);
  const profileMenuRef = useRef<HTMLDivElement>(null);
  const profileMenuId = `pl-profile-menu${useId().replace(/:/g, "")}`;
  const [profileMenuOpen, setProfileMenuOpen] = useState<boolean>(false);
  const [profileMenuPrewarmed, setProfileMenuPrewarmed] = useState<boolean>(false);
  const [brokenAvatarUrl, setBrokenAvatarUrl] = useState<string | null>(null);
  const positionedRef = useRef<boolean>(false);

  const syncMenuPosition = useCallback(() => {
    if (typeof window === "undefined" || window.innerWidth < 768) return;
    const trigger = profileTriggerRef.current;
    const menu = profileMenuRef.current;
    if (!trigger || !menu) return;
    const rect = trigger.getBoundingClientRect();
    const clientWidth = document.documentElement.clientWidth;
    menu.style.setProperty("--menu-top", `${rect.bottom + 8}px`);
    menu.style.setProperty("--menu-right", `${Math.max(8, clientWidth - rect.right)}px`);
    positionedRef.current = true;
  }, []);

  useSafeEffect(() => {
    const trigger = profileTriggerRef.current;
    if (!profileMenuOpen || !trigger || typeof window === "undefined") return;
    let rafHandle: number | null = null;
    const scheduleSync = () => {
      if (rafHandle !== null) return;
      if (typeof window.requestAnimationFrame === "function") {
        rafHandle = window.requestAnimationFrame(() => {
          rafHandle = null;
          syncMenuPosition();
        });
      } else {
        syncMenuPosition();
      }
    };
    const observer = typeof ResizeObserver === "function" ? new ResizeObserver(scheduleSync) : null;
    observer?.observe(trigger);
    window.addEventListener("resize", scheduleSync, { passive: true });
    return () => {
      observer?.disconnect();
      window.removeEventListener("resize", scheduleSync);
      if (rafHandle !== null && typeof window.cancelAnimationFrame === "function") {
        window.cancelAnimationFrame(rafHandle);
      }
    };
  }, [profileMenuOpen, syncMenuPosition]);

  useSafeEffect(() => {
    const menu = profileMenuRef.current;
    if (!menu) return;
    const onToggle = (e: Event) => {
      const nextOpen = (e as ToggleEvent).newState === "open";
      if (nextOpen) {
        ensureLazyCss("profile-menu");
        setProfileMenuPrewarmed(true);
      } else {
        positionedRef.current = false;
      }
      setProfileMenuOpen(nextOpen);
      if (nextOpen && !positionedRef.current && typeof window !== "undefined") {
        if (typeof window.requestAnimationFrame === "function") {
          window.requestAnimationFrame(syncMenuPosition);
        } else {
          syncMenuPosition();
        }
      }
    };
    menu.addEventListener("beforetoggle", onToggle);
    menu.addEventListener("toggle", onToggle);
    return () => {
      menu.removeEventListener("beforetoggle", onToggle);
      menu.removeEventListener("toggle", onToggle);
    };
  }, [syncMenuPosition]);

  const closeProfileMenu = useCallback(() => {
    try {
      profileMenuRef.current?.hidePopover();
    } catch (err) {
      void err;
    }
  }, []);

  const onProfileMenuKeyDown = useCallback((e: React.KeyboardEvent<HTMLDivElement>) => {
    if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(e.key)) return;
    const items = Array.from(
      e.currentTarget.querySelectorAll<HTMLElement>(
        "a.pl-profile-menu-head, .pl-profile-menu-group a, .pl-profile-menu-logout, .pl-profile-menu-cta",
      ),
    );
    if (items.length === 0) return;
    e.preventDefault();
    const i = items.indexOf(document.activeElement as HTMLElement);
    const next =
      e.key === "Home"
        ? 0
        : e.key === "End"
          ? items.length - 1
          : i < 0
            ? 0
            : (i + (e.key === "ArrowDown" ? 1 : -1) + items.length) % items.length;
    items[next]?.focus();
  }, []);

  const profileSheetSwipe = useSheetSwipeDismiss({
    onDismiss: closeProfileMenu,
    disabled: false,
    scrollContainerRef: profileMenuRef,
    dragHandleSelector: ".pl-sheet-drag-zone",
  });

  const ownHandle = ownHandleFor(viewerIdentity, viewerRole);
  const profileHandle = `@${ownHandle}`;
  const profileAvatarUrl = viewerIdentity?.avatarUrl ?? null;
  const profileAvatarPreset = parseAvatarPresetRef(profileAvatarUrl);
  const showProfileAvatarImg = Boolean(
    profileAvatarUrl && !profileAvatarPreset && brokenAvatarUrl !== profileAvatarUrl,
  );
  const profileInitials = viewerIdentity?.initials ?? (viewerRole === "tipster" ? "SM" : "SP");
  const profileGrad = profileAvatarPreset
    ? getAvatarPreset(profileAvatarPreset).background
    : viewerRole === "tipster"
      ? "var(--avatar-grad-1)"
      : "var(--avatar-grad-2)";

  const handleAvatarError = useCallback(() => {
    setBrokenAvatarUrl(profileAvatarUrl);
  }, [profileAvatarUrl]);

  const prepareProfileMenu = useCallback(() => {
    ensureLazyCss("profile-menu");
    setProfileMenuPrewarmed(true);
    if (!positionedRef.current) {
      syncMenuPosition();
    }
  }, [syncMenuPosition]);

  return (
    <>
      <button
        ref={profileTriggerRef}
        type="button"
        popoverTarget={profileMenuId}
        className="pl-btn-glass pl-profile-chip"
        aria-haspopup="dialog"
        aria-expanded={profileMenuOpen}
        data-profile-menu-trigger=""
        onPointerEnter={prepareProfileMenu}
        onPointerDown={prepareProfileMenu}
        onFocus={prepareProfileMenu}
      >
        {viewerRole === "visitor" ? (
          <>
            <span className="sr-only">Menú de cuenta, </span>
            <span className="pl-profile-chip-label">Entrar</span>
          </>
        ) : (
          <>
            <span className="sr-only">{`Menú de ${profileHandle}`}</span>
            <span
              className="pl-acct-avatar size-7 text-[10px]"
              style={{ background: profileGrad }}
              aria-hidden="true"
            >
              {showProfileAvatarImg ? (
                <ProgressiveImage
                  src={profileAvatarUrl!}
                  alt=""
                  width={28}
                  height={28}
                  decoding="async"
                  className="pl-avatar-img"
                  onError={handleAvatarError}
                />
              ) : (
                profileInitials
              )}
            </span>
            <span className="hidden sm:inline lg:hidden xl:inline font-bold truncate max-w-[92px]" aria-hidden="true">{profileHandle}</span>
            <span className="hidden xl:inline-flex" aria-hidden="true">
              <UltraTag />
            </span>
          </>
        )}
        <MaestroIcon name="chevronDown" size={14} className="pl-profile-chip-chevron" />
      </button>

      <div
        id={profileMenuId}
        ref={profileMenuRef}
        popover="auto"
        className="pl-profile-menu"
        role="dialog"
        aria-label="Menú de tu cuenta"
        onKeyDown={onProfileMenuKeyDown}
        style={profileSheetSwipe.sheetStyle}
        {...profileSheetSwipe.handleProps}
      >
        <div className="pl-profile-menu-sheet-top pl-sheet-drag-zone">
          <span className="pl-profile-menu-grab" aria-hidden="true" />
          <button
            type="button"
            className="pl-profile-menu-close"
            aria-label="Cerrar menú de tu cuenta"
            onClick={closeProfileMenu}
          >
            <MaestroIcon name="x" size={16} />
          </button>
        </div>
        {profileMenuOpen || profileMenuPrewarmed ? (
          <ProfileMenuBody
            activePath={activePath}
            normalizedPath={normalizedPath}
            profileMenuId={profileMenuId}
            ownHandle={ownHandle}
            profileHandle={profileHandle}
            profileAvatarUrl={profileAvatarUrl}
            showProfileAvatarImg={showProfileAvatarImg}
            profileInitials={profileInitials}
            profileGrad={profileGrad}
            onAvatarError={handleAvatarError}
            onClose={closeProfileMenu}
          />
        ) : null}
      </div>
    </>
  );
});

function ClubWatermarkLayer({ label, handle }: { label: string; handle: string | null }): null {
  useSafeEffect(() => {
    const onCopy = (e: ClipboardEvent) => {
      const selection = window.getSelection()?.toString() ?? "";
      if (selection.trim().length < 12 || !e.clipboardData) return;
      const anchor = window.getSelection()?.anchorNode;
      const el = anchor instanceof Element ? anchor : anchor?.parentElement;
      if (!el?.closest("#main") || el.closest("input, textarea, [contenteditable='true']")) return;
      const credit = handle ? `\n\n— Visto en PitchLab por ${handle}` : "\n\n— Visto en PitchLab";
      e.clipboardData.setData("text/plain", `${selection}${credit}${encodeForensicTag(label)}`);
      e.preventDefault();
    };
    document.addEventListener("copy", onCopy);
    return () => document.removeEventListener("copy", onCopy);
  }, [label, handle]);

  return null;
}

function NavCountBadge({
  kind,
  slot,
}: {
  readonly kind: "parlay" | "journal";
  readonly slot: "desktop" | "mobile-glyph" | "mobile-sr";
}): React.JSX.Element | null {
  return kind === "parlay" ? (
    <NavParlayBadge slot={slot} />
  ) : (
    <NavJournalBadge slot={slot} />
  );
}

function renderNavCount(
  count: number,
  brand: boolean,
  slot: "desktop" | "mobile-glyph" | "mobile-sr",
): React.JSX.Element | null {
  if (count <= 0) return null;
  if (slot === "desktop") {
    return (
      <>
        <span
          className={`pl-header-nav-badge num ${brand ? "pl-header-nav-badge--brand" : ""}`.trim()}
          aria-hidden="true"
        >
          {count}
        </span>
        <span className="sr-only"> ({count})</span>
      </>
    );
  }
  if (slot === "mobile-glyph") {
    return (
      <span
        className={`pl-mobile-dock-badge num ${brand ? "is-brand" : ""}`.trim()}
        aria-hidden="true"
      >
        {count}
      </span>
    );
  }
  return <span className="sr-only"> ({count})</span>;
}

function NavParlayBadge({
  slot,
}: {
  readonly slot: "desktop" | "mobile-glyph" | "mobile-sr";
}): React.JSX.Element | null {
  const { parlayLegs } = useParlayState();
  return renderNavCount(parlayLegs.length, true, slot);
}

function NavJournalBadge({
  slot,
}: {
  readonly slot: "desktop" | "mobile-glyph" | "mobile-sr";
}): React.JSX.Element | null {
  const journal = useJournalEntries();
  return renderNavCount(journal.length, false, slot);
}

function MobileParlaySheetSlot(): React.JSX.Element | null {
  const { parlayLegs } = useParlayState();
  if (parlayLegs.length === 0) return null;
  return (
    <PanelErrorBoundary
      variant="inline"
      title="No pudimos abrir el boleto móvil"
      resetKeys={[parlayLegs.length]}
    >
      <Suspense fallback={null}>
        <LazyMobileParlaySheet />
      </Suspense>
    </PanelErrorBoundary>
  );
}

function HomeLogoLink(): React.JSX.Element {
  const homeNav = useOptionalHomeNavFilter();
  const { navigateTo } = usePlatformActions();
  return (
    <a
      href="/app"
      onClick={(e) => {
        e.preventDefault();
        homeNav?.resetFilters();
        navigateTo("/app");
      }}
      className="pl-header-logo inline-flex items-center gap-2 no-underline shrink-0 min-h-11"
      aria-label="PitchLab Inicio"
    >
      <BrandLogo variant="horizontal" width={120} height={24} alt="" />
    </a>
  );
}

function CmdKSearchButton(): React.JSX.Element {
  const { setCmdkOpen } = usePlatformActions();
  const [isApplePlatform, setIsApplePlatform] = useState(false);
  useSafeEffect(() => {
    const plat = typeof navigator !== "undefined" ? `${navigator.platform} ${navigator.userAgent}` : "";
    if (/Mac|iPhone|iPad|iPod/i.test(plat)) {
      setIsApplePlatform(true);
    }
  }, []);
  return (
    <button
      type="button"
      className="pl-btn-glass pl-header-search text-[13px] min-h-11 px-2.5 sm:px-3 inline-flex items-center justify-between gap-2"
      aria-keyshortcuts={isApplePlatform ? "Meta+K" : "Control+K"}
      aria-haspopup="dialog"
      onPointerEnter={prepareCommandPalette}
      onPointerDown={prepareCommandPalette}
      onFocus={prepareCommandPalette}
      onClick={() => {
        prepareCommandPalette();
        setCmdkOpen(true);
      }}
    >
      <span className="sr-only">Buscar partido, liga o @socio</span>
      <span className="inline-flex items-center gap-1.5 sm:gap-2 min-w-0 sm:flex-1 overflow-hidden" style={{ color: "var(--pl-text-secondary)" }} aria-hidden="true">
        <MaestroIcon name="search" size={16} className="shrink-0" />
        <span className="hidden sm:inline">Buscar</span>
        <span className="pl-header-search-short sm:hidden font-semibold whitespace-nowrap">Buscar</span>
      </span>
      <span className="pl-header-kbd-group items-center shrink-0" aria-hidden="true">
        <kbd className="pl-header-kbd" aria-hidden="true">
          {isApplePlatform ? <MaestroIcon name="command" size={11} /> : "Ctrl"}
        </kbd>
        <kbd className="pl-header-kbd pl-header-kbd--key" aria-hidden="true">K</kbd>
      </span>
    </button>
  );
}

const HomeShellSportBand = memo(function HomeShellSportBand({
  isHomeRoute,
  initialHomeDay,
  initialHomeToday,
  initialHomeSport,
  initialHomeLeague,
  onLeaguesOpenChange,
}: {
  readonly isHomeRoute: boolean;
  readonly initialHomeDay?: DaySelection;
  readonly initialHomeToday?: string;
  readonly initialHomeSport: SportFilter;
  readonly initialHomeLeague: LeagueFilter;
  readonly onLeaguesOpenChange: (open: boolean) => void;
}): React.JSX.Element {
  const { dataset } = usePlatformDataset();
  const { favoriteLeagues, userTimezone } = usePlatformDisplayPrefs();
  const homeNav = useOptionalHomeNavFilter();
  const homeToday = homeNav?.todayOverride ?? initialHomeToday ?? todayId(userTimezone || "America/Mexico_City");
  const homeChosenDay = homeNav?.chosenDay ?? initialHomeDay ?? null;
  const homeActiveDay = isHomeRoute
    ? resolveHomeDay(dataset.games, homeChosenDay, homeToday)
    : "";
  const homeSport: SportFilter = homeNav?.hasExplicitSport ? homeNav.sport : initialHomeSport;
  const homeLeague: LeagueFilter =
    homeNav && (homeNav.hasExplicitSport || homeNav.league !== ALL)
      ? homeNav.league
      : initialHomeLeague;
  const homeDayGames = useMemo(
    () => (isHomeRoute ? gamesForSelection(dataset.games, homeActiveDay, homeToday) : []),
    [isHomeRoute, dataset.games, homeActiveDay, homeToday],
  );
  const homeSportGames = useMemo(
    () =>
      homeSport === ALL
        ? homeDayGames
        : homeDayGames.filter((g) => matchesSportFilter(g, homeSport)),
    [homeDayGames, homeSport],
  );
  const homeSportLeagues = useMemo(
    () =>
      isHomeRoute
        ? buildHomeSportLeagues(dataset.leagues, dataset.games, homeDayGames, homeSport, homeToday)
        : [],
    [isHomeRoute, dataset.leagues, dataset.games, homeDayGames, homeSport, homeToday],
  );
  const hasLeaguesOpen = Boolean(
    isHomeRoute && homeNav && homeSport !== ALL && homeSportLeagues.length > 1,
  );
  useSafeEffect(() => {
    onLeaguesOpenChange(hasLeaguesOpen);
  }, [hasLeaguesOpen, onLeaguesOpenChange]);

  const activeLeagueSnapshot = useMemo(
    () =>
      hasLeaguesOpen
        ? {
            sport: homeSport,
            leagues: homeSportLeagues,
            count: homeSportGames.length,
            league: homeLeague,
          }
        : null,
    [hasLeaguesOpen, homeSport, homeSportLeagues, homeSportGames.length, homeLeague],
  );
  const [lastLeaguesSnapshot, setLastLeaguesSnapshot] = useState(activeLeagueSnapshot);

  useSafeEffect(() => {
    if (activeLeagueSnapshot) {
      setLastLeaguesSnapshot(activeLeagueSnapshot);
      return;
    }
    const id = window.setTimeout(() => setLastLeaguesSnapshot(null), 300);
    return () => window.clearTimeout(id);
  }, [activeLeagueSnapshot]);

  const displayedLeagues = activeLeagueSnapshot ?? lastLeaguesSnapshot;

  return (
    <>
      {isHomeRoute ? (
        <div className="pl-header-sportband">
          <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-7">
            {homeNav ? (
              <HomeSportStrip
                dayGames={homeDayGames}
                sport={homeSport}
                onSelectSport={homeNav.pickSport}
                variant="header"
                scrollToTopOnSelect
              />
            ) : (
              <div className="h-[44px]" aria-hidden="true" />
            )}
          </div>
        </div>
      ) : null}

      {homeNav ? (
        <div
          className="pl-header-leagueband"
          data-open={hasLeaguesOpen ? "true" : "false"}
          aria-hidden={!hasLeaguesOpen || undefined}
          inert={!hasLeaguesOpen ? true : undefined}
        >
          <div className="pl-header-leagueband-inner">
            {displayedLeagues ? (
              <div
                key={displayedLeagues.sport}
                className="pl-header-leagueband-content max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-7"
              >
                <HomeLeagueStrip
                  leagues={displayedLeagues.leagues}
                  sportDayGamesCount={displayedLeagues.count}
                  league={displayedLeagues.league}
                  onSelectLeague={homeNav.setLeague}
                  favoriteLeagues={favoriteLeagues}
                />
              </div>
            ) : null}
          </div>
        </div>
      ) : null}
    </>
  );
});

function ClubWorkspaceShellImpl({
  activePath,
  children,
  initialHomeDay,
  initialHomeToday,
  initialHomeSport = ALL,
  initialHomeLeague = ALL,
}: ClubWorkspaceShellProps): React.JSX.Element {
  const { viewerRole, viewerIdentity } = usePlatformAccountMeta();
  const { navigateTo, prefetchRoute } = usePlatformActions();
  const normalizedPath = (activePath.split(/[?#]/, 1)[0] ?? "/").replace(/\/+$/, "") || "/";
  const isHomeRoute = normalizedPath === "/app";
  const isDetailRoute =
    normalizedPath.includes("/g/") ||
    normalizedPath.includes("/games/") ||
    normalizedPath.includes("/t/") ||
    normalizedPath.includes("/team/") ||
    normalizedPath.includes("/p/") ||
    normalizedPath.includes("/player/") ||
    normalizedPath.includes("/r/") ||
    normalizedPath.startsWith("/app/u/");
  const shellContext: "home" | "detail" | "section" = isHomeRoute
    ? "home"
    : isDetailRoute
      ? "detail"
      : "section";
  const [hasLeaguesOpen, setHasLeaguesOpen] = useState<boolean>(false);

  useSafeEffect(() => {
    if (!isHomeRoute) setHasLeaguesOpen(false);
  }, [isHomeRoute]);

  useSafeEffect(() => {
    if (typeof window === "undefined") return;
    const currentEntry = `${window.location.pathname}${window.location.search}` || activePath;
    try {
      const key = "pl-intra-nav-trail";
      const raw = window.sessionStorage.getItem(key);
      const parsed: unknown = raw ? JSON.parse(raw) : null;
      const trail = Array.isArray(parsed)
        ? parsed.filter((item): item is string => typeof item === "string" && item.length > 0)
        : [];
      const last = trail[trail.length - 1];
      if (last !== currentEntry) {
        if (trail.length >= 2 && trail[trail.length - 2] === currentEntry) {
          trail.pop();
        } else {
          trail.push(currentEntry);
          if (trail.length > 24) {
            trail.splice(0, trail.length - 24);
          }
        }
        window.sessionStorage.setItem(key, JSON.stringify(trail));
      }
    } catch (err) {
      void err;
    }
  }, [activePath]);

  const headerRef = useRef<HTMLElement>(null);
  const lastHeaderHeightRef = useRef<number>(0);
  const [headerCompact, setHeaderCompact] = useState<boolean>(false);

  useSafeEffect(() => {
    const el = headerRef.current;
    if (!el || typeof document === "undefined") return;
    const applyHeight = (rawHeight: number) => {
      const height = Math.round(rawHeight);
      if (height <= 0 || height === lastHeaderHeightRef.current) return;
      lastHeaderHeightRef.current = height;
      document.documentElement.style.setProperty("--pl-header-h", `${height}px`);
    };
    if (typeof ResizeObserver !== "function") {
      applyHeight(el.getBoundingClientRect().height);
      return;
    }
    const observer = new ResizeObserver((entries) => {
      const entry = entries[entries.length - 1];
      if (!entry) return;
      const borderBox = entry.borderBoxSize?.[0];
      const measured =
        borderBox && typeof borderBox.blockSize === "number" && borderBox.blockSize > 0
          ? borderBox.blockSize
          : entry.contentRect.height;
      applyHeight(measured);
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useSafeEffect(() => {
    if (!isHomeRoute || hasLeaguesOpen || typeof window === "undefined") {
      setHeaderCompact(false);
      return;
    }
    const mobileMq = window.matchMedia("(max-width: 767px)");
    let lastY = window.scrollY;
    let suppressUntil = 0;
    const onScroll = () => {
      if (!mobileMq.matches) {
        suppressUntil = 0;
        setHeaderCompact(false);
        return;
      }
      const nextY = window.scrollY;
      const now = typeof performance !== "undefined" ? performance.now() : Date.now();
      if (now < suppressUntil) {
        lastY = nextY;
        return;
      }
      const delta = nextY - lastY;
      lastY = nextY;
      setHeaderCompact((prev) => {
        if (!prev && nextY > 120 && delta > 8) {
          suppressUntil = now + 260;
          return true;
        }
        if (prev && (nextY <= 20 || delta < -16)) {
          suppressUntil = now + 260;
          return false;
        }
        return prev;
      });
    };
    const onMediaChange = () => {
      if (!mobileMq.matches) {
        suppressUntil = 0;
        setHeaderCompact(false);
      }
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    mobileMq.addEventListener("change", onMediaChange);
    return () => {
      window.removeEventListener("scroll", onScroll);
      mobileMq.removeEventListener("change", onMediaChange);
    };
  }, [isHomeRoute, hasLeaguesOpen]);

  return (
    <>
      {viewerRole === "visitor" ? null : (
        <ClubWatermarkLayer
          label={getSessionWatermark(viewerRole, viewerIdentity)}
          handle={viewerIdentity ? `@${viewerIdentity.handle}` : null}
        />
      )}
      <header
        ref={headerRef}
        className="panel-header sticky top-0 z-40 glass-nav-surface"
        data-shell-context={shellContext}
        data-compact={headerCompact && !hasLeaguesOpen ? "true" : undefined}
      >
        <div className="pl-header-top">
        <div className="pl-header-grid max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-7 h-14 sm:h-16">
          <div className="pl-header-bar flex items-center justify-between gap-2 xl:gap-3 h-full min-w-0">
            <div className="pl-header-left flex items-center gap-2 xl:gap-3 min-w-0 flex-1 h-full">
              <HomeLogoLink />

              <nav
                aria-label="Menú de PitchLab"
                className="hidden lg:flex h-full items-center pl-header-nav shrink-0"
              >
                <div className="pl-header-nav-bar">
                  {PRIMARY_NAV_ITEMS.map((item) => {
                    const active = isPrimaryNavActive(item.href, normalizedPath);
                    return (
                      <a
                        key={item.href}
                        href={item.href}
                        aria-current={active ? "page" : undefined}
                        data-active={active ? "true" : undefined}
                        data-nav-group="primary"
                        onPointerEnter={() => prefetchRoute(item.href)}
                        onTouchStart={() => prefetchRoute(item.href)}
                        onClick={(e) => {
                          e.preventDefault();
                          navigateTo(item.href);
                        }}
                        className="pl-header-nav-icon"
                      >
                        <span className="pl-header-nav-glyph" aria-hidden="true">
                          <MaestroIcon name={item.icon} size={16} />
                        </span>
                        <span className="pl-header-nav-label">{item.label}</span>
                        {item.badgeKind ? (
                          <NavCountBadge kind={item.badgeKind} slot="desktop" />
                        ) : null}
                      </a>
                    );
                  })}
                </div>
              </nav>

              <CmdKSearchButton />
            </div>

            <div className="flex items-center gap-2 shrink-0">
            <NotificationBell />
            <ProfileMenuControl activePath={activePath} normalizedPath={normalizedPath} />
            </div>
          </div>
        </div>
        </div>

        {isHomeRoute ? (
          <HomeShellSportBand
            isHomeRoute={isHomeRoute}
            initialHomeDay={initialHomeDay}
            initialHomeToday={initialHomeToday}
            initialHomeSport={initialHomeSport}
            initialHomeLeague={initialHomeLeague}
            onLeaguesOpenChange={setHasLeaguesOpen}
          />
        ) : null}
      </header>

      <div key={isHomeRoute ? "home" : "club"} className="app-frame" data-shell-context={shellContext}>
        <main id="main" tabIndex={-1} className="min-w-0 space-y-6">
          <div key={activePath} className="pl-page-enter space-y-6">
            {children}
          </div>
          <ClubFooter />
        </main>
      </div>

      <nav
        aria-label="Navegación móvil"
        className="mobile-dock glass-pill-bar glass-ring"
      >
        {PRIMARY_NAV_ITEMS.map((item) => {
          const active = isPrimaryNavActive(item.href, normalizedPath);
          return (
            <a
              key={item.href}
              href={item.href}
              aria-current={active ? "page" : undefined}
              data-active={active ? "true" : undefined}
              onPointerEnter={() => prefetchRoute(item.href)}
              onTouchStart={() => prefetchRoute(item.href)}
              onClick={(e) => {
                e.preventDefault();
                navigateTo(item.href);
              }}
              className="seg-btn flex-col justify-center gap-0.5 text-[11px] px-1 py-1"
            >
              <span className="pl-mobile-dock-glyph" aria-hidden="true">
                <MaestroIcon name={item.icon} size={15} />
                {item.badgeKind ? (
                  <NavCountBadge kind={item.badgeKind} slot="mobile-glyph" />
                ) : null}
              </span>
              <span className="truncate max-w-full">
                {item.label}
                {item.badgeKind ? (
                  <NavCountBadge kind={item.badgeKind} slot="mobile-sr" />
                ) : null}
              </span>
            </a>
          );
        })}
      </nav>

      {activePath !== "/app/parlays" ? <MobileParlaySheetSlot /> : null}
    </>
  );
}

export { ProfileMenuBody };
