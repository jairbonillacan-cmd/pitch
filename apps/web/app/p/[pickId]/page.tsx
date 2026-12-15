import "../../public-surfaces.css";
import "../../auth-surfaces.css";
import React from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTeamColors } from "@pitchlab/sports-assets";
import { normalizeReferralCode } from "@pitchlab/ui/account-helpers";
import { PublicSharedPickSurface as PublicTipsterPickSurface } from "@pitchlab/ui/shared-pick";
import { TIPSTER_CREATORS } from "@pitchlab/ui/spacetime-catalog";
import { AuthNavBridge } from "../../../src/client/auth-nav-bridge";
import { buildServerRawPlatformDataset, loadPublicPlatformState } from "../../../src/server/platform-data";
import { hasPublicSessionCookie } from "../../../src/server/public-session";

export const dynamic = "force-dynamic";

function isKnownPublicPickSlug(pickId: string): boolean {
  if (TIPSTER_CREATORS.some((c) => c.weeklyPickSlug === pickId)) return true;
  const raw = buildServerRawPlatformDataset();
  return raw.games.some((g) => g.picks.some((p) => p.id === pickId || p.tipsterSlug === pickId));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ pickId: string }>;
}): Promise<Metadata> {
  const { pickId } = await params;
  const creator = TIPSTER_CREATORS.find((c) => c.weeklyPickSlug === pickId);
  return {
    title: creator
      ? `Pick semanal de @${creator.handle} · PitchLab`
      : "Boleto compartido · PitchLab",
    description:
      "Probabilidad estimada y momio justo antes del partido. 7 días gratis sin tarjeta en PitchLab.",
    robots: { index: false, follow: true },
  };
}

export default async function PublicTipsterPickPage({
  params,
  searchParams,
}: {
  params: Promise<{ pickId: string }>;
  searchParams?: Promise<{ code?: string | string[] }>;
}): Promise<React.JSX.Element> {
  const { pickId } = await params;
  if (!isKnownPublicPickSlug(pickId)) {
    notFound();
  }
  const resolvedSearch = searchParams ? await searchParams : undefined;
  const rawCode = Array.isArray(resolvedSearch?.code)
    ? resolvedSearch.code[0]
    : resolvedSearch?.code;
  const inviteCode = rawCode ? normalizeReferralCode(rawCode) ?? undefined : undefined;
  const [state, hasSession] = await Promise.all([
    loadPublicPlatformState(pickId),
    hasPublicSessionCookie(),
  ]);
  if (!state.publicPickResolved) {
    notFound();
  }

  const targetGame =
    state.dataset.games.find((g) =>
      g.picks.some(
        (p) =>
          p.tipsterSlug === pickId ||
          (state.initialRole !== "visitor" && p.id === pickId),
      ),
    ) ??
    state.dataset.games.find((g) => g.picks.some((p) => Boolean(p.isTipsterWeeklyOpen))) ??
    state.dataset.games.find((g) => g.status !== "FT") ??
    state.dataset.games[0];
  const homeColor = targetGame
    ? (getTeamColors(targetGame.league, targetGame.home.slug)?.[0] ?? "var(--pl-orb-violet)")
    : "var(--pl-orb-violet)";
  const awayColor = targetGame
    ? (getTeamColors(targetGame.league, targetGame.away.slug)?.[0] ?? "var(--pl-orb-emerald)")
    : "var(--pl-orb-emerald)";

  return (
    <AuthNavBridge accountsEnabled={state.accountsEnabled}>
      <PublicTipsterPickSurface
        pickSlug={pickId}
        inviteCode={inviteCode}
        hasSession={hasSession}
        games={state.dataset.games}
        viewerRole={state.initialRole}
        month1NoCardMode={state.serverMonth1NoCardMode}
        hasAccountSession={Boolean(state.viewerIdentity)}
        homeColor={homeColor}
        awayColor={awayColor}
      />
    </AuthNavBridge>
  );
}
