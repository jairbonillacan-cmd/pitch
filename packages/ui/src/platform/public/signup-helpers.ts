import { TIPSTER_CREATORS } from "../tipster-creators";
import {
  getTurnstileToken,
  TURNSTILE_ACTION_MAGIC_LINK,
  turnstileSiteKey,
} from "../turnstile-client";

export const SIGNUP_CONSENT_VERSION = "2026-11-11";
const SIGNUP_DETAILS_STORAGE_KEY = "pitchlab.signup.details";
const SIGNUP_DETAILS_MAX_AGE_MS = 24 * 60 * 60 * 1000;

export interface SignupDetails {
  email?: string;
  displayName: string;
  handle: string;
  birthDate: string;
  consents: {
    terms: boolean;
    analytics: boolean;
    marketing: boolean;
    version: string;
  };
  referralCode?: string;
}

export type SignupFlushResult =
  | { status: "saved"; trial: "concedida" | "ya_usada" | "apagada" }
  | { status: "none" }
  | { status: "underage" }
  | { status: "handle_taken" }
  | { status: "captcha_required" }
  | { status: "error" };

export interface SignupInvite {
  code: string;
  inviterName: string | null;
  freeDays: number;
}

export function resolveSignupInvite(rawCode: string): SignupInvite | null {
  const code = rawCode
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_-]/g, "")
    .slice(0, 24);
  if (code.length < 3) return null;
  const creator = TIPSTER_CREATORS.find(
    (c) => c.promoCode.toUpperCase() === code,
  );
  const firstName = creator?.name.split(" ")[0] ?? null;
  return { code, inviterName: firstName, freeDays: creator?.freeDays ?? 7 };
}

export function submitSignupDetails(details: SignupDetails, now: number = Date.now()): void {
  try {
    window.localStorage.setItem(
      SIGNUP_DETAILS_STORAGE_KEY,
      JSON.stringify({ ...details, savedAt: now }),
    );
  } catch (err) {
    void err;
  }
}

export function readPendingSignupDetails(now: number = Date.now()): SignupDetails | null {
  try {
    const raw = window.localStorage.getItem(SIGNUP_DETAILS_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as SignupDetails & { savedAt?: number };
    if (typeof parsed.savedAt !== "number" || now - parsed.savedAt > SIGNUP_DETAILS_MAX_AGE_MS) {
      window.localStorage.removeItem(SIGNUP_DETAILS_STORAGE_KEY);
      return null;
    }
    const { savedAt: _savedAt, ...details } = parsed;
    void _savedAt;
    return details;
  } catch (err) {
    void err;
    return null;
  }
}

export async function flushSignupDetails(
  email?: string,
  turnstileTokenOverride?: string,
): Promise<SignupFlushResult> {
  const details = readPendingSignupDetails();
  if (!details || (email && details.email && details.email !== email.toLowerCase())) {
    return { status: "none" };
  }
  try {
    const resolvedToken =
      turnstileTokenOverride ??
      (turnstileSiteKey() ? await getTurnstileToken(TURNSTILE_ACTION_MAGIC_LINK) : null);
    const requestPayload = resolvedToken
      ? { ...details, turnstileToken: resolvedToken }
      : details;
    const res = await fetch("/api/me/signup", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(requestPayload),
    });
    if (res.status === 403) {
      const payload = (await res.json().catch(() => ({}))) as { error?: string };
      if (payload.error === "verificacion_humana_requerida") {
        return { status: "captcha_required" };
      }
      window.localStorage.removeItem(SIGNUP_DETAILS_STORAGE_KEY);
      return { status: payload.error === "menor_de_edad" ? "underage" : "error" };
    }
    if (res.status === 409) {
      window.localStorage.removeItem(SIGNUP_DETAILS_STORAGE_KEY);
      return { status: "handle_taken" };
    }
    if (!res.ok) return { status: "error" };
    const json = (await res.json()) as { trial?: "concedida" | "ya_usada" | "apagada" };
    window.localStorage.removeItem(SIGNUP_DETAILS_STORAGE_KEY);
    return { status: "saved", trial: json.trial ?? "apagada" };
  } catch (err) {
    void err;
    return { status: "error" };
  }
}
