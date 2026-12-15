import { parseStrictFiniteNumber } from "@pitchlab/contracts/client";
import { DEFAULT_PREFERRED_BOOKS, sanitizePreferredBooks } from "./bookmakers";
import {
  DEFAULT_RECORD_PRIVACY,
  normalizeRecordPrivacy,
  type RecordPrivacy,
} from "./record-privacy";

export const PREFS_STORAGE_KEY = "pl-prefs-v1";
export const MAX_PREFERRED_BOOKMAKERS_PREF = 12;
export const MAX_SAVED_VIEWS_PREF = 20;

export type AccountSavedViewSport = "all" | "futbol" | "nfl" | "nba" | "nhl" | "mlb";
export type AccountSavedViewBand = "all" | "alta" | "media" | "baja";
export type AccountSavedViewKind =
  | "all"
  | "resultado"
  | "goles"
  | "conteos"
  | "ambos"
  | "handicap";
export type AccountSavedViewSort = "p" | "hora" | "momio" | "ventaja" | "relevancia";
export type AccountSavedViewWindow = "all" | "today" | "next48h";

export interface AccountSavedView {
  readonly id: string;
  readonly name: string;
  readonly sport: AccountSavedViewSport;
  readonly league: string;
  readonly band: AccountSavedViewBand;
  readonly kind: AccountSavedViewKind;
  readonly sort: AccountSavedViewSort;
  readonly onlyPositiveEdge: boolean;
  readonly minOddsStep: number;
  readonly maxOddsStep: number;
  readonly window: AccountSavedViewWindow;
  readonly pinToHomeHub: boolean;
}

export interface ServerProfileSummary {
  handle?: string | null;
  displayName?: string | null;
  email?: string | null;
  isTipster?: boolean;
  avatarUrl?: string | null;
}

export type ThemePreference = "dark" | "light" | "system";
export type PauseChoice = "24h" | "7d" | "30d" | null;
export type AlertCadence = "inmediato" | "cada_15m" | "solo_hitos";

export interface StoredAccountPrefsV1 {
  v: 1;
  themeMode: ThemePreference;
  timezone: string;
  showMxnBalance: boolean;
  unitMxn: number;
  alerts: {
    valueAlerts: boolean;
    beforeMatch: boolean;
    pickSettled: boolean;
    billingReminder: boolean;
    weeklyDigest: boolean;
    monthlyRecord: boolean;
  };
  alertCadence: AlertCadence;
  privacy: {
    publicProfile: boolean;
    showInRanking: boolean;
    pauseCommunity: boolean;
  };
  pauseChoice: PauseChoice;
  pauseChosenAtIso: string | null;
  recordPrivacy: RecordPrivacy;
  bankrollStartMxn: number | null;
  preferredBooks: string[];
  savedViews?: AccountSavedView[];
}

export const DEFAULT_STORED_PREFS_V1: StoredAccountPrefsV1 = {
  v: 1,
  themeMode: "dark",
  timezone: "America/Mexico_City",
  showMxnBalance: false,
  unitMxn: 250,
  alerts: {
    valueAlerts: true,
    beforeMatch: true,
    pickSettled: false,
    billingReminder: true,
    weeklyDigest: false,
    monthlyRecord: false,
  },
  alertCadence: "inmediato",
  privacy: {
    publicProfile: true,
    showInRanking: true,
    pauseCommunity: false,
  },
  pauseChoice: null,
  pauseChosenAtIso: null,
  recordPrivacy: structuredClone(DEFAULT_RECORD_PRIVACY),
  bankrollStartMxn: null,
  preferredBooks: [...DEFAULT_PREFERRED_BOOKS],
  savedViews: [],
};

const VALID_IANA_TIMEZONE_CACHE = new Map<string, boolean>();
const KICKOFF_FORMATTER_CACHE = new Map<string, Intl.DateTimeFormat>();

