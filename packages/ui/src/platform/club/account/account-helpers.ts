import { parseStrictFiniteNumber, type LeagueId } from "@pitchlab/contracts/client";
import {
  formatCanonicalBookLabel,
  normalizeBookKey,
  type BookmakerOption,
} from "../../bookmakers";
import { MEMBERSHIP_SPEC } from "../../membership-spec";
import {
  MAX_SAVED_VIEWS_PREF,
  readStoredPrefs,
  sanitizeAccountSavedViews,
  writeStoredPrefs,
  type AccountSavedView,
  type AccountSavedViewBand,
  type AccountSavedViewSport,
  type AccountSavedViewWindow,
  type ServerProfileSummary,
} from "../../stored-prefs";
import type { OddsFormat, ViewerRole } from "../../types";

export {
  DEFAULT_STORED_PREFS_V1,
  MAX_PREFERRED_BOOKMAKERS_PREF,
  MAX_SAVED_VIEWS_PREF,
  PREFS_STORAGE_KEY,
  formatKickoffByTimezone,
  readStoredPrefs,
  sanitizeAccountSavedViews,
  sanitizeCsvCell,
  sanitizePreferredBookmakersPref,
  writeStoredPrefs,
  type AccountSavedView,
  type AccountSavedViewBand,
  type AccountSavedViewKind,
  type AccountSavedViewSort,
  type AccountSavedViewSport,
  type AccountSavedViewWindow,
  type AlertCadence,
  type PauseChoice,
  type ServerProfileSummary,
  type StoredAccountPrefsV1,
  type ThemePreference,
} from "../../stored-prefs";

export const SHORT_INVITE_HOST = "pitchlab.mx";
export const REFERRAL_CODE_REGEX = /^[A-Z0-9-]{4,24}$/i;
export const CFDI_STORAGE_KEY = "pl-cfdi-v1";
export const ACCOUNT_SAVED_VIEWS_STORAGE_KEY = "pl-screener-views-v1";

export function normalizeReferralCode(raw: string | null | undefined): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!REFERRAL_CODE_REGEX.test(trimmed)) return null;
  return trimmed.toUpperCase();
}

export function isValidReferralCode(raw: string | null | undefined): boolean {
  return normalizeReferralCode(raw) !== null;
}

export function formatShortInviteDisplay(code: string): string {
  const normalized = normalizeReferralCode(code) ?? code.trim().toUpperCase();
  return `${SHORT_INVITE_HOST}/i/${normalized}`;
}

export function formatShortInviteUrl(code: string): string {
  return `https://${formatShortInviteDisplay(code)}`;
}

export function buildInviteShareMessage(code: string): string {
  const url = formatShortInviteUrl(code);
  return `Te invito a PitchLab: ${MEMBERSHIP_SPEC.referralTrialDays} días sin costo y $${MEMBERSHIP_SPEC.referralFriendFirstMonthMxn} MXN en tu primer mes. Cuando pagas tu primer mes, los dos recibimos +${MEMBERSHIP_SPEC.referralBothRewardDays} días.\n${url}`;
}

export function buildWhatsAppShareHref(code: string): string {
  return `https://wa.me/?text=${encodeURIComponent(buildInviteShareMessage(code))}`;
}

export function buildXShareHref(code: string): string {
  return `https://x.com/intent/post?text=${encodeURIComponent(buildInviteShareMessage(code))}`;
}

export function deriveExampleReferralCode(handle: string): string {
  const clean = handle
    .replace(/^@/, "")
    .replace(/[^a-zA-Z0-9]/g, "")
    .toUpperCase()
    .slice(0, 6);
  const prefix = clean.length >= 2 ? clean : "SOCIO";
  let hash = 0;
  for (let i = 0; i < prefix.length; i += 1) {
    hash = (hash * 31 + prefix.charCodeAt(i)) % 9000;
  }
  const digits = ((hash + 267) % 9000) + 1000;
  return `${prefix}-${digits}`;
}

export interface SessionAccountIdentity {
  cleanHandle: string;
  atHandle: string;
  initials: string;
  displayName: string;
  isTipster: boolean;
  avatarGrad: string;
  avatarUrl?: string | null;
}

