import "../../notifications-inbox.css";
import React from "react";
import type { Metadata } from "next";
import { listSocialNotifications, type SocialNotificationRow } from "@pitchlab/db";
import { NotificationsClubView } from "@pitchlab/ui/notifications";
import { logSecurityEvent } from "../../../src/server/safe-logger";
import { serverDb } from "../../../src/server/session-user";
import { getViewerAccess, getViewerAccountUserId } from "../../../src/server/viewer-access";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Notificaciones | PitchLab",
  description: "Tus picks calificados, alertas de mercado y actividad de Comunidad.",
};

const PAGE_SIZE = 40;

export default async function NotificationsPage(): Promise<React.JSX.Element> {
  const access = await getViewerAccess();
  const accountReady = access.via === "account" && access.signupComplete;
  const nowIso = new Date().toISOString();
  let rows: SocialNotificationRow[] = [];

  if (accountReady) {
    const db = serverDb();
    const userId = await getViewerAccountUserId();
    if (db && userId) {
      try {
        rows = await listSocialNotifications(db, userId, PAGE_SIZE, {
          filter: "all",
          before: null,
          includeMarketAlerts: access.fullAccess,
        });
      } catch (error) {
        logSecurityEvent("warn", "notifications_page_load_failed", { error });
        rows = [];
      }
    }
  }

  const last = rows.length === PAGE_SIZE ? rows[rows.length - 1] : undefined;

  return (
    <NotificationsClubView
      initialItems={rows}
      initialCursor={last ? `${last.cursorCreatedAt ?? last.createdAt}|${last.id}` : null}
      accountReady={accountReady}
      nowIso={nowIso}
    />
  );
}
