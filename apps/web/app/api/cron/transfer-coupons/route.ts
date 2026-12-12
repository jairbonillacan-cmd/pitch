import { NextResponse } from "next/server";
import { withCronSecret } from "../../../../src/server/api-guards";
import { getMailer } from "../../../../src/server/mailer";
import { serverDb } from "../../../../src/server/session-user";
import { retryDueCoupons } from "../../../../src/server/transfer-emails";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const GET = withCronSecret({ bucket: "cron-transfer-coupons" }, async () => {
  const db = serverDb();
  if (!db) return NextResponse.json({ error: "Base de datos no disponible" }, { status: 503 });
  const now = new Date();
  const report = await retryDueCoupons(db, getMailer(), now);
  return NextResponse.json({
    ok: true, ranAtUtc: now.toISOString(), partial: report.failed + report.pending > 0, ...report,
  });
});
