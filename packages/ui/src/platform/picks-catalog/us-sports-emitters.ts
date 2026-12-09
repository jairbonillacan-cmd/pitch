import { normalCdf } from "../spacetime-markets";
import type { PlatformGame } from "../types";
import {
  NBA_PROP_DEFAULT_MIN_MINUTES,
  type CatalogBuildContext,
  type LineupConfirmationStatus,
  type NbaPlayerPropCandidateInput,
  type NbaPlayerPropStatKey,
  type PlayerPropMeta,
} from "./catalog-types";
import { buildNumericSeriesEvidenceWindows } from "./evidence-engine";
import {
  NBA_PROP_DEFAULT_SD,
  NBA_PROP_STAT_LABELS,
  clamp,
  clampProb,
  formatSignedLine,
  lookupPublishedProb,
  lookupQuote,
  mapPlayerPropItemToNbaStat,
  negBinomOverUnder,
  negBinomPmfArray,
  normalInvCdf,
  normalizeName,
  resolveLineupStatusForPlayer,
  resolveSameBookCompanionDecimals,
  round1,
  round2,
  roundToHalf,
  sanitizeSafePhotoKey,
  type EmitPickArgs,
  type IndexedQuote,
} from "./quote-index-and-math";

export function emitNbaCatalog(
  game: PlatformGame,
  context: CatalogBuildContext,
  quoteIndex: ReadonlyMap<string, IndexedQuote>,
  emit: (args: EmitPickArgs) => void,
): void {
  const home = game.home.shortName || game.home.name;
  const away = game.away.shortName || game.away.name;
  const rawX12 = game.x12;
  const homeMean = game.projection?.home ?? null;
  const awayMean = game.projection?.away ?? null;

  let pHome = 0.5;
  if (rawX12 && rawX12[0] + rawX12[2] > 0) {
    pHome = clampProb(rawX12[0] / (rawX12[0] + rawX12[2]));
  } else if (homeMean !== null && awayMean !== null) {
    pHome = clampProb(normalCdf((homeMean - awayMean) / 12.2));
  }
  const pAway = clampProb(1 - pHome);

  const qH = lookupQuote(quoteIndex, ["h2h|home", "moneyline|home", "1x2|home"]);
  const qA = lookupQuote(quoteIndex, ["h2h|away", "moneyline|away", "1x2|away"]);
  const mlComp = resolveSameBookCompanionDecimals([qH, qA]);
  emit({
    family: "nba_moneyline",
    selectionKey: "home",
    label: `Gana ${home}`,
    line: null,
    direction: "home",
    p: pHome,
    marketDecimal: qH?.decimal ?? null,
    companionMarketDecimals: mlComp,
    companionIndex: 0,
    marketBookLabel: qH?.bookLabel,
    marketCapturedAtUtc: qH?.capturedAtUtc,
    bookQuotes: qH?.bookQuotes,
    isDerived: false,
  });
  emit({
    family: "nba_moneyline",
    selectionKey: "away",
    label: `Gana ${away}`,
    line: null,
    direction: "away",
    p: pAway,
    marketDecimal: qA?.decimal ?? null,
    companionMarketDecimals: mlComp,
    companionIndex: 1,
    marketBookLabel: qA?.bookLabel,
    marketCapturedAtUtc: qA?.capturedAtUtc,
    bookQuotes: qA?.bookQuotes,
    isDerived: false,
  });

  if (homeMean !== null && awayMean !== null && homeMean > 50 && awayMean > 50) {
    const marginMean = homeMean - awayMean;
    const totalMean = game.projection?.total ?? homeMean + awayMean;
    let sigmaMargin = 12.2;
    const zWin = normalInvCdf(pHome);
    if (Math.abs(zWin) > 0.08 && Math.sign(zWin) === Math.sign(marginMean)) {
      const cal = marginMean / zWin;
      if (cal >= 8.5 && cal <= 16.5) sigmaMargin = cal;
    }
    const sigmaTotal = 17.2;

    const centerSpread = roundToHalf(-marginMean);
    for (const hLine of Array.from(new Set([centerSpread - 3, centerSpread, centerSpread + 3]))) {
      const aLine = -hLine;
      const pHomeCover = clampProb(1 - normalCdf((-hLine - marginMean) / sigmaMargin));
      const qSH = lookupQuote(quoteIndex, [
        `spread|home_${formatSignedLine(hLine)}|${hLine}`,
        `spread|home|${hLine}`,
        `spreads|home|${hLine}`,
        `nba_spread|home|${hLine}`,
      ]);
      const qSA = lookupQuote(quoteIndex, [
        `spread|away_${formatSignedLine(aLine)}|${aLine}`,
        `spread|away|${aLine}`,
        `spreads|away|${aLine}`,
        `nba_spread|away|${aLine}`,
      ]);
      const comp = resolveSameBookCompanionDecimals([qSH, qSA]);
      emit({
        family: "nba_spread",
        selectionKey: `home_${formatSignedLine(hLine)}`,
        label: `${home} (${formatSignedLine(hLine)})`,
        line: hLine,
        direction: "home",
        p: pHomeCover,
        marketDecimal: qSH?.decimal ?? null,
        companionMarketDecimals: comp,
        companionIndex: 0,
        marketBookLabel: qSH?.bookLabel,
        marketCapturedAtUtc: qSH?.capturedAtUtc,
        isDerived: !qSH,
      });
      emit({
        family: "nba_spread",
        selectionKey: `away_${formatSignedLine(aLine)}`,
        label: `${away} (${formatSignedLine(aLine)})`,
        line: aLine,
        direction: "away",
        p: clampProb(1 - pHomeCover),
        marketDecimal: qSA?.decimal ?? null,
        companionMarketDecimals: comp,
        companionIndex: 1,
        marketBookLabel: qSA?.bookLabel,
        marketCapturedAtUtc: qSA?.capturedAtUtc,
        isDerived: !qSA,
      });
    }

    const centerTotal = roundToHalf(totalMean);
    for (const line of [centerTotal - 5, centerTotal, centerTotal + 5].filter((l) => l >= 170)) {
      const pOver = clampProb(1 - normalCdf((line - totalMean) / sigmaTotal));
      const qO = lookupQuote(quoteIndex, [
        `totals|over_${line}|${line}`,
        `totals|over|${line}`,
        `nba_totals|over|${line}`,
      ]);
      const qU = lookupQuote(quoteIndex, [
        `totals|under_${line}|${line}`,
        `totals|under|${line}`,
        `nba_totals|under|${line}`,
      ]);
      const comp = resolveSameBookCompanionDecimals([qO, qU]);
      emit({
        family: "nba_totals",
        selectionKey: `over_${line}`,
        label: `Más de ${line} puntos`,
        line,
        direction: "over",
        p: pOver,
        marketDecimal: qO?.decimal ?? null,
        companionMarketDecimals: comp,
        companionIndex: 0,
        marketBookLabel: qO?.bookLabel,
        marketCapturedAtUtc: qO?.capturedAtUtc,
        isDerived: !qO,
      });
      emit({
        family: "nba_totals",
        selectionKey: `under_${line}`,
        label: `Menos de ${line} puntos`,
        line,
        direction: "under",
        p: clampProb(1 - pOver),
        marketDecimal: qU?.decimal ?? null,
        companionMarketDecimals: comp,
        companionIndex: 1,
        marketBookLabel: qU?.bookLabel,
        marketCapturedAtUtc: qU?.capturedAtUtc,
        isDerived: !qU,
      });
    }
  }

  emitNbaPlayerProps(game, context, emit);
}

