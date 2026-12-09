import { notFound, permanentRedirect } from "next/navigation";
import { canonicalPlayerHref } from "@pitchlab/contracts";
import { playerExistsInSnapshots } from "../../../../../../../src/server/team-profile";

export default async function LegacyPlayerRedirectPage({
  params,
}: {
  params: Promise<{ league: string; teamId: string; playerSlug: string }>;
}): Promise<never> {
  const { league, teamId, playerSlug } = await params;
  if (!playerExistsInSnapshots(league, teamId, playerSlug)) {
    notFound();
  }
  permanentRedirect(canonicalPlayerHref(league, teamId, playerSlug));
}
