import { describe, expect, it } from "vitest";
import { encodeDraft, restoreDraft } from "../src/platform/parlay-draft";
import { STORY_DATASET } from "../src/platform/story-fixtures";

describe("Borrador privado de parlay", () => {
  const games = STORY_DATASET.games.filter((g) => g.status === "NS" && g.picks.length).slice(0, 2);
  const legs = games.map((game) => ({ pick: game.picks[0]! }));
  const now = Math.min(...games.map((g) => Date.parse(g.kickoffUtc))) - 3_600_000;
  const saved = encodeDraft("member:a", legs, false, now);
  it("restaura solo selecciones vigentes de la misma cuenta y pestaña", () => {
    expect(restoreDraft(saved, "member:a", games, now)?.legs).toHaveLength(2);
    expect(restoreDraft(saved, "member:b", games, now)).toBeNull();
    expect(restoreDraft(saved, "member:a", games, now + 3_600_001)).toBeNull();
    expect(restoreDraft("{}", "member:a", games, now)).toBeNull();
    expect(saved).not.toContain(legs[0]!.pick.label);
  });
  it("rechaza el boleto entero si cambia una cuota, falta un partido o ya empezó", () => {
    expect(restoreDraft(saved, "member:a", games.slice(1), now)).toBeNull();
    const changed = games.map((game) => ({ ...game, picks: game.picks.map((p) => ({ ...p, marketDecimal: 79 })) }));
    expect(restoreDraft(saved, "member:a", changed, now)).toBeNull();
    expect(restoreDraft(saved, "member:a", games.map((g) => ({ ...g, status: "LIVE" })), now)).toBeNull();
  });
});
