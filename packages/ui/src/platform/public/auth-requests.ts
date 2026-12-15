import { sanitizeInternalHref } from "../navigation-helpers";
import {
  getTurnstileToken,
  TURNSTILE_ACTION_MAGIC_LINK,
  turnstileSiteKey,
} from "../turnstile-client";
import type { emailConfirmationCallbacks } from "./email-confirmation";

export async function requestLoginMagicLink(
  email: string,
  callbacks: ReturnType<typeof emailConfirmationCallbacks>,
): Promise<boolean> {
  try {
    const headers: Record<string, string> = { "content-type": "application/json" };
    if (turnstileSiteKey()) {
      const token = await getTurnstileToken(TURNSTILE_ACTION_MAGIC_LINK);
      if (!token) return false;
      headers["x-captcha-response"] = token;
    }
    const res = await fetch("/api/auth/sign-in/magic-link", {
      method: "POST",
      headers,
      body: JSON.stringify({ email, ...callbacks }),
    });
    return res.ok;
  } catch (err) {
    void err;
    return false;
  }
}

export async function startLoginSocialSignIn(
  provider: "google",
  callbackURL: string,
): Promise<boolean> {
  try {
    const res = await fetch("/api/auth/sign-in/social", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ provider, callbackURL }),
    });
    if (!res.ok) return false;
    const json = (await res.json()) as { url?: string };
    const safeOauthUrl = (() => {
      const internal = sanitizeInternalHref(json.url);
      if (internal) return internal;
      if (typeof json.url !== "string") return null;
      const trimmed = json.url.trim();
      if (!trimmed || /[\u0000-\u001f\u007f]/.test(trimmed)) return null;
      try {
        const parsed = new URL(trimmed);
        const host = parsed.hostname.toLowerCase();
        if (
          parsed.protocol !== "https:" ||
          parsed.port !== "" ||
          parsed.username ||
          parsed.password ||
          host !== "accounts.google.com"
        ) {
          return null;
        }
        return parsed.toString();
      } catch (err) {
        void err;
        return null;
      }
    })();
    if (!safeOauthUrl) return false;
    window.location.assign(safeOauthUrl);
    return true;
  } catch (err) {
    void err;
    return false;
  }
}
