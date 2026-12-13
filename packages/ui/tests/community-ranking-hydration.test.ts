import { expect, it, vi } from "vitest";
import { rankAnalysts } from "../src/platform/profile-stats";

it("hidrata el mismo ranking de Comunidad con caché de servidor y navegador recién abierto", async () => {
  const earlier = new Date("2026-12-12T00:01:00Z");
  const today = new Date("2026-12-12T23:59:00Z");
  const server = await import("../src/platform/community-examples");
  server.exampleLeaderboardRows(earlier);
  const rows = server.exampleLeaderboardRows(today);
  vi.resetModules();
  const browser = await import("../src/platform/community-examples");
  const fresh = browser.exampleLeaderboardRows(today);
  const top = (source: typeof rows) => rankAnalysts(source, { window: "30d", sort: "units", today })
    .slice(0, 5).map(({ handle, record }) => [handle, record.settled, record.netUnits]);
  expect(top(rows)).toEqual(top(fresh));
  expect(rows[0]?.journal[0]?.sealedAtIso).toBe(fresh[0]?.journal[0]?.sealedAtIso);
});
