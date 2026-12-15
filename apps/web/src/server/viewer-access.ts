import { cache } from "react";
import { cookies, headers } from "next/headers";
import {
  loadViewerAccessByAuthUserId,
  suggestHandle,
  type Db,
  type ViewerAccessSnapshot,
} from "@pitchlab/db";
import { getAuth } from "./auth";
import { getBetaCookieName, isBetaPinEnabled, verifyBetaCookieToken } from "./beta-auth";
import { hasBetterAuthSessionHint } from "./beta-pin-flag";
import { logSecurityEvent } from "./safe-logger";
import { isAdminEmail, serverDb } from "./session-user";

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

interface ResolvedViewerAccount {
  db: Db;
  email: string;
  emailVerified: boolean;
  name: string | null;
  snap: ViewerAccessSnapshot | null;
}

const readRequestHeadersSafe = cache(async (): Promise<Headers | null> => {
  try {
    return await headers();
  } catch (err) {
    void err;
    return null;
  }
});

const readCachedViewerAccount = cache(async (): Promise<ResolvedViewerAccount | null> => {
  const url = process.env.DATABASE_URL;
  if (!url) return null;
  const requestHeaders = await readRequestHeadersSafe();
  if (!requestHeaders || !hasBetterAuthSessionHint(requestHeaders)) return null;
  const auth = getAuth();
  if (!auth) return null;
  try {
    const session = await auth.api.getSession({ headers: requestHeaders });
    if (!session) return null;
    const db = serverDb(url);
    if (!db) return null;
    const snap = await loadViewerAccessByAuthUserId(db, session.user.id, new Date());
    return {
      db,
      email: session.user.email,
      emailVerified: Boolean(session.user.emailVerified),
      name: session.user.name ?? null,
      snap,
    };
  } catch (err) {
    logSecurityEvent("warn", "viewer_access_session_read_failed", { error: err });
    return null;
  }
});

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
  const resolved = await readCachedViewerAccount();
  return resolved?.snap?.userId ?? null;
});

export const getViewerAccess = cache(async (): Promise<ViewerAccess> => {
  const requestHeaders = await readRequestHeadersSafe();
  const resolved = await readCachedViewerAccount();
  if (resolved) {
    const { db, email, emailVerified, name, snap } = resolved;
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
    const verifiedAdmin = emailVerified && isAdminEmail(email);
    const displayName =
      snap.profile.displayName?.trim() ||
      name?.trim() ||
      email.split("@")[0] ||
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
