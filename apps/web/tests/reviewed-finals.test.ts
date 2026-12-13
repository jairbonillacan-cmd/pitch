import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { fixtureIdentity } from "@pitchlab/contracts";
import { readFinalScores } from "../src/server/final-scores";
import { verifiedStats } from "../src/server/final-stats";
import { supersededObservation } from "../src/server/reviewed-finals";

const key = fixtureIdentity("nhl", "nhl-2026-27", "nhl.montreal-canadiens", "nhl.florida-panthers", "2026-12-05T18:00:00Z");
const season = { key, homeScore: 4, awayScore: 2, updatedAt: "2026-12-06T22:51:51.709Z" };
const prior = { key, id: "nhl-2026-12-05-fla-mtl", home: 3, away: 2, observedAt: "2026-12-05T22:45:31.885Z" };

const league = "copa-africana";
const cupId = "copa-africana-2026-01-18-senegal-marruecos-bz8995";
const corrected = { home: 0, away: 0, observedAt: "2026-12-13T12:00:00.000Z", source: "bzzoiro" };
const administrative = { ...corrected, away: 3, observedAt: "2026-11-17T12:00:00.000Z" };

function africaFinal(results: typeof corrected[], historyChange = {}) {
  const root = mkdtempSync(join(tmpdir(), "pitchlab-finals-"));
  try {
    const snapshots = join(root, "snapshots");
    mkdirSync(join(snapshots, league), { recursive: true });
    mkdirSync(join(root, "history"));
    const season = "copa-africana-2025";
    const snapshot = {
      schemaVersion: 1, league, season, seasonLabel: "2025–26", periodLabel: "Final",
      updatedAt: corrected.observedAt, source: "bzzoiro", provenance: "derived", isDemo: false, teamRates: {}, analyses: {},
      games: results.map((result) => ({
        league, season, id: cupId, startTime: "2026-01-18T19:00:00.000Z", status: "final", neutralSite: false, result,
        home: { id: league + ".senegal", league, name: "Senegal", shortName: "Senegal", code: "SEN" },
        away: { id: league + ".marruecos", league, name: "Marruecos", shortName: "Marruecos", code: "MAR" },
      })),
    };
    writeFileSync(join(snapshots, league, "latest.json"), JSON.stringify(snapshot));
    writeFileSync(join(root, "history", "international.jsonl"), JSON.stringify({
      id: cupId, date: "2026-01-18", season: "2025–26", homeTeam: "senegal", awayTeam: "marruecos",
      homeScore: 0, awayScore: 3, neutralSite: false, stage: "Copa Africana de Naciones · Final", ...historyChange,
    }));
    return readFinalScores(snapshots);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

it("solo sustituye las dos observaciones administrativas verificadas con evidencia reglamentaria", () => {
  for (const observations of [[administrative, corrected], [corrected, administrative]]) {
    const report = africaFinal(observations);
    expect(report.issues).toEqual({ files: 0, rows: 0, conflicts: 0 });
    expect(report.superseded).toBe(2);
    expect(report.scores.get(cupId)).toMatchObject({ home: 0, away: 0, observedAt: corrected.observedAt });
  }
  expect(africaFinal([administrative]).superseded).toBe(0);
  for (const report of [
    africaFinal([corrected, administrative, { ...corrected, home: 1 }]),
    africaFinal([{ ...corrected, source: "other" }, administrative]),
    africaFinal([corrected, { ...administrative, observedAt: corrected.observedAt }]),
    africaFinal([corrected], { homeTeam: "other" }),
    africaFinal([corrected], { availableAt: "2026-12-14T00:00:00Z" }),
  ]) {
    expect(report.conflicts.has(cupId)).toBe(true);
    expect(report.scores.has(cupId)).toBe(false);
  }
});

describe("revisión de finales", () => {
  it("exige la identidad completa y el marcador comprobado, incluso para un alias", () => {
    expect(supersededObservation(season, prior)).toBe(true);
    expect(supersededObservation({ ...season, homeScore: 5 }, prior)).toBe(false);
    expect(supersededObservation({ ...season, key: "other" }, prior)).toBe(false);
    expect(supersededObservation({ ...season, updatedAt: prior.observedAt }, prior)).toBe(false);
    for (const change of [{ id: "other" }, { home: 1 }, { observedAt: "2026-12-05T22:46:00Z" }, { key: "other" }]) {
      expect(supersededObservation(season, { ...prior, ...change })).toBe(false);
    }
  });

  it("distingue el total acumulado de un tercer marcador y de una edición diferente", () => {
    const cup = fixtureIdentity("fa-cup", "2026/27", "a", "b", "2026-12-05T18:00:00Z");
    const source = { ...season, homeScore: 2, key: cup, extraTimeScore: { home: 1, away: 0 } };
    const result = { ...prior, id: "cup", key: fixtureIdentity("fa-cup", "fa-cup-2026-27", "a", "b", "2026-12-05T18:00Z") };
    expect(supersededObservation(source, result)).toBe(true);
    expect(supersededObservation(source, { ...result, home: 4 })).toBe(false);
    expect(supersededObservation(source, { ...result, key: cup + "x" })).toBe(false);
    expect(supersededObservation(source, { ...result, observedAt: null })).toBe(false);
  });
});

it("no toma estadísticas de otro horario, liga ni partido aunque coincida el marcador", () => {
  const finalEntry = {
    gameId: "primary", league: "liga-mx", phase: "final", clock: null, minute: null,
    score: { home: 2, away: 1 }, htScore: null, redCards: null, kickoffUtc: "2026-11-10T18:00Z",
  };
  const score = {
    gameId: "primary", home: 2, away: 1, observedAt: null,
    fixture: { league: "liga-mx", kickoff: Date.parse(finalEntry.kickoffUtc), ids: ["primary"] },
  };
  const raw = { stats: { home: { total_shots: 7 }, away: { total_shots: 4 } } };
  expect(verifiedStats({ finalEntry, raw }, score)).toMatchObject({ shotsHome: 7, shotsAway: 4 });
  const linked = { finalEntry, raw: { ...raw, event_id: 602407 } };
  expect(verifiedStats(linked, score, "602407")).toMatchObject({ shotsHome: 7, shotsAway: 4 });
  expect(verifiedStats(linked, score, "602408")).toBeNull();
  expect(verifiedStats(linked, score)).toBeNull();
  expect(verifiedStats({ finalEntry }, score)).toBeNull();
  for (const change of [{ gameId: "other" }, { league: "laliga" }, { kickoffUtc: "2026-11-10T19:00Z" }]) {
    expect(verifiedStats({ finalEntry: { ...finalEntry, ...change }, raw }, score)).toBeNull();
  }
});
