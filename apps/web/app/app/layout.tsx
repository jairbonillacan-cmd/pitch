import "../club-legacy.css";
import "../native-controls.css";
import "../sofascore-kit.css";
import "../shell-ergonomics.css";
import "../club-home-shared.css";
import path from "node:path";
import React from "react";
import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound, permanentRedirect, redirect } from "next/navigation";
import {
  CLUB_PROFILE_HANDLE_HEADER,
  CLUB_REQUEST_PATH_HEADER,
} from "../../src/profile-path";
import { canonicalGameHref, resolveGameBySlugOrId } from "@pitchlab/contracts";
import { ClubShellBridge } from "../../src/client/club-shell-bridge";
import { PlatformClientBridge } from "../../src/client/platform-client-bridge";
import { sanitizeNextPath } from "../../src/server/beta-auth";
import { resolveClubRoute } from "../../src/server/club-route-guard";
import {
  loadClubShellViewerState,
  shouldDeferLayoutDataset,
} from "../../src/server/club-shell-viewer";
import { loadMonth1Flag } from "../../src/server/runtime-flags";
import {
  playerExistsInSnapshots,
  teamExistsInSnapshots,
} from "../../src/server/team-profile";
import {
  getCachedFileMtimeMs,
  loadLeagueSnapshotEnvelope,
  PRODUCT_LEAGUES,
  readShellCalendarIndexFast,
  type ProductLeague,
} from "../../src/server/snapshots";
import { getViewerAccess } from "../../src/server/viewer-access";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  robots: {
    index: false,
    follow: false,
    googleBot: { index: false, follow: false },
  },
};

function isProductLeague(val: string): val is ProductLeague {
  return (PRODUCT_LEAGUES as readonly string[]).includes(val);
}

function isAllowedRecoveryRoute(rawPath: string): boolean {
  const pathOnly = (rawPath.split(/[?#]/, 1)[0] ?? "/").replace(/\/+$/, "") || "/";
  return (
    pathOnly === "/app/account" ||
    pathOnly.startsWith("/app/account/") ||
    pathOnly === "/app/canjear" ||
    pathOnly.startsWith("/app/canjear/") ||
    pathOnly === "/app/juego-responsable"
  );
}

export default async function ClubAppLayout({
  children,
}: {
  children: React.ReactNode;
}): Promise<React.JSX.Element> {
  const [reqHeaders, access, serverMonth1NoCardMode] = await Promise.all([
    headers(),
    getViewerAccess(),
    loadMonth1Flag(),
  ]);
  const rawClubPath = reqHeaders.get(CLUB_REQUEST_PATH_HEADER) ?? "/app";
  const safeNext = sanitizeNextPath(rawClubPath);

  if (access.via === "none") {
    redirect(`/login?next=${encodeURIComponent(safeNext)}`);
  }
  if (access.via === "account" && !access.signupComplete) {
    redirect(`/signup?paso=2&via=cuenta&next=${encodeURIComponent(safeNext)}`);
  }

  let shellIndexLoaded = false;
  let shellIndex: ReturnType<typeof readShellCalendarIndexFast> = null;
  const getShellIndex = () => {
    if (!shellIndexLoaded) {
      shellIndexLoaded = true;
      shellIndex = readShellCalendarIndexFast();
    }
    return shellIndex;
  };
  const envelopeMemo = new Map<
    ProductLeague,
    ReturnType<typeof loadLeagueSnapshotEnvelope>
  >();
  const getEnvelope = (league: ProductLeague) => {
    const cached = envelopeMemo.get(league);
    if (cached) return cached;
    const loaded = loadLeagueSnapshotEnvelope(league);
    envelopeMemo.set(league, loaded);
    return loaded;
  };
  const resolveGameInLeague = (league: ProductLeague, gameSlugOrId: string) => {
    const idx = getShellIndex();
    const entry = idx?.leagues[league];
    if (idx && entry?.state === "ready" && entry.data) {
      const latestMtime = getCachedFileMtimeMs(path.join(idx.root, league, "latest.json"));
      if (latestMtime > 0 && latestMtime <= idx.mtime) {
        const fastFound = resolveGameBySlugOrId(entry.data.games, gameSlugOrId);
        if (fastFound) return fastFound;
      }
    }
    const env = getEnvelope(league);
    return env.data ? resolveGameBySlugOrId(env.data.games, gameSlugOrId) : null;
  };

  const routeCheck = resolveClubRoute(rawClubPath, {
    isLeague: isProductLeague,
    gameExists: (league, gameSlugOrId) =>
      isProductLeague(league) && resolveGameInLeague(league, gameSlugOrId) !== null,
    canonicalGameHrefFor: (league, gameSlugOrId) => {
      if (!isProductLeague(league)) return null;
      const found = resolveGameInLeague(league, gameSlugOrId);
      return found ? canonicalGameHref(league, found) : null;
    },
    teamExists: teamExistsInSnapshots,
    playerExists: playerExistsInSnapshots,
  });
  if (routeCheck.kind === "permanent_redirect") {
    permanentRedirect(routeCheck.to);
  }
  if (routeCheck.kind === "redirect") {
    redirect(routeCheck.to);
  }
  if (routeCheck.kind === "not_found") {
    notFound();
  }

  const requestedProfile = reqHeaders.get(CLUB_PROFILE_HANDLE_HEADER);
  if (requestedProfile) {
    const { clubHandleFromHeader, loadClubProfile } = await import(
      "../../src/server/club-profile"
    );
    const handle = clubHandleFromHeader(requestedProfile);
    if (!handle || !(await loadClubProfile(handle, access.via === "beta"))) notFound();
  }

  const resolvedPath = routeCheck.kind === "ok" ? routeCheck.pathname : safeNext;
  const state = shouldDeferLayoutDataset(resolvedPath)
    ? await loadClubShellViewerState("member", {
        access,
        serverMonth1NoCardMode,
      })
    : await (await import("../../src/server/platform-data")).loadClubPlatformState("member", {
        access,
        serverMonth1NoCardMode,
      });
  const passExpired =
    access.via === "account" &&
    !access.fullAccess &&
    !access.isAdmin;
  const showExpiredPassGate =
    passExpired &&
    !isAllowedRecoveryRoute(safeNext);

  return (
    <PlatformClientBridge
      dataset={state.dataset}
      deferredShellExtend
      initialRole={state.initialRole}
      allowRoleSimulation={state.allowRoleSimulation}
      accountsEnabled={state.accountsEnabled}
      viewerVia={state.viewerVia}
      paymentMode={state.paymentMode}
      serverMonth1NoCardMode={state.serverMonth1NoCardMode}
      viewerIdentity={state.viewerIdentity}
    >
      <ClubShellBridge
        expiredPassGate={
          passExpired
            ? {
                memberHandle: state.viewerIdentity?.handle ?? null,
                paymentMode: state.paymentMode,
              }
            : null
        }
      >
        {showExpiredPassGate ? null : children}
      </ClubShellBridge>
    </PlatformClientBridge>
  );
}
