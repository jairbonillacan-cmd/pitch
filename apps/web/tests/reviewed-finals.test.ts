import { describe, expect, it } from "vitest";
import { fixtureIdentity } from "@pitchlab/contracts";
import { verifiedStats } from "../src/server/final-stats";
import { supersededObservation } from "../src/server/reviewed-finals";

const key = fixtureIdentity("nhl", "nhl-2026-27", "nhl.montreal-canadiens", "nhl.florida-panthers", "2026-12-05T18:00:00Z");
const season = { key, homeScore: 4, awayScore: 2, updatedAt: "2026-12-06T22:51:51.709Z" };
const prior = { key, id: "nhl-2026-12-05-fla-mtl", home: 3, away: 2, observedAt: "2026-12-05T22:45:31.885Z" };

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
