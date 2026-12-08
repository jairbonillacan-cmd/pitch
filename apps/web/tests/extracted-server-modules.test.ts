import { describe, expect, it } from "vitest";
import type { PlatformGame } from "@pitchlab/ui/types";
import {
  buildInjuryLookupForGame,
  lookupPlayerInjuryStatus,
  normalizeCatalogPlayerToken,
} from "../src/server/catalog-injury-lookup";
import {
  buildAvailableLines,
  historyToLabBars,
  historyToRecentRows,
  normalizeSearchToken,
  parseStatNumeric,
  playerRecentGamesToLabBars,
  type CachedTeamHistoryEntry,
} from "../src/server/pick-lab-bars";

type SquadPlayer = Parameters<typeof playerRecentGamesToLabBars>[0]["player"];

function gameStub(absences: ReadonlyArray<{ player: string; teamSide: "home" | "away"; status: string }>): PlatformGame {
  const partial = {
    league: "liga-mx",
    home: { slug: "tigres-uanl" },
    away: { slug: "monterrey" },
    preGame: { absences },
  };
  return partial as Partial<PlatformGame> as PlatformGame;
}

const HISTORY: CachedTeamHistoryEntry[] = [
  { id: "m2", dateIso: "2026-11-20", leagueLabel: "Liga MX", opponentSlug: "toluca", opponentName: "Toluca", opponentShort: "TOL", isHome: true, goalsFor: 2, goalsAgainst: 1 },
  { id: "m1", dateIso: "2026-11-13", leagueLabel: "Liga MX", opponentSlug: "america", opponentName: "América", opponentShort: "AME", isHome: false, goalsFor: 0, goalsAgainst: 0 },
] as CachedTeamHistoryEntry[];

describe("catalog-injury-lookup", () => {
  it("prioriza el estado más severo y resuelve por lado, slug y jugador", () => {
    const game = gameStub([{ player: "Ángel Correa", teamSide: "home", status: "Duda" }]);
    const lookup = buildInjuryLookupForGame(
      game,
      new Map([
        ["tigres-uanl|Ángel Correa", "Baja"],
        ["monterrey|Sergio Canales", "Duda"],
        ["Nahuel Guzmán", "Duda"],
      ]),
    );
    expect(lookupPlayerInjuryStatus(lookup, "home", "Angel Correa")).toBe("Baja");
    expect(lookupPlayerInjuryStatus(lookup, "away", "sergio canales")).toBe("Duda");
    expect(lookupPlayerInjuryStatus(lookup, "home", "Nahuel Guzmán")).toBe("Duda");
    expect(lookupPlayerInjuryStatus(lookup, "home", "Desconocido")).toBeNull();
    expect(lookup.resolvedMap.get("monterrey|sergio canales")).toBe("Duda");
    expect(lookup.resolvedMap.get("tigres-uanl|nahuel guzman")).toBe("Duda");
    expect(normalizeCatalogPlayerToken("  Ñandú-Pérez ")).toBe("nandu perez");
  });
});

describe("pick-lab-bars", () => {
  it("parsea estadísticas y normaliza búsqueda sin perder casos borde", () => {
    expect(parseStatNumeric("34:30")).toBe(34.5);
    expect(parseStatNumeric("5/9")).toBe(5);
    expect(parseStatNumeric("47%")).toBe(47);
    expect(parseStatNumeric("—")).toBeNull();
    expect(parseStatNumeric("-3")).toBeNull();
    expect(normalizeSearchToken("Rebotes Ofensivos!")).toBe("rebotes ofensivos");
  });

  it("construye líneas disponibles acotadas e incluye la línea por defecto", () => {
    expect(buildAvailableLines(2.5, 1, 0.5, 4.5)).toEqual([0.5, 1.5, 2.5, 3.5, 4.5]);
    expect(buildAvailableLines(0.5, 1, 0.5, 9.5)).toEqual([0.5, 1.5, 2.5]);
  });

  it("proyecta historial a barras y filas recientes en orden cronológico", () => {
    const totals = historyToLabBars(HISTORY, "total");
    expect(totals.map((b) => b.id)).toEqual(["m1", "m2"]);
    expect(totals.map((b) => b.value)).toEqual([0, 3]);
    expect(historyToLabBars(HISTORY, "against").map((b) => b.value)).toEqual([0, 1]);
    const rows = historyToRecentRows(HISTORY, "TIG");
    expect(rows.map((r) => r.result)).toEqual(["W", "D"]);
    expect(rows[1]?.matchLabel).toBe("AME vs TIG");
  });

  it("filtra partidos por minutos mínimos y suma gol o asistencia", () => {
    const player = {
      name: "Ángel Correa",
      slug: "angel-correa",
      recentGames: [
        { dateIso: "2026-11-20", opponent: "Toluca", opponentAbbr: "TOL", isHome: true, score: "2-1", stats: [{ label: "MIN", value: "90" }, { label: "Goles", value: "1" }, { label: "Asistencias", value: "1" }] },
        { dateIso: "2026-11-13", opponent: "América", isHome: false, stats: [{ label: "MIN", value: "20" }, { label: "Goles", value: "1" }] },
      ],
    };
    const bars = playerRecentGamesToLabBars({
      player: player as Partial<SquadPlayer> as SquadPlayer,
      sport: "football",
      statKey: "goal_or_assist",
      leagueLabel: "Liga MX",
    });
    expect(bars).toHaveLength(1);
    expect(bars[0]).toMatchObject({ value: 2, opponentShort: "TOL", minutesPlayed: 90, isHome: true });
  });
});