export function emitNbaPlayerProps(
  game: PlatformGame,
  context: CatalogBuildContext,
  emit: (args: EmitPickArgs) => void,
): void {
  const byPlayer = new Map<
    string,
    {
      playerName: string;
      playerSlug?: string;
      photoKey?: string | null;
      teamSlug?: string | null;
      teamSide: "home" | "away";
      teamName: string;
      position: string;
      lineupStatus?: LineupConfirmationStatus;
      minMinutes?: number;
      avgMinutes?: number | null;
      matchLogs?: NbaPlayerPropCandidateInput["matchLogs"];
      statProjections: Partial<
        Record<
          NbaPlayerPropStatKey,
          {
            readonly line: number;
            readonly mean: number;
            readonly sd?: number;
            readonly last10?: readonly number[];
            readonly overDecimal?: number | null;
            readonly underDecimal?: number | null;
            readonly bookLabel?: string | null;
            readonly capturedAtUtc?: string | null;
          }
        >
      >;
    }
  >();

  for (const c of context.nbaPlayers ?? []) {
    const key = normalizeName(c.playerName);
    byPlayer.set(key, {
      playerName: c.playerName,
      playerSlug: c.playerSlug,
      photoKey: c.photoKey ?? null,
      teamSlug: c.teamSlug ?? null,
      teamSide: c.teamSide,
      teamName: c.teamName,
      position: c.position,
      lineupStatus: c.lineupStatus,
      minMinutes: c.minMinutes,
      avgMinutes: c.avgMinutes,
      matchLogs: c.matchLogs,
      statProjections: { ...(c.statProjections ?? {}) },
    });
  }

  for (const pp of context.playerProps ?? []) {
    if (pp.gameId !== game.id) continue;
    const statKey = mapPlayerPropItemToNbaStat(pp.statLabel);
    if (!statKey) continue;
    const isHome =
      pp.teamSlug === game.home.slug || normalizeName(pp.teamName) === normalizeName(game.home.name);
    const key = normalizeName(pp.player);
    let bucket = byPlayer.get(key);
    if (!bucket) {
      const rawCarrier = pp as typeof pp & {
        readonly avgMinutes?: number | null;
        readonly minutesPerGame?: number | null;
      };
      const realAvgMinutes =
        typeof rawCarrier.avgMinutes === "number" && Number.isFinite(rawCarrier.avgMinutes)
          ? rawCarrier.avgMinutes
          : typeof rawCarrier.minutesPerGame === "number" &&
              Number.isFinite(rawCarrier.minutesPerGame)
            ? rawCarrier.minutesPerGame
            : null;
      bucket = {
        playerName: pp.player,
        teamSide: isHome ? "home" : "away",
        teamName: pp.teamName,
        position: pp.position,
        avgMinutes: realAvgMinutes,
        statProjections: {},
      };
      byPlayer.set(key, bucket);
    }
    if (!bucket.statProjections[statKey]) {
      bucket.statProjections[statKey] = {
        line: pp.baseLine,
        mean: pp.projectionMean,
        sd: pp.projectionSd,
        last10: pp.last10,
        overDecimal: null,
        underDecimal: null,
      };
    }
  }

  const candidates = Array.from(byPlayer.values());

  const statOrder: readonly NbaPlayerPropStatKey[] = ["PTS", "REB", "AST", "3PM"];

  for (const cand of candidates) {
    const minMinutes = Math.max(
      NBA_PROP_DEFAULT_MIN_MINUTES,
      typeof cand.minMinutes === "number" && Number.isFinite(cand.minMinutes)
        ? cand.minMinutes
        : NBA_PROP_DEFAULT_MIN_MINUTES,
    );
    const lineupCheck = resolveLineupStatusForPlayer(
      game,
      cand.playerName,
      cand.teamSide,
      cand.lineupStatus,
    );
    if (lineupCheck.isRuledOut) continue;

    const qualifiedLogs = cand.matchLogs
      ? cand.matchLogs.filter((l) => Number.isFinite(l.minutesPlayed) && l.minutesPlayed >= minMinutes)
      : null;

    if (qualifiedLogs !== null) {
      if (qualifiedLogs.length < 3) continue;
    } else if (
      typeof cand.avgMinutes !== "number" ||
      !Number.isFinite(cand.avgMinutes) ||
      cand.avgMinutes < minMinutes
    ) {
      continue;
    }

    const playerSlug =
      cand.playerSlug ?? normalizeName(cand.playerName).replace(/\s+/g, "-");

    for (const statKey of statOrder) {
      const proj = cand.statProjections?.[statKey];
      const logValues = qualifiedLogs
        ? qualifiedLogs
            .map((l) => l[statKey])
            .filter((v): v is number => typeof v === "number" && Number.isFinite(v))
        : proj?.last10
          ? [...proj.last10]
          : [];

      if (!proj && logValues.length < 3) continue;

      const sampleMean =
        logValues.length > 0
          ? logValues.reduce((acc, v) => acc + v, 0) / logValues.length
          : null;
      const mean = round2(proj?.mean ?? sampleMean ?? 0);
      if (mean <= 0.2) continue;

      const sd = round2(
        Math.max(0.65, proj?.sd ?? NBA_PROP_DEFAULT_SD[statKey]),
      );
      const line = proj?.line ?? roundToHalf(mean);

      const pOver =
        statKey === "3PM"
          ? clamp(negBinomOverUnder(mean, 4.2, line).pOver, 0.08, 0.92)
          : clamp(1 - normalCdf((line - mean) / sd), 0.08, 0.92);
      const pUnder = clamp(1 - pOver, 0.08, 0.92);

      const comp =
        proj?.overDecimal && proj?.underDecimal ? [proj.overDecimal, proj.underDecimal] : null;
      const avgMinutes = qualifiedLogs
        ? round1(qualifiedLogs.reduce((s, l) => s + l.minutesPlayed, 0) / qualifiedLogs.length)
        : cand.avgMinutes ?? null;

      const meta: PlayerPropMeta = {
        playerName: cand.playerName,
        playerSlug,
        teamSide: cand.teamSide,
        teamName: cand.teamName,
        teamSlug: cand.teamSlug ?? (cand.teamSide === "home" ? game.home.slug : game.away.slug),
        photoKey: sanitizeSafePhotoKey(cand.photoKey),
        position: cand.position,
        statKey,
        statLabel: NBA_PROP_STAT_LABELS[statKey],
        minMinutesGuard: minMinutes,
        qualifyingMatches: qualifiedLogs ? qualifiedLogs.length : logValues.length,
        avgMinutes,
        lineupStatus: lineupCheck.status,
        projectionMean: mean,
        projectionSd: sd,
      };

      const overWindows = buildNumericSeriesEvidenceWindows({
        values: logValues,
        line,
        direction: "over",
        subjectLabel: cand.playerName,
      });
      const underWindows = buildNumericSeriesEvidenceWindows({
        values: logValues,
        line,
        direction: "under",
        subjectLabel: cand.playerName,
      });

      emit({
        family: "nba_player_props",
        selectionKey: `${playerSlug}_${statKey.toLowerCase()}_over_${line}`,
        label: `${cand.playerName} · Más de ${line} ${statKey}`,
        line,
        direction: "over",
        p: pOver,
        marketDecimal: proj?.overDecimal ?? null,
        companionMarketDecimals: comp,
        companionIndex: 0,
        marketBookLabel: proj?.bookLabel ?? null,
        marketCapturedAtUtc: proj?.capturedAtUtc ?? null,
        isDerived: !proj?.overDecimal,
        precomputedWindows: overWindows,
        contextBullets: [`Proyección ${mean.toFixed(1)} ${statKey} (±${sd.toFixed(1)})`],
        playerMeta: meta,
      });
      emit({
        family: "nba_player_props",
        selectionKey: `${playerSlug}_${statKey.toLowerCase()}_under_${line}`,
        label: `${cand.playerName} · Menos de ${line} ${statKey}`,
        line,
        direction: "under",
        p: pUnder,
        marketDecimal: proj?.underDecimal ?? null,
        companionMarketDecimals: comp,
        companionIndex: 1,
        marketBookLabel: proj?.bookLabel ?? null,
        marketCapturedAtUtc: proj?.capturedAtUtc ?? null,
        isDerived: !proj?.underDecimal,
        precomputedWindows: underWindows,
        contextBullets: [`Proyección ${mean.toFixed(1)} ${statKey} (±${sd.toFixed(1)})`],
        playerMeta: meta,
      });
    }
  }
}


