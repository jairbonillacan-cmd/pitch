import { readFileSync } from "node:fs";
import path from "node:path";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { asLeagueId } from "@pitchlab/contracts";
import { HistorialClubView } from "../src/platform/club/HistorialClubView";
import { OddsCompareClubView } from "../src/platform/club/OddsCompareView";
import { PicksFinderClubView } from "../src/platform/club/PicksFinderView";
import { PropsLabClubView } from "../src/platform/club/PropsLabClubView";
import { PicksFilterRail, type PicksFilterRailProps } from "../src/platform/club/picks/PicksFilterRail";
import {
  PICKS_WORKSPACE_NAV_ITEMS,
  PicksWorkspaceNav as BarrelPicksWorkspaceNav,
} from "../src/platform/club/picks/index";
import {
  PicksWorkspaceNav,
  type PicksWorkspaceSectionId,
} from "../src/platform/club/picks/PicksWorkspaceNav";
import {
  MARKET_FAMILY_GROUPS,
  PICK_TYPE_OPTIONS,
  QUICK_PRESETS,
  countAdvancedLayerFilters,
  type FilterAccordionId,
} from "../src/platform/club/picks/picks-finder-model";
import { PlatformProvider } from "../src/platform/platform-provider";
import { STORY_DATASET } from "../src/platform/story-fixtures";
import type { PlatformDataset, PlatformGame } from "../src/platform/types";

function buildHubDataset(): PlatformDataset {
  const baseGame = STORY_DATASET.games[0]!;
  const upcomingGame: PlatformGame = {
    ...baseGame,
    id: "hub-ns-1",
    status: "NS",
    score: undefined,
    picks: baseGame.picks.map((pick, idx) => ({
      ...pick,
      id: `hub-ns-pick-${idx}`,
      gameId: "hub-ns-1",
      gameStatus: "NS",
      p: idx === 0 ? 0.62 : pick.p,
      fairDecimal: idx === 0 ? 1.61 : pick.fairDecimal,
      marketDecimal: idx === 0 ? 1.78 : pick.marketDecimal,
      result: null,
    })),
  };
  const finishedGame: PlatformGame = {
    ...baseGame,
    id: "hub-ft-1",
    status: "FT",
    score: { home: 2, away: 1 },
    picks: baseGame.picks.slice(0, 1).map((pick) => ({
      ...pick,
      id: "hub-ft-pick-0",
      gameId: "hub-ft-1",
      gameStatus: "FT",
      result: "hit",
    })),
  };

  return {
    ...STORY_DATASET,
    games: [upcomingGame, finishedGame],
  };
}

function makeBaseRailProps(overrides: Partial<PicksFilterRailProps> = {}): PicksFilterRailProps {
  return {
    inSheet: false,
    timing: "upcoming",
    onlyRecommended: true,
    onlyPositiveEdge: false,
    includeTrivialOdds: false,
    openAccordions: new Set<FilterAccordionId>(["casas"]),
    groupMode: "match",
    sort: "recomendados",
    pickTypeFilter: "all",
    directionFilter: "all",
    periodFilter: "all",
    family: "all",
    positionFilter: "all",
    sport: "all",
    league: "all",
    leagues: [["liga-mx", "Liga MX"]],
    teamFilter: "all",
    teams: [["america", "América"]],
    band: "all",
    counts: { all: 12, alta: 4, media: 5, baja: 3 },
    windowFilter: "all",
    minOddsStep: 0,
    maxOddsStep: 100,
    minOddsVal: 1.01,
    maxOddsVal: null,
    oddsFormat: "decimal",
    all: [],
    preferredBooks: ["pinnacle", "bet365"],
    preferredBookSet: new Set(["pinnacle", "bet365"]),
    activeAdvancedCount: 0,
    savedScreenerViews: [],
    activeViewId: null,
    oddsSliderSlot: <div data-test-odds-slider="" />,
    setActiveViewId: vi.fn(),
    setOnlyRecommended: vi.fn(),
    setOnlyPositiveEdge: vi.fn(),
    setIncludeTrivialOdds: vi.fn(),
    setVisibleGamesCount: vi.fn(),
    handleAccordionToggle: vi.fn(),
    setGroupMode: vi.fn(),
    setSort: vi.fn(),
    setPickTypeFilter: vi.fn(),
    setDirectionFilter: vi.fn(),
    setPeriodFilter: vi.fn(),
    setFamily: vi.fn(),
    setPositionFilter: vi.fn(),
    setSport: vi.fn(),
    setLeague: vi.fn(),
    setTeamFilter: vi.fn(),
    setBand: vi.fn(),
    setWindowFilter: vi.fn(),
    togglePreferredBook: vi.fn(),
    navigateTo: vi.fn(),
    resetAllFilters: vi.fn(),
    applySavedView: vi.fn(),
    handleSaveView: vi.fn(() => true),
    handleDeleteSavedView: vi.fn(),
    ...overrides,
  };
}

