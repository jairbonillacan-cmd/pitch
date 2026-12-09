import {
  cleanTeamRouteSlug,
  isSafePublicLabel,
  type PlatformSport,
  type SquadPlayerEntry,
  type TeamSquadEntry,
} from "@pitchlab/contracts";
import {
  isDoubtfulAvailabilityV6,
  isHardBlockedAvailabilityV6,
  type CoupledShotMetricV6,
  type UsPropsSportV6,
} from "@pitchlab/spacetime/v6";
import {
  checkStrictPlayerMinutesAndAvailabilityGuardV6,
  evaluateGuardedUsPlayerPropsV6,
} from "./player-live-stats";
import {
  evaluateCoupledFootballShotsV6,
  evaluateFootballPropV6,
  evaluateGoalkeeperSavesV6,
  normKey,
  parseNumericStat,
  resolveFootballTeamExpectedVolumeV6,
  resolveSoccerKnockoutLegTypeV5,
  resolveSoccerPositionClusterV5,
  round1,
  round2,
  selectPlayableCanonicalLine,
  teamSlugFromId,
  type GuardedCoupledShotLineV6,
  type GuardedGoalkeeperSavesLineV6,
} from "./props-quant-v6";

export function extractStrictAvgMinutesFromSquadPlayer(
  player: SquadPlayerEntry,
  sport: PlatformSport,
): number | null {
  const logs = player.recentGames ?? [];
  const logMins = logs
    .map((g) => {
      const hit = g.stats.find((s) => {
        const lbl = s.label.trim().toUpperCase();
        return lbl === "MIN" || lbl === "MINS" || lbl === "MINUTOS";
      });
      return hit ? parseNumericStat(hit.value) : null;
    })
    .filter((v): v is number => v !== null && v >= 0);

  if (logMins.length > 0) {
    return round1(logMins.reduce((a, b) => a + b, 0) / logMins.length);
  }

  const seasonMinMetric = player.seasonMetrics?.find((m) => {
    const k = m.key.trim().toLowerCase();
    const l = m.label.trim().toUpperCase();
    return (
      k === "min" ||
      k === "minutes" ||
      k === "minutos" ||
      k === "min_per_game" ||
      k === "mpg" ||
      l === "MIN" ||
      l === "MINUTOS" ||
      l === "MPG"
    );
  });
  const seasonGpMetric = player.seasonMetrics?.find((m) => {
    const k = m.key.trim().toLowerCase();
    const l = m.label.trim().toUpperCase();
    return k === "gp" || l === "JJ" || l === "PJ";
  });
  const seasonGp =
    (seasonGpMetric ? parseNumericStat(seasonGpMetric.value) : null) ??
    player.stats.appearances;

  return normalizeSeasonMinutesPerGame(sport, seasonMinMetric, seasonGp, null);
}

function platformSportToUsPropsSport(sport: PlatformSport): UsPropsSportV6 | null {
  if (sport === "basketball") return "nba";
  if (sport === "baseball") return "mlb";
  if (sport === "ice-hockey") return "nhl";
  if (sport === "american-football") return "nfl";
  return null;
}

export interface DeriveMatchPlayerPropsV6Input {
  readonly gameId: string;
  readonly league: string;
  readonly sport: PlatformSport;
  readonly homeTeamName: string;
  readonly homeTeamSlug: string;
  readonly awayTeamName: string;
  readonly awayTeamSlug: string;
  readonly homeSquad: TeamSquadEntry | null;
  readonly awaySquad: TeamSquadEntry | null;
  readonly homeProjectedGoals?: number | null;
  readonly awayProjectedGoals?: number | null;
  readonly homeExpectedShots?: number | null;
  readonly awayExpectedShots?: number | null;
  readonly homeExpectedSoT?: number | null;
  readonly awayExpectedSoT?: number | null;
  readonly confirmedHomeStarters?: readonly string[];
  readonly confirmedAwayStarters?: readonly string[];
  readonly injuryStatusByTeamPlayer?: ReadonlyMap<string, string>;
  readonly allowFull: boolean;
}

