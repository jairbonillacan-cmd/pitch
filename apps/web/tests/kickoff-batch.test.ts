import { expect, it, vi } from "vitest";
import { buildServerRawPlatformDataset } from "../src/server/platform-data";
import { collectPreKickoffClosingOdds } from "../src/server/closing-odds";
import * as snapshots from "../src/server/snapshots";

it("consulta una sola versión de los horarios en cada barrido de cuotas", () => {
  const dataset = buildServerRawPlatformDataset();
  const sample = { ...dataset, games: dataset.games.slice(0, 4) };
  expect(sample.games.length).toBeGreaterThan(1);
  const load = vi.spyOn(snapshots, "loadAllActiveLeagueSnapshots");
  try {
    collectPreKickoffClosingOdds(sample);
    expect(load).toHaveBeenCalledTimes(1);
    collectPreKickoffClosingOdds(sample);
    expect(load).toHaveBeenCalledTimes(2);
  } finally {
    load.mockRestore();
  }
});
