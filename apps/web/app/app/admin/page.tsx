import "../../editorial-primitives.css";
import "../../data-health.css";
import "../../tipster-admin.css";
import React from "react";
import { notFound } from "next/navigation";
import { FounderAdminClubView } from "@pitchlab/ui/admin";
import { loadServerDataHealthReport } from "../../../src/server/data-health";
import { previewToolsEnabled } from "../../../src/server/platform-data";
import { getViewerAccess } from "../../../src/server/viewer-access";

export const dynamic = "force-dynamic";

export default async function ClubAdminPage(): Promise<React.JSX.Element> {
  const access = await getViewerAccess();
  if (!access.isAdmin && !previewToolsEnabled(access.isAdmin)) {
    notFound();
  }
  const initialDataHealth = loadServerDataHealthReport();
  return <FounderAdminClubView initialDataHealth={initialDataHealth} />;
}
