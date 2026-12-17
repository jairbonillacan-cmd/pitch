import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { HomeClubView } from "../src/platform/club/home/HomeClubView";
import { todayId } from "../src/platform/club/home/home-model";
import { kickoffLabel } from "../src/platform/club/CommunityClubView";
import { kickoffShortLabel } from "../src/platform/club/SocialPostCard";
import { formatClockHour24 } from "../src/platform/club/match/pre-match-logic";
import { PicksFinderClubView } from "../src/platform/club/PicksFinderView";
import { formatDayHeadingEs } from "../src/platform/components/DailyResultsCalendar";
import { supportsTopLayerExit } from "../src/platform/components/TopLayerModalDialog";
import { PlatformProvider } from "../src/platform/platform-provider";
import { LandingSurface } from "../src/platform/public/LandingSurface";
import {
  PUBLIC_MPA_SPECULATION_RULES,
  PublicSiteShell,
  shouldEmitPublicSpeculationRules,
} from "../src/platform/public/PublicSiteShell";
import { formatCalendarDayIso } from "../src/platform/record-stats";
import { STORY_DATASET } from "../src/platform/story-fixtures";

const THIS_DIR = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(THIS_DIR, "../../..");

function readRepoFile(relPath: string): string {
  return fs.readFileSync(path.join(REPO_ROOT, relPath), "utf8");
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("Frente C · Perf runtime, hidratación, INP, animaciones y navegación", () => {
  it("detiene la tormenta de prefetch en mount y usa React.lazy en ExpiredPassGate sin romper la reevaluación cliente", () => {
    const src = readRepoFile("apps/web/src/client/club-shell-bridge.tsx");

    expect(src).not.toContain("PRIMARY_ROUTES");
    expect(src).not.toContain("mountPrefetchRef");
    expect(src).not.toContain(".prefetch(");
    expect(src).toContain("lazy(");
    expect(src).toContain('import("@pitchlab/ui/expired-pass")');
    expect(src).toContain("<Suspense");
    expect(src).toContain("if (expiredPassGate && !isAllowedRecoveryPath(pathname))");
  });

  it("difiere /api/shell/extend post-LCP (>= 4000 ms o post-interacción con enfriamiento) con priority low y cortes <= 28 ms con scheduler.yield", () => {
    const src = readRepoFile("apps/web/src/client/platform-client-bridge.tsx");

    expect(src).toContain("export const BACKGROUND_SHELL_IDLE_DELAY_MS = 4_000;");
    expect(src).toContain("export const LONG_TASK_BUDGET_MS = 24;");
    expect(src).toContain("INTERACTION_WAKE_COOLDOWN_MS");
    expect(src).toContain('priority: background ? "low" : "auto"');
    expect(src).toContain("scheduler.yield");
    expect(src).toContain("scheduler.postTask");
    expect(src).toContain("window.setTimeout(resolve, 0)");
    expect(src).toContain('["pointerdown", "keydown", "scroll", "touchstart"]');
    expect(src).toContain("{ passive: true, once: true }");
    expect(src).toContain("armPostLcpDeferral");
    expect(src).toContain("performance.now() >= deadline");

    const eagerMatch = src.match(/const EAGER_EXTEND_PATHS[\s\S]*?\]\);/);
    expect(eagerMatch).not.toBeNull();
    expect(eagerMatch![0]).not.toContain('"/app/parlays"');
  });

  it("difiere el chunk lazy HomeMatchDetailPanel tras el primer paint y envuelve filtros/selección en startTransition y useDeferredValue", () => {
    const src = readRepoFile("packages/ui/src/platform/club/home/HomeClubView.tsx");

    expect(src).toContain("detailPanelReady");
    expect(src).toContain("window.requestAnimationFrame");
    expect(src).toContain("startTransition");
    expect(src).toContain("useDeferredValue");
    expect(src).toContain("panelSelectedGame");
    expect(src).toContain("handleBoardViewChange");
    expect(src).toContain("handleStatusFilterChange");
    expect(src).toContain("handleShowOddsChange");
    expect(src).not.toMatch(/\buse(?:Layout)?Effect\s*\(/);

    const html = renderToStaticMarkup(
      <PlatformProvider dataset={STORY_DATASET} initialRole="member">
        <HomeClubView initialToday="2026-11-27" />
      </PlatformProvider>,
    );
    expect(html).toContain("data-home-master-detail");
    expect(html).toContain("data-home-master-list");
    expect(html).toContain("data-home-detail-pane");
  });

  it("elimina el fetch duplicado de /api/picks/screener en mount con SSR y usa startTransition en cambios de tab y filtros", () => {
    const src = readRepoFile("packages/ui/src/platform/club/PicksFinderView.tsx");

    expect(src).toContain("hasInitialSsrCatalogs");
    expect(src).toContain("isInitialDefaultQuery");
    expect(src).toContain("shouldFetchScreenerPage");
    expect(src).toContain("enabled: shouldFetchScreenerPage");
    expect(src).toContain("handleSelectTiming");
    expect(src).toContain("startTransition");
    expect(src).toContain("useDeferredValue");
    expect(src).toContain("deferredGroupMode !== \"market\"");
    expect(src).toContain("hasHorizontalOverflow");
    expect(src).toContain("!hasDatasetLiveGames && liveTrackedItems.length === 0");
    expect(src).toContain("window.requestAnimationFrame");
    expect(src).not.toMatch(/\buse(?:Layout)?Effect\s*\(/);

    const html = renderToStaticMarkup(
      <PlatformProvider dataset={STORY_DATASET} initialRole="member">
        <PicksFinderClubView initialCatalogs={{}} initialPicksOfTheDay={[]} />
      </PlatformProvider>,
    );
    expect(html).toContain("Explorar picks");
    expect(html).toContain("data-screener-timing");
  });

  it("elimina forced reflow de TopLayerModalDialog y mantiene desmontaje de CommandPaletteModal en 15_000 ms con secundario en rAF #2", () => {
    const dialogSrc = readRepoFile("packages/ui/src/platform/components/TopLayerModalDialog.tsx");
    const cmdkSrc = readRepoFile("packages/ui/src/platform/components/CommandPaletteModal.tsx");

    expect(dialogSrc).not.toContain("appendChild(probe)");
    expect(dialogSrc).not.toContain("getComputedStyle(");
    expect(dialogSrc).not.toContain('createElement("div")');
    expect(dialogSrc).toContain('window.CSS?.supports?.("overlay", "auto")');
    expect(dialogSrc).toContain('window.CSS?.supports?.("transition-behavior", "allow-discrete")');

    expect(supportsTopLayerExit()).toBe(false);

    expect(cmdkSrc).toContain("setRendered(false), 15_000");
    expect(cmdkSrc).not.toContain("setRendered(false), 120");
    expect(cmdkSrc).not.toContain("setRendered(false), 240");
    expect(cmdkSrc).toContain("frame2 = window.requestAnimationFrame");
    expect(cmdkSrc).toContain("startTransition");
  });

  it("retira filter: blur de transiciones de ruta y elimina opacity: 0 bloqueante de LCP en login-motion.css", () => {
    const v4Css = readRepoFile("apps/web/app/pitchlab-v4.css");
    const homeCss = `${readRepoFile("apps/web/app/club-home.css")}\n${readRepoFile("apps/web/app/club-home-detail.css")}`;
    const shellCss = readRepoFile("apps/web/app/shell-ergonomics.css");
    const loginCss = readRepoFile("apps/web/app/login-motion.css");

    const pageEnterMatch = v4Css.match(/@keyframes pl-page-enter\s*\{[\s\S]*?\}\s*\}/);
    const softRevealMatch = v4Css.match(/@keyframes pl-soft-reveal\s*\{[\s\S]*?\}\s*\}/);
    const softBusyMatches = v4Css.match(/\.pl-soft-busy[\s\S]*?\}/g) ?? [];

    expect(pageEnterMatch).not.toBeNull();
    expect(softRevealMatch).not.toBeNull();
    expect(softBusyMatches.length).toBeGreaterThanOrEqual(2);
    expect(pageEnterMatch![0]).not.toContain("filter:");
    expect(pageEnterMatch![0]).not.toContain("blur(");
    expect(softRevealMatch![0]).not.toContain("filter:");
    expect(softRevealMatch![0]).not.toContain("blur(");
    for (const block of softBusyMatches) {
      expect(block).not.toContain("filter:");
      expect(block).not.toContain("blur(");
    }

    expect(v4Css).toContain(".locked-redact");
    expect(v4Css).toContain(".pl-prog-img");

    expect(homeCss).not.toContain("blur(3px)");
    expect(shellCss).not.toContain("blur(3px)");

    const introRiseMatch = loginCss.match(/@keyframes pl-login-intro-rise\s*\{[\s\S]*?\}\s*\}/);
    const introDropMatch = loginCss.match(/@keyframes pl-login-intro-drop\s*\{[\s\S]*?\}\s*\}/);
    const introSheetMatch = loginCss.match(/@keyframes pl-login-intro-sheet\s*\{[\s\S]*?\}\s*\}/);

    expect(introRiseMatch).not.toBeNull();
    expect(introDropMatch).not.toBeNull();
    expect(introSheetMatch).not.toBeNull();
    expect(introRiseMatch![0]).not.toContain("opacity");
    expect(introDropMatch![0]).not.toContain("opacity");
    expect(introSheetMatch![0]).not.toContain("opacity");
    expect(loginCss).not.toContain(".pl-auth--intro .pl-auth-split .psplit-legend");
    expect(loginCss).not.toMatch(
      /\.pl-auth--intro[^{]*\{[^}]*animation(?:-name)?:\s*pl-login-(?:rise|drop|sheet|fade)\b/,
    );
  });

  it("aplica content-visibility: auto + contain-intrinsic-size + fallback @supports not debajo del pliegue en las 6 hojas CSS", () => {
    const cssFiles = [
      "apps/web/app/landing.css",
      "apps/web/app/league-hub.css",
      "apps/web/app/momios-compare.css",
      "apps/web/app/editorial-verificacion.css",
      "apps/web/app/team-profile.css",
      "apps/web/app/alerts.css",
      "apps/web/app/referees.css",
      "apps/web/app/standings-brackets.css",
    ] as const;

    for (const relPath of cssFiles) {
      const css = readRepoFile(relPath);
      expect(css, relPath).toContain("content-visibility: auto;");
      expect(css, relPath).toContain("contain-intrinsic-size:");
      expect(css, relPath).toContain("@supports not (content-visibility: auto)");
      expect(css, relPath).toContain("contain: layout style paint;");
      expect(css, relPath).not.toMatch(/backdrop-filter/i);
      expect(css, relPath).not.toMatch(/transition[^;{}]*box-shadow/i);
      expect(css, relPath).not.toMatch(/sofascore/i);
    }
  });

  it("cachea Intl.DateTimeFormat por zona horaria en los 6 módulos calientes", () => {
    const spy = vi.spyOn(Intl, "DateTimeFormat");
    const fixedDate = new Date("2026-11-27T18:30:00Z");
    const fixedIso = "2026-11-27T18:30:00Z";
    const fixedMs = fixedDate.getTime();

    spy.mockClear();
    const t1 = todayId("Asia/Tokyo", fixedDate);
    const t2 = todayId("Asia/Tokyo", fixedDate);
    const t3 = todayId("Asia/Tokyo", fixedDate);
    expect(t1).toBe("2026-11-28");
    expect(t2).toBe(t1);
    expect(t3).toBe(t1);
    expect(spy.mock.calls.length).toBeLessThanOrEqual(1);

    spy.mockClear();
    const s1 = kickoffShortLabel(fixedIso, "Europe/Madrid");
    const s2 = kickoffShortLabel(fixedIso, "Europe/Madrid");
    const s3 = kickoffShortLabel(fixedIso, "Europe/Madrid");
    expect(s1.length).toBeGreaterThan(4);
    expect(s2).toBe(s1);
    expect(s3).toBe(s1);
    expect(spy.mock.calls.length).toBeLessThanOrEqual(2);

    spy.mockClear();
    const c1 = kickoffLabel(fixedIso, "Europe/London");
    const c2 = kickoffLabel(fixedIso, "Europe/London");
    const c3 = kickoffLabel(fixedIso, "Europe/London");
    expect(c1.length).toBeGreaterThan(4);
    expect(c2).toBe(c1);
    expect(c3).toBe(c1);
    expect(spy.mock.calls.length).toBeLessThanOrEqual(1);

    spy.mockClear();
    const h1 = formatClockHour24(fixedMs, "America/Bogota");
    const h2 = formatClockHour24(fixedMs, "America/Bogota");
    const h3 = formatClockHour24(fixedMs, "America/Bogota");
    expect(h1).toBe("13:30");
    expect(h2).toBe(h1);
    expect(h3).toBe(h1);
    expect(spy.mock.calls.length).toBeLessThanOrEqual(1);

    spy.mockClear();
    const d1 = formatCalendarDayIso(fixedIso, "Pacific/Auckland");
    const d2 = formatCalendarDayIso(fixedIso, "Pacific/Auckland");
    const d3 = formatCalendarDayIso(fixedIso, "Pacific/Auckland");
    expect(d1).toBe("2026-11-28");
    expect(d2).toBe(d1);
    expect(d3).toBe(d1);
    expect(spy.mock.calls.length).toBeLessThanOrEqual(1);

    spy.mockClear();
    const e1 = formatDayHeadingEs("2026-11-27");
    const e2 = formatDayHeadingEs("2026-11-27");
    const e3 = formatDayHeadingEs("2026-11-28");
    expect(e1.length).toBeGreaterThan(5);
    expect(e2).toBe(e1);
    expect(e3.length).toBeGreaterThan(5);
    expect(spy.mock.calls.length).toBeLessThanOrEqual(1);
  });

  it("corrige fetchPriority en LandingSurface sin combinar fetchPriority high con loading lazy", () => {
    const html = renderToStaticMarkup(<LandingSurface dataset={STORY_DATASET} />);
    const darkImgMatch = html.match(
      /<img[^>]*class="only-dark"[^>]*src="\/landing\/parallax-stadium-bg\.webp"[^>]*>/,
    );
    const lightImgMatch = html.match(
      /<img[^>]*class="only-light"[^>]*src="\/landing\/parallax-hero-light\.webp"[^>]*>/,
    );
    const phonesImgMatch = html.match(/<img[^>]*src="\/landing\/app-phones\.webp"[^>]*>/);

    expect(darkImgMatch).not.toBeNull();
    expect(lightImgMatch).not.toBeNull();
    expect(phonesImgMatch).not.toBeNull();

    expect(darkImgMatch![0]).toMatch(/fetchpriority="high"/i);
    expect(darkImgMatch![0]).not.toMatch(/loading="lazy"/i);

    expect(lightImgMatch![0]).toMatch(/fetchpriority="low"/i);
    expect(lightImgMatch![0]).not.toMatch(/fetchpriority="high"/i);

    expect(phonesImgMatch![0]).toMatch(/fetchpriority="high"/i);
    expect(phonesImgMatch![0]).not.toMatch(/loading="lazy"/i);
  });

  it("emite speculationrules MPA únicamente en rutas públicas estáticas y excluye rutas sensibles y SPA /app", () => {
    expect(shouldEmitPublicSpeculationRules("/", "pl-lp--landing")).toBe(true);
    expect(shouldEmitPublicSpeculationRules("/motores")).toBe(true);
    expect(shouldEmitPublicSpeculationRules("/resultados")).toBe(true);
    expect(shouldEmitPublicSpeculationRules(undefined, "pl-lp--legal")).toBe(true);
    expect(shouldEmitPublicSpeculationRules(undefined, "pl-lp--blog")).toBe(true);

    expect(shouldEmitPublicSpeculationRules("/precio", "pl-lp--precio")).toBe(false);
    expect(shouldEmitPublicSpeculationRules(undefined)).toBe(false);

    const homeHtml = renderToStaticMarkup(
      <PublicSiteShell activePath="/" className="pl-lp--landing">
        <p>Inicio</p>
      </PublicSiteShell>,
    );
    const scriptMatch = homeHtml.match(
      /<script type="speculationrules">([\s\S]*?)<\/script>/,
    );
    expect(scriptMatch).not.toBeNull();
    const parsed = JSON.parse(scriptMatch![1]!);
    expect(parsed).toEqual(PUBLIC_MPA_SPECULATION_RULES);
    expect(parsed.prefetch[0].eagerness).toBe("moderate");

    const serialized = JSON.stringify(parsed.prefetch[0].where);
    for (const excluded of [
      "/logout",
      "/logout/*",
      "/api",
      "/api/*",
      "/app",
      "/app/*",
      "/login",
      "/login/*",
      "/signup",
      "/signup/*",
      "/checkout",
      "/checkout/*",
      "/pricing/referral",
      "/pricing/referral/*",
      "/i",
      "/i/*",
      "/precio",
      "/precio/*",
      "[rel~=nofollow]",
    ]) {
      expect(serialized).toContain(excluded);
    }

    const precioHtml = renderToStaticMarkup(
      <PublicSiteShell activePath="/precio" className="pl-lp--precio">
        <p>Precio</p>
      </PublicSiteShell>,
    );
    expect(precioHtml).not.toContain("speculationrules");

    const dynamicPublicHtml = renderToStaticMarkup(
      <PublicSiteShell>
        <p>Dinámica</p>
      </PublicSiteShell>,
    );
    expect(dynamicPublicHtml).not.toContain("speculationrules");
  });

  it("Ola 2 · precarga CommandPalette en idle post-load con guardia de red y en Ctrl+K, difiere requestFullShell tras paint y aísla ProfileMenuControl sin reflow en click", () => {
    const shellSrc = readRepoFile("packages/ui/src/platform/components/ShellChrome.tsx");
    const cmdkSrc = readRepoFile("packages/ui/src/platform/components/CommandPaletteModal.tsx");
    const detailSrc = readRepoFile("packages/ui/src/platform/club/home/HomeMatchDetailPanel.tsx");

    expect(shellSrc).toContain("let cmdkPreloaded = false;");
    expect(shellSrc).toContain("canIdlePrefetchCommandPalette");
    expect(shellSrc).toContain("connection.saveData === true");
    expect(shellSrc).toContain('"slow-2g"');
    expect(shellSrc).toContain('document.readyState !== "complete"');
    expect(shellSrc).toContain("window.requestIdleCallback(run");
    expect(shellSrc).toContain('window.addEventListener("keydown", onKeyDown, true)');
    expect(shellSrc).toContain("onPointerEnter={prepareCommandPalette}");
    expect(shellSrc).toContain("onPointerDown={prepareCommandPalette}");
    expect(shellSrc).toContain("onFocus={prepareCommandPalette}");
    expect(shellSrc).toContain("const ProfileMenuBody = memo(");
    expect(shellSrc).toContain("const ProfileMenuControl = memo(");
    expect(shellSrc).toContain("const ClubFooter = memo(");
    expect(shellSrc).not.toMatch(/data-profile-menu-trigger=""[\s\S]{0,250}getBoundingClientRect/);

    expect(cmdkSrc).toContain("useDeferredValue");
    expect(cmdkSrc).toContain("needsTeamIndex");
    expect(cmdkSrc).toContain("needsSearchIndex");
    expect(cmdkSrc).toContain('from "../../sports-badges"');
    expect(cmdkSrc).not.toContain('from "../../sports"');

    expect(detailSrc).toContain("canIdlePrefetchStandings");
    expect(detailSrc).toContain("connection.saveData === true");
    expect(detailSrc).toContain("onTouchStart={tab.id === \"standings\" ? prefetchStandingsBracketsSection : undefined}");
    expect(detailSrc).toContain("const deferredTab = useDeferredValue(activeTab);");
  });

  it("Ola 2 · blinda CLS en /app móvil (P1 intacto) y /app/parlays y recorta trabajo síncrono/DOM móvil en /app/picks", () => {
    const homeSrc = readRepoFile("packages/ui/src/platform/club/home/HomeClubView.tsx");
    const homeCss = `${readRepoFile("apps/web/app/club-home.css")}\n${readRepoFile("apps/web/app/club-home-detail.css")}`;
    const parlaysSrc = readRepoFile("packages/ui/src/platform/club/ParlayAndQuantViews.tsx");
    const parlaysCss = readRepoFile("apps/web/app/parlays-builder.css");
    const picksViewSrc = readRepoFile("packages/ui/src/platform/club/PicksFinderView.tsx");
    const picksWidgetsSrc = readRepoFile("packages/ui/src/platform/club/picks/PicksScreenerWidgets.tsx");
    const picksEngineSrc = readRepoFile("packages/ui/src/platform/club/picks/picks-screener-engine.ts");
    const picksCss = readRepoFile("apps/web/app/picks-screener.css");

    expect(homeSrc).toContain("lockedRecommendedRef");
    expect(homeSrc).toContain("areGameListsStructurallySame");
    expect(homeCss).toContain(".pl-home-md-live-head");
    expect(homeCss).toContain("min-block-size: 48px;");
    expect(homeCss).toContain("min-block-size: 22px;");
    expect(homeCss).toContain("min-block-size: 56px;");

    expect(parlaysSrc).toContain("if (dataset.games.length === 0)");
    expect(parlaysSrc).toContain("pl-pb-preview-card");
    expect(parlaysSrc).toContain("pl-pb-manual-card");
    expect(parlaysCss).toContain("min-block-size: 640px;");
    expect(parlaysCss).toContain(".pl-pb-preview-card");

    expect(picksViewSrc).toContain("hideDesktopRailOnMobile");
    expect(picksViewSrc).toContain("areGameListsStructurallySame");
    expect(picksWidgetsSrc).not.toContain('from "../../atomic"');
    expect(picksWidgetsSrc).not.toContain('from "../../../sports"');
    expect(picksWidgetsSrc).toContain("LazyLivePickProgressBar");
    expect(picksEngineSrc).toContain("get searchHaystack()");
    expect(picksEngineSrc).toContain("get evidenceWindows()");
    expect(picksEngineSrc).toContain("needsModelScoring");
    expect(picksCss).toContain(".pl-scr-group:nth-of-type(n + 2)");
    expect(picksCss).toContain("content-visibility: auto");
  });
});
