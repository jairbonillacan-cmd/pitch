import { NextResponse } from "next/server";
import {
  createDb,
  hasActivePaseTotal,
  loadViewerAccessByAuthUserId,
  signupCompleted,
  type Db,
  type ViewerAccessSnapshot,
} from "@pitchlab/db";
import { getAuth } from "./auth";
import { hasBetterAuthSessionHint } from "./beta-pin-flag";
import { profileIdForAuthUser } from "./member-data";

const DEFAULT_DB_POOL_MAX = 10;
const MAX_DB_POOL_MAX = 50;

let testDbOverride: Db | null = null;
const pooledDbByUrl = new Map<string, Db>();

function resolveDbPoolMax(): number {
  const raw = process.env.PITCHLAB_DB_POOL_MAX?.trim();
  if (!raw || !/^\d+$/.test(raw)) return DEFAULT_DB_POOL_MAX;
  const parsed = Number.parseInt(raw, 10);
  if (!Number.isFinite(parsed) || parsed < 1) return DEFAULT_DB_POOL_MAX;
  return Math.min(MAX_DB_POOL_MAX, parsed);
}

export function setSessionDbForTests(instance: Db | null): void {
  testDbOverride = instance;
  if (instance === null) {
    pooledDbByUrl.clear();
  }
}

export function serverDb(url: string | undefined = process.env.DATABASE_URL): Db | null {
  if (testDbOverride) return testDbOverride;
  if (url === "") {
    const envUrl = process.env.DATABASE_URL;
    return envUrl ? (pooledDbByUrl.get(envUrl) ?? null) : null;
  }
  if (!url) return null;
  const existing = pooledDbByUrl.get(url);
  if (existing) return existing;
  const created = createDb(url, { max: resolveDbPoolMax(), env: process.env });
  pooledDbByUrl.set(url, created);
  return created;
}

export interface AuthenticatedMember {
  db: Db;
  userId: string;
  email: string;
  emailVerified: boolean;
  authUserId: string;
  viewerSnapshot?: ViewerAccessSnapshot;
}

export async function requireStep1Member(
  request: Request,
): Promise<AuthenticatedMember | { error: NextResponse }> {
  const auth = getAuth();
  const url = process.env.DATABASE_URL;
  if (!auth || !url) {
    return { error: NextResponse.json({ error: "Cuentas no configuradas" }, { status: 503 }) };
  }
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session) return { error: NextResponse.json({ error: "Inicia sesión" }, { status: 401 }) };
  const activeDb = serverDb(url);
  if (!activeDb) {
    return { error: NextResponse.json({ error: "Cuentas no configuradas" }, { status: 503 }) };
  }
  const snap = await loadViewerAccessByAuthUserId(activeDb, session.user.id, new Date());
  if (!snap) return { error: NextResponse.json({ error: "Perfil no encontrado" }, { status: 404 }) };
  return {
    db: activeDb,
    userId: snap.userId,
    email: session.user.email,
    emailVerified: Boolean(session.user.emailVerified),
    authUserId: session.user.id,
    viewerSnapshot: snap,
  };
}

export async function optionalPublicDbSession(
  request: Request,
): Promise<{ db: Db; userId: string | null } | null> {
  const activeDb = serverDb(process.env.DATABASE_URL);
  if (!activeDb) return null;
  let userId: string | null = null;
  if (hasBetterAuthSessionHint(request.headers)) {
    const auth = getAuth();
    if (auth) {
      const session = await auth.api.getSession({ headers: request.headers }).catch(() => null);
      if (session) {
        userId = (await profileIdForAuthUser(activeDb, session.user.id)) ?? null;
      }
    }
  }
  return { db: activeDb, userId };
}

export async function requireMember(
  request: Request,
): Promise<AuthenticatedMember | { error: NextResponse }> {
  const member = await requireStep1Member(request);
  if ("error" in member) return member;
  const complete = member.viewerSnapshot
    ? member.viewerSnapshot.signupComplete
    : await signupCompleted(member.db, member.userId);
  if (!complete) {
    return { error: NextResponse.json({ error: "registro_incompleto" }, { status: 403 }) };
  }
  return member;
}

export async function requireActivePaseMember(
  request: Request,
): Promise<AuthenticatedMember | { error: NextResponse }> {
  const member = await requireMember(request);
  if ("error" in member) return member;
  const verifiedAdmin = member.emailVerified && isAdminEmail(member.email);
  const hasPass =
    verifiedAdmin ||
    (member.viewerSnapshot
      ? member.viewerSnapshot.hasActivePass
      : await hasActivePaseTotal(member.db, member.userId, new Date()));
  if (!hasPass) {
    return { error: NextResponse.json({ error: "pase_requerido" }, { status: 403 }) };
  }
  return member;
}

export function isAdminEmail(email: string | null | undefined): boolean {
  if (!email) return false;
  const admins = (process.env.PITCHLAB_ADMIN_EMAILS ?? "")
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
  return admins.includes(email.trim().toLowerCase());
}

export async function requireAdmin(
  request: Request,
): Promise<{ db: Db; userId: string; email: string } | { error: NextResponse }> {
  const auth = getAuth();
  if (!auth) return { error: NextResponse.json({ error: "Cuentas no configuradas" }, { status: 503 }) };
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session) return { error: NextResponse.json({ error: "Inicia sesión" }, { status: 401 }) };
  if (!session.user.emailVerified || !isAdminEmail(session.user.email)) {
    return { error: NextResponse.json({ error: "Solo para el equipo fundador" }, { status: 403 }) };
  }
  const url = process.env.DATABASE_URL;
  if (!url) {
    return { error: NextResponse.json({ error: "Cuentas no configuradas" }, { status: 503 }) };
  }
  const activeDb = serverDb(url);
  if (!activeDb) {
    return { error: NextResponse.json({ error: "Cuentas no configuradas" }, { status: 503 }) };
  }
  const snap = await loadViewerAccessByAuthUserId(activeDb, session.user.id, new Date());
  if (!snap) return { error: NextResponse.json({ error: "Perfil no encontrado" }, { status: 404 }) };
  if (!snap.signupComplete) {
    return { error: NextResponse.json({ error: "registro_incompleto" }, { status: 403 }) };
  }
  return { db: activeDb, userId: snap.userId, email: session.user.email };
}
