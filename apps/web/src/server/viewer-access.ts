import { cache } from "react";
import { cookies, headers } from "next/headers";
import {
  createDb,
  loadViewerAccessByAuthUserId,
  suggestHandle,
  type Db,
} from "@pitchlab/db";
import { getAuth } from "./auth";
import { getBetaCookieName, isBetaPinEnabled, verifyBetaCookieToken } from "./beta-auth";
import { profileIdForAuthUser } from "./member-data";
import { logSecurityEvent } from "./safe-logger";
import { isAdminEmail } from "./session-user";

export interface ViewerAccess {
  via: "beta" | "account" | "none";
  signupComplete: boolean;
  fullAccess: boolean;
  isAdmin: boolean;
  isTipster: boolean;
  profile: AccountProfile | null;
}

export interface AccountProfile {
  handle: string | null;
  displayName: string;
  initials: string;
  avatarUrl: string | null;
  referralCode: string | null;
  suggestedHandle: string | null;
}

const NONE: ViewerAccess = {
  via: "none",
  signupComplete: false,
  fullAccess: false,
  isAdmin: false,
  isTipster: false,
  profile: null,
};

export function initialsOf(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  const first = parts[0]?.[0] ?? "";
  const last = parts.length > 1 ? (parts[parts.length - 1]?.[0] ?? "") : (parts[0]?.[1] ?? "");
  return (first + last).toUpperCase() || "PL";
}

let db: Db | null = null;

function hasBetterAuthSessionHint(requestHeaders: Headers): boolean {
  const cookieHeader = requestHeaders.get("cookie") ?? "";
  if (!cookieHeader) return false;
  return /(?:^|;\s*)(?:__Secure-|__Host-)?better-auth\./i.test(cookieHeader);
}

async function readRequestHeadersSafe(): Promise<Headers | null> {
  try {
    return await headers();
  } catch (err) {
    void err;
    return null;
  }
}

async function hasValidBetaCookie(requestHeaders?: Headers | null): Promise<boolean> {
  if (!isBetaPinEnabled()) return false;
  const betaCookieName = getBetaCookieName();
  if (requestHeaders) {
    const rawCookie = requestHeaders.get("cookie") ?? "";
    if (!rawCookie || !rawCookie.includes(`${betaCookieName}=`)) {
      return false;
    }
  }
  try {
    const token = (await cookies()).get(betaCookieName)?.value;
    return await verifyBetaCookieToken(token);
  } catch (err) {
    void err;
    return false;
  }
}

export const getViewerAccountUserId = cache(async (): Promise<string | null> => {
  const url = process.env.DATABASE_URL;
  if (!url) return null;
  const requestHeaders = await readRequestHeadersSafe();
  if (!requestHeaders || !hasBetterAuthSessionHint(requestHeaders)) return null;
  const auth = getAuth();
  if (!auth) return null;
  try {
    const session = await auth.api.getSession({ headers: requestHeaders });
    if (!session) return null;
    db ??= createDb(url);
    return await profileIdForAuthUser(db, session.user.id);
  } catch (err) {
    void err;
    return null;
  }
});

export const getViewerAccess = cache(async (): Promise<ViewerAccess> => {
  const requestHeaders = await readRequestHeadersSafe();
  const url = process.env.DATABASE_URL;
  if (url && requestHeaders && hasBetterAuthSessionHint(requestHeaders)) {
    const auth = getAuth();
    if (auth) {
      try {
        const session = await auth.api.getSession({ headers: requestHeaders });
        if (session) {
          db ??= createDb(url);
          const now = new Date();
          const snap = await loadViewerAccessByAuthUserId(db, session.user.id, now);
          if (!snap) {
            return {
              via: "account",
              signupComplete: false,
              fullAccess: false,
              isAdmin: false,
              isTipster: false,
              profile: null,
            };
          }
          const verifiedAdmin = Boolean(session.user.emailVerified) && isAdminEmail(session.user.email);
          const displayName =
            snap.profile.displayName?.trim() ||
            session.user.name?.trim() ||
            session.user.email.split("@")[0] ||
            "Socio";
          const profile: AccountProfile = {
            handle: snap.profile.handle ?? null,
            displayName,
            initials: initialsOf(displayName),
            avatarUrl: snap.profile.avatarUrl ?? null,
            referralCode: snap.profile.referralCode ?? null,
            suggestedHandle: snap.profile.handle ? null : await suggestHandle(db, displayName),
          };
          return {
            via: "account",
            signupComplete: snap.signupComplete,
            fullAccess: snap.signupComplete && (snap.hasActivePass || verifiedAdmin),
            isAdmin: snap.signupComplete && verifiedAdmin,
            isTipster: snap.signupComplete && snap.isTipster,
            profile,
          };
        }
      } catch (err) {
        logSecurityEvent("warn", "viewer_access_session_read_failed", { error: err });
      }
    }
  }

  if (await hasValidBetaCookie(requestHeaders)) {
    return {
      via: "beta",
      signupComplete: true,
      fullAccess: true,
      isAdmin: false,
      isTipster: false,
      profile: null,
    };
  }

  return NONE;
});