export function emitMlbCatalog(
  game: PlatformGame,
  context: CatalogBuildContext,
  quoteIndex: ReadonlyMap<string, IndexedQuote>,
  emit: (args: EmitPickArgs) => void,
): void {
  const home = game.home.shortName || game.home.name;
  const away = game.away.shortName || game.away.name;
  const homeFull = game.projection?.home ?? 4.35;
  const awayFull = game.projection?.away ?? 4.15;
  const totalFull = game.projection?.total ?? homeFull + awayFull;

  const muH9 = Math.max(0.8, homeFull * 0.945);
  const muA9 = Math.max(0.8, awayFull * 0.945);
  const pmfH9 = negBinomPmfArray(muH9, 5.5, 22);
  const pmfA9 = negBinomPmfArray(muA9, 5.5, 22);

  let pHome9 = 0;
  let pAway9 = 0;
  let pTie9 = 0;
  let pHomeRlMinus15 = 0;
  let pAwayRlMinus15 = 0;

  const totalDist = new Array<number>(52).fill(0);
  const pHomeEi = clamp(0.535 + 0.12 * Math.tanh((muH9 - muA9) / 3), 0.44, 0.63);
  const pAwayEi = 1 - pHomeEi;
  const eiAddedDist: ReadonlyArray<readonly [number, number]> = [
    [1, 0.34],
    [2, 0.27],
    [3, 0.19],
    [4, 0.12],
    [5, 0.08],
  ];

  for (let h = 0; h < pmfH9.length; h += 1) {
    for (let a = 0; a < pmfA9.length; a += 1) {
      const p = pmfH9[h]! * pmfA9[a]!;
      if (h > a) {
        pHome9 += p;
        if (h - a >= 2) pHomeRlMinus15 += p;
        totalDist[Math.min(51, h + a)]! += p;
      } else if (a > h) {
        pAway9 += p;
        if (a - h >= 2) pAwayRlMinus15 += p;
        totalDist[Math.min(51, h + a)]! += p;
      } else {
        pTie9 += p;
        pHomeRlMinus15 += p * pHomeEi * 0.22;
        pAwayRlMinus15 += p * pAwayEi * 0.48;
        for (const [extraRuns, w] of eiAddedDist) {
          totalDist[Math.min(51, h + a + extraRuns)]! += p * w;
        }
      }
    }
  }

  const rawX12 = game.x12;
  const pHomeMl = clampProb(
    rawX12 && rawX12[0] + rawX12[2] > 0
      ? rawX12[0] / (rawX12[0] + rawX12[2])
      : pHome9 + pTie9 * pHomeEi,
  );
  const pAwayMl = clampProb(1 - pHomeMl);

  const qH = lookupQuote(quoteIndex, ["h2h|home", "moneyline|home", "1x2|home"]);
  const qA = lookupQuote(quoteIndex, ["h2h|away", "moneyline|away", "1x2|away"]);
  const mlComp = resolveSameBookCompanionDecimals([qH, qA]);
  emit({
    family: "mlb_moneyline",
    selectionKey: "home",
    label: `Gana ${home}`,
    line: null,
    direction: "home",
    p: pHomeMl,
    marketDecimal: qH?.decimal ?? null,
    companionMarketDecimals: mlComp,
    companionIndex: 0,
    marketBookLabel: qH?.bookLabel,
    marketCapturedAtUtc: qH?.capturedAtUtc,
    bookQuotes: qH?.bookQuotes,
    isDerived: false,
    contextBullets: [`Probabilidad de extra innings: ${(pTie9 * 100).toFixed(1)} %`],
  });
  emit({
    family: "mlb_moneyline",
    selectionKey: "away",
    label: `Gana ${away}`,
    line: null,
    direction: "away",
    p: pAwayMl,
    marketDecimal: qA?.decimal ?? null,
    companionMarketDecimals: mlComp,
    companionIndex: 1,
    marketBookLabel: qA?.bookLabel,
    marketCapturedAtUtc: qA?.capturedAtUtc,
    bookQuotes: qA?.bookQuotes,
    isDerived: false,
    contextBullets: [`Probabilidad de extra innings: ${(pTie9 * 100).toFixed(1)} %`],
  });

  const homeFav = pHomeMl >= 0.5;
  const rlHomeLine = homeFav ? -1.5 : 1.5;
  const rlAwayLine = -rlHomeLine;
  const pRlHome = clampProb(homeFav ? pHomeRlMinus15 : 1 - pAwayRlMinus15);
  const pRlAway = clampProb(1 - pRlHome);
  const qRlH = lookupQuote(quoteIndex, [
    `spread|home_${formatSignedLine(rlHomeLine)}|${rlHomeLine}`,
    `spread|home|${rlHomeLine}`,
    `spreads|home|${rlHomeLine}`,
    `mlb_run_line|home|${rlHomeLine}`,
  ]);
  const qRlA = lookupQuote(quoteIndex, [
    `spread|away_${formatSignedLine(rlAwayLine)}|${rlAwayLine}`,
    `spread|away|${rlAwayLine}`,
    `spreads|away|${rlAwayLine}`,
    `mlb_run_line|away|${rlAwayLine}`,
  ]);
  const rlComp = resolveSameBookCompanionDecimals([qRlH, qRlA]);
  emit({
    family: "mlb_run_line",
    selectionKey: `home_${formatSignedLine(rlHomeLine)}`,
    label: `${home} (${formatSignedLine(rlHomeLine)}) Run Line`,
    line: rlHomeLine,
    direction: "home",
    p: pRlHome,
    marketDecimal: qRlH?.decimal ?? null,
    companionMarketDecimals: rlComp,
    companionIndex: 0,
    marketBookLabel: qRlH?.bookLabel,
    marketCapturedAtUtc: qRlH?.capturedAtUtc,
    isDerived: !qRlH,
    contextBullets: ["Incluye resolución exacta de entradas extra"],
  });
  emit({
    family: "mlb_run_line",
    selectionKey: `away_${formatSignedLine(rlAwayLine)}`,
    label: `${away} (${formatSignedLine(rlAwayLine)}) Run Line`,
    line: rlAwayLine,
    direction: "away",
    p: pRlAway,
    marketDecimal: qRlA?.decimal ?? null,
    companionMarketDecimals: rlComp,
    companionIndex: 1,
    marketBookLabel: qRlA?.bookLabel,
    marketCapturedAtUtc: qRlA?.capturedAtUtc,
    isDerived: !qRlA,
    contextBullets: ["Incluye resolución exacta de entradas extra"],
  });

  const muH5 = Math.max(0.5, homeFull * 0.555);
  const muA5 = Math.max(0.5, awayFull * 0.555);
  const pmfH5 = negBinomPmfArray(muH5, 4.8, 16);
  const pmfA5 = negBinomPmfArray(muA5, 4.8, 16);
  let pF5H = 0;
  let pF5T = 0;
  let pF5A = 0;
  for (let h = 0; h < pmfH5.length; h += 1) {
    for (let a = 0; a < pmfA5.length; a += 1) {
      const p = pmfH5[h]! * pmfA5[a]!;
      if (h > a) pF5H += p;
      else if (h === a) pF5T += p;
      else pF5A += p;
    }
  }
  const pubF5H = lookupPublishedProb(quoteIndex, ["mlb_f5|home", "f5_moneyline|f5_home"]);
  const pubF5T = lookupPublishedProb(quoteIndex, ["mlb_f5|tie"]);
  const pubF5A = lookupPublishedProb(quoteIndex, ["mlb_f5|away", "f5_moneyline|f5_away"]);
  const f5FinalH = clampProb(pubF5H ?? pF5H);
  const f5FinalT = clampProb(pubF5T ?? pF5T);
  const f5FinalA = clampProb(pubF5A ?? pF5A);
  const f5Sum = f5FinalH + f5FinalT + f5FinalA;

  emit({
    family: "mlb_f5",
    selectionKey: "f5_home",
    label: `F5 · ${home} (Primeras 5 entradas)`,
    line: null,
    direction: "home",
    axisOverride: "result_f5",
    p: clampProb(f5FinalH / f5Sum),
    isDerived: pubF5H === null,
    contextBullets: [`Proyección F5: ${muH5.toFixed(2)} – ${muA5.toFixed(2)} carreras`],
  });
  emit({
    family: "mlb_f5",
    selectionKey: "f5_tie",
    label: "F5 · Empate tras 5 entradas",
    line: null,
    direction: "draw",
    axisOverride: "result_f5",
    p: clampProb(f5FinalT / f5Sum),
    isDerived: pubF5T === null,
  });
  emit({
    family: "mlb_f5",
    selectionKey: "f5_away",
    label: `F5 · ${away} (Primeras 5 entradas)`,
    line: null,
    direction: "away",
    axisOverride: "result_f5",
    p: clampProb(f5FinalA / f5Sum),
    isDerived: pubF5A === null,
  });

  const f5TotalMean = muH5 + muA5;
  const f5Line = clamp(roundToHalf(f5TotalMean), 3.5, 7.5);
  let pF5Over = 0;
  for (let h = 0; h < pmfH5.length; h += 1) {
    for (let a = 0; a < pmfA5.length; a += 1) {
      if (h + a > f5Line) pF5Over += pmfH5[h]! * pmfA5[a]!;
    }
  }
  emit({
    family: "mlb_f5",
    selectionKey: `f5_over_${f5Line}`,
    label: `F5 · Más de ${f5Line} carreras`,
    line: f5Line,
    direction: "over",
    axisOverride: "f5_totals",
    p: clampProb(pF5Over),
    isDerived: true,
    contextBullets: [`Total proyectado F5: ${f5TotalMean.toFixed(2)} carreras`],
  });
  emit({
    family: "mlb_f5",
    selectionKey: `f5_under_${f5Line}`,
    label: `F5 · Menos de ${f5Line} carreras`,
    line: f5Line,
    direction: "under",
    axisOverride: "f5_totals",
    p: clampProb(1 - pF5Over),
    isDerived: true,
  });

  const centerRuns = clamp(roundToHalf(totalFull), 6.5, 11.5);
  for (const line of Array.from(new Set([centerRuns - 1, centerRuns, centerRuns + 1])).filter(
    (l) => l >= 5.5 && l <= 13.5,
  )) {
    let pOver = 0;
    for (let r = 0; r < totalDist.length; r += 1) {
      if (r > line) pOver += totalDist[r]!;
    }
    const qO = lookupQuote(quoteIndex, [
      `totals|over_${line}|${line}`,
      `totals|over|${line}`,
      `mlb_totals|over|${line}`,
    ]);
    const qU = lookupQuote(quoteIndex, [
      `totals|under_${line}|${line}`,
      `totals|under|${line}`,
      `mlb_totals|under|${line}`,
    ]);
    const comp = resolveSameBookCompanionDecimals([qO, qU]);
    emit({
      family: "mlb_totals",
      selectionKey: `over_${line}`,
      label: `Más de ${line} carreras`,
      line,
      direction: "over",
      p: clampProb(pOver),
      marketDecimal: qO?.decimal ?? null,
      companionMarketDecimals: comp,
      companionIndex: 0,
      marketBookLabel: qO?.bookLabel,
      marketCapturedAtUtc: qO?.capturedAtUtc,
      isDerived: !qO,
      contextBullets: [`Total esperado (incl. extras): ${totalFull.toFixed(1)} carreras`],
    });
    emit({
      family: "mlb_totals",
      selectionKey: `under_${line}`,
      label: `Menos de ${line} carreras`,
      line,
      direction: "under",
      p: clampProb(1 - pOver),
      marketDecimal: qU?.decimal ?? null,
      companionMarketDecimals: comp,
      companionIndex: 1,
      marketBookLabel: qU?.bookLabel,
      marketCapturedAtUtc: qU?.capturedAtUtc,
      isDerived: !qU,
    });
  }

  void context;
}