function isValidIanaTimeZone(tz: string): boolean {
  const cached = VALID_IANA_TIMEZONE_CACHE.get(tz);
  if (cached !== undefined) return cached;
  let valid = false;
  try {
    new Intl.DateTimeFormat("en-CA", { timeZone: tz }).format(new Date(0));
    valid = true;
  } catch (err) {
    void err;
    valid = false;
  }
  if (VALID_IANA_TIMEZONE_CACHE.size >= 256) {
    VALID_IANA_TIMEZONE_CACHE.clear();
  }
  VALID_IANA_TIMEZONE_CACHE.set(tz, valid);
  return valid;
}

function getKickoffFormatter(timeZone: string): Intl.DateTimeFormat {
  let formatter = KICKOFF_FORMATTER_CACHE.get(timeZone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat("es-MX", {
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
      timeZone,
    });
    if (KICKOFF_FORMATTER_CACHE.size >= 64) {
      KICKOFF_FORMATTER_CACHE.clear();
    }
    KICKOFF_FORMATTER_CACHE.set(timeZone, formatter);
  }
  return formatter;
}

export function sanitizePreferredBookmakersPref(raw: unknown): string[] {
  return sanitizePreferredBooks(raw).slice(0, MAX_PREFERRED_BOOKMAKERS_PREF);
}

const VALID_SAVED_SPORTS = new Set<AccountSavedViewSport>([
  "all",
  "futbol",
  "nfl",
  "nba",
  "nhl",
  "mlb",
]);
const VALID_SAVED_BANDS = new Set<AccountSavedViewBand>(["all", "alta", "media", "baja"]);
const VALID_SAVED_KINDS = new Set<AccountSavedViewKind>([
  "all",
  "resultado",
  "goles",
  "conteos",
  "ambos",
  "handicap",
]);
const VALID_SAVED_SORTS = new Set<AccountSavedViewSort>([
  "p",
  "hora",
  "momio",
  "ventaja",
  "relevancia",
]);
const VALID_SAVED_WINDOWS = new Set<AccountSavedViewWindow>(["all", "today", "next48h"]);

function stripControlText(raw: unknown, maxLen: number): string {
  if (typeof raw !== "string") return "";
  let out = "";
  for (const ch of raw) {
    const code = ch.charCodeAt(0);
    if (code < 32 || code === 127 || ch === "<" || ch === ">") continue;
    out += ch;
  }
  return out.trim().slice(0, maxLen);
}

export function sanitizeAccountSavedViews(raw: unknown): AccountSavedView[] {
  if (!Array.isArray(raw)) return [];
  const out: AccountSavedView[] = [];
  const seenIds = new Set<string>();

  for (const item of raw) {
    if (!item || typeof item !== "object" || Array.isArray(item)) continue;
    const obj = item as Record<string, unknown>;
    const id = stripControlText(obj.id, 48);
    const name = stripControlText(obj.name, 40);
    if (id.length < 2 || name.length < 2 || seenIds.has(id)) continue;
    seenIds.add(id);

    const rawSport = stripControlText(obj.sport, 24).toLowerCase() as AccountSavedViewSport;
    const sport: AccountSavedViewSport = VALID_SAVED_SPORTS.has(rawSport) ? rawSport : "all";
    const rawLeague = stripControlText(obj.league, 48);
    const league = rawLeague.length > 0 ? rawLeague : "all";
    const rawBand = stripControlText(obj.band, 24).toLowerCase() as AccountSavedViewBand;
    const band: AccountSavedViewBand = VALID_SAVED_BANDS.has(rawBand) ? rawBand : "all";
    const rawKind = stripControlText(obj.kind, 24).toLowerCase() as AccountSavedViewKind;
    const kind: AccountSavedViewKind = VALID_SAVED_KINDS.has(rawKind) ? rawKind : "all";
    const rawSort = stripControlText(obj.sort, 24).toLowerCase() as AccountSavedViewSort;
    const sort: AccountSavedViewSort = VALID_SAVED_SORTS.has(rawSort) ? rawSort : "p";
    const rawWindow = stripControlText(obj.window, 24) as AccountSavedViewWindow;
    const windowVal: AccountSavedViewWindow = VALID_SAVED_WINDOWS.has(rawWindow)
      ? rawWindow
      : "all";

    const parsedMin = parseStrictFiniteNumber(obj.minOddsStep);
    const parsedMax = parseStrictFiniteNumber(obj.maxOddsStep);
    const rawMin = parsedMin !== null ? Math.max(0, Math.min(99, Math.round(parsedMin))) : 0;
    const rawMax = parsedMax !== null ? Math.max(1, Math.min(100, Math.round(parsedMax))) : 100;
    const minOddsStep = Math.min(rawMin, rawMax - 1);
    const maxOddsStep = Math.max(rawMax, minOddsStep + 1);

    out.push({
      id,
      name,
      sport,
      league,
      band,
      kind,
      sort,
      onlyPositiveEdge: Boolean(obj.onlyPositiveEdge),
      minOddsStep,
      maxOddsStep,
      window: windowVal,
      pinToHomeHub: Boolean(obj.pinToHomeHub),
    });

    if (out.length >= MAX_SAVED_VIEWS_PREF) break;
  }

  return out;
}

