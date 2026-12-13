import { LIVE_CAPABLE_BZZOIRO_LEAGUES } from "@pitchlab/contracts";
import { expansionIdentity } from "@pitchlab/ingest/providers/bzzoiro-fixture";
import { getBzzoiroTeamId } from "@pitchlab/sports-assets";
import type { FinalMatchScore } from "./final-scores";

export function finalStatsIdentity(score: FinalMatchScore) {
  const fixture = score.fixture;
  if (!fixture?.homeTeam || !fixture.awayTeam || fixture.ids.length > 40 || !Number.isFinite(fixture.kickoff)) return;
  const leagues = LIVE_CAPABLE_BZZOIRO_LEAGUES[fixture.league];
  const key = fixture.ids.find((id) => /^[a-z0-9._-]{1,128}$/.test(id));
  if (!leagues?.length || !key || !fixture.ids.includes(score.gameId)) return;
  const home = getBzzoiroTeamId(fixture.league, fixture.homeTeam);
  const away = getBzzoiroTeamId(fixture.league, fixture.awayTeam);
  const expanded = expansionIdentity(fixture.league, fixture.kickoff, fixture.homeTeam, fixture.awayTeam, fixture.ids);
  if (!expanded && (!home || !away || home === away)) return;
  return { key, fixture, leagues, home, away, expanded };
}