describe("PicksWorkspaceNav y Hub Unificado de Picks (Fase 2A)", () => {
  it("exporta PicksWorkspaceNav desde picks/index.ts con las 4 secciones exactas y aria-current=page", () => {
    expect(BarrelPicksWorkspaceNav).toBe(PicksWorkspaceNav);
    expect(PICKS_WORKSPACE_NAV_ITEMS.map((item) => [item.id, item.label, item.href])).toEqual([
      ["mercados", "Mercados", "/app/picks"],
      ["jugadores", "Jugadores", "/app/props"],
      ["momios", "Momios", "/app/momios"],
      ["resultados", "Resultados del modelo", "/app/historial"],
    ]);

    const sections: readonly PicksWorkspaceSectionId[] = [
      "mercados",
      "jugadores",
      "momios",
      "resultados",
    ];
    for (const active of sections) {
      const html = renderToStaticMarkup(
        <PlatformProvider dataset={STORY_DATASET} initialRole="member">
          <PicksWorkspaceNav active={active} />
        </PlatformProvider>,
      );
      expect(html).toContain('aria-label="Secciones de Picks"');
      expect(html).toContain('data-picks-workspace-nav=""');
      expect(html).not.toContain('role="tablist"');
      expect(html).not.toContain("backdrop-blur");
      expect(html).toContain("min-h-11 min-w-11");
      expect(html).toContain("overflow-x-auto");

      const currentMatches = html.match(/aria-current="page"/g) ?? [];
      expect(currentMatches).toHaveLength(1);
      expect(html).toContain(
        `aria-current="page" data-picks-workspace-tab="${active}" data-active="true"`,
      );
    }
  });

  it("monta PicksWorkspaceNav en PicksFinderClubView, PropsLabClubView, OddsCompareClubView e HistorialClubView preservando títulos y Cero-Fuga", () => {
    const dataset = buildHubDataset();

    const picksHtml = renderToStaticMarkup(
      <PlatformProvider dataset={dataset} initialRole="member">
        <PicksFinderClubView />
      </PlatformProvider>,
    );
    expect(picksHtml).toContain('aria-label="Secciones de Picks"');
    expect(picksHtml).toContain('aria-current="page" data-picks-workspace-tab="mercados"');
    expect(picksHtml).toContain("Recomendados / Próximos");
    expect(picksHtml).toContain("Activos / En vivo");
    expect(picksHtml).toContain("Terminados");
    expect(picksHtml).toContain('data-picks-potd=""');
    expect(picksHtml).toContain('data-picks-filter-rail=""');

    const propsMemberHtml = renderToStaticMarkup(
      <PlatformProvider dataset={dataset} initialRole="member">
        <PropsLabClubView />
      </PlatformProvider>,
    );
    expect(propsMemberHtml).toContain('aria-label="Secciones de Picks"');
    expect(propsMemberHtml).toContain('aria-current="page" data-picks-workspace-tab="jugadores"');
    expect(propsMemberHtml).toContain(">Mercados de jugadores</h1>");
    expect(propsMemberHtml).not.toContain("Tendencias y props de jugadores");

    const propsVisitorHtml = renderToStaticMarkup(
      <PlatformProvider dataset={dataset} initialRole="visitor">
        <PropsLabClubView
          playerProps={[
            {
              id: "secret-prop-1",
              gameId: "hub-ns-1",
              league: asLeagueId("nba"),
              leagueLabel: "NBA",
              matchLabel: "LAL vs BOS",
              kickoffLocal: "19:30",
              player: "Jugador Secreto",
              teamSlug: "lal",
              teamName: "Lakers",
              position: "PG",
              statLabel: "Puntos",
              baseLine: 24.5,
              minLine: 18.5,
              maxLine: 32.5,
              step: 1,
              projectionMean: 26.2,
              projectionSd: 4.1,
              marketOverDecimal: 1.91,
              marketUnderDecimal: 1.91,
              last10: [28, 25, 29, 22, 27],
              engineName: "PitchLab Tachyon",
              contextNote: "Prueba Cero-Fuga",
            },
          ]}
        />
      </PlatformProvider>,
    );
    expect(propsVisitorHtml).toContain('aria-current="page" data-picks-workspace-tab="jugadores"');
    expect(propsVisitorHtml).toContain('data-cero-fuga-lock="props-lab"');
    expect(propsVisitorHtml).not.toContain("Jugador Secreto");

    const momiosHtml = renderToStaticMarkup(
      <PlatformProvider dataset={dataset} initialRole="member">
        <OddsCompareClubView />
      </PlatformProvider>,
    );
    expect(momiosHtml).toContain('aria-label="Secciones de Picks"');
    expect(momiosHtml).toContain('aria-current="page" data-picks-workspace-tab="momios"');
    expect(momiosHtml).toContain(">Compara tu momio</h1>");
    expect(momiosHtml).toContain('href="/app/picks"');
    expect(momiosHtml).toContain('href="/app/props"');
    expect(momiosHtml).toContain('href="/app/momios"');
    expect(momiosHtml).toContain('href="/app/historial"');

    const histHtml = renderToStaticMarkup(
      <PlatformProvider dataset={dataset} initialRole="member">
        <HistorialClubView />
      </PlatformProvider>,
    );
    expect(histHtml).toContain('aria-label="Secciones de Picks"');
    expect(histHtml).toContain('aria-current="page" data-picks-workspace-tab="resultados"');
    expect(histHtml).toContain(">Resultados del modelo</h1>");
    expect(histHtml).toContain('data-historial-view-toggle=""');
  });

  it("organiza PicksFilterRail en 2 capas con Filtros avanzados cerrado por defecto y badge numérico cuando hay filtros activos", () => {
    const defaultProps = makeBaseRailProps();
    const defaultHtml = renderToStaticMarkup(<PicksFilterRail {...defaultProps} />);

    expect(defaultHtml).toContain('data-picks-filters-basic=""');
    expect(defaultHtml).toContain("Solo recomendados");
    expect(defaultHtml).toContain("Solo con valor");
    expect(defaultHtml).toContain("Deporte y liga");
    expect(defaultHtml).toContain("Fechas");
    expect(defaultHtml).toContain("Mercados");
    expect(defaultHtml).toContain("Tipo de pick");

    expect(defaultHtml).toContain('data-picks-advanced-filters=""');
    expect(defaultHtml).toContain('data-active-advanced-count="0"');
    expect(defaultHtml).not.toContain("<details class=\"pl-scr-adv-group\" open");
    expect(defaultHtml).not.toContain("data-picks-advanced-count=");
    expect(defaultHtml).toContain("Filtros avanzados");
    expect(defaultHtml).toContain("Incluir cuotas &lt; 1.25");
    expect(defaultHtml).toContain("Agrupar por");
    expect(defaultHtml).toContain("Ordenar por");
    expect(defaultHtml).toContain("Dirección");
    expect(defaultHtml).toContain("Periodo");
    expect(defaultHtml).toContain("Posición");
    expect(defaultHtml).toContain("Equipos");
    expect(defaultHtml).toContain("Rango de momio");
    expect(defaultHtml).toContain("Banda de probabilidad");
    expect(defaultHtml).toContain("Casas");
    expect(defaultHtml).toContain("data-quick-book=");

    const basicIdx = defaultHtml.indexOf('data-picks-filters-basic=""');
    const advIdx = defaultHtml.indexOf('data-picks-advanced-filters=""');
    const trivialIdx = defaultHtml.indexOf('data-picks-include-trivial=""');
    const sortIdx = defaultHtml.indexOf("Ordenar por");
    const savedIdx = defaultHtml.indexOf("pl-scr-rail-saved");
    expect(basicIdx).toBeGreaterThan(-1);
    expect(advIdx).toBeGreaterThan(basicIdx);
    expect(trivialIdx).toBeGreaterThan(advIdx);
    expect(sortIdx).toBeGreaterThan(advIdx);
    expect(savedIdx).toBeGreaterThan(advIdx);

    const activeCount = countAdvancedLayerFilters({
      timing: "upcoming",
      includeTrivialOdds: true,
      groupMode: "flat",
      sort: "ev",
      directionFilter: "over",
      periodFilter: "1h",
      positionFilter: "fwd",
      teamFilter: "america",
      minOddsStep: 20,
      maxOddsStep: 80,
      band: "alta",
    });
    expect(activeCount).toBe(9);

    expect(
      countAdvancedLayerFilters({
        timing: "settled",
        includeTrivialOdds: true,
        groupMode: "match",
        sort: "recomendados",
        directionFilter: "all",
        periodFilter: "all",
        positionFilter: "all",
        teamFilter: "all",
        minOddsStep: 0,
        maxOddsStep: 100,
        band: "all",
      }),
    ).toBe(0);

    const activeProps = makeBaseRailProps({
      includeTrivialOdds: true,
      sort: "ev",
      band: "alta",
      minOddsStep: 15,
      activeAdvancedCount: 4,
    });
    const activeHtml = renderToStaticMarkup(<PicksFilterRail {...activeProps} />);
    expect(activeHtml).toContain("pl-scr-adv-group has-active");
    expect(activeHtml).toContain('data-active-advanced-count="4"');
    expect(activeHtml).toContain('data-picks-advanced-count="4"');
  });

  it("limpia copy en inglés en PicksFinderView y PicksScreenerWidgets preservando atributos data-*", () => {
    expect(QUICK_PRESETS.find((preset) => preset.id === "props")?.label).toBe("Jugadores");
    expect(PICK_TYPE_OPTIONS.find((opt) => opt.id === "player")?.label).toBe("Jugadores");
    expect(MARKET_FAMILY_GROUPS.find((grp) => grp.id === "props")?.label).toBe("Jugadores");

    const dataset = buildHubDataset();
    const html = renderToStaticMarkup(
      <PlatformProvider dataset={dataset} initialRole="member">
        <PicksFinderClubView />
      </PlatformProvider>,
    );

    expect(html).not.toContain("Bet Lab");
    expect(html).not.toContain("Abrir Bet Builder");
    expect(html).not.toContain(">Builder<");
    expect(html).not.toContain(">Props<");
    expect(html).toContain('data-picks-preset="props"');
    expect(html).toContain(">Jugadores<");
    expect(html).toContain('data-picks-potd-analyze=""');
    expect(html).toContain("Ver evidencia");
    expect(html).toContain("data-open-bet-builder=");
    expect(html).toContain(">Combinar<");
  });

  it("shell-ergonomics.css y picks-screener.css registran estilos @layer components sin backdrop-filter ni transición box-shadow", () => {
    const appDir = path.resolve(process.cwd(), "..", "..", "apps", "web", "app");
    const shellCss = readFileSync(path.join(appDir, "shell-ergonomics.css"), "utf8");
    const appLayout = readFileSync(path.join(appDir, "app", "layout.tsx"), "utf8");
    const css = readFileSync(path.join(appDir, "picks-screener.css"), "utf8");
    expect(appLayout).toContain("../shell-ergonomics.css");
    expect(shellCss).toContain("@layer components");
    expect(shellCss).toContain(".pl-picks-ws-nav");
    expect(shellCss).toContain('.pl-picks-ws-link[aria-current="page"]');
    expect(shellCss).not.toMatch(/backdrop-filter\s*:/i);
    expect(shellCss).not.toMatch(/transition[^;]*box-shadow/i);
    expect(css).toContain("@layer components");
    expect(css).toContain(".pl-scr-adv-group");
    expect(css).toContain(".pl-scr-adv-summary");
    expect(css).toContain(".pl-scr-adv-badge");
    expect(css).not.toMatch(/backdrop-filter\s*:/i);
    expect(css).not.toMatch(/transition[^;]*box-shadow/i);
    expect(css).not.toContain("block-size, content-visibility");
  });
});