export function readStoredPrefs(): StoredAccountPrefsV1 {
  if (typeof window === "undefined") return DEFAULT_STORED_PREFS_V1;
  try {
    const rawTheme = window.localStorage.getItem("pl-theme");
    const directTheme: ThemePreference | null =
      rawTheme === "light" || rawTheme === "dark" || rawTheme === "system" ? rawTheme : null;
    const domTheme =
      typeof document !== "undefined" && document.documentElement.dataset.theme === "light"
        ? "light"
        : "dark";
    const fallbackTheme: ThemePreference = directTheme ?? domTheme;
    const raw = window.localStorage.getItem(PREFS_STORAGE_KEY);
    if (!raw) {
      return { ...DEFAULT_STORED_PREFS_V1, themeMode: fallbackTheme };
    }
    const parsed = JSON.parse(raw) as Partial<StoredAccountPrefsV1> | null;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return { ...DEFAULT_STORED_PREFS_V1, themeMode: fallbackTheme };
    }
    const themeMode: ThemePreference =
      directTheme ??
      (parsed.themeMode === "light" || parsed.themeMode === "dark" || parsed.themeMode === "system"
        ? parsed.themeMode
        : fallbackTheme);
    const rawTz = typeof parsed.timezone === "string" ? parsed.timezone.trim() : "";
    const timezone =
      rawTz.length > 0 && isValidIanaTimeZone(rawTz)
        ? rawTz
        : DEFAULT_STORED_PREFS_V1.timezone;
    const unitMxn =
      typeof parsed.unitMxn === "number" && Number.isFinite(parsed.unitMxn) && parsed.unitMxn >= 10
        ? Math.min(100_000, Math.round(parsed.unitMxn))
        : DEFAULT_STORED_PREFS_V1.unitMxn;
    const pauseChoice: PauseChoice =
      parsed.pauseChoice === "24h" || parsed.pauseChoice === "7d" || parsed.pauseChoice === "30d"
        ? parsed.pauseChoice
        : null;
    const rawAlerts =
      parsed.alerts && typeof parsed.alerts === "object" && !Array.isArray(parsed.alerts)
        ? parsed.alerts
        : null;
    const rawPrivacy =
      parsed.privacy && typeof parsed.privacy === "object" && !Array.isArray(parsed.privacy)
        ? parsed.privacy
        : null;

    return {
      v: 1,
      themeMode,
      timezone,
      showMxnBalance: Boolean(parsed.showMxnBalance),
      unitMxn,
      alerts: {
        valueAlerts:
          typeof rawAlerts?.valueAlerts === "boolean"
            ? rawAlerts.valueAlerts
            : DEFAULT_STORED_PREFS_V1.alerts.valueAlerts,
        beforeMatch:
          typeof rawAlerts?.beforeMatch === "boolean"
            ? rawAlerts.beforeMatch
            : DEFAULT_STORED_PREFS_V1.alerts.beforeMatch,
        pickSettled:
          typeof rawAlerts?.pickSettled === "boolean"
            ? rawAlerts.pickSettled
            : DEFAULT_STORED_PREFS_V1.alerts.pickSettled,
        billingReminder:
          typeof rawAlerts?.billingReminder === "boolean"
            ? rawAlerts.billingReminder
            : DEFAULT_STORED_PREFS_V1.alerts.billingReminder,
        weeklyDigest:
          typeof rawAlerts?.weeklyDigest === "boolean"
            ? rawAlerts.weeklyDigest
            : DEFAULT_STORED_PREFS_V1.alerts.weeklyDigest,
        monthlyRecord:
          typeof rawAlerts?.monthlyRecord === "boolean"
            ? rawAlerts.monthlyRecord
            : DEFAULT_STORED_PREFS_V1.alerts.monthlyRecord,
      },
      alertCadence:
        parsed.alertCadence === "cada_15m" || parsed.alertCadence === "solo_hitos"
          ? parsed.alertCadence
          : "inmediato",
      privacy: {
        publicProfile:
          typeof rawPrivacy?.publicProfile === "boolean"
            ? rawPrivacy.publicProfile
            : DEFAULT_STORED_PREFS_V1.privacy.publicProfile,
        showInRanking:
          typeof rawPrivacy?.showInRanking === "boolean"
            ? rawPrivacy.showInRanking
            : DEFAULT_STORED_PREFS_V1.privacy.showInRanking,
        pauseCommunity:
          typeof rawPrivacy?.pauseCommunity === "boolean"
            ? rawPrivacy.pauseCommunity
            : DEFAULT_STORED_PREFS_V1.privacy.pauseCommunity,
      },
      pauseChoice,
      pauseChosenAtIso:
        typeof parsed.pauseChosenAtIso === "string" ? parsed.pauseChosenAtIso : null,
      recordPrivacy: normalizeRecordPrivacy(parsed.recordPrivacy),
      bankrollStartMxn:
        typeof parsed.bankrollStartMxn === "number" &&
        Number.isFinite(parsed.bankrollStartMxn) &&
        parsed.bankrollStartMxn >= 0 &&
        parsed.bankrollStartMxn <= 10_000_000
          ? Math.round(parsed.bankrollStartMxn)
          : null,
      preferredBooks:
        parsed.preferredBooks !== undefined
          ? sanitizePreferredBookmakersPref(parsed.preferredBooks)
          : [...DEFAULT_PREFERRED_BOOKS],
      savedViews: sanitizeAccountSavedViews(parsed.savedViews),
    };
  } catch (err) {
    void err;
    return DEFAULT_STORED_PREFS_V1;
  }
}

export function writeStoredPrefs(next: StoredAccountPrefsV1): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(PREFS_STORAGE_KEY, JSON.stringify(next));
  } catch (err) {
    void err;
  }
}

export function formatKickoffByTimezone(
  kickoffUtc: string | null | undefined,
  fallbackLocal: string,
  timeZone?: string | null,
): string {
  if (!kickoffUtc || !timeZone) return fallbackLocal;
  try {
    const trimmed = kickoffUtc.trim();
    if (!trimmed) return fallbackLocal;
    const hasExplicitTz = /([Zz]|[+-]\d{2}:\d{2})$/.test(trimmed);
    const normalized =
      trimmed.length === 10
        ? `${trimmed}T15:00:00Z`
        : hasExplicitTz
          ? trimmed
          : `${trimmed}-06:00`;
    const ms = Date.parse(normalized);
    if (!Number.isFinite(ms)) return fallbackLocal;
    return getKickoffFormatter(timeZone).format(new Date(ms));
  } catch (err) {
    void err;
    return fallbackLocal;
  }
}

export function sanitizeCsvCell(raw: string): string {
  const escaped = raw.replace(/"/g, '""');
  return /^[=+\-@\t\r]/.test(escaped.trimStart()) ? `'${escaped}` : escaped;
}