export interface DerivedMatchPlayerPropV6 {
  readonly id: string;
  readonly sport: PlatformSport;
  readonly league: string;
  readonly playerName: string;
  readonly playerSlug: string;
  readonly teamSide: "home" | "away";
  readonly teamName: string;
  readonly teamSlug: string;
  readonly positionLabel: string | null;
  readonly photoKey: string | null;
  readonly fallbackPhotoKey: string | null;
  readonly marketKey: string;
  readonly marketLabel: string;
  readonly unitEs: string;
  readonly direction: "over";
  readonly selectionLabel: string;
  readonly line: number;
  readonly projectionMean: number;
  readonly projectionSd: number;
  readonly pOver: number;
  readonly pUnder: number;
  readonly fairOverDecimal: number;
  readonly fairUnderDecimal: number;
  readonly avgMinutes: number | null;
  readonly sampleGames: number;
  readonly lineupStatus: "confirmed" | "probable" | null;
  readonly availabilityStatus: "available" | "doubtful";
  readonly engineName: "PitchLab Spacetime v6.0";
  readonly source:
    | "spacetime_coupled_shots_v6"
    | "spacetime_goalkeeper_saves_v6"
    | "spacetime_us_props_v6";
  readonly rationaleEs: string;
  readonly recentValues: readonly number[];
  readonly allCanonicalLines?: readonly {
    readonly line: number;
    readonly pOver: number;
    readonly fairOverDecimal: number;
    readonly selectionLabel: string;
  }[];
}