function computeInitials(displayName: string | null | undefined, cleanHandle: string): string {
  const trimmed = (displayName ?? "").trim();
  if (trimmed.length > 0) {
    const parts = trimmed.split(/\s+/).filter(Boolean);
    if (parts.length >= 2) {
      return `${parts[0]!.charAt(0)}${parts[1]!.charAt(0)}`.toUpperCase();
    }
    return trimmed.slice(0, 2).toUpperCase();
  }
  return cleanHandle.replace(/[^a-zA-Z0-9]/g, "").slice(0, 2).toUpperCase() || "PL";
}

export function resolveSessionIdentity(
  viewerRole: ViewerRole,
  serverProfile?: ServerProfileSummary | null,
): SessionAccountIdentity {
  if (serverProfile && (serverProfile.handle || serverProfile.email || serverProfile.displayName)) {
    const rawHandle =
      serverProfile.handle?.trim() ||
      serverProfile.email?.split("@")[0]?.trim() ||
      "socio";
    const cleanHandle =
      rawHandle.replace(/^@/, "").replace(/[^a-zA-Z0-9_.-]/g, "").toLowerCase() || "socio";
    const isTipster = Boolean(serverProfile.isTipster || viewerRole === "tipster");
    const displayName = serverProfile.displayName?.trim() || `@${cleanHandle}`;
    return {
      cleanHandle,
      atHandle: `@${cleanHandle}`,
      initials: computeInitials(serverProfile.displayName, cleanHandle),
      displayName,
      isTipster,
      avatarGrad: isTipster ? "var(--avatar-grad-1)" : "var(--avatar-grad-2)",
      avatarUrl: serverProfile.avatarUrl ?? null,
    };
  }

  if (viewerRole === "tipster") {
    return {
      cleanHandle: "sofia_nfl",
      atHandle: "@sofia_nfl",
      initials: "SM",
      displayName: "Sofía Méndez",
      isTipster: true,
      avatarGrad: "var(--avatar-grad-1)",
    };
  }

  return {
    cleanHandle: "jair",
    atHandle: "@jair",
    initials: "JR",
    displayName: "Jair",
    isTipster: false,
    avatarGrad: "var(--avatar-grad-2)",
  };
}

export function toggleLeagueSelection(
  current: readonly LeagueId[],
  target: LeagueId,
): { next: LeagueId[]; blockedLast: boolean } {
  const exists = current.includes(target);
  if (exists) {
    if (current.length <= 1) {
      return { next: [...current], blockedLast: true };
    }
    return { next: current.filter((id) => id !== target), blockedLast: false };
  }
  return { next: [...current, target], blockedLast: false };
}

export function serializeSavedViewsForApi(
  views: readonly AccountSavedView[],
): AccountSavedView[] {
  return sanitizeAccountSavedViews(views).map((v) => ({
    id: v.id,
    name: v.name,
    sport: v.sport,
    league: v.league,
    band: v.band,
    kind: v.kind,
    sort: v.sort,
    onlyPositiveEdge: v.onlyPositiveEdge,
    minOddsStep: v.minOddsStep,
    maxOddsStep: v.maxOddsStep,
    window: v.window,
    pinToHomeHub: v.pinToHomeHub,
  }));
}

export function readAccountSavedViews(): AccountSavedView[] {
  if (typeof window === "undefined") return [];
  try {
    const prefsViews = sanitizeAccountSavedViews(readStoredPrefs().savedViews);
    const rawScreener = window.localStorage.getItem(ACCOUNT_SAVED_VIEWS_STORAGE_KEY);
    const screenerViews = rawScreener
      ? sanitizeAccountSavedViews(JSON.parse(rawScreener))
      : [];
    const byId = new Map<string, AccountSavedView>();
    for (const item of screenerViews) {
      byId.set(item.id, item);
    }
    for (const item of prefsViews) {
      byId.set(item.id, item);
    }
    return Array.from(byId.values()).slice(0, MAX_SAVED_VIEWS_PREF);
  } catch (err) {
    void err;
    return [];
  }
}

export function writeAccountSavedViews(views: readonly AccountSavedView[]): void {
  if (typeof window === "undefined") return;
  const clean = serializeSavedViewsForApi(views);
  try {
    window.localStorage.setItem(ACCOUNT_SAVED_VIEWS_STORAGE_KEY, JSON.stringify(clean));
  } catch (err) {
    void err;
  }
  const currentPrefs = readStoredPrefs();
  writeStoredPrefs({ ...currentPrefs, savedViews: clean });
}

