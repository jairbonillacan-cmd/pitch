import React, { useState } from "react";
import type { Meta, StoryObj } from "@storybook/react-vite";
import {
  asLeagueId,
  type LiveMatchDetail,
  type LiveScoreboardEntry,
} from "@pitchlab/contracts/client";
import { EmblemSurfaceProvider } from "../../../sports";
import { redactDatasetForVisitor } from "../../access-guard";
import { useSafeEffect } from "../../hooks";
import type { CatalogPickItem, GamePreviewPayload } from "../../picks-catalog";
import { PlatformProvider } from "../../platform-provider";
import { STORY_DATASET } from "../../story-fixtures";
import type { LeagueStandingsSplitsData } from "../StandingsBracketsSection";
import type { MatchPick, PlatformGame } from "../../types";
import { HomeMatchDetailPanel } from "./HomeMatchDetailPanel";

const meta = {
  title: "Platform v4 / Home / HomeMatchDetailPanel",
  parameters: { layout: "padded" },
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

const LIGA_MX_STANDINGS: LeagueStandingsSplitsData = {
  league: "liga-mx",
  leagueLabel: "Liga MX",
  sport: "football",
  season: "Apertura 2026",
  roundLabel: "Jornada 16",
  updatedAt: "2026-11-21T18:00:00Z",
  hasRelegationZones: false,
  hasConferences: false,
  conferences: [],
  total: [
    {
      rank: 1,
      teamId: "liga-mx.club-america",
      teamSlug: "club-america",
      name: "Club América",
      shortName: "América",
      code: "AME",
      teamHref: "/app/liga-mx/t/club-america",
      conference: null,
      division: null,
      played: 15,
      won: 11,
      drawn: 3,
      lost: 1,
      goalsFor: 31,
      goalsAgainst: 12,
      goalDiff: 19,
      points: 36,
      winPct: null,
      gamesBehind: null,
      seed: 1,
      form: ["W", "W", "D", "W", "W"],
      zoneId: "liguilla",
      zoneLabel: "Liguilla directa",
      zoneTone: "ucl",
    },
    {
      rank: 3,
      teamId: "liga-mx.tigres-uanl",
      teamSlug: "tigres-uanl",
      name: "Tigres UANL",
      shortName: "Tigres",
      code: "TIG",
      teamHref: "/app/liga-mx/t/tigres-uanl",
      conference: null,
      division: null,
      played: 15,
      won: 9,
      drawn: 4,
      lost: 2,
      goalsFor: 25,
      goalsAgainst: 15,
      goalDiff: 10,
      points: 31,
      winPct: null,
      gamesBehind: null,
      seed: 3,
      form: ["W", "L", "W", "D", "W"],
      zoneId: "liguilla",
      zoneLabel: "Liguilla directa",
      zoneTone: "ucl",
    },
  ],
  home: [
    {
      rank: 1,
      teamId: "liga-mx.club-america",
      teamSlug: "club-america",
      name: "Club América",
      shortName: "América",
      code: "AME",
      teamHref: "/app/liga-mx/t/club-america",
      conference: null,
      division: null,
      played: 8,
      won: 7,
      drawn: 1,
      lost: 0,
      goalsFor: 20,
      goalsAgainst: 6,
      goalDiff: 14,
      points: 22,
      winPct: null,
      gamesBehind: null,
      seed: 1,
      form: ["W", "W", "W", "D", "W"],
      zoneId: "liguilla",
      zoneLabel: "Liguilla directa",
      zoneTone: "ucl",
    },
  ],
  away: [
    {
      rank: 4,
      teamId: "liga-mx.tigres-uanl",
      teamSlug: "tigres-uanl",
      name: "Tigres UANL",
      shortName: "Tigres",
      code: "TIG",
      teamHref: "/app/liga-mx/t/tigres-uanl",
      conference: null,
      division: null,
      played: 7,
      won: 3,
      drawn: 2,
      lost: 2,
      goalsFor: 10,
      goalsAgainst: 9,
      goalDiff: 1,
      points: 11,
      winPct: null,
      gamesBehind: null,
      seed: 4,
      form: ["D", "L", "W", "W", "D"],
      zoneId: "liguilla",
      zoneLabel: "Liguilla directa",
      zoneTone: "ucl",
    },
  ],
  zones: [
    {
      id: "liguilla",
      label: "Liguilla directa",
      tone: "ucl",
      startRank: 1,
      endRank: 6,
      scope: "league",
    },
  ],
};

const FOOTBALL_PRE_MAIN_PICK: MatchPick = {
  id: "lmx-ame-tig-1x2-home",
  gameId: "lmx-ame-tig-2026",
  league: asLeagueId("liga-mx"),
  leagueLabel: "Liga MX",
  matchLabel: "América vs Tigres",
  kickoffLocal: "21:00",
  gameStatus: "NS",
  slotIndex: 0,
  category: "principal",
  categoryLabel: "Resultado 1X2",
  risk: "medio",
  engineKey: "singularity",
  engineName: "PitchLab Singularity v5.1",
  marketGroup: "Resultado",
  selectionKey: "home",
  market: "1x2",
  line: null,
  conflictGroup: "home_side",
  label: "América gana",
  rationale: "7 victorias en 8 juegos en el Estadio Azteca con ventaja de +0.78 xG esperado.",
  p: 0.584,
  fairDecimal: 1.71,
  fairAmerican: -141,
  marketDecimal: 1.85,
  marketAmerican: -118,
  marketBookLabel: "Bet365",
  marketCapturedAtUtc: "2026-11-21T17:45:00Z",
  edgePts: 4.3,
  confidenceScore: null,
  suggestedUnits: 1.25,
};

const FOOTBALL_PRE_GAME: PlatformGame = {
  id: "lmx-ame-tig-2026",
  league: asLeagueId("liga-mx"),
  leagueLabel: "Liga MX",
  sport: "football",
  round: "Jornada 16",
  dayId: "2026-11-21",
  dayLabel: "sábado, 21 de noviembre",
  kickoffUtc: "2026-11-22T03:00:00Z",
  kickoffLocal: "21:00",
  venue: "Estadio Azteca",
  referee: "César Ramos",
  status: "NS",
  home: {
    slug: "club-america",
    name: "Club América",
    shortName: "América",
    code: "AME",
    record: "11G-3E-1P",
  },
  away: {
    slug: "tigres-uanl",
    name: "Tigres UANL",
    shortName: "Tigres",
    code: "TIG",
    record: "9G-4E-2P",
  },
  hasForecast: true,
  x12: [0.584, 0.236, 0.18],
  projection: { home: 1.92, away: 1.14, total: 3.06 },
  goalLine: { line: 2.5, pOver: 0.575 },
  confidenceScore: null,
  confidenceLevel: null,
  picks: [FOOTBALL_PRE_MAIN_PICK],
  preGame: {
    cortexSynthesis: "América domina la producción en casa ante un Tigres compacto.",
    tacticalKeys: ["Presión alta en primeros 30 minutos", "Balón parado ofensivo"],
    lineupStatusLabel: "Once probable disponible",
    lineupsConfirmed60m: false,
    probableLineups: {
      sourceLabel: "Reporte oficial PitchLab",
      verifiedAtUtc: "2026-11-21T18:00:00Z",
      status: "predicted",
      homeFormation: "4-2-3-1",
      awayFormation: "4-3-3",
      homeStarters: [
        { name: "Luis Malagón", number: 1, position: "GK" },
        { name: "Kevin Álvarez", number: 5, position: "RB" },
        { name: "Israel Reyes", number: 3, position: "CB" },
        { name: "Sebastián Cáceres", number: 4, position: "CB" },
        { name: "Cristian Calderón", number: 18, position: "LB" },
        { name: "Jonathan dos Santos", number: 6, position: "CDM" },
        { name: "Álvaro Fidalgo", number: 8, position: "CM" },
        { name: "Alejandro Zendejas", number: 17, position: "RW" },
        { name: "Diego Valdés", number: 10, position: "CAM" },
        { name: "Brian Rodríguez", number: 7, position: "LW" },
        { name: "Henry Martín", number: 21, position: "ST" },
      ],
      awayStarters: [
        { name: "Nahuel Guzmán", number: 1, position: "GK" },
        { name: "Javier Aquino", number: 20, position: "RB" },
        { name: "Guido Pizarro", number: 19, position: "CB" },
        { name: "Joaquim Pereira", number: 2, position: "CB" },
        { name: "Jesús Angulo", number: 27, position: "LB" },
        { name: "Rafael Carioca", number: 5, position: "CDM" },
        { name: "Fernando Gorriarán", number: 8, position: "CM" },
        { name: "Juan Brunetta", number: 11, position: "CAM" },
        { name: "Diego Lainez", number: 16, position: "RW" },
        { name: "Marcelo Flores", number: 24, position: "LW" },
        { name: "André-Pierre Gignac", number: 10, position: "ST" },
      ],
    },
    absences: [],
    moneyFlow: null,
  },
  markets: [],
  factors: [
    { label: "Forma local", value: "G-G-E-G-G", sub: "11 goles a favor en últimos 5" },
    { label: "Forma visitante", value: "G-P-G-E-G", sub: "8 goles a favor en últimos 5" },
  ],
  headToHead: [
    { date: "2026-04-18", home: "América", away: "Tigres", homeGoals: 2, awayGoals: 1 },
    { date: "2025-10-25", home: "Tigres", away: "América", homeGoals: 1, awayGoals: 2 },
    { date: "2025-03-15", home: "América", away: "Tigres", homeGoals: 3, awayGoals: 1 },
    { date: "2024-09-21", home: "Tigres", away: "América", homeGoals: 1, awayGoals: 1 },
  ],
  counts: {
    corners: { home: 5.9, away: 4.5, total: 10.4, line: 9.5, pOver: 0.61, sample: { home: 15, away: 15 } },
    fouls: { home: 11.2, away: 12.6, total: 23.8, line: 22.5, pOver: 0.57, sample: { home: 15, away: 15 } },
    yellow: { home: 2.2, away: 2.8, total: 5.0, line: 4.5, pOver: 0.62, sample: { home: 15, away: 15 } },
  },
  updatedAtLabel: "Actualizado hace 6 min",
  spacetime: null,
};

const FOOTBALL_PRE_CATALOG_PICKS: readonly CatalogPickItem[] = [
  {
    id: "lmx-ame-tig-1x2-home",
    gameId: "lmx-ame-tig-2026",
    league: asLeagueId("liga-mx"),
    leagueLabel: "Liga MX",
    sport: "football",
    matchLabel: "América vs Tigres",
    kickoffUtc: "2026-11-22T03:00:00Z",
    kickoffLocal: "21:00",
    gameStatus: "NS",
    family: "1x2",
    familyLabel: "Resultado 1X2",
    category: "resultado",
    axis: "result_ft",
    selectionKey: "home",
    label: "América gana",
    line: null,
    direction: "home",
    pricing: {
      p: 0.584,
      fairOdds: 1.71,
      fairAmerican: -141,
      marketDecimal: 1.85,
      marketAmerican: -118,
      marketBookLabel: "Bet365",
      marketCapturedAtUtc: "2026-11-21T17:45:00Z",
      deVigMarketProb: 0.531,
      deVigMethod: "shin",
      overroundPct: 4.2,
      evPct: 8.0,
      edgePts: 4.3,
      noVigEdgePts: 5.3,
      valueLabel: "Valor +8.0 %",
      hasPositiveValue: true,
    },
    evidence: {
      windows: [
        { window: "L5", label: "L5", hits: 4, sample: 5, pushes: 0, ratePct: 80, meanValue: null, tone: "high" },
        { window: "home_away", label: "Local", hits: 7, sample: 8, pushes: 0, ratePct: 88, meanValue: null, tone: "high" },
        { window: "h2h", label: "H2H", hits: 3, sample: 4, pushes: 0, ratePct: 75, meanValue: null, tone: "high" },
      ],
      xgSignal: {
        homeXg: 1.92,
        awayXg: 1.14,
        totalXg: 3.06,
        marginXg: 0.78,
        source: "spacetime_v5",
        summary: "Proyección xG 1.92 vs 1.14 (+0.78 local)",
      },
      refereeSignal: null,
      bullets: [
        { label: "América ganó 7 de 8 juegos recientes como local", ratePct: 88, tone: "high" },
        { label: "3 victorias de América en últimos 4 cruces directos", ratePct: 75, tone: "high" },
      ],
      avgObservedRatePct: 81,
    },
    settlement: "pending",
    engineName: "PitchLab Singularity v5.1",
    isPrimaryModelPick: true,
    isDerived: false,
    conflictGroup: "home_side",
  },
  {
    id: "lmx-ame-tig-corners-o95",
    gameId: "lmx-ame-tig-2026",
    league: asLeagueId("liga-mx"),
    leagueLabel: "Liga MX",
    sport: "football",
    matchLabel: "América vs Tigres",
    kickoffUtc: "2026-11-22T03:00:00Z",
    kickoffLocal: "21:00",
    gameStatus: "NS",
    family: "corners_total",
    familyLabel: "Córners totales",
    category: "conteos_arbitro",
    axis: "corners_total",
    selectionKey: "over_9.5",
    label: "Más de 9.5 córners",
    line: 9.5,
    direction: "over",
    pricing: {
      p: 0.612,
      fairOdds: 1.63,
      fairAmerican: -158,
      marketDecimal: 1.78,
      marketAmerican: -128,
      marketBookLabel: "Pinnacle",
      marketCapturedAtUtc: "2026-11-21T17:45:00Z",
      deVigMarketProb: 0.548,
      deVigMethod: "proportional",
      overroundPct: 3.5,
      evPct: 8.9,
      edgePts: 5.0,
      noVigEdgePts: 6.4,
      valueLabel: "Valor +8.9 %",
      hasPositiveValue: true,
    },
    evidence: {
      windows: [
        { window: "L5", label: "L5", hits: 4, sample: 5, pushes: 0, ratePct: 80, meanValue: 10.6, tone: "high" },
        { window: "L10", label: "L10", hits: 7, sample: 10, pushes: 0, ratePct: 70, meanValue: 10.4, tone: "high" },
      ],
      xgSignal: null,
      refereeSignal: null,
      bullets: [
        { label: "Promedio combinado de 10.4 córners en últimos 10 juegos", ratePct: 70, tone: "high" },
      ],
      avgObservedRatePct: 75,
    },
    settlement: "pending",
    engineName: "PitchLab Tachyon v5.1",
    isPrimaryModelPick: false,
    isDerived: true,
    conflictGroup: "independent",
  },
];

const FOOTBALL_PRE_PREVIEW: GamePreviewPayload = {
  ok: true,
  gameId: FOOTBALL_PRE_GAME.id,
  fullAccess: true,
  game: {
    id: FOOTBALL_PRE_GAME.id,
    slug: "club-america-vs-tigres-uanl-84a21c",
    league: FOOTBALL_PRE_GAME.league,
    leagueLabel: "Liga MX",
    sport: "football",
    status: "NS",
    kickoffUtc: FOOTBALL_PRE_GAME.kickoffUtc,
    kickoffLocal: "21:00",
    canonicalHref: "/app/liga-mx/g/club-america-vs-tigres-uanl-84a21c",
    venueName: "Estadio Azteca",
    refereeName: "César Ramos",
    refereeSlug: "cesar-ramos",
    score: null,
    projection: { home: 1.92, away: 1.14 },
    x12: [0.584, 0.236, 0.18],
    home: {
      slug: "club-america",
      name: "Club América",
      shortName: "América",
      form: ["W", "W", "D", "W", "W"],
    },
    away: {
      slug: "tigres-uanl",
      name: "Tigres UANL",
      shortName: "Tigres",
      form: ["W", "L", "W", "D", "W"],
    },
  },
  detail: {
    markets: [],
    headToHead: FOOTBALL_PRE_GAME.headToHead,
    factors: FOOTBALL_PRE_GAME.factors,
    v5: {
      epistemic: {
        home: { pPoint: 0.584, pLower90: 0.53, pUpper90: 0.635, halfWidth90: 0.052, conservativeFairDecimal: 1.88, grade: "high" },
        draw: { pPoint: 0.236, pLower90: 0.19, pUpper90: 0.28, halfWidth90: 0.045, conservativeFairDecimal: 5.2, grade: "high" },
        away: { pPoint: 0.18, pLower90: 0.14, pUpper90: 0.22, halfWidth90: 0.04, conservativeFairDecimal: 7.1, grade: "high" },
      },
      microCounts: {
        shots: { home: 14.8, away: 10.6, total: 25.4 },
        shotsOnTarget: { home: 5.4, away: 3.7, total: 9.1 },
        corners: { home: 5.9, away: 4.5, total: 10.4 },
        fouls: { home: 11.2, away: 12.6, total: 23.8 },
        yellowCards: { home: 2.2, away: 2.8, total: 5.0 },
        refereeProfile: {
          name: "César Ramos",
          games: 42,
          cardsMultiplier: 1.16,
          foulsMultiplier: 1.09,
          redsMultiplier: 1.2,
        },
      },
      verifiedSummaryEs: "América domina posesión y volumen de remates en casa frente a Tigres.",
      guardrailPassed: true,
    },
    picksCatalog: {
      gameId: FOOTBALL_PRE_GAME.id,
      league: FOOTBALL_PRE_GAME.league,
      sport: "football",
      gameStatus: "NS",
      generatedAtUtc: "2026-11-21T18:00:00Z",
      engineVersion: "spacetime-v5.1",
      isRedactedForVisitor: false,
      totalPicks: FOOTBALL_PRE_CATALOG_PICKS.length,
      availableFamilies: ["1x2", "corners_total"],
      familyCounts: { "1x2": 1, corners_total: 1 },
      picks: FOOTBALL_PRE_CATALOG_PICKS,
    },
  },
  standings: LIGA_MX_STANDINGS,
  injuries: [
    {
      teamSide: "home",
      player: "Igor Lichnovsky",
      position: "DEF",
      status: "Baja",
      detail: "Recuperación de rodilla",
    },
    {
      teamSide: "away",
      player: "Ozziel Herrera",
      position: "EXT",
      status: "Duda",
      detail: "Sobrecarga muscular",
    },
  ],
};

const LIVE_FOOTBALL_PICK: MatchPick = {
  id: "epl-new-ars-o25",
  gameId: "epl-new-ars-2026",
  league: asLeagueId("premier-league"),
  leagueLabel: "Premier League",
  matchLabel: "Newcastle vs Arsenal",
  kickoffLocal: "11:30",
  gameStatus: "LIVE",
  slotIndex: 0,
  category: "totales",
  categoryLabel: "Goles totales",
  risk: "medio",
  engineKey: "singularity",
  engineName: "PitchLab Singularity v5.1",
  marketGroup: "Goles",
  selectionKey: "over_2.5",
  market: "totals",
  line: 2.5,
  conflictGroup: "over_total",
  label: "Más de 2.5 goles",
  rationale: "Ritmo abierto con xG combinado superior a 2.8.",
  p: 0.628,
  fairDecimal: 1.59,
  fairAmerican: -169,
  marketDecimal: 1.74,
  marketAmerican: -135,
  marketBookLabel: "Pinnacle",
  marketCapturedAtUtc: "2026-11-21T16:50:00Z",
  edgePts: 5.3,
  confidenceScore: null,
  suggestedUnits: 1.0,
};

const LIVE_CORNERS_PICK: MatchPick = {
  ...LIVE_FOOTBALL_PICK,
  id: "epl-new-ars-corners-o95",
  slotIndex: 1,
  category: "tactico",
  categoryLabel: "Córners totales",
  marketGroup: "Córners",
  selectionKey: "over_9.5",
  market: "corners_total",
  line: 9.5,
  conflictGroup: "independent",
  label: "Más de 9.5 córners",
  p: 0.59,
  fairDecimal: 1.69,
  marketDecimal: 1.82,
};

const LIVE_FOOTBALL_GAME: PlatformGame = {
  id: "epl-new-ars-2026",
  league: asLeagueId("premier-league"),
  leagueLabel: "Premier League",
  sport: "football",
  round: "Jornada 12",
  dayId: "2026-11-21",
  dayLabel: "sábado, 21 de noviembre",
  kickoffUtc: "2026-11-21T17:30:00Z",
  kickoffLocal: "11:30",
  venue: "St. James' Park",
  referee: "Chris Kavanagh",
  status: "LIVE",
  score: { home: 2, away: 2 },
  home: {
    slug: "newcastle-united",
    name: "Newcastle United",
    shortName: "Newcastle",
    code: "NEW",
    record: "7G-3E-2P",
  },
  away: {
    slug: "arsenal",
    name: "Arsenal",
    shortName: "Arsenal",
    code: "ARS",
    record: "8G-3E-1P",
  },
  hasForecast: true,
  x12: [0.34, 0.29, 0.37],
  projection: { home: 1.48, away: 1.56, total: 3.04 },
  goalLine: { line: 2.5, pOver: 0.628 },
  confidenceScore: null,
  confidenceLevel: null,
  picks: [LIVE_FOOTBALL_PICK, LIVE_CORNERS_PICK],
  preGame: {
    cortexSynthesis: "Ritmo vertical con ataques constantes en ambas áreas.",
    tacticalKeys: ["Transiciones rápidas por banda", "Presión en salida"],
    lineupStatusLabel: "XI confirmado",
    lineupsConfirmed60m: true,
    absences: [],
    moneyFlow: null,
  },
  markets: [],
  factors: [],
  headToHead: [
    { date: "2026-02-04", home: "Newcastle", away: "Arsenal", homeGoals: 2, awayGoals: 0 },
    { date: "2025-11-02", home: "Arsenal", away: "Newcastle", homeGoals: 1, awayGoals: 1 },
  ],
  updatedAtLabel: "En vivo · 68'",
  spacetime: null,
};

const LIVE_ENTRY: LiveScoreboardEntry = {
  gameId: LIVE_FOOTBALL_GAME.id,
  league: "premier-league",
  phase: "live",
  clock: "68",
  minute: 68,
  score: { home: 2, away: 2 },
  htScore: { home: 0, away: 1 },
  redCards: { home: 0, away: 0 },
  referee: "Chris Kavanagh",
  kickoffUtc: LIVE_FOOTBALL_GAME.kickoffUtc,
};

const LIVE_DETAIL_FIXTURE: LiveMatchDetail = {
  gameId: LIVE_FOOTBALL_GAME.id,
  generatedAt: "2026-11-21T18:55:00Z",
  sourceFetchedAt: "2026-11-21T18:54:50Z",
  entry: LIVE_ENTRY,
  incidents: [
    { order: 1, kind: "goal", side: "away", minute: 33, addedTime: null, player: "E. Eze", secondary: "B. Saka", score: { home: 0, away: 1 }, note: null },
    { order: 2, kind: "goal", side: "home", minute: 49, addedTime: null, player: "H. Barnes", secondary: "B. Guimarães", score: { home: 1, away: 1 }, note: null },
    { order: 3, kind: "yellow", side: "away", minute: 56, addedTime: null, player: "D. Rice", secondary: null, score: { home: 1, away: 1 }, note: null },
    { order: 4, kind: "goal", side: "home", minute: 62, addedTime: null, player: "M. Thiaw", secondary: "K. Trippier", score: { home: 2, away: 1 }, note: null },
    { order: 5, kind: "goal", side: "away", minute: 66, addedTime: null, player: "N. Madueke", secondary: "M. Ødegaard", score: { home: 2, away: 2 }, note: null },
  ],
  stats: {
    home: {
      xg: 1.64,
      shots: 12,
      shotsOnTarget: 4,
      corners: 6,
      possessionPct: 46,
      fouls: 9,
      yellowCards: 1,
      redCards: 0,
      offsides: 3,
      bigChances: 3,
      touchesInBox: 24,
      passAccuracyPct: 81,
    },
    away: {
      xg: 1.88,
      shots: 13,
      shotsOnTarget: 5,
      corners: 3,
      possessionPct: 54,
      fouls: 8,
      yellowCards: 2,
      redCards: 0,
      offsides: 2,
      bigChances: 4,
      touchesInBox: 31,
      passAccuracyPct: 87,
    },
  },
  xgEstimated: false,
  momentum: [
    { minute: 5, value: 22 },
    { minute: 15, value: -18 },
    { minute: 25, value: -36 },
    { minute: 33, value: -64 },
    { minute: 45, value: 14 },
    { minute: 49, value: 58 },
    { minute: 58, value: 42 },
    { minute: 62, value: 71 },
    { minute: 66, value: -55 },
  ],
  xgTimeline: [
    { minute: 33, home: 0.25, away: 0.72 },
    { minute: 49, home: 0.94, away: 1.12 },
    { minute: 62, home: 1.54, away: 1.38 },
    { minute: 68, home: 1.64, away: 1.88 },
  ],
  shots: [
    { minute: 33, side: "away", outcome: "goal", xg: 0.34, x: 89, y: 44, player: "E. Eze" },
    { minute: 49, side: "home", outcome: "goal", xg: 0.28, x: 86, y: 58, player: "H. Barnes" },
    { minute: 62, side: "home", outcome: "goal", xg: 0.41, x: 93, y: 49, player: "M. Thiaw" },
    { minute: 66, side: "away", outcome: "goal", xg: 0.29, x: 88, y: 39, player: "N. Madueke" },
  ],
  nextPollSeconds: null,
  notice: null,
  attribution: "Datos en vivo · PitchLab",
};

const LIVE_FOOTBALL_PREVIEW: GamePreviewPayload = {
  ok: true,
  gameId: LIVE_FOOTBALL_GAME.id,
  fullAccess: true,
  game: {
    id: LIVE_FOOTBALL_GAME.id,
    slug: "newcastle-vs-arsenal-9f2c1a",
    league: LIVE_FOOTBALL_GAME.league,
    leagueLabel: "Premier League",
    sport: "football",
    status: "LIVE",
    kickoffUtc: LIVE_FOOTBALL_GAME.kickoffUtc,
    kickoffLocal: "11:30",
    canonicalHref: "/app/premier-league/g/newcastle-vs-arsenal-9f2c1a",
    venueName: "St. James' Park",
    refereeName: "Chris Kavanagh",
    refereeSlug: "chris-kavanagh",
    score: { home: 2, away: 2 },
    projection: { home: 1.48, away: 1.56 },
    x12: [0.34, 0.29, 0.37],
    home: {
      slug: "newcastle-united",
      name: "Newcastle United",
      shortName: "Newcastle",
      form: ["W", "D", "W", "W", "L"],
    },
    away: {
      slug: "arsenal",
      name: "Arsenal",
      shortName: "Arsenal",
      form: ["W", "W", "W", "D", "W"],
    },
  },
  detail: {
    markets: [],
    headToHead: LIVE_FOOTBALL_GAME.headToHead,
    factors: [],
    v5: null,
    picksCatalog: null,
  },
  standings: null,
  injuries: [],
};

const NBA_MAIN_PICK: MatchPick = {
  id: "nba-bos-mia-ml-home",
  gameId: "nba-bos-mia-2026",
  league: asLeagueId("nba"),
  leagueLabel: "NBA",
  matchLabel: "Celtics vs Heat",
  kickoffLocal: "19:30",
  gameStatus: "NS",
  slotIndex: 0,
  category: "principal",
  categoryLabel: "Ganador Moneyline",
  risk: "conservador",
  engineKey: "minkowski",
  engineName: "PitchLab Minkowski v5.1",
  marketGroup: "Ganador",
  selectionKey: "home",
  market: "nba_moneyline",
  line: null,
  conflictGroup: "home_side",
  label: "Celtics gana",
  rationale: "Diferencial neto de +9.4 en TD Garden con ventaja en ritmo exterior.",
  p: 0.682,
  fairDecimal: 1.47,
  fairAmerican: -213,
  marketDecimal: 1.56,
  marketAmerican: -179,
  marketBookLabel: "Pinnacle",
  marketCapturedAtUtc: "2026-11-21T18:10:00Z",
  edgePts: 4.1,
  confidenceScore: null,
  suggestedUnits: 1.25,
};

const NBA_GAME: PlatformGame = {
  id: "nba-bos-mia-2026",
  league: asLeagueId("nba"),
  leagueLabel: "NBA",
  sport: "basketball",
  round: "Temporada regular",
  dayId: "2026-11-21",
  dayLabel: "sábado, 21 de noviembre",
  kickoffUtc: "2026-11-22T01:30:00Z",
  kickoffLocal: "19:30",
  venue: "TD Garden",
  status: "NS",
  home: {
    slug: "boston-celtics",
    name: "Boston Celtics",
    shortName: "Celtics",
    code: "BOS",
    record: "12G-3P",
  },
  away: {
    slug: "miami-heat",
    name: "Miami Heat",
    shortName: "Heat",
    code: "MIA",
    record: "8G-6P",
  },
  hasForecast: true,
  x12: [0.682, 0, 0.318],
  projection: { home: 116.4, away: 108.2, total: 224.6 },
  goalLine: { line: 222.5, pOver: 0.56 },
  confidenceScore: null,
  confidenceLevel: null,
  picks: [NBA_MAIN_PICK],
  preGame: {
    cortexSynthesis: "Boston llega descansado con ventaja clara en triples por 100 posesiones.",
    tacticalKeys: ["Volumen exterior en esquina", "Control del rebote defensivo"],
    lineupStatusLabel: "Reporte de bajas activo",
    lineupsConfirmed60m: false,
    absences: [],
    moneyFlow: null,
  },
  markets: [],
  factors: [
    { label: "Eficiencia ofensiva", value: "121.4 vs 112.8", sub: "Puntos por 100 posesiones" },
    { label: "Ritmo estimado", value: "98.2 posesiones", sub: "Ritmo medio-alto en TD Garden" },
  ],
  headToHead: [
    { date: "2026-03-14", home: "Celtics", away: "Heat", homeGoals: 118, awayGoals: 104 },
    { date: "2026-01-22", home: "Heat", away: "Celtics", homeGoals: 109, awayGoals: 114 },
  ],
  updatedAtLabel: "Actualizado hace 10 min",
  spacetime: null,
};

const NBA_PREVIEW: GamePreviewPayload = {
  ok: true,
  gameId: NBA_GAME.id,
  fullAccess: true,
  game: {
    id: NBA_GAME.id,
    slug: "celtics-vs-heat-2b8d4e",
    league: NBA_GAME.league,
    leagueLabel: "NBA",
    sport: "basketball",
    status: "NS",
    kickoffUtc: NBA_GAME.kickoffUtc,
    kickoffLocal: "19:30",
    canonicalHref: "/app/nba/g/celtics-vs-heat-2b8d4e",
    venueName: "TD Garden",
    refereeName: null,
    refereeSlug: null,
    score: null,
    projection: { home: 116.4, away: 108.2 },
    x12: [0.682, 0, 0.318],
    home: {
      slug: "boston-celtics",
      name: "Boston Celtics",
      shortName: "Celtics",
      form: ["W", "W", "W", "L", "W"],
    },
    away: {
      slug: "miami-heat",
      name: "Miami Heat",
      shortName: "Heat",
      form: ["W", "L", "W", "W", "L"],
    },
  },
  detail: {
    markets: [],
    headToHead: NBA_GAME.headToHead,
    factors: NBA_GAME.factors,
    v5: {
      epistemic: {
        home: { pPoint: 0.682, pLower90: 0.63, pUpper90: 0.73, halfWidth90: 0.05, conservativeFairDecimal: 1.58, grade: "high" },
        draw: null,
        away: { pPoint: 0.318, pLower90: 0.27, pUpper90: 0.37, halfWidth90: 0.05, conservativeFairDecimal: 3.7, grade: "high" },
      },
      multisportSpecials: {
        sport: "nba",
        highlights: [
          { label: "Total proyectado", value: "224.6 pts", sub: "Línea de referencia 222.5" },
          { label: "Margen esperado", value: "+8.2 pts", sub: "Favorito local Celtics" },
        ],
      },
      verifiedSummaryEs: "Celtics proyecta margen de +8.2 puntos con dominio en eficiencia ofensiva.",
      guardrailPassed: true,
    },
    picksCatalog: null,
  },
  standings: null,
  injuries: [
    {
      teamSide: "away",
      player: "Terry Rozier",
      position: "G",
      status: "Duda",
      detail: "Molestia en tobillo derecho",
    },
  ],
};

export const FutbolPreviaConPicks: Story = {
  globals: { theme: "dark" },
  render: () => (
    <div style={{ maxWidth: 820 }}>
      <HomeMatchDetailPanel
        game={FOOTBALL_PRE_GAME}
        previewOverride={FOOTBALL_PRE_PREVIEW}
      />
    </div>
  ),
};

export const FutbolPreviaConPicksClaro: Story = {
  globals: { theme: "light" },
  render: FutbolPreviaConPicks.render,
};

export const FutbolEnVivoConProgreso: Story = {
  globals: { theme: "dark" },
  render: () => (
    <div style={{ maxWidth: 820 }}>
      <HomeMatchDetailPanel
        game={LIVE_FOOTBALL_GAME}
        liveEntry={LIVE_ENTRY}
        previewOverride={LIVE_FOOTBALL_PREVIEW}
        liveDetailOverride={LIVE_DETAIL_FIXTURE}
      />
    </div>
  ),
};

export const FutbolEnVivoConProgresoClaro: Story = {
  globals: { theme: "light" },
  render: FutbolEnVivoConProgreso.render,
};

export const NbaSinTabAlineaciones: Story = {
  globals: { theme: "dark" },
  render: () => (
    <div style={{ maxWidth: 820 }}>
      <HomeMatchDetailPanel
        game={NBA_GAME}
        previewOverride={NBA_PREVIEW}
      />
    </div>
  ),
};

export const NbaSinTabAlineacionesClaro: Story = {
  globals: { theme: "light" },
  render: NbaSinTabAlineaciones.render,
};

const VISITOR_REDACTED_DATASET = redactDatasetForVisitor(STORY_DATASET);

const EMPTY_PICKS_GAME: PlatformGame = {
  ...FOOTBALL_PRE_GAME,
  id: "lmx-empty-detail-2026",
  hasForecast: false,
  x12: null,
  projection: null,
  goalLine: null,
  picks: [],
  factors: [],
  headToHead: [],
  counts: undefined,
  preGame: {
    cortexSynthesis: "",
    tacticalKeys: [],
    lineupStatusLabel: "Sin alineación publicada",
    lineupsConfirmed60m: false,
    absences: [],
    moneyFlow: null,
  },
};

const EMPTY_PICKS_PREVIEW: GamePreviewPayload = {
  ok: true,
  gameId: EMPTY_PICKS_GAME.id,
  fullAccess: true,
  game: {
    ...FOOTBALL_PRE_PREVIEW.game,
    id: EMPTY_PICKS_GAME.id,
    projection: null,
    x12: [0, 0, 0],
    home: { ...FOOTBALL_PRE_PREVIEW.game.home, form: [] },
    away: { ...FOOTBALL_PRE_PREVIEW.game.away, form: [] },
  },
  detail: {
    markets: [],
    headToHead: [],
    factors: [],
    v5: null,
    picksCatalog: null,
  },
  standings: null,
  injuries: [],
};

const LOADING_PREVIEW_GAME: PlatformGame = {
  ...EMPTY_PICKS_GAME,
  id: "lmx-loading-preview-2026",
};

const ERROR_PREVIEW_GAME: PlatformGame = {
  ...EMPTY_PICKS_GAME,
  id: "lmx-error-preview-2026",
};

const VISITOR_REDACTED_PREVIEW: GamePreviewPayload = {
  ...FOOTBALL_PRE_PREVIEW,
  fullAccess: false,
  game: {
    ...FOOTBALL_PRE_PREVIEW.game,
    projection: null,
    x12: [0, 0, 0],
  },
  detail: {
    markets: [],
    headToHead: FOOTBALL_PRE_GAME.headToHead,
    factors: [],
    v5: null,
    picksCatalog: {
      gameId: FOOTBALL_PRE_GAME.id,
      league: FOOTBALL_PRE_GAME.league,
      sport: "football",
      gameStatus: "NS",
      generatedAtUtc: "2026-11-21T18:00:00Z",
      engineVersion: "spacetime-v5.1",
      isRedactedForVisitor: true,
      totalPicks: FOOTBALL_PRE_CATALOG_PICKS.length,
      availableFamilies: ["1x2", "corners_total"],
      familyCounts: { "1x2": 1, corners_total: 1 },
      picks: FOOTBALL_PRE_CATALOG_PICKS.map((item) => ({
        ...item,
        label: "Selección reservada Pase PitchLab Ultra",
        isRedacted: true,
        pricing: {
          ...item.pricing,
          p: 0,
          fairOdds: 0,
          fairAmerican: 0,
          marketDecimal: null,
          marketAmerican: null,
          marketBookLabel: null,
          evPct: null,
          edgePts: null,
          noVigEdgePts: null,
          valueLabel: null,
          hasPositiveValue: false,
        },
        evidence: {
          windows: [],
          xgSignal: null,
          refereeSignal: null,
          bullets: [],
          avgObservedRatePct: null,
        },
      })),
    },
  },
};

function PreviewFetchInterceptor({
  gameId,
  mode,
  children,
}: {
  readonly gameId: string;
  readonly mode: "pending" | "error";
  readonly children: React.ReactNode;
}): React.JSX.Element {
  const [ready, setReady] = useState(false);

  useSafeEffect(() => {
    const originalFetch = window.fetch;
    const targetPath = `/api/games/${encodeURIComponent(gameId)}/preview`;
    const interceptedFetch: typeof window.fetch = (input, init) => {
      const url =
        typeof input === "string"
          ? input
          : input instanceof URL
            ? input.href
            : input.url;
      if (url.includes(targetPath)) {
        if (mode === "pending") {
          return new Promise<Response>((_resolve, reject) => {
            const signal = init?.signal;
            if (signal?.aborted) {
              reject(new DOMException("Aborted", "AbortError"));
              return;
            }
            signal?.addEventListener(
              "abort",
              () => {
                reject(new DOMException("Aborted", "AbortError"));
              },
              { once: true },
            );
          });
        }
        return new Promise<Response>((resolve, reject) => {
          const signal = init?.signal;
          if (signal?.aborted) {
            reject(new DOMException("Aborted", "AbortError"));
            return;
          }
          const timerId = window.setTimeout(() => {
            resolve(
              new Response(
                JSON.stringify({ ok: false, error: "Error temporal al consultar previa." }),
                {
                  status: 503,
                  headers: { "content-type": "application/json" },
                },
              ),
            );
          }, 45);
          signal?.addEventListener(
            "abort",
            () => {
              window.clearTimeout(timerId);
              reject(new DOMException("Aborted", "AbortError"));
            },
            { once: true },
          );
        });
      }
      return originalFetch.call(window, input, init);
    };

    window.fetch = interceptedFetch;
    setReady(true);

    return () => {
      window.fetch = originalFetch;
    };
  }, [gameId, mode]);

  return ready ? <>{children}</> : <></>;
}

export const EstadoVacioSinPicksOscuro: Story = {
  globals: { theme: "dark" },
  render: () => (
    <EmblemSurfaceProvider surface="app">
      <div style={{ maxWidth: 820 }}>
        <HomeMatchDetailPanel
          game={EMPTY_PICKS_GAME}
          previewOverride={EMPTY_PICKS_PREVIEW}
        />
      </div>
    </EmblemSurfaceProvider>
  ),
};

export const EstadoVacioSinPicksClaro: Story = {
  globals: { theme: "light" },
  render: EstadoVacioSinPicksOscuro.render,
};

export const CargandoPreviewOscuro: Story = {
  globals: { theme: "dark" },
  render: () => (
    <EmblemSurfaceProvider surface="app">
      <PlatformProvider dataset={STORY_DATASET} initialRole="member">
        <PreviewFetchInterceptor gameId={LOADING_PREVIEW_GAME.id} mode="pending">
          <div style={{ maxWidth: 820 }}>
            <HomeMatchDetailPanel game={LOADING_PREVIEW_GAME} />
          </div>
        </PreviewFetchInterceptor>
      </PlatformProvider>
    </EmblemSurfaceProvider>
  ),
};

export const CargandoPreviewClaro: Story = {
  globals: { theme: "light" },
  render: CargandoPreviewOscuro.render,
};

export const ErrorHonestoPreviewOscuro: Story = {
  globals: { theme: "dark" },
  render: () => (
    <EmblemSurfaceProvider surface="app">
      <PlatformProvider dataset={STORY_DATASET} initialRole="member">
        <PreviewFetchInterceptor gameId={ERROR_PREVIEW_GAME.id} mode="error">
          <div style={{ maxWidth: 820 }}>
            <HomeMatchDetailPanel game={ERROR_PREVIEW_GAME} />
          </div>
        </PreviewFetchInterceptor>
      </PlatformProvider>
    </EmblemSurfaceProvider>
  ),
};

export const ErrorHonestoPreviewClaro: Story = {
  globals: { theme: "light" },
  render: ErrorHonestoPreviewOscuro.render,
};

export const VisitanteCeroFugaOscuro: Story = {
  globals: { theme: "dark" },
  render: () => (
    <EmblemSurfaceProvider surface="public">
      <PlatformProvider dataset={VISITOR_REDACTED_DATASET} initialRole="visitor">
        <div style={{ maxWidth: 820 }}>
          <HomeMatchDetailPanel
            game={FOOTBALL_PRE_GAME}
            previewOverride={VISITOR_REDACTED_PREVIEW}
          />
        </div>
      </PlatformProvider>
    </EmblemSurfaceProvider>
  ),
};

export const VisitanteCeroFugaClaro: Story = {
  globals: { theme: "light" },
  render: VisitanteCeroFugaOscuro.render,
};

export const MovilOscuro: Story = {
  globals: { theme: "dark" },
  parameters: { viewport: { defaultViewport: "mobile1" } },
  render: () => (
    <EmblemSurfaceProvider surface="app">
      <div style={{ maxWidth: 375, width: "100%", margin: "0 auto" }}>
        <HomeMatchDetailPanel
          game={FOOTBALL_PRE_GAME}
          previewOverride={FOOTBALL_PRE_PREVIEW}
        />
      </div>
    </EmblemSurfaceProvider>
  ),
};

export const MovilClaro: Story = {
  globals: { theme: "light" },
  parameters: { viewport: { defaultViewport: "mobile1" } },
  render: MovilOscuro.render,
};