export function deriveMatchPlayerPropsV6(
  params: DeriveMatchPlayerPropsV6Input,
): readonly DerivedMatchPlayerPropV6[] {
  if (!params.allowFull) {
    return [];
  }

  const canonicalInjuryMap = new Map<string, string>();
  if (params.injuryStatusByTeamPlayer) {
    for (const [rawKey, status] of params.injuryStatusByTeamPlayer.entries()) {
      const sepIdx = rawKey.indexOf("|");
      if (sepIdx <= 0) continue;
      const rawTeamPart = rawKey.slice(0, sepIdx);
      const rawPlayerPart = rawKey.slice(sepIdx + 1);
      const pNorm = normKey(rawPlayerPart);
      if (!pNorm) continue;
      const canonTeam = cleanTeamRouteSlug(rawTeamPart);
      const lowerTeam = rawTeamPart.trim().toLowerCase();
      if (canonTeam) canonicalInjuryMap.set(`${canonTeam}|${pNorm}`, status);
      if (lowerTeam) canonicalInjuryMap.set(`${lowerTeam}|${pNorm}`, status);
    }
  }

  const out: DerivedMatchPlayerPropV6[] = [];
  const sides: ReadonlyArray<{
    readonly side: "home" | "away";
    readonly teamName: string;
    readonly teamSlug: string;
    readonly rawTeamSlug: string;
    readonly squad: TeamSquadEntry | null;
    readonly teamProjGoals: number | null;
    readonly oppProjGoals: number | null;
    readonly teamShots: number | null;
    readonly teamSoT: number | null;
    readonly oppSoT: number | null;
    readonly starters: ReadonlySet<string>;
  }> = [
    {
      side: "home",
      teamName: params.homeTeamName,
      teamSlug: params.homeSquad?.teamSlug ?? params.homeTeamSlug,
      rawTeamSlug: params.homeTeamSlug,
      squad: params.homeSquad,
      teamProjGoals: params.homeProjectedGoals ?? null,
      oppProjGoals: params.awayProjectedGoals ?? null,
      teamShots: params.homeExpectedShots ?? null,
      teamSoT: params.homeExpectedSoT ?? null,
      oppSoT: params.awayExpectedSoT ?? null,
      starters: new Set((params.confirmedHomeStarters ?? []).map((n) => normKey(n))),
    },
    {
      side: "away",
      teamName: params.awayTeamName,
      teamSlug: params.awaySquad?.teamSlug ?? params.awayTeamSlug,
      rawTeamSlug: params.awayTeamSlug,
      squad: params.awaySquad,
      teamProjGoals: params.awayProjectedGoals ?? null,
      oppProjGoals: params.homeProjectedGoals ?? null,
      teamShots: params.awayExpectedShots ?? null,
      teamSoT: params.awayExpectedSoT ?? null,
      oppSoT: params.homeExpectedSoT ?? null,
      starters: new Set((params.confirmedAwayStarters ?? []).map((n) => normKey(n))),
    },
  ];

  const usSport = platformSportToUsPropsSport(params.sport);

  for (const s of sides) {
    if (!s.squad || !isSafePublicLabel(s.teamName)) continue;
    const teamLookupSlugs = Array.from(
      new Set(
        [
          cleanTeamRouteSlug(s.teamSlug),
          s.teamSlug.trim().toLowerCase(),
          cleanTeamRouteSlug(s.rawTeamSlug),
          s.rawTeamSlug.trim().toLowerCase(),
          cleanTeamRouteSlug(s.squad.teamId),
        ].filter((v) => v.length > 0),
      ),
    );

    for (const player of s.squad.players) {
      if (!isSafePublicLabel(player.name)) continue;
      const pNorm = normKey(player.name);
      let reportedInjury: string | null = null;
      for (const slugCandidate of teamLookupSlugs) {
        const hit = canonicalInjuryMap.get(`${slugCandidate}|${pNorm}`);
        if (hit) {
          reportedInjury = hit;
          break;
        }
      }

      if (isHardBlockedAvailabilityV6(player.availability, reportedInjury)) {
        continue;
      }

      const availabilityStatus: "available" | "doubtful" = isDoubtfulAvailabilityV6(
        player.availability,
        reportedInjury,
      )
        ? "doubtful"
        : "available";
      const safePosition = isSafePublicLabel(player.positionLabel) ? player.positionLabel : null;

      if (params.sport === "football") {
        if (player.stats.appearances < 3) continue;
        const avgMinutes = extractStrictAvgMinutesFromSquadPlayer(player, "football");
        const guard = checkStrictPlayerMinutesAndAvailabilityGuardV6({
          sport: "football",
          avgMinutes,
          availability: player.availability,
          injuryStatus: reportedInjury,
        });
        if (!guard.eligible || avgMinutes === null) continue;

        const isStarter = s.starters.size > 0 && s.starters.has(normKey(player.name));
        const lineupStatus: "confirmed" | "probable" | null = isStarter ? "confirmed" : "probable";

        if (player.positionGroup === "GK") {
          if (player.stats.saves < 3) continue;
          const gkEval = evaluateGoalkeeperSavesV6({
            playerName: player.name,
            saves: player.stats.saves,
            shotsFaced: player.stats.shotsFaced,
            goalsConceded: player.stats.goalsConceded,
            appearances: player.stats.appearances,
            subIns: player.stats.subIns,
            avgMinutes,
            oppExpectedSoT: s.oppSoT,
            oppProjectedGoals: s.oppProjGoals,
            availability: player.availability,
            injuryStatus: reportedInjury,
            allowFull: true,
          });
          const bestLine = selectPlayableCanonicalLine(gkEval.lines);
          if (
            gkEval.eligible &&
            bestLine &&
            bestLine.pOver !== null &&
            bestLine.pUnder !== null &&
            bestLine.fairOverDecimal !== null &&
            bestLine.fairUnderDecimal !== null &&
            gkEval.expectedSaves !== null
          ) {
            out.push({
              id: `${params.gameId}-v6-${player.slug}-saves-${bestLine.line}`,
              sport: "football",
              league: params.league,
              playerName: player.name,
              playerSlug: player.slug,
              teamSide: s.side,
              teamName: s.teamName,
              teamSlug: s.teamSlug,
              positionLabel: safePosition,
              photoKey: player.photoKey ?? null,
              fallbackPhotoKey: player.fallbackPhotoKey ?? null,
              marketKey: "player_saves",
              marketLabel: "Atajadas",
              unitEs: "atajadas",
              direction: "over",
              selectionLabel: bestLine.selectionLabel,
              line: bestLine.line,
              projectionMean: round2(gkEval.expectedSaves),
              projectionSd: round2(Math.max(0.85, Math.sqrt(Math.max(0.5, gkEval.expectedSaves)))),
              pOver: bestLine.pOver,
              pUnder: bestLine.pUnder,
              fairOverDecimal: bestLine.fairOverDecimal,
              fairUnderDecimal: bestLine.fairUnderDecimal,
              avgMinutes,
              sampleGames: player.stats.appearances,
              lineupStatus,
              availabilityStatus,
              engineName: "PitchLab Spacetime v6.0",
              source: "spacetime_goalkeeper_saves_v6",
              rationaleEs: `${player.stats.saves} atajadas en ${player.stats.appearances} PJ · proyección acoplada ${gkEval.expectedSaves.toFixed(2)} atajadas.`,
              recentValues: [],
              allCanonicalLines: gkEval.lines
                .filter(
                  (l): l is GuardedGoalkeeperSavesLineV6 & { pOver: number; fairOverDecimal: number } =>
                    l.pOver !== null && l.fairOverDecimal !== null,
                )
                .map((l) => ({
                  line: l.line,
                  pOver: l.pOver,
                  fairOverDecimal: l.fairOverDecimal,
                  selectionLabel: l.selectionLabel,
                })),
            });
          }
          continue;
        }

        const metricsToEval: ReadonlyArray<{
          readonly metric: CoupledShotMetricV6;
          readonly count: number;
          readonly minCount: number;
        }> = [
          { metric: "shots_on_target", count: player.stats.shotsOnTarget, minCount: 2 },
          { metric: "shots", count: player.stats.shots, minCount: 4 },
        ];

        for (const item of metricsToEval) {
          if (item.count < item.minCount) continue;
          const coupled = evaluateCoupledFootballShotsV6({
            metric: item.metric,
            playerName: player.name,
            positionGroup: player.positionGroup,
            positionLabel: player.positionLabel,
            seasonCount: item.count,
            seasonShotsTotal: player.stats.shots,
            appearances: player.stats.appearances,
            subIns: player.stats.subIns,
            avgMinutes,
            teamExpectedShots: s.teamShots,
            teamExpectedSoT: s.teamSoT,
            teamProjectedGoals: s.teamProjGoals,
            lineupStatus,
            availability: player.availability,
            injuryStatus: reportedInjury,
            allowFull: true,
          });
          const bestLine = selectPlayableCanonicalLine(coupled.lines);
          if (
            coupled.eligible &&
            bestLine &&
            bestLine.pOver !== null &&
            bestLine.pUnder !== null &&
            bestLine.fairOverDecimal !== null &&
            bestLine.fairUnderDecimal !== null &&
            coupled.muProjected !== null
          ) {
            out.push({
              id: `${params.gameId}-v6-${player.slug}-${bestLine.marketKey}-${bestLine.line}`,
              sport: "football",
              league: params.league,
              playerName: player.name,
              playerSlug: player.slug,
              teamSide: s.side,
              teamName: s.teamName,
              teamSlug: s.teamSlug,
              positionLabel: safePosition,
              photoKey: player.photoKey ?? null,
              fallbackPhotoKey: player.fallbackPhotoKey ?? null,
              marketKey: bestLine.marketKey,
              marketLabel: bestLine.marketLabel,
              unitEs: bestLine.unitEs,
              direction: "over",
              selectionLabel: bestLine.selectionLabel,
              line: bestLine.line,
              projectionMean: round2(coupled.muProjected),
              projectionSd: round2(Math.max(0.45, Math.sqrt(Math.max(0.3, coupled.muProjected)))),
              pOver: bestLine.pOver,
              pUnder: bestLine.pUnder,
              fairOverDecimal: bestLine.fairOverDecimal,
              fairUnderDecimal: bestLine.fairUnderDecimal,
              avgMinutes,
              sampleGames: player.stats.appearances,
              lineupStatus,
              availabilityStatus,
              engineName: "PitchLab Spacetime v6.0",
              source: "spacetime_coupled_shots_v6",
              rationaleEs: `${item.count} ${bestLine.unitEs} en ${player.stats.appearances} PJ · proyección acoplada ${coupled.muProjected.toFixed(2)} ${bestLine.unitEs}.`,
              recentValues: [],
              allCanonicalLines: coupled.lines
                .filter(
                  (l): l is GuardedCoupledShotLineV6 & { pOver: number; fairOverDecimal: number } =>
                    l.pOver !== null && l.fairOverDecimal !== null,
                )
                .map((l) => ({
                  line: l.line,
                  pOver: l.pOver,
                  fairOverDecimal: l.fairOverDecimal,
                  selectionLabel: l.selectionLabel,
                })),
            });
          }
        }
        continue;
      }

      if (usSport) {
        const seasonCols = (player.seasonMetrics ?? []).map((m) => ({
          key: m.key,
          label: m.label,
          value: m.value,
        }));
        const recentCols = (player.recentGames ?? []).map((rg) => ({
          stats: rg.stats.map((st) => ({ label: st.label, value: st.value })),
        }));
        if (seasonCols.length === 0 && recentCols.length === 0) continue;

        const usProps = evaluateGuardedUsPlayerPropsV6({
          sport: usSport,
          playerName: player.name,
          playerSlug: player.slug,
          teamSlug: s.teamSlug,
          teamName: s.teamName,
          positionLabel: player.positionLabel,
          availability: player.availability,
          injuryStatus: reportedInjury,
          injuryNote: player.injuryDetail ?? null,
          seasonMetrics: seasonCols,
          recentGames: recentCols,
        });

        for (const prop of usProps) {
          out.push({
            id: `${params.gameId}-v6-${usSport}-${player.slug}-${prop.metric.toLowerCase()}-${prop.line}`,
            sport: params.sport,
            league: params.league,
            playerName: prop.playerName,
            playerSlug: prop.playerSlug,
            teamSide: s.side,
            teamName: prop.teamName,
            teamSlug: prop.teamSlug,
            positionLabel: safePosition ?? prop.role,
            photoKey: player.photoKey ?? null,
            fallbackPhotoKey: player.fallbackPhotoKey ?? null,
            marketKey: `${usSport}_${prop.metric.toLowerCase()}`,
            marketLabel: prop.metricLabelEs,
            unitEs: prop.unitEs,
            direction: "over",
            selectionLabel: prop.selectionLabelOver,
            line: prop.line,
            projectionMean: round2(prop.muAdjusted),
            projectionSd: round2(prop.sdEffective),
            pOver: prop.pOver,
            pUnder: prop.pUnder,
            fairOverDecimal: prop.fairOverDecimal,
            fairUnderDecimal: prop.fairUnderDecimal,
            avgMinutes: prop.avgMinutes,
            sampleGames: prop.sampleGames,
            lineupStatus: null,
            availabilityStatus: prop.availabilityStatus,
            engineName: "PitchLab Spacetime v6.0",
            source: "spacetime_us_props_v6",
            rationaleEs: `Proyección ${prop.muAdjusted.toFixed(1)} ${prop.unitEs} en muestra de ${prop.sampleGames} JJ.`,
            recentValues: prop.recentValues,
          });
        }
      }
    }
  }

  return out;
}