export function emitNhlCatalog(
  game: PlatformGame,
  quoteIndex: ReadonlyMap<string, IndexedQuote>,
  emit: (args: EmitPickArgs) => void,
): void {
  const home = game.home.shortName || game.home.name;
  const away = game.away.shortName || game.away.name;
  const homeFull = game.projection?.home ?? 3.1;
  const awayFull = game.projection?.away ?? 2.9;
  const totalFull = game.projection?.total ?? homeFull + awayFull;

  const muHReg = Math.max(1.0, homeFull * 0.94);
  const muAReg = Math.max(1.0, awayFull * 0.94);
  const pmfH = negBinomPmfArray(muHReg, 14.0, 14);
  const pmfA = negBinomPmfArray(muAReg, 14.0, 14);

  const rawX12 = game.x12;
  const pHomeMl = clampProb(
    rawX12 && rawX12[0] + rawX12[2] > 0
      ? rawX12[0] / (rawX12[0] + rawX12[2])
      : normalCdf((homeFull - awayFull) / 2.15),
  );
  const pAwayMl = clampProb(1 - pHomeMl);

  const EMPTY_NET_SHARE = 0.24;
  let pOt = 0;
  let pHomeMinus15 = 0;
  let pAwayMinus15 = 0;
  const totalDist = new Array<number>(30).fill(0);

  for (let h = 0; h < pmfH.length; h += 1) {
    for (let a = 0; a < pmfA.length; a += 1) {
      const p = pmfH[h]! * pmfA[a]!;
      const diff = h - a;
      if (diff === 0) {
        pOt += p;
        totalDist[Math.min(29, h + a + 1)]! += p;
      } else if (diff === 1) {
        pHomeMinus15 += p * EMPTY_NET_SHARE;
        totalDist[Math.min(29, h + a)]! += p * (1 - EMPTY_NET_SHARE);
        totalDist[Math.min(29, h + a + 1)]! += p * EMPTY_NET_SHARE;
      } else if (diff === -1) {
        pAwayMinus15 += p * EMPTY_NET_SHARE;
        totalDist[Math.min(29, h + a)]! += p * (1 - EMPTY_NET_SHARE);
        totalDist[Math.min(29, h + a + 1)]! += p * EMPTY_NET_SHARE;
      } else if (diff >= 2) {
        pHomeMinus15 += p;
        totalDist[Math.min(29, h + a)]! += p;
      } else {
        pAwayMinus15 += p;
        totalDist[Math.min(29, h + a)]! += p;
      }
    }
  }

  const qH = lookupQuote(quoteIndex, ["h2h|home", "moneyline|home", "1x2|home"]);
  const qA = lookupQuote(quoteIndex, ["h2h|away", "moneyline|away", "1x2|away"]);
  const mlComp = resolveSameBookCompanionDecimals([qH, qA]);
  emit({
    family: "nhl_moneyline",
    selectionKey: "home",
    label: `Gana ${home} (incl. OT/SO)`,
    line: null,
    direction: "home",
    p: pHomeMl,
    marketDecimal: qH?.decimal ?? null,
    companionMarketDecimals: mlComp,
    companionIndex: 0,
    marketBookLabel: qH?.bookLabel,
    marketCapturedAtUtc: qH?.capturedAtUtc,
    bookQuotes: qH?.bookQuotes,
    isDerived: false,
    contextBullets: [`Probabilidad de prórroga/SO: ${(pOt * 100).toFixed(1)} %`],
  });
  emit({
    family: "nhl_moneyline",
    selectionKey: "away",
    label: `Gana ${away} (incl. OT/SO)`,
    line: null,
    direction: "away",
    p: pAwayMl,
    marketDecimal: qA?.decimal ?? null,
    companionMarketDecimals: mlComp,
    companionIndex: 1,
    marketBookLabel: qA?.bookLabel,
    marketCapturedAtUtc: qA?.capturedAtUtc,
    bookQuotes: qA?.bookQuotes,
    isDerived: false,
    contextBullets: [`Probabilidad de prórroga/SO: ${(pOt * 100).toFixed(1)} %`],
  });

  const homeFav = pHomeMl >= 0.5;
  const plHomeLine = homeFav ? -1.5 : 1.5;
  const plAwayLine = -plHomeLine;
  const pubHomePl = lookupPublishedProb(quoteIndex, [
    "nhl_puckline|home_-1.5|-1.5",
    "nhl_puck_line|home_-1.5|-1.5",
    "nhl_puckline|home|-1.5",
  ]);
  const pPlHome = clampProb(
    homeFav ? (pubHomePl ?? pHomeMinus15) : 1 - pAwayMinus15,
  );
  const pPlAway = clampProb(1 - pPlHome);
  const qPlH = lookupQuote(quoteIndex, [
    `nhl_puckline|home_${formatSignedLine(plHomeLine)}|${plHomeLine}`,
    `nhl_puck_line|home|${plHomeLine}`,
    `spread|home_${formatSignedLine(plHomeLine)}|${plHomeLine}`,
    `spreads|home|${plHomeLine}`,
  ]);
  const qPlA = lookupQuote(quoteIndex, [
    `nhl_puckline|away_${formatSignedLine(plAwayLine)}|${plAwayLine}`,
    `nhl_puck_line|away|${plAwayLine}`,
    `spread|away_${formatSignedLine(plAwayLine)}|${plAwayLine}`,
    `spreads|away|${plAwayLine}`,
  ]);
  const plComp = resolveSameBookCompanionDecimals([qPlH, qPlA]);
  emit({
    family: "nhl_puck_line",
    selectionKey: `home_${formatSignedLine(plHomeLine)}`,
    label: `${home} (${formatSignedLine(plHomeLine)}) Puck Line`,
    line: plHomeLine,
    direction: "home",
    p: pPlHome,
    marketDecimal: qPlH?.decimal ?? null,
    companionMarketDecimals: plComp,
    companionIndex: 0,
    marketBookLabel: qPlH?.bookLabel,
    marketCapturedAtUtc: qPlH?.capturedAtUtc,
    isDerived: !qPlH,
    contextBullets: ["Incluye ajuste de gol a portería vacía (empty-net)"],
  });
  emit({
    family: "nhl_puck_line",
    selectionKey: `away_${formatSignedLine(plAwayLine)}`,
    label: `${away} (${formatSignedLine(plAwayLine)}) Puck Line`,
    line: plAwayLine,
    direction: "away",
    p: pPlAway,
    marketDecimal: qPlA?.decimal ?? null,
    companionMarketDecimals: plComp,
    companionIndex: 1,
    marketBookLabel: qPlA?.bookLabel,
    marketCapturedAtUtc: qPlA?.capturedAtUtc,
    isDerived: !qPlA,
    contextBullets: ["Incluye ajuste de gol a portería vacía (empty-net)"],
  });

  const nhlLines = Array.from(new Set([5.5, roundToHalf(totalFull), 6.5]))
    .filter((l) => l >= 4.5 && l <= 8.5)
    .sort((a, b) => a - b);
  for (const line of nhlLines) {
    let pOver = 0;
    for (let g = 0; g < totalDist.length; g += 1) {
      if (g > line) pOver += totalDist[g]!;
    }
    const qO = lookupQuote(quoteIndex, [
      `totals|over_${line}|${line}`,
      `totals|over|${line}`,
      `nhl_totals|over|${line}`,
    ]);
    const qU = lookupQuote(quoteIndex, [
      `totals|under_${line}|${line}`,
      `totals|under|${line}`,
      `nhl_totals|under|${line}`,
    ]);
    const comp = resolveSameBookCompanionDecimals([qO, qU]);
    emit({
      family: "nhl_totals",
      selectionKey: `over_${line}`,
      label: `Más de ${line} goles`,
      line,
      direction: "over",
      p: clampProb(pOver),
      marketDecimal: qO?.decimal ?? null,
      companionMarketDecimals: comp,
      companionIndex: 0,
      marketBookLabel: qO?.bookLabel,
      marketCapturedAtUtc: qO?.capturedAtUtc,
      isDerived: !qO,
    });
    emit({
      family: "nhl_totals",
      selectionKey: `under_${line}`,
      label: `Menos de ${line} goles`,
      line,
      direction: "under",
      p: clampProb(1 - pOver),
      marketDecimal: qU?.decimal ?? null,
      companionMarketDecimals: comp,
      companionIndex: 1,
      marketBookLabel: qU?.bookLabel,
      marketCapturedAtUtc: qU?.capturedAtUtc,
      isDerived: !qU,
    });
  }
}


