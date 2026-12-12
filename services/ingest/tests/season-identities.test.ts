import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolveCanonicalTeam } from "../src/mappings.js";
import { computeStandings } from "../src/pipeline.js";
import { extraTimeExplainsScore, SeasonFinalSchema } from "@pitchlab/contracts";

describe("identidad y forma de la temporada", () => {
  it.each([
    ["Deportivo La Coruña", "deportivo-la-coruna"],
    ["RC Deportivo", "deportivo-la-coruna"],
    ["Deportivo Alavés", "alaves"],
    ["Espanyol Barcelona", "espanyol"],
    ["RCD Espanyol de Barcelona", "espanyol"],
  ])("distingue %s sin resolver por palabras comunes", (name, slug) => {
    expect(resolveCanonicalTeam("laliga", name).id).toBe("laliga." + slug);
  });

  it("publica la forma de la temporada sin volver a descargar otra fuente", () => {
    const workflow = readFileSync(new URL("../../../.github/workflows/pre-mvp-snapshot.yml", import.meta.url), "utf8");
    expect(workflow).not.toContain("season-form-cli");
    const teams = ["a", "b"].map((teamId) => ({ teamId, name: teamId, shortName: teamId, code: teamId, goalsFor: 1, goalsAgainst: 1, gamesPlayed: 1 }));
    const matches = [5, 1, 3, 6, 4, 2].map((i) => ({
      date: "2026-11-0" + i, home: "a", away: "b", homeGoals: i % 3, awayGoals: 1,
    }));
    expect(computeStandings(matches, teams).find((t) => t.teamId === "a")?.form).toEqual(["W", "L", "D", "W", "L"]);
  });

  it("solo acepta una suma exacta de prórroga tras el empate reglamentario", () => {
    const row = { homeScore: 2, awayScore: 2, extraTimeScore: { home: 0, away: 1 } };
    expect(extraTimeExplainsScore(row, 2, 3)).toBe(true);
    expect(extraTimeExplainsScore(row, 2, 4)).toBe(false);
    expect(extraTimeExplainsScore({ ...row, homeScore: 1 }, 1, 3)).toBe(false);
    expect(SeasonFinalSchema.safeParse({ ...row, id: "a", homeTeam: "a", awayTeam: "b", date: "2026-11-01",
      startTime: "2026-11-01T12:00Z", extraTimeScore: { home: -1, away: 0 } }).success).toBe(false);
  });
});