export function normalizeSeasonMinutesPerGame(
  sport: PlatformSport,
  seasonMinMetric: { readonly key: string; readonly label: string; readonly value: string } | undefined,
  seasonGp: number,
  avgFromLogs: number | null,
): number | null {
  if (!seasonMinMetric) return null;
  const raw = parseNumericStat(seasonMinMetric.value);
  if (raw === null) return null;

  const k = seasonMinMetric.key.trim().toLowerCase();
  const l = seasonMinMetric.label.trim().toUpperCase();
  const isExplicitPerGame =
    k.includes("per_game") ||
    k.includes("avg") ||
    k === "mpg" ||
    l.includes("/P") ||
    l.includes("MPG");
  const isExplicitTotal = k.includes("total") || l.includes("TOTAL");

  if (sport === "basketball") {
    if (
      !isExplicitPerGame &&
      seasonGp > 1 &&
      (isExplicitTotal ||
        raw > 48 ||
        (avgFromLogs !== null && avgFromLogs > 0 && raw / avgFromLogs >= Math.max(2, seasonGp * 0.6)))
    ) {
      return round1(raw / seasonGp);
    }
    return round1(raw);
  }

  if (!isExplicitPerGame && seasonGp > 1 && (isExplicitTotal || raw > 110)) {
    return round1(raw / seasonGp);
  }
  return round1(raw);
}
