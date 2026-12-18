import "../../club-account-pages.css";
import "../../badges.css";
import "../../referral-card.css";
import "../../editorial-primitives.css";
import "../../account-v2.css";
import React, { Suspense } from "react";
import { eq, myReferrals, users } from "@pitchlab/db";
import {
  AccountReferralsClubView,
  type AccountTabKey,
  type MeReferralsPayload,
} from "@pitchlab/ui/account";
import { AccountSkeleton } from "@pitchlab/ui/route-skeletons";
import { loadMemberPlanSummary, type MemberPlanSummary } from "../../../src/server/member-plan";
import { serverDb } from "../../../src/server/session-user";
import { getViewerAccess, getViewerAccountUserId } from "../../../src/server/viewer-access";

function parseAccountTab(value: unknown): AccountTabKey {
  if (value === "preferencias") return "prefs";
  if (value === "referrals" || value === "invitar") return "referrals";
  if (value === "prefs" || value === "cfdi" || value === "plan") return value;
  return "plan";
}

async function loadInitialAccountSnapshots(): Promise<{
  referrals: MeReferralsPayload | null;
  plan: MemberPlanSummary | null;
}> {
  const db = serverDb();
  if (!db) {
    return { referrals: null, plan: null };
  }
  try {
    const access = await getViewerAccess();
    if (access.via !== "account") {
      return { referrals: null, plan: null };
    }
    const userId = await getViewerAccountUserId();
    if (!userId) {
      return { referrals: null, plan: null };
    }
    const referralsPromise = myReferrals(db, userId);
    const userRowPromise = db
      .select({
        displayName: users.displayName,
        email: users.email,
        createdAt: users.createdAt,
      })
      .from(users)
      .where(eq(users.id, userId))
      .limit(1)
      .then((rows) => rows[0] ?? null);
    const [referrals, u, plan] = await Promise.all([
      referralsPromise,
      userRowPromise,
      loadMemberPlanSummary(db, userId, new Date(), undefined, {
        referrals: referralsPromise,
        user: userRowPromise,
      }),
    ]);
    return {
      referrals: {
        ...referrals,
        handle: access.profile?.handle ?? null,
        displayName: u?.displayName ?? access.profile?.displayName ?? null,
        email: u?.email ?? null,
        isTipster: access.isTipster,
      },
      plan,
    };
  } catch (err) {
    void err;
    return { referrals: null, plan: null };
  }
}

async function AccountSnapshotsContent({
  initialTab,
  checkoutNotice,
}: {
  initialTab: AccountTabKey;
  checkoutNotice: "success" | "cancelled" | null;
}): Promise<React.JSX.Element> {
  const { referrals, plan } = await loadInitialAccountSnapshots();
  return (
    <AccountReferralsClubView
      initialTab={initialTab}
      initialServerReferrals={referrals}
      initialServerPlan={plan}
      checkoutNotice={checkoutNotice}
    />
  );
}

export default async function ClubAccountPage({
  searchParams,
}: {
  searchParams?: Promise<{ tab?: string | string[]; pago?: string | string[] }>;
}): Promise<React.JSX.Element> {
  const resolvedParams = searchParams ? await searchParams : undefined;
  const rawTab = Array.isArray(resolvedParams?.tab)
    ? resolvedParams.tab[0]
    : resolvedParams?.tab;
  const rawPago = Array.isArray(resolvedParams?.pago)
    ? resolvedParams.pago[0]
    : resolvedParams?.pago;
  const initialTab = parseAccountTab(rawTab);
  const checkoutNotice =
    rawPago === "ok" ? "success" : rawPago === "cancelado" ? "cancelled" : null;
  return (
    <Suspense fallback={<AccountSkeleton />}>
      <AccountSnapshotsContent initialTab={initialTab} checkoutNotice={checkoutNotice} />
    </Suspense>
  );
}
