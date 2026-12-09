import {
  computeRecordStats,
  isShared,
  type RecordEntry,
  type RecordPrivacy,
  type RecordPrivacyBlock,
} from "./record-stats";
export type BadgeFamily = "precision" | "constancy" | "community" | "origin" | "seniority" | "top";
export const BADGE_FAMILY_LABELS: Record<BadgeFamily, string> = {
  precision: "Precisión",
  constancy: "Constancia",
  community: "Comunidad",
  origin: "Origen",
  seniority: "Antigüedad",
  top: "Top",
};
export type BadgePrivacySource =
  | { kind: "record"; block: RecordPrivacyBlock; field: string }
  | { kind: "ranking" }
  | { kind: "public" };
export interface BadgeState {
  id: string;
  family: BadgeFamily;
  label: string;
  criterion: string;
  earned: boolean;
  progress: { current: number; target: number } | null;
  measured: boolean;
  privacy: BadgePrivacySource;
}
export interface BadgeView {
  id: string;
  family: BadgeFamily;
  label: string;
  criterion: string;
}
export interface BadgeFacts {
  entries: ReadonlyArray<RecordEntry>;
  joinedAtIso: string | null;
  isTipster: boolean;
  likesOnPickPosts: number;
  paidReferrals: number;
  pollHits: number | null;
  topTenWeeks: number | null;
  topTenMonthly: boolean | null;
}
export const BADGE_RULES = {
  sharpEyeHitRatePct: 60,
  sharpEyeMinSettled: 30,
  clvWindowDays: 30,
  clvMinSettled: 20,
  specialistHitRatePct: 55,
  specialistMinSettled: 20,
  streakTarget: 5,
  journalWeeks: 4,
  usefulVoiceLikes: 25,
  ambassadorPaidReferrals: 5,
  maxFeatured: 3,
} as const;
export const BETA_FOUNDER_UNTIL_ISO = "2026-12-31T23:59:59-06:00";
const DAY_MS = 86_400_000;
const WEEK_MS = 7 * DAY_MS;
const SENIORITY = [
  { id: "socio-1-ano", days: 365, label: "Socio 1 año" },
  { id: "socio-90-dias", days: 90, label: "Socio 90 días" },
  { id: "socio-30-dias", days: 30, label: "Socio 30 días" },
] as const;
function settledAt(e: RecordEntry): number | null {
  const iso = e.settledAtIso ?? e.sealedAtIso;
  if (!iso) return null;
  const t = Date.parse(iso);
  return Number.isFinite(t) ? t : null;
}

function weekIndex(t: number): number {
  return Math.floor((t + 3 * DAY_MS) / WEEK_MS);
}