const SPORT_LABELS_ES: Readonly<Record<AccountSavedViewSport, string>> = {
  all: "Todos los deportes",
  futbol: "Fútbol",
  nfl: "NFL",
  nba: "NBA",
  nhl: "NHL",
  mlb: "MLB",
};

const BAND_LABELS_ES: Readonly<Record<AccountSavedViewBand, string>> = {
  all: "",
  alta: "Prob. alta",
  media: "Prob. media",
  baja: "Cuota alta",
};

const WINDOW_LABELS_ES: Readonly<Record<AccountSavedViewWindow, string>> = {
  all: "",
  today: "Hoy",
  next48h: "Próximas 48 h",
};

export function describeSavedViewFilters(view: AccountSavedView): string {
  const parts: string[] = [SPORT_LABELS_ES[view.sport] ?? "Todos los deportes"];
  if (view.league !== "all") {
    parts.push(view.league);
  }
  const bandLabel = BAND_LABELS_ES[view.band];
  if (bandLabel) parts.push(bandLabel);
  if (view.onlyPositiveEdge) parts.push("Solo con valor");
  const windowLabel = WINDOW_LABELS_ES[view.window];
  if (windowLabel) parts.push(windowLabel);
  return parts.join(" · ");
}

export interface StoredCfdiDraftV1 {
  v: 1;
  rfc: string;
  razonSocial: string;
  regimenFiscal: string;
  usoCfdi: string;
  cpFiscal: string;
}

export const DEFAULT_CFDI_DRAFT_V1: StoredCfdiDraftV1 = {
  v: 1,
  rfc: "",
  razonSocial: "",
  regimenFiscal: "612",
  usoCfdi: "G03",
  cpFiscal: "",
};

export function readStoredCfdiDraft(): StoredCfdiDraftV1 {
  if (typeof window !== "undefined") {
    try {
      window.localStorage.removeItem(CFDI_STORAGE_KEY);
    } catch (err) {
      void err;
    }
  }
  return { ...DEFAULT_CFDI_DRAFT_V1 };
}

export function writeStoredCfdiDraft(_next: StoredCfdiDraftV1): void {
  void _next;
  if (typeof window !== "undefined") {
    try {
      window.localStorage.removeItem(CFDI_STORAGE_KEY);
    } catch (err) {
      void err;
    }
  }
}

const RFC_PERSONA_MORAL_REGEX =
  /^[A-ZÑ&]{3}(\d{2})(0[1-9]|1[0-2])(0[1-9]|[12]\d|3[01])[A-Z0-9]{3}$/;
const RFC_PERSONA_FISICA_REGEX =
  /^[A-ZÑ&]{4}(\d{2})(0[1-9]|1[0-2])(0[1-9]|[12]\d|3[01])[A-Z0-9]{3}$/;

function hasValidRfcCalendarDate(match: RegExpExecArray | null): boolean {
  if (!match) return false;
  const yearPart = parseStrictFiniteNumber(match[1]);
  const month = parseStrictFiniteNumber(match[2]);
  const day = parseStrictFiniteNumber(match[3]);
  if (yearPart === null || month === null || day === null) return false;
  const fullYear = 2000 + yearPart;
  const dt = new Date(Date.UTC(fullYear, month - 1, day));
  return (
    dt.getUTCFullYear() === fullYear &&
    dt.getUTCMonth() === month - 1 &&
    dt.getUTCDate() === day
  );
}

