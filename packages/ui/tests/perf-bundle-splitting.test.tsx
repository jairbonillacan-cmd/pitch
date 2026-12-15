import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { asLeagueId } from "@pitchlab/contracts/client";
import {
  getEmblemPath,
  getLeagueEmblemPath,
  getOfficialEspnTeamLogoUrl,
  getResolvedTeamEmblem,
  hasLeagueAsset,
  hasTeamAsset,
  loadTeamColors,
} from "@pitchlab/sports-assets/client";
import * as AccountHelpers from "../src/platform/club/account/account-helpers";
import * as WorldTimezones from "../src/platform/club/account/world-timezones";
import { ClubLayoutShell } from "../src/platform/components/ShellChrome";
import {
  PlatformProvider,
  isSupplementAlreadyInDataset,
} from "../src/platform/platform-provider";
import type { PlatformDataset, PlatformGame } from "../src/platform/types";

const TESTS_DIR = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(TESTS_DIR, "../../..");

function readRepoFile(relPath: string): string {
  return fs.readFileSync(path.join(REPO_ROOT, relPath), "utf8");
}

function buildMinimalGame(id: string): PlatformGame {
  return {
    id,
    league: asLeagueId("liga-mx"),
    leagueLabel: "Liga MX",
    sport: "football",
    status: "NS",
    kickoffUtc: "2026-11-18T22:00:00.000Z",
    kickoffLocal: "16:00",
    dayId: "2026-11-18",
    dayLabel: "miércoles, 18 de noviembre",
    round: "Jornada 17",
    venue: "Estadio Azteca",
    home: {
      slug: "america",
      name: "Club América",
      shortName: "América",
      code: "AME",
      record: "10-3-2",
    },
    away: {
      slug: "chivas",
      name: "Chivas",
      shortName: "Chivas",
      code: "GDL",
      record: "8-4-3",
    },
    x12: [0.54, 0.25, 0.21],
    projection: { home: 1.8, away: 1.1, total: 2.9 },
    picks: [],
    markets: [],
    factors: [],
    headToHead: [],
    preGame: {
      tacticalKeys: [],
      absences: [],
      lineupStatusLabel: "Probable",
      lineupsConfirmed60m: false,
      moneyFlow: null,
      cortexSynthesis: "",
    },
    confidenceScore: 72,
    confidenceLevel: "media",
    updatedAtLabel: "Hace 5 min",
    spacetime: null,
  };
}

function buildMinimalDataset(games: readonly PlatformGame[]): PlatformDataset {
  return {
    generatedAt: "2026-11-18T12:00:00.000Z",
    isServerRedactedForVisitor: false,
    leagues: [
      {
        league: asLeagueId("liga-mx"),
        label: "Liga MX",
        sport: "football",
        season: "2026",
        roundLabel: "Jornada 17",
        generatedAt: "2026-11-18T12:00:00.000Z",
        totalGames: games.length,
        upcomingCount: games.length,
        finishedCount: 0,
        standings: [],
      },
    ],
    games: [...games],
    teams: [],
    dailyPromoPickId: "",
    tipsterWeeklyPickId: "",
    tipsterWeeklySlug: "",
  };
}

