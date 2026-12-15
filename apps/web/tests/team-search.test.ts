import { describe, expect, it } from "vitest";
import { searchTeamsDirectory } from "../src/server/player-search";

describe("searchTeamsDirectory", () => {
  it("encuentra equipos fuera de la ventana de partidos del shell", () => {
    const hits = searchTeamsDirectory("Chiefs");
    expect(hits.map((h) => h.href)).toContain("/app/nfl/t/kansas-city-chiefs");
  });

  it("ignora consultas cortas y respeta el límite", () => {
    expect(searchTeamsDirectory("c")).toEqual([]);
    expect(searchTeamsDirectory("fc", 3).length).toBeLessThanOrEqual(3);
  });
});