export function validateMexicanRfc(
  rawRfc: string,
  regimenFiscal?: string,
): { valid: boolean; error?: string } {
  const cleaned = rawRfc.trim().toUpperCase();
  if (!cleaned) {
    return { valid: false, error: "Ingresa tu RFC de 12 o 13 caracteres." };
  }
  if (regimenFiscal === "601") {
    if (!hasValidRfcCalendarDate(RFC_PERSONA_MORAL_REGEX.exec(cleaned))) {
      return {
        valid: false,
        error: "Para régimen 601 (Persona Moral), el RFC debe tener 12 caracteres válidos ante el SAT.",
      };
    }
    return { valid: true };
  }
  if (regimenFiscal && regimenFiscal !== "601") {
    if (!hasValidRfcCalendarDate(RFC_PERSONA_FISICA_REGEX.exec(cleaned))) {
      return {
        valid: false,
        error: "Para persona física, el RFC debe tener 13 caracteres válidos ante el SAT.",
      };
    }
    return { valid: true };
  }
  if (
    !hasValidRfcCalendarDate(RFC_PERSONA_FISICA_REGEX.exec(cleaned)) &&
    !hasValidRfcCalendarDate(RFC_PERSONA_MORAL_REGEX.exec(cleaned))
  ) {
    return {
      valid: false,
      error: "Revisa el RFC: debe cumplir el formato del SAT de 12 o 13 caracteres.",
    };
  }
  return { valid: true };
}

export function formatUnitsAsMxn(units: number, unitMxn: number): string {
  const safeUnit = Number.isFinite(unitMxn) && unitMxn > 0 ? unitMxn : 250;
  const safeUnits = Number.isFinite(units) ? units : 0;
  const amount = Math.round(Math.abs(safeUnits) * safeUnit);
  const sign = safeUnits < 0 ? "−" : safeUnits > 0 ? "+" : "";
  return `${sign}$${amount.toLocaleString("es-MX")} MXN`;
}

export const PRIORITY_MX_BOOKMAKER_IDS = [
  "pinnacle",
  "bet365",
  "codere",
  "betcris",
  "caliente_mx",
] as const;

export type PriorityMxBookmakerId = (typeof PRIORITY_MX_BOOKMAKER_IDS)[number];

const PRIORITY_MX_RANK: ReadonlyMap<string, number> = new Map(
  PRIORITY_MX_BOOKMAKER_IDS.map((id, idx) => [id, idx]),
);

export function isPriorityMxBookmaker(bookId: string): boolean {
  return PRIORITY_MX_RANK.has(normalizeBookKey(bookId));
}

export interface PartitionedBookmakers {
  readonly priorityMx: readonly BookmakerOption[];
  readonly others: readonly BookmakerOption[];
}

export function partitionPriorityBookmakers(
  options: readonly BookmakerOption[],
): PartitionedBookmakers {
  const priorityMx: BookmakerOption[] = [];
  const others: BookmakerOption[] = [];
  for (const option of options) {
    if (PRIORITY_MX_RANK.has(normalizeBookKey(option.id))) {
      priorityMx.push(option);
    } else {
      others.push(option);
    }
  }
  priorityMx.sort(
    (a, b) =>
      (PRIORITY_MX_RANK.get(normalizeBookKey(a.id)) ?? 99) -
      (PRIORITY_MX_RANK.get(normalizeBookKey(b.id)) ?? 99),
  );
  return { priorityMx, others };
}

export function formatPreferredBooksSummary(bookIds: readonly string[]): string {
  if (bookIds.length === 0) return "Sin casas";
  const ordered = [...bookIds].sort((a, b) => {
    const rankA = PRIORITY_MX_RANK.get(normalizeBookKey(a)) ?? 99;
    const rankB = PRIORITY_MX_RANK.get(normalizeBookKey(b)) ?? 99;
    return rankA - rankB;
  });
  const firstTwo = ordered.slice(0, 2).map((id) => formatCanonicalBookLabel(id));
  const extra = ordered.length - firstTwo.length;
  return extra > 0 ? `${firstTwo.join(", ")} +${extra}` : firstTwo.join(", ");
}

export function getOddsFormatPreview(format: OddsFormat): {
  readonly label: string;
  readonly shortExample: string;
  readonly detail: string;
  readonly sampleFair: string;
} {
  if (format === "decimal") {
    return {
      label: "Decimal",
      shortExample: "1.77 · 2.31",
      detail: "Así: 1.77 · 2.31 (formato europeo, incluye tu unidad).",
      sampleFair: "56.0 % → 1.79",
    };
  }
  return {
    label: "Americano",
    shortExample: "−130 · +131",
    detail: "Así: −130 · +131. Estándar en casas de México.",
    sampleFair: "56.0 % → −127",
  };
}

export {
  detectDeviceTimezone,
  formatCurrentTimeInTimezone,
  formatTimezoneShortLabel,
  listWorldTimezoneOptions,
  type WorldTimezoneOption,
} from "./world-timezones";