export function buildNflKeyNumberMarginPmf(
  expectedMargin: number,
  sigmaMargin: number,
  targetPHome: number,
): { readonly minM: number; readonly pmf: readonly number[] } {
  const minM = -45;
  const maxM = 45;
  const keyWeight = (m: number): number => {
    const abs = Math.abs(m);
    if (abs === 0) return 0.06;
    if (abs === 3) return 1.38;
    if (abs === 7) return 1.22;
    if (abs === 10) return 1.1;
    if (abs === 6 || abs === 14) return 1.08;
    if (abs === 1 || abs === 2) return 0.62;
    return 1.0;
  };

  const pmf: number[] = [];
  let sum = 0;
  for (let m = minM; m <= maxM; m += 1) {
    const raw =
      normalCdf((m + 0.5 - expectedMargin) / sigmaMargin) -
      normalCdf((m - 0.5 - expectedMargin) / sigmaMargin);
    const w = Math.max(0, raw) * keyWeight(m);
    pmf.push(w);
    sum += w;
  }
  if (sum > 0) {
    for (let i = 0; i < pmf.length; i += 1) pmf[i] = pmf[i]! / sum;
  }

  let pPos = 0;
  let pNeg = 0;
  let pZero = 0;
  for (let i = 0; i < pmf.length; i += 1) {
    const m = minM + i;
    if (m > 0) pPos += pmf[i]!;
    else if (m < 0) pNeg += pmf[i]!;
    else pZero += pmf[i]!;
  }
  const active = Math.max(1e-6, 1 - pZero);
  const desiredPos = clamp(targetPHome, 0.02, 0.98) * active;
  const desiredNeg = active - desiredPos;
  if (pPos > 1e-6 && pNeg > 1e-6) {
    for (let i = 0; i < pmf.length; i += 1) {
      const m = minM + i;
      if (m > 0) pmf[i] = pmf[i]! * (desiredPos / pPos);
      else if (m < 0) pmf[i] = pmf[i]! * (desiredNeg / pNeg);
    }
  }

  return { minM, pmf };
}