describe("Frente B: code-splitting JS, sports-assets liviano, zonas horarias y CSS", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("divide world-timezones conservando exports en account-helpers y cachea Intl.DateTimeFormat", () => {
    expect(AccountHelpers.listWorldTimezoneOptions).toBe(WorldTimezones.listWorldTimezoneOptions);
    expect(AccountHelpers.formatTimezoneShortLabel).toBe(WorldTimezones.formatTimezoneShortLabel);
    expect(AccountHelpers.detectDeviceTimezone).toBe(WorldTimezones.detectDeviceTimezone);
    expect(AccountHelpers.formatCurrentTimeInTimezone).toBe(
      WorldTimezones.formatCurrentTimeInTimezone,
    );

    const options = WorldTimezones.listWorldTimezoneOptions(new Date("2026-11-18T18:00:00Z"));
    expect(options.length).toBeGreaterThan(20);
    expect(options[0]?.value).toBe("America/Mexico_City");

    const accountHelpersSrc = readRepoFile(
      "packages/ui/src/platform/club/account/account-helpers.ts",
    );
    expect(accountHelpersSrc).toContain('from "@pitchlab/contracts/client"');
    expect(accountHelpersSrc).not.toMatch(/from\s+["']@pitchlab\/contracts["']/);
    expect(accountHelpersSrc).not.toContain("FALLBACK_WORLD_TIMEZONES");

    const prefsTabSrc = readRepoFile("packages/ui/src/platform/club/account/PrefsTab.tsx");
    expect(prefsTabSrc).toContain('from "./world-timezones"');

    const originalDtf = Intl.DateTimeFormat;
    let dtfConstructs = 0;
    const proxyDtf = new Proxy(originalDtf, {
      construct(target, args, newTarget) {
        dtfConstructs += 1;
        return Reflect.construct(target, args, newTarget);
      },
      apply(target, thisArg, args) {
        dtfConstructs += 1;
        return Reflect.apply(target, thisArg, args);
      },
    });
    vi.stubGlobal("Intl", { ...Intl, DateTimeFormat: proxyDtf });

    const tz = "Asia/Tokyo";
    const first = AccountHelpers.formatKickoffByTimezone("2026-11-18T12:00:00Z", "06:00", tz);
    const second = AccountHelpers.formatKickoffByTimezone("2026-11-18T15:30:00Z", "09:30", tz);
    const third = AccountHelpers.formatKickoffByTimezone("2026-11-18T18:45:00Z", "12:45", tz);
    expect(first).toBe("21:00");
    expect(second).toBe("00:30");
    expect(third).toBe("03:45");
    expect(dtfConstructs).toBe(1);
  });

  it("desacopla registry.generated.ts de bzzoiro.ts y sports-badges manteniendo resolución síncrona y colores lazy", async () => {
    const bzzoiroSrc = readRepoFile("packages/sports-assets/src/bzzoiro.ts");
    const clientSrc = readRepoFile("packages/sports-assets/src/client.ts");
    const badgesSrc = readRepoFile("packages/ui/src/sports-badges.tsx");

    expect(bzzoiroSrc).not.toContain("registry.generated");
    expect(clientSrc).not.toMatch(/^import\s+[^;]*from\s+["']\.\/registry\.generated["']/m);
    expect(clientSrc).toContain('import("./team-colors.generated")');
    expect(badgesSrc).toContain('from "@pitchlab/sports-assets/client"');
    expect(badgesSrc).not.toMatch(/from\s+["']@pitchlab\/sports-assets["']/);

    expect(hasLeagueAsset("premier-league")).toBe(true);
    expect(hasLeagueAsset("liga-inexistente")).toBe(false);
    expect(hasTeamAsset("liga-mx", "america")).toBe(true);
    expect(hasTeamAsset("premier-league", "arsenal")).toBe(true);
    expect(hasTeamAsset("liga-mx", "club-inexistente")).toBe(false);

    expect(getLeagueEmblemPath("premier-league")).toBe(
      "/brand/sports/premier-league/r2/svg/premier-league.svg",
    );
    expect(getEmblemPath("liga-mx", "america")).toBe(
      "/brand/sports/liga-mx/r1/svg/america.svg",
    );
    expect(getOfficialEspnTeamLogoUrl("nfl", "kansas-city-chiefs")).toBe(
      "/brand/official/nfl/kansas-city-chiefs.png",
    );
    expect(getResolvedTeamEmblem("liga-mx", "america", { editorialOnly: true }).src).toBe(
      "/brand/sports/liga-mx/r1/svg/america.svg",
    );

    const colors = await loadTeamColors("liga-mx", "america");
    expect(colors).not.toBeNull();
    expect(colors).toHaveLength(2);
  });

  it("desinfla platform-provider y ShellChrome y evita doble render redundante en PlatformGamesSupplement", () => {
    const providerSrc = readRepoFile("packages/ui/src/platform/platform-provider.tsx");
    expect(providerSrc).not.toMatch(/^import\s+[\s\S]*from\s+["']\.\/community-examples["']/m);
    expect(providerSrc).not.toMatch(/^import\s+[\s\S]*from\s+["']\.\/parlay-engine["']/m);
    expect(providerSrc).not.toMatch(/^import\s+[\s\S]*from\s+["']\.\/hooks\/useParlayDraft["']/m);
    expect(providerSrc).not.toMatch(
      /^import\s+[\s\S]*from\s+["']\.\/club\/record\/record-audit-helpers["']/m,
    );
    expect(providerSrc).not.toMatch(/^import\s+[\s\S]*from\s+["']@pitchlab\/sports-assets["']/m);
    expect(providerSrc).not.toMatch(/^import\s+[\s\S]*from\s+["']@pitchlab\/contracts["']/m);
    expect(providerSrc).toContain('import("./community-examples")');
    expect(providerSrc).toContain('import("./parlay-engine")');
    expect(providerSrc).toContain('import("./club/record/record-audit-helpers")');

    const shellSrc = readRepoFile("packages/ui/src/platform/components/ShellChrome.tsx");
    expect(shellSrc).not.toMatch(/^import\s+[\s\S]*from\s+["']\.\/CoreOverlays["']/m);
    expect(shellSrc).not.toMatch(/^import\s+[\s\S]*from\s+["']\.\.\/profile-stats["']/m);
    expect(shellSrc).not.toMatch(/^import\s+[\s\S]*from\s+["']\.\.\/\.\.\/sports["']/m);
    expect(shellSrc).not.toMatch(/^import\s+[\s\S]*from\s+["']@pitchlab\/contracts["']/m);
    expect(shellSrc).toContain("LazyRoleSimulatorBar");
    expect(shellSrc).toContain("LazyToastViewport");

    const notifInboxSrc = readRepoFile("packages/ui/src/platform/components/NotificationInbox.tsx");
    expect(notifInboxSrc).toContain("LazyNotificationInboxPanel");

    const g1 = buildMinimalGame("g-1");
    const g2 = buildMinimalGame("g-2");
    const emptyDs = buildMinimalDataset([]);
    const filledDs = buildMinimalDataset([g1, g2]);
    const redactedG1: PlatformGame = {
      ...g1,
      x12: null,
    };

    expect(isSupplementAlreadyInDataset(emptyDs, { games: [g1, g2] })).toBe(false);
    expect(isSupplementAlreadyInDataset(filledDs, { games: [g1, g2] })).toBe(true);
    expect(isSupplementAlreadyInDataset(buildMinimalDataset([redactedG1]), { games: [g1] })).toBe(
      false,
    );
    expect(isSupplementAlreadyInDataset(filledDs, { games: [buildMinimalGame("g-3")] })).toBe(
      false,
    );

    const html = renderToStaticMarkup(
      <PlatformProvider dataset={filledDs} initialRole="member" allowRoleSimulation={false}>
        <ClubLayoutShell activePath="/app">
          <div>contenido</div>
        </ClubLayoutShell>
      </PlatformProvider>,
    );
    expect(html.match(/class="[^"]*pl-bell-btn/g)?.length).toBe(1);
    expect(html).not.toContain("data-role-simulator");
  });

  it("parte MatchPicksEvidenceBoard, CoreMatchViews y LeagueHubClubView sin barrels internos", () => {
    const boardSrc = readRepoFile(
      "packages/ui/src/platform/club/match/MatchPicksEvidenceBoard.tsx",
    );
    expect(boardSrc).not.toMatch(/from\s+["']\.\.\/picks["']/);
    expect(boardSrc).not.toMatch(/from\s+["']\.\.\/\.\.\/picks-catalog["']/);
    expect(boardSrc).not.toMatch(/from\s+["']\.\.\/\.\.\/\.\.\/sports["']/);
    expect(boardSrc).toContain('import("../picks/BetBuilderDrawer")');
    expect(boardSrc).toContain("LazyBetBuilderDrawer");

    const matchSrc = readRepoFile("packages/ui/src/platform/club/CoreMatchViews.tsx");
    expect(matchSrc).not.toMatch(/from\s+["']@pitchlab\/contracts["']/);
    expect(matchSrc).not.toMatch(/from\s+["']@pitchlab\/sports-assets["']/);
    expect(matchSrc).toContain("LazySportOutlookCard");
    expect(matchSrc).toContain("LazyMatchContextPanel");
    expect(matchSrc).toContain("LazyMatchLineupsPanel");
    expect(matchSrc).toContain('isTabMounted("resumen") && !isFinished');

    const leagueSrc = readRepoFile(
      "packages/ui/src/platform/club/league/LeagueHubClubView.tsx",
    );
    expect(leagueSrc).not.toMatch(/from\s+["']@pitchlab\/contracts["']/);
    expect(leagueSrc).not.toMatch(/from\s+["']\.\.\/\.\.\/\.\.\/sports["']/);
    expect(leagueSrc).not.toMatch(/^import\s+[\s\S]*from\s+["']\.\.\/\.\.\/components\/MatchList["']/m);
    expect(leagueSrc).not.toMatch(/^import\s+[\s\S]*from\s+["']\.\.\/\.\.\/referee-stats["']/m);
    expect(leagueSrc).toContain("./LeagueHubSecondaryTabs");
  });

  it("abre .pl-cmd-dialog sin transición lenta y elimina reglas CSS muertas en club-legacy.css", () => {
    const clubLegacy = readRepoFile("apps/web/app/club-legacy.css");
    const cmdStart = clubLegacy.indexOf("dialog.pl-native-dialog.pl-cmd-dialog");
    const cmdEnd = clubLegacy.indexOf(".pl-cmd-shell");
    expect(cmdStart).toBeGreaterThan(-1);
    expect(cmdEnd).toBeGreaterThan(cmdStart);
    const cmdSection = clubLegacy.slice(cmdStart, cmdEnd);

    expect(cmdSection).not.toContain("180ms");
    expect(cmdSection).not.toContain("200ms");
    expect(cmdSection).not.toContain("@starting-style");
    expect(clubLegacy).not.toContain("backdrop-filter");
    expect(clubLegacy).not.toContain(".pl-header-overlay-");
    expect(clubLegacy).not.toContain(".pl-more-sheet-");
    expect(clubLegacy).toContain(".pl-acct-switch.switch");
  });
});
