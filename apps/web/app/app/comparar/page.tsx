import "../../atomic-core.css";
import "../../editorial-primitives.css";
import "../../momios-compare.css";
import React, { Suspense } from "react";
import type { Metadata } from "next";
import { asLeagueId } from "@pitchlab/contracts";
import { CompareHubView, type CompareMode } from "@pitchlab/ui/compare";
import { CompareHubSkeleton } from "@pitchlab/ui/route-skeletons";
import { yieldForStreamFlush } from "../../../src/server/club-shell-viewer";
import {
  buildCompareLeagueCatalog,
  enrichTeamComparisonRanks,
  listComparePlayersForLeague,
  loadPlayerComparison,
  loadTeamComparison,
  toCompareAttackDefensePayload,
} from "../../../src/server/compare";
import { getTeamAttackDefenseComparison } from "../../../src/server/standings-brackets";
import { getViewerAccess } from "../../../src/server/viewer-access";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Comparador H2H | PitchLab",
  description:
    "Compara equipos cara a cara con rangos de ataque y defensa, historial directo real o estadísticas de jugadores por temporada.",
};

async function CompareStreamContent({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}): Promise<React.JSX.Element> {
  await yieldForStreamFlush();
  const [sp, access] = await Promise.all([searchParams, getViewerAccess()]);
  const pickParam = (k: string): string => {
    const v = sp[k];
    return typeof v === "string" ? v.trim() : Array.isArray(v) ? (v[0] ?? "").trim() : "";
  };

  const mode: CompareMode = pickParam("modo") === "jugadores" ? "jugadores" : "equipos";
  const catalog = buildCompareLeagueCatalog();
  const requestedLeague = pickParam("liga").toLowerCase();
  const activeEntry =
    catalog.find((c) => c.league === requestedLeague) ??
    catalog.find((c) => c.league === "liga-mx") ??
    catalog[0];

  const activeLeague = activeEntry?.league ?? asLeagueId("liga-mx");
  const opts = { fullAccess: access.fullAccess };

  const reqA = pickParam("a");
  const reqB = pickParam("b");

  const defaultTeamA = activeEntry?.teams[0]?.slug ?? "";
  const defaultTeamB = activeEntry?.teams[1]?.slug ?? "";
  const teamA = mode === "equipos" && reqA ? reqA : defaultTeamA;
  const teamB =
    mode === "equipos" && reqB && reqB !== teamA
      ? reqB
      : (activeEntry?.teams.find((t) => t.slug !== teamA)?.slug ?? defaultTeamB);

  const rawTeamComparison =
    mode === "equipos" && teamA && teamB ? loadTeamComparison(activeLeague, teamA, teamB, opts) : null;

  const initialAttackDefense =
    access.fullAccess && rawTeamComparison && teamA && teamB && teamA !== teamB
      ? toCompareAttackDefensePayload(
          getTeamAttackDefenseComparison(
            activeLeague,
            rawTeamComparison.teamA.slug,
            rawTeamComparison.teamB.slug,
          ),
          rawTeamComparison.teamA.slug,
          rawTeamComparison.teamB.slug,
        )
      : null;

  const initialTeamComparison = enrichTeamComparisonRanks(
    rawTeamComparison,
    initialAttackDefense,
  );

  const initialPlayerOptions = mode === "jugadores" ? listComparePlayersForLeague(activeLeague) : [];
  const playerA =
    mode === "jugadores" && reqA ? reqA : (initialPlayerOptions[0]?.ref ?? "");
  const playerB =
    mode === "jugadores" && reqB && reqB !== playerA
      ? reqB
      : (initialPlayerOptions.find((p) => p.ref !== playerA)?.ref ?? "");

  const initialPlayerComparison =
    mode === "jugadores" && playerA && playerB
      ? await loadPlayerComparison(activeLeague, playerA, playerB, opts)
      : null;

  return (
    <CompareHubView
      initialMode={mode}
      initialLeague={activeLeague}
      catalog={catalog}
      initialTeamComparison={initialTeamComparison}
      initialPlayerOptions={initialPlayerOptions}
      initialPlayerComparison={initialPlayerComparison}
      initialAttackDefense={initialAttackDefense}
    />
  );
}

export default function ComparePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}): React.JSX.Element {
  return (
    <Suspense fallback={<CompareHubSkeleton />}>
      <CompareStreamContent searchParams={searchParams} />
    </Suspense>
  );
}