export function emitNflCatalog(
  game: PlatformGame,
  quoteIndex: ReadonlyMap<string, IndexedQuote>,
  emit: (args: EmitPickArgs) => void,
): void {
  const home = game.home.shortName || game.home.name;
  const away = game.away.shortName || game.away.name;
  const rawX12 = game.x12;
  const homeMean = game.projection?.home ?? 23.0;
  const awayMean = game.projection?.away ?? 21.5;
  const totalMean = game.projection?.total ?? homeMean + awayMean;
  const marginMean = homeMean - awayMean;

  const pHomeMl = clampProb(
    rawX12 && rawX12[0] + rawX12[2] > 0
      ? rawX12[0] / (rawX12[0] + rawX12[2])
      : normalCdf(marginMean / 13.2),
  );
  const pAwayMl = clampProb(1 - pHomeMl);

  const qH = lookupQuote(quoteIndex, ["h2h|home", "moneyline|home", "1x2|home"]);
  const qA = lookupQuote(quoteIndex, ["h2h|away", "moneyline|away", "1x2|away"]);
  const mlComp = resolveSameBookCompanionDecimals([qH, qA]);
  emit({
    family: "nfl_moneyline",
    selectionKey: "home",
    label: `Gana ${home}`,
    line: null,
    direction: "home",
    p: pHomeMl,
    marketDecimal: qH?.decimal ?? null,
    companionMarketDecimals: mlComp,
    companionIndex: 0,
    marketBookLabel: qH?.bookLabel,
    marketCapturedAtUtc: qH?.capturedAtUtc,
    bookQuotes: qH?.bookQuotes,
    isDerived: false,
  });
  emit({
    family: "nfl_moneyline",
    selectionKey: "away",
    label: `Gana ${away}`,
    line: null,
    direction: "away",
    p: pAwayMl,
    marketDecimal: qA?.decimal ?? null,
    companionMarketDecimals: mlComp,
    companionIndex: 1,
    marketBookLabel: qA?.bookLabel,
    marketCapturedAtUtc: qA?.capturedAtUtc,
    bookQuotes: qA?.bookQuotes,
    isDerived: false,
  });

  let sigmaMargin = 13.2;
  const zWin = normalInvCdf(pHomeMl);
  if (Math.abs(zWin) > 0.08 && Math.sign(zWin) === Math.sign(marginMean)) {
    const cal = marginMean / zWin;
    if (cal >= 10.0 && cal <= 17.0) sigmaMargin = cal;
  }
  const { minM, pmf } = buildNflKeyNumberMarginPmf(marginMean, sigmaMargin, pHomeMl);
  const centerSpread = roundToHalf(-marginMean);
  const spreadLines = Array.from(new Set([centerSpread - 3, centerSpread, centerSpread + 3]));

  for (const hLine of spreadLines) {
    const aLine = -hLine;
    let pWinH = 0;
    let pPush = 0;
    let pWinA = 0;
    for (let i = 0; i < pmf.length; i += 1) {
      const m = minM + i;
      const diff = m + hLine;
      if (Math.abs(diff) < 1e-9) pPush += pmf[i]!;
      else if (diff > 0) pWinH += pmf[i]!;
      else pWinA += pmf[i]!;
    }
    const active = Math.max(1e-6, pWinH + pWinA);
    const pHomeCover = clampProb(pWinH / active);
    const pAwayCover = clampProb(1 - pHomeCover);
    const qSH = lookupQuote(quoteIndex, [
      `spread|home_${formatSignedLine(hLine)}|${hLine}`,
      `spread|home|${hLine}`,
      `spreads|home|${hLine}`,
      `nfl_spread|home|${hLine}`,
    ]);
    const qSA = lookupQuote(quoteIndex, [
      `spread|away_${formatSignedLine(aLine)}|${aLine}`,
      `spread|away|${aLine}`,
      `spreads|away|${aLine}`,
      `nfl_spread|away|${aLine}`,
    ]);
    const comp = resolveSameBookCompanionDecimals([qSH, qSA]);
    const notes =
      pPush > 0.005
        ? [`Núcleo números clave NFL (±3 / ±7) · push ${(pPush * 100).toFixed(1)} %`]
        : ["Núcleo discreto de números clave NFL (±3 / ±7)"];
    emit({
      family: "nfl_spread",
      selectionKey: `home_${formatSignedLine(hLine)}`,
      label: `${home} (${formatSignedLine(hLine)})`,
      line: hLine,
      direction: "home",
      p: pHomeCover,
      marketDecimal: qSH?.decimal ?? null,
      companionMarketDecimals: comp,
      companionIndex: 0,
      marketBookLabel: qSH?.bookLabel,
      marketCapturedAtUtc: qSH?.capturedAtUtc,
      isDerived: !qSH,
      contextBullets: notes,
    });
    emit({
      family: "nfl_spread",
      selectionKey: `away_${formatSignedLine(aLine)}`,
      label: `${away} (${formatSignedLine(aLine)})`,
      line: aLine,
      direction: "away",
      p: pAwayCover,
      marketDecimal: qSA?.decimal ?? null,
      companionMarketDecimals: comp,
      companionIndex: 1,
      marketBookLabel: qSA?.bookLabel,
      marketCapturedAtUtc: qSA?.capturedAtUtc,
      isDerived: !qSA,
      contextBullets: notes,
    });
  }

  const sigmaTotal = 13.5;
  const centerTot = clamp(roundToHalf(totalMean), 32.5, 62.5);
  for (const line of Array.from(new Set([centerTot - 3.5, centerTot, centerTot + 3.5])).filter(
    (l) => l >= 28.5 && l <= 68.5,
  )) {
    const pOver = clampProb(1 - normalCdf((line - totalMean) / sigmaTotal));
    const qO = lookupQuote(quoteIndex, [
      `totals|over_${line}|${line}`,
      `totals|over|${line}`,
      `nfl_totals|over|${line}`,
    ]);
    const qU = lookupQuote(quoteIndex, [
      `totals|under_${line}|${line}`,
      `totals|under|${line}`,
      `nfl_totals|under|${line}`,
    ]);
    const comp = resolveSameBookCompanionDecimals([qO, qU]);
    emit({
      family: "nfl_totals",
      selectionKey: `over_${line}`,
      label: `Más de ${line} puntos`,
      line,
      direction: "over",
      p: pOver,
      marketDecimal: qO?.decimal ?? null,
      companionMarketDecimals: comp,
      companionIndex: 0,
      marketBookLabel: qO?.bookLabel,
      marketCapturedAtUtc: qO?.capturedAtUtc,
      isDerived: !qO,
    });
    emit({
      family: "nfl_totals",
      selectionKey: `under_${line}`,
      label: `Menos de ${line} puntos`,
      line,
      direction: "under",
      p: clampProb(1 - pOver),
      marketDecimal: qU?.decimal ?? null,
      companionMarketDecimals: comp,
      companionIndex: 1,
      marketBookLabel: qU?.bookLabel,
      marketCapturedAtUtc: qU?.capturedAtUtc,
      isDerived: !qU,
    });
  }
}

