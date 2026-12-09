export type HistorySport = "soccer" | "american-football";
export type HistorySourceId = "openfootball" | "nflverse";
export interface HistoryLeagueConfig {
  readonly id: string;
  readonly name: string;
  readonly sport: HistorySport;
  readonly source: HistorySourceId;
  readonly openFootballCode?: string;

  readonly productLeague: boolean;
  readonly expectedGamesPerSeason?: number;
  readonly teamAliases?: Readonly<Record<string, string>>;
  readonly distinctTeamPairs?: ReadonlyArray<readonly [string, string]>;
}
export const OPENFOOTBALL_SEASONS = [
  "2010-11",
  "2011-12",
  "2012-13",
  "2013-14",
  "2014-15",
  "2015-16",
  "2016-17",
  "2017-18",
  "2018-19",
  "2019-20",
  "2020-21",
  "2021-22",
  "2022-23",
  "2023-24",
  "2024-25",
  "2025-26",
  "2026-27",
] as const;
export const HISTORY_LEAGUES = {
  "premier-league": {
    id: "premier-league",
    name: "Premier League",
    sport: "soccer",
    source: "openfootball",
    openFootballCode: "en.1",
    productLeague: true,
    expectedGamesPerSeason: 380,
  },
  "la-liga": {
    id: "la-liga",
    name: "LaLiga",
    sport: "soccer",
    source: "openfootball",
    openFootballCode: "es.1",
    productLeague: true,
    expectedGamesPerSeason: 380,
    teamAliases: {
      "Deportivo Alavés": "alaves",
      "RC Celta de Vigo": "celta",
      "Rayo Vallecano de Madrid": "rayo-vallecano",
      "Real Betis Balompié": "real-betis",
    },
  },
  bundesliga: {
    id: "bundesliga",
    name: "Bundesliga",
    sport: "soccer",
    source: "openfootball",
    openFootballCode: "de.1",
    productLeague: true,
    expectedGamesPerSeason: 306,
    teamAliases: {
      "Bor. Mönchengladbach": "borussia-monchengladbach",
    },
  },
  "serie-a": {
    id: "serie-a",
    name: "Serie A",
    sport: "soccer",
    source: "openfootball",
    openFootballCode: "it.1",
    productLeague: true,
    expectedGamesPerSeason: 380,
    teamAliases: {
      "Atalanta BC": "atalanta",
      "FC Internazionale Milano": "inter",
      "Lazio Roma": "lazio",
      "UC Sampdoria": "sampdoria",
    },
  },
  "ligue-1": {
    id: "ligue-1",
    name: "Ligue 1",
    sport: "soccer",
    source: "openfootball",
    openFootballCode: "fr.1",
    productLeague: true,
    expectedGamesPerSeason: 306,
    teamAliases: {
      "ES Troyes AC": "estac-troyes",
      "Racing Club de Lens": "lens",
      "RC Strasbourg Alsace": "strasbourg",
    },
    distinctTeamPairs: [["ajaccio", "gazelec-ajaccio"]],
  },
  "liga-mx": {
    id: "liga-mx",
    name: "Liga MX",
    sport: "soccer",
    source: "openfootball",
    openFootballCode: "mx.1",
    productLeague: true,
    expectedGamesPerSeason: 306,
  },
  nfl: {
    id: "nfl",
    name: "NFL",
    sport: "american-football",
    source: "nflverse",
    productLeague: true,
  },
} as const satisfies Record<string, HistoryLeagueConfig>;
export type HistoryLeagueId = keyof typeof HISTORY_LEAGUES;
export const DEFAULT_HISTORY_LEAGUES: readonly HistoryLeagueId[] = [
  "premier-league",
  "la-liga",
  "bundesliga",
  "serie-a",
  "ligue-1",
  "liga-mx",
  "nfl",
];
export function isHistoryLeagueId(value: string): value is HistoryLeagueId {
  return Object.prototype.hasOwnProperty.call(HISTORY_LEAGUES, value);
}
export function getHistoryLeague(id: string): HistoryLeagueConfig {
  if (!isHistoryLeagueId(id)) {
    throw new Error(
      `Liga histórica desconocida: '${id}'. Válidas: ${Object.keys(HISTORY_LEAGUES).join(", ")}.`,
    );
  }
  return HISTORY_LEAGUES[id];
}
