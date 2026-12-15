import { NextResponse } from "next/server";
import { withSessionRead } from "../../../src/server/api-guards";
import { hasControlOrBidiChars, sanitizeQueryText } from "../../../src/server/query-params";
import {
  enrichTeamComparisonRanks,
  listComparePlayersForLeague,
  loadPlayerComparison,
  loadTeamComparison,
  toCompareAttackDefensePayload,
} from "../../../src/server/compare";
import { PRODUCT_LEAGUES, type ProductLeague } from "../../../src/server/snapshots";
import { getTeamAttackDefenseComparison } from "../../../src/server/standings-brackets";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function isProductLeague(value: string): value is ProductLeague {
  return (PRODUCT_LEAGUES as readonly string[]).includes(value);
}

export const GET = withSessionRead(
  {
    bucket: "compare",
    allowBetaPin: true,
    watermark: true,
    resourceKey: ({ request }) => new URL(request.url).search.slice(0, 200),
    cacheControl: "private, no-store",
  },
  async ({ request, access }) => {
    const url = new URL(request.url);
    const mode = url.searchParams.get("modo") === "jugadores" ? "jugadores" : "equipos";
    const league = sanitizeQueryText(url.searchParams.get("liga") ?? "liga-mx", 64).toLowerCase();
    if (!isProductLeague(league)) {
      return NextResponse.json({ error: "Liga no válida" }, { status: 400 });
    }
    const rawA = url.searchParams.get("a") ?? "";
    const rawB = url.searchParams.get("b") ?? "";
    if (hasControlOrBidiChars(rawA) || hasControlOrBidiChars(rawB)) {
      return NextResponse.json({ error: "Parámetro inválido" }, { status: 400 });
    }
    const a = sanitizeQueryText(rawA, 120);
    const b = sanitizeQueryText(rawB, 120);

    const opts = { fullAccess: access.fullAccess };

    if (mode === "jugadores") {
      const includeOptions = url.searchParams.get("opciones") !== "0";
      if (!includeOptions && (!a || !b || a === b)) {
        return NextResponse.json({ error: "Selecciona dos jugadores distintos." }, { status: 400 });
      }
      const playerOptions = includeOptions ? listComparePlayersForLeague(league) : [];
      const refA = a || playerOptions[0]?.ref || "";
      const refB =
        b && b !== refA
          ? b
          : (playerOptions.find((p) => p.ref !== refA)?.ref ?? "");
      const playerComparison =
        refA && refB ? await loadPlayerComparison(league, refA, refB, opts) : null;
      return NextResponse.json(includeOptions ? { playerOptions, playerComparison } : { playerComparison });
    }

    const rawTeamComparison = a && b ? loadTeamComparison(league, a, b, opts) : null;
    const attackDefense =
      access.fullAccess && rawTeamComparison && a !== b
        ? toCompareAttackDefensePayload(
            getTeamAttackDefenseComparison(
              league,
              rawTeamComparison.teamA.slug,
              rawTeamComparison.teamB.slug,
            ),
            rawTeamComparison.teamA.slug,
            rawTeamComparison.teamB.slug,
          )
        : null;
    const teamComparison = enrichTeamComparisonRanks(rawTeamComparison, attackDefense);
    return NextResponse.json({ teamComparison, attackDefense });
  },
);