export function journalWeekStreak(entries: ReadonlyArray<RecordEntry>, now: Date): number {
  const weeks = new Set<number>();
  for (const e of entries) {
    if (!e.sealedAtIso) continue;
    const t = Date.parse(e.sealedAtIso);
    if (Number.isFinite(t)) weeks.add(weekIndex(t));
  }
  let w = weekIndex(now.getTime());
  if (!weeks.has(w)) w -= 1;
  let streak = 0;
  while (weeks.has(w)) {
    streak += 1;
    w -= 1;
  }
  return streak;
}
const clamp = (current: number, target: number) => ({ current: Math.min(current, target), target });
export function computeBadges(facts: BadgeFacts, now: Date = new Date()): BadgeState[] {
  const stats = computeRecordStats(facts.entries);
  const R = BADGE_RULES;
  const out: BadgeState[] = [];

  const hit = stats.hitRatePct ?? 0;
  out.push({
    id: "ojo-fino",
    family: "precision",
    label: "Ojo fino",
    criterion: `${R.sharpEyeHitRatePct} % de acierto o más en ${R.sharpEyeMinSettled} picks cerrados o más.`,
    earned: stats.settled >= R.sharpEyeMinSettled && hit >= R.sharpEyeHitRatePct,
    progress: clamp(stats.settled, R.sharpEyeMinSettled),
    measured: true,
    privacy: { kind: "record", block: "record", field: "hitRate" },
  });
  const since = now.getTime() - R.clvWindowDays * DAY_MS;
  const recent = facts.entries.filter((e) => {
    if (e.status === "pending") return false;
    const t = settledAt(e);
    return t !== null && t >= since && t <= now.getTime();
  });
  let recentClvSum = 0;
  let recentClvCount = 0;
  for (const e of recent) {
    if (
      typeof e.clvPct === "number" &&
      Number.isFinite(e.clvPct) &&
      e.clvPct <= 50 &&
      e.clvPct >= -60
    ) {
      recentClvSum += e.clvPct;
      recentClvCount += 1;
    }
  }
  const recentClv = recentClvCount > 0 ? recentClvSum / recentClvCount : 0;
  out.push({
    id: "contra-el-cierre",
    family: "precision",
    label: "Contra el cierre",
    criterion: `Mejor momio que el de cierre, en promedio, con ${R.clvMinSettled} picks cerrados o más en los últimos ${R.clvWindowDays} días.`,
    earned: recent.length >= R.clvMinSettled && recentClv > 0,
    progress: clamp(recent.length, R.clvMinSettled),
    measured: true,
    privacy: { kind: "record", block: "performance", field: "clv" },
  });
  const specialists = stats.byLeague.filter(
    (row) => row.total >= R.specialistMinSettled && (row.won / row.total) * 100 >= R.specialistHitRatePct,
  );
  const specialistCriterion = (league: string) =>
    `${R.specialistHitRatePct} % de acierto o más en ${R.specialistMinSettled} picks cerrados o más de ${league}.`;
  if (specialists.length > 0) {
    for (const row of specialists) {
      out.push({
        id: `especialista:${row.label}`,
        family: "precision",
        label: `Especialista ${row.label}`,
        criterion: specialistCriterion(row.label),
        earned: true,
        progress: null,
        measured: true,
        privacy: { kind: "record", block: "record", field: "byLeague" },
      });
    }
  } else {
    const best = stats.byLeague[0];
    out.push({
      id: "especialista",
      family: "precision",
      label: "Especialista de liga",
      criterion: specialistCriterion("una misma liga"),
      earned: false,
      progress: clamp(best?.total ?? 0, R.specialistMinSettled),
      measured: true,
      privacy: { kind: "record", block: "record", field: "byLeague" },
    });
  }
  out.push({
    id: "racha-5",
    family: "constancy",
    label: `Racha ${R.streakTarget}`,
    criterion: `${R.streakTarget} picks ganados seguidos.`,
    earned: stats.bestWinStreak >= R.streakTarget,
    progress: clamp(stats.bestWinStreak, R.streakTarget),
    measured: true,
    privacy: { kind: "record", block: "record", field: "streaks" },
  });
  const weeks = journalWeekStreak(facts.entries, now);
  out.push({
    id: "bitacora-al-dia",
    family: "constancy",
    label: "Récord al día",
    criterion: `Al menos un pick sellado antes del partido cada semana, ${R.journalWeeks} semanas seguidas.`,
    earned: weeks >= R.journalWeeks,
    progress: clamp(weeks, R.journalWeeks),
    measured: true,
    privacy: { kind: "record", block: "history", field: "settledPicks" },
  });
  out.push({
    id: "voz-util",
    family: "community",
    label: "Voz útil",
    criterion: `${R.usefulVoiceLikes} «me gusta» o más en tus análisis con pick.`,
    earned: facts.likesOnPickPosts >= R.usefulVoiceLikes,
    progress: clamp(facts.likesOnPickPosts, R.usefulVoiceLikes),
    measured: true,
    privacy: { kind: "public" },
  });
  out.push({
    id: "lectura-del-partido",
    family: "community",
    label: "Lectura del partido",
    criterion: "Votar lo mismo que la mayoría en «¿Quién gana?» de un partido (5 votos o más) y acertar.",
    earned: (facts.pollHits ?? 0) >= 1,
    progress: null,
    measured: facts.pollHits !== null,
    privacy: { kind: "public" },
  });
  out.push({
    id: "embajador",
    family: "community",
    label: "Embajador",
    criterion: `${R.ambassadorPaidReferrals} amigos invitados que ya pagaron su pase.`,
    earned: facts.paidReferrals >= R.ambassadorPaidReferrals,
    progress: clamp(facts.paidReferrals, R.ambassadorPaidReferrals),
    measured: true,
    privacy: { kind: "public" },
  });
  const joined = facts.joinedAtIso ? Date.parse(facts.joinedAtIso) : NaN;
  out.push({
    id: "fundador-beta",
    family: "origin",
    label: "Fundador beta",
    criterion: "Se unió durante la beta de PitchLab.",
    earned: Number.isFinite(joined) && joined <= Date.parse(BETA_FOUNDER_UNTIL_ISO),
    progress: null,
    measured: true,
    privacy: { kind: "public" },
  });
  out.push({
    id: "tipster-verificado",
    family: "origin",
    label: "Tipster verificado",
    criterion: "Tipster oficial de PitchLab con récord sellado.",
    earned: facts.isTipster,
    progress: null,
    measured: true,
    privacy: { kind: "public" },
  });
  const days = Number.isFinite(joined) ? Math.floor((now.getTime() - joined) / DAY_MS) : 0;
  const reached = SENIORITY.find((s) => days >= s.days);
  const next = [...SENIORITY].reverse().find((s) => days < s.days);
  const seniority = reached ?? next ?? SENIORITY[SENIORITY.length - 1];
  out.push({
    id: seniority.id,
    family: "seniority",
    label: seniority.label,
    criterion: `${seniority.days} días o más como socio.`,
    earned: Boolean(reached),
    progress: reached ? null : clamp(Math.max(0, days), seniority.days),
    measured: Number.isFinite(joined),
    privacy: { kind: "public" },
  });
  const weeksTop = facts.topTenWeeks ?? 0;
  const topMonthlyEarned = facts.topTenMonthly === true;
  const topWeeklyEarned = weeksTop >= 1;
  if (topMonthlyEarned) {
    out.push({
      id: "top-10-mensual",
      family: "top",
      label: "Top 10 mensual",
      criterion: "Terminar un mes en el Top 10 del ranking de Comunidad.",
      earned: true,
      progress: null,
      measured: facts.topTenMonthly !== null,
      privacy: { kind: "ranking" },
    });
  } else if (topWeeklyEarned) {
    out.push({
      id: "top-10-semanal",
      family: "top",
      label: weeksTop > 1 ? `Top 10 semanal ×${weeksTop}` : "Top 10 semanal",
      criterion: "Terminar una semana en el Top 10 del ranking de Comunidad.",
      earned: true,
      progress: null,
      measured: facts.topTenWeeks !== null,
      privacy: { kind: "ranking" },
    });
  } else {
    out.push({
      id: "top-10-semanal",
      family: "top",
      label: "Top 10 semanal",
      criterion: "Terminar una semana en el Top 10 del ranking de Comunidad.",
      earned: false,
      progress: null,
      measured: facts.topTenWeeks !== null,
      privacy: { kind: "ranking" },
    });
  }
  return out;
}
export function redundantProfileBadgeIds(isTipster: boolean): readonly string[] {
  return isTipster ? ["tipster-verificado"] : [];
}
export interface BadgeVisibility {
  privacy: RecordPrivacy;
  recordVisible: boolean;
  showInRanking: boolean;
}
export function isBadgePublic(badge: Pick<BadgeState, "privacy">, visibility: BadgeVisibility): boolean {
  const src = badge.privacy;
  if (src.kind === "public") return true;
  if (src.kind === "ranking") return visibility.showInRanking;
  return visibility.recordVisible && isShared(visibility.privacy, src.block, src.field as never);
}
export function toBadgeView(b: BadgeState): BadgeView {
  return { id: b.id, family: b.family, label: b.label, criterion: b.criterion };
}
export function publicBadges(badges: ReadonlyArray<BadgeState>, visibility: BadgeVisibility): BadgeView[] {
  return badges.filter((b) => b.earned && isBadgePublic(b, visibility)).map(toBadgeView);
}

export function sanitizeFeaturedBadges(raw: unknown, allowed: ReadonlyArray<Pick<BadgeView, "id">>): string[] {
  if (!Array.isArray(raw)) return [];
  const ok = new Set(allowed.map((b) => b.id));
  const out: string[] = [];
  for (const v of raw) {
    if (typeof v !== "string" || !ok.has(v) || out.includes(v)) continue;
    out.push(v);
    if (out.length === BADGE_RULES.maxFeatured) break;
  }
  return out;
}
export function featuredBadgeViews(publicList: ReadonlyArray<BadgeView>, featuredIds: ReadonlyArray<string>): BadgeView[] {
  const byId = new Map(publicList.map((b) => [b.id, b]));
  return featuredIds.map((id) => byId.get(id)).filter((b): b is BadgeView => Boolean(b));
}
export function badgeFactsFromEntries(
  entries: ReadonlyArray<RecordEntry>,
  extra: Partial<Omit<BadgeFacts, "entries">> = {},
): BadgeFacts {
  return {
    entries,
    joinedAtIso: null,
    isTipster: false,
    likesOnPickPosts: 0,
    paidReferrals: 0,
    pollHits: null,
    topTenWeeks: null,
    topTenMonthly: null,
    ...extra,
  };
}
