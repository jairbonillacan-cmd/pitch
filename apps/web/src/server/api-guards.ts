import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import { createSanitizedErrorPayload, parseStrictFiniteNumber } from "@pitchlab/contracts";
import {
  and,
  eq,
  hasActivePaseTotal,
  recordSecurityAbuseEvent,
  revokeUserActiveSessions,
  securityRateBuckets,
  signupCompleted,
  sql,
  type Db,
  type ViewerAccessSnapshot,
} from "@pitchlab/db";
import { getAuth } from "./auth";
import { getBetaCookieName, isBetaPinEnabled, verifyBetaCookieToken } from "./beta-auth";
import { hasBetterAuthSessionHint } from "./beta-pin-flag";
import { requireCronAuth } from "./cron-auth";
import {
  checkEndpointRateLimit,
  rateLimitResponse,
  serviceUnavailableRateLimitResponse,
  trustedClientIp,
  verifySameOriginMutation,
} from "./request-security";
import { hashIpForAudit, logSecurityEvent } from "./safe-logger";
import {
  isAdminEmail,
  requireAdmin,
  requireMember,
  requireStep1Member,
  serverDb,
  type AuthenticatedMember,
} from "./session-user";
import { requireSocialMember } from "./social";
import { getViewerAccess, type ViewerAccess } from "./viewer-access";
import { applyMemberWatermarkHeader } from "./watermark";

export type RouteParams = Record<string, string | string[]>;

export interface NextRouteContext<TParams extends RouteParams = Record<string, never>> {
  params: Promise<TParams>;
}

export interface GuardedRouteHandler<TParams extends RouteParams = Record<string, never>> {
  (): Promise<Response>;
  (request: Request): Promise<Response>;
  (request: Request, ctx: NextRouteContext<TParams>): Promise<Response>;
}

export interface AdminMember {
  db: Db;
  userId: string;
  email: string;
  emailVerified: true;
}

export interface BaseGuardContext<
  TParams extends RouteParams,
  TUser,
  TAccess,
> {
  request: Request;
  params: TParams;
  ip: string;
  ipHash: string;
  user: TUser;
  access: TAccess;
}

export type PublicReadContext<TParams extends RouteParams = Record<string, never>> =
  BaseGuardContext<TParams, null, null>;

export type SessionReadContext<TParams extends RouteParams = Record<string, never>> =
  BaseGuardContext<TParams, AuthenticatedMember | null, ViewerAccess>;

export type MemberSessionReadContext<TParams extends RouteParams = Record<string, never>> =
  BaseGuardContext<TParams, AuthenticatedMember, ViewerAccess>;

export type MemberMutationContext<TParams extends RouteParams = Record<string, never>> =
  BaseGuardContext<TParams, AuthenticatedMember, ViewerAccess | null>;

export type ActivePaseMutationContext<TParams extends RouteParams = Record<string, never>> =
  BaseGuardContext<TParams, AuthenticatedMember, ViewerAccess>;

export type ActivePaseBetaMutationContext<TParams extends RouteParams = Record<string, never>> =
  BaseGuardContext<TParams, AuthenticatedMember | null, ViewerAccess>;

export type AdminMutationContext<TParams extends RouteParams = Record<string, never>> =
  BaseGuardContext<TParams, AdminMember, ViewerAccess>;

export type CronSecretContext<TParams extends RouteParams = Record<string, never>> =
  BaseGuardContext<TParams, null, null>;

export interface PublicReadConfig {
  bucket: string;
  limit?: number;
  windowMs?: number;
  failClosed?: boolean;
  skipRateLimit?: boolean;
  verifySameOrigin?: boolean;
  requireJson?: boolean;
  cacheControl?: string;
}

export interface SessionReadConfig<TParams extends RouteParams = Record<string, never>> {
  bucket: string;
  limit?: number;
  ipLimit?: number;
  windowMs?: number;
  failClosed?: boolean;
  allowBeta?: boolean;
  allowBetaPin?: boolean;
  allowStep1?: boolean;
  allowIncompleteSignup?: boolean;
  requireFullAccess?: boolean;
  requireSocialHandle?: boolean;
  watermark?: boolean;
  cacheControl?: string;
  preserveHandlerCacheControl?: boolean;
  resourceKey?: (input: { request: Request; params: TParams }) => string | null | undefined;
}

export interface MemberMutationConfig {
  bucket: string;
  limit?: number;
  windowMs?: number;
  failClosed?: boolean;
  requireJson?: boolean;
  allowStep1?: boolean;
  allowIncompleteSignup?: boolean;
  requireSocialHandle?: boolean;
  watermark?: boolean;
}

export interface ActivePaseMutationConfig extends MemberMutationConfig {
  allowBeta?: boolean;
  allowBetaPin?: boolean;
}

export interface AdminMutationConfig {
  bucket: string;
  limit?: number;
  windowMs?: number;
  failClosed?: boolean;
  allowGet?: boolean;
  requireJson?: boolean;
}

export interface CronSecretConfig {
  bucket: string;
  limit?: number;
  windowMs?: number;
}

export class ApiGuardHttpError extends Error {
  readonly status: number;
  readonly code: string;
  readonly publicMessage?: string;

  constructor(status: number, code: string, publicMessage?: string) {
    super(code);
    this.name = "ApiGuardHttpError";
    this.status = status;
    this.code = code;
    this.publicMessage = publicMessage;
  }
}

type AbuseKind =
  | "rate_limit"
  | "scraping_velocity"
  | "session_revoked"
  | "csrf_rejected"
  | "idor_attempt";

type AbuseSeverity = "low" | "medium" | "high" | "critical";

interface VelocityWindowEntry {
  resetAt: number;
  resources: Set<string>;
  warned: boolean;
  throttledLogged: boolean;
  revoked: boolean;
}

const DEFAULT_WINDOW_MS = 60_000;
const VELOCITY_WINDOW_MS = 5 * 60_000;
const VELOCITY_WARN_THRESHOLD = 35;
const VELOCITY_THROTTLE_THRESHOLD = 50;
const VELOCITY_REVOKE_THRESHOLD = 75;
const MAX_VELOCITY_ENTRIES = 5_000;
const DEFAULT_MAX_JSON_BODY_BYTES = 65_536;
const VELOCITY_REVOKED_BUCKET = "vel:revoked";
const VELOCITY_REVOKE_TTL_MS = 15 * 60_000;
const PRIVATE_NO_STORE = "private, no-store";
const NO_STORE = "no-store";
const MUTATION_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);
const SAFE_ID_RE = /^[A-Za-z0-9._:+-]+$/;
const DEFAULT_MAX_LIST_LIMIT = 40;

const velocityStore = new Map<string, VelocityWindowEntry>();

function isQueryableDb(candidate: unknown): candidate is Db {
  return Boolean(
    candidate &&
      typeof candidate === "object" &&
      "insert" in candidate &&
      typeof (candidate as { insert?: unknown }).insert === "function" &&
      "select" in candidate &&
      typeof (candidate as { select?: unknown }).select === "function" &&
      "execute" in candidate &&
      typeof (candidate as { execute?: unknown }).execute === "function",
  );
}

function extractExecuteRows(result: unknown): readonly Record<string, unknown>[] {
  if (Array.isArray(result)) {
    return result.filter(
      (item): item is Record<string, unknown> => Boolean(item && typeof item === "object"),
    );
  }
  if (
    result &&
    typeof result === "object" &&
    "rows" in result &&
    Array.isArray((result as { rows?: unknown }).rows)
  ) {
    return (result as { rows: unknown[] }).rows.filter(
      (item): item is Record<string, unknown> => Boolean(item && typeof item === "object"),
    );
  }
  return [];
}

function resolveVelocityDb(user: AuthenticatedMember | null): Db | null {
  if (user) {
    return isQueryableDb(user.db) ? user.db : null;
  }
  const db = serverDb("");
  return isQueryableDb(db) ? db : null;
}

function revokedSessionResponse(isBetaSubject: boolean): NextResponse {
  const res = NextResponse.json(
    { ok: false, error: "sesion_revocada" },
    {
      status: 403,
      headers: {
        "Cache-Control": PRIVATE_NO_STORE,
        "X-Content-Type-Options": "nosniff",
      },
    },
  );
  if (isBetaSubject) {
    res.cookies.set({
      name: getBetaCookieName(),
      value: "",
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: 0,
    });
  }
  return res;
}

export async function readBoundedJson(
  request: Request,
  maxBytes = DEFAULT_MAX_JSON_BODY_BYTES,
  options: { allowEmpty?: boolean } = {},
): Promise<unknown> {
  const limit = Number.isFinite(maxBytes) && maxBytes > 0 ? Math.trunc(maxBytes) : DEFAULT_MAX_JSON_BODY_BYTES;
  const contentLengthRaw = request.headers.get("content-length")?.trim();
  if (contentLengthRaw && /^\d+$/.test(contentLengthRaw)) {
    const declaredLength = parseStrictFiniteNumber(contentLengthRaw);
    if (declaredLength !== null && declaredLength > limit) {
      throw new ApiGuardHttpError(
        413,
        "cuerpo_demasiado_grande",
        "El cuerpo de la solicitud excede el tamaño máximo permitido.",
      );
    }
  }

  let bytes: Uint8Array;
  if (request.body) {
    const reader = request.body.getReader();
    const chunks: Uint8Array[] = [];
    let total = 0;
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (!value || value.byteLength === 0) continue;
        total += value.byteLength;
        if (total > limit) {
          await reader.cancel().catch(() => {});
          throw new ApiGuardHttpError(
            413,
            "cuerpo_demasiado_grande",
            "El cuerpo de la solicitud excede el tamaño máximo permitido.",
          );
        }
        chunks.push(value);
      }
    } catch (err) {
      await reader.cancel().catch(() => {});
      throw err;
    }
    bytes = new Uint8Array(total);
    let offset = 0;
    for (const chunk of chunks) {
      bytes.set(chunk, offset);
      offset += chunk.byteLength;
    }
  } else {
    const buffer = await request.arrayBuffer();
    if (buffer.byteLength > limit) {
      throw new ApiGuardHttpError(
        413,
        "cuerpo_demasiado_grande",
        "El cuerpo de la solicitud excede el tamaño máximo permitido.",
      );
    }
    bytes = new Uint8Array(buffer);
  }

  const text = new TextDecoder().decode(bytes).trim();
  if (!text) {
    if (options.allowEmpty) return undefined;
    throw new SyntaxError("EMPTY_JSON_BODY");
  }
  return JSON.parse(text) as unknown;
}

export async function readJsonBody(
  request: Request,
  maxBytes = DEFAULT_MAX_JSON_BODY_BYTES,
): Promise<unknown> {
  try {
    return await readBoundedJson(request, maxBytes);
  } catch (err) {
    if (err instanceof ApiGuardHttpError) throw err;
    return null;
  }
}

export function invalidInputResponse(
  code: string,
  message: string,
  status = 400,
): NextResponse {
  const payload = createSanitizedErrorPayload(code, message);
  return NextResponse.json(
    { ok: false, error: payload.message, code: payload.code, message: payload.message },
    { status },
  );
}

export interface ParseBoundedLimitOptions {
  readonly requireInteger?: boolean;
  readonly rounding?: "trunc" | "round";
  readonly paramName?: string;
}

export function parseBoundedLimit(
  source: Request | string | null | undefined,
  defaultLimit: number,
  maxLimit = DEFAULT_MAX_LIST_LIMIT,
  options: ParseBoundedLimitOptions = {},
): number {
  const raw =
    source instanceof Request
      ? new URL(source.url).searchParams.get(options.paramName ?? "limit")
      : (source ?? null);
  if (raw === null || raw.trim() === "") return defaultLimit;
  const parsed = parseStrictFiniteNumber(raw);
  if (parsed === null) return defaultLimit;
  if (options.requireInteger && !Number.isInteger(parsed)) return defaultLimit;
  const normalized = options.rounding === "round" ? Math.round(parsed) : Math.trunc(parsed);
  return Math.max(1, Math.min(maxLimit, normalized));
}

export function validateSafeId(
  raw: string | null | undefined,
  maxLen: number,
): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (
    trimmed.length === 0 ||
    trimmed.length > maxLen ||
    trimmed.includes("..") ||
    !SAFE_ID_RE.test(trimmed)
  ) {
    return null;
  }
  return trimmed;
}

export function resetScrapingVelocityForTests(): void {
  velocityStore.clear();
}

function pruneVelocityStore(nowMs: number): void {
  if (velocityStore.size < MAX_VELOCITY_ENTRIES) return;
  for (const [key, entry] of velocityStore) {
    if (entry.resetAt <= nowMs) {
      velocityStore.delete(key);
    }
    if (velocityStore.size < MAX_VELOCITY_ENTRIES * 0.8) return;
  }
  while (velocityStore.size >= MAX_VELOCITY_ENTRIES) {
    const oldest = velocityStore.keys().next().value;
    if (oldest === undefined) break;
    velocityStore.delete(oldest);
  }
}

function normalizeRequest(request?: Request): Request {
  return request ?? new Request("http://127.0.0.1/");
}

function routePathForAudit(request: Request, fallbackBucket: string): string {
  try {
    const pathname = new URL(request.url).pathname;
    return pathname || `/${fallbackBucket}`;
  } catch (err) {
    void err;
    return `/${fallbackBucket}`;
  }
}

async function resolveParams<TParams extends RouteParams>(
  ctx?: NextRouteContext<TParams>,
): Promise<TParams> {
  if (!ctx?.params) {
    return {} as TParams;
  }
  return await ctx.params;
}

function applyGuardHeaders(
  response: Response,
  headersToSet: Record<string, string>,
  preserveCacheControl = false,
): Response {
  const effectiveEntries = Object.entries(headersToSet).filter(([key]) => {
    if (preserveCacheControl && key.toLowerCase() === "cache-control") {
      return !response.headers.has("cache-control");
    }
    return true;
  });

  try {
    for (const [key, value] of effectiveEntries) {
      response.headers.set(key, value);
    }
    return response;
  } catch (err) {
    void err;
    const clonedHeaders = new Headers(response.headers);
    for (const [key, value] of effectiveEntries) {
      clonedHeaders.set(key, value);
    }
    return new Response(response.body, {
      status: response.status,
      statusText: response.statusText,
      headers: clonedHeaders,
    });
  }
}

async function safeRecordAbuse(
  db: Db | null,
  params: {
    userId?: string | null;
    ipHash: string;
    route: string;
    kind: AbuseKind;
    severity: AbuseSeverity;
    details?: Record<string, unknown>;
  },
): Promise<void> {
  const targetDb = db ?? serverDb("");
  if (!targetDb) return;
  try {
    await recordSecurityAbuseEvent(targetDb, params);
  } catch (err) {
    logSecurityEvent("warn", "security_abuse_record_failed", {
      route: params.route,
      kind: params.kind,
      error: err,
    });
  }
}

export async function recordIdorAttempt(params: {
  db?: Db | null;
  userId?: string | null;
  ipHash: string;
  route: string;
  details?: Record<string, unknown>;
}): Promise<void> {
  logSecurityEvent("warn", "idor_attempt", {
    userId: params.userId ?? null,
    ipHash: params.ipHash,
    route: params.route,
    details: params.details,
  });
  await safeRecordAbuse(params.db ?? null, {
    userId: params.userId ?? null,
    ipHash: params.ipHash,
    route: params.route,
    kind: "idor_attempt",
    severity: "high",
    details: params.details,
  });
}

function isValidationLikeError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  if (error instanceof Error && error.name === "ZodError") return true;
  if ("issues" in error && Array.isArray((error as { issues?: unknown }).issues)) return true;
  return false;
}

function sanitizeErrorResponse(
  error: unknown,
  route: string,
  ipHash: string,
  userId: string | null,
  cacheControl: string,
): NextResponse {
  if (error instanceof ApiGuardHttpError) {
    const body: Record<string, unknown> = { ok: false, error: error.code };
    if (error.publicMessage) {
      body.message = error.publicMessage;
    }
    return NextResponse.json(body, {
      status: error.status,
      headers: {
        "Cache-Control": cacheControl,
        "X-Content-Type-Options": "nosniff",
      },
    });
  }

  if (isValidationLikeError(error)) {
    logSecurityEvent("warn", "api_validation_rejected", { route, ipHash, userId });
    return NextResponse.json(
      { ok: false, error: "datos_invalidos" },
      {
        status: 400,
        headers: {
          "Cache-Control": cacheControl,
          "X-Content-Type-Options": "nosniff",
        },
      },
    );
  }

  if (error instanceof SyntaxError) {
    return NextResponse.json(
      { ok: false, error: "cuerpo_json_invalido" },
      {
        status: 400,
        headers: {
          "Cache-Control": cacheControl,
          "X-Content-Type-Options": "nosniff",
        },
      },
    );
  }

  logSecurityEvent("error", "api_unhandled_error", {
    route,
    ipHash,
    userId,
    error,
  });

  return NextResponse.json(
    { ok: false, error: "error_interno" },
    {
      status: 500,
      headers: {
        "Cache-Control": cacheControl,
        "X-Content-Type-Options": "nosniff",
      },
    },
  );
}

async function safeGetViewerAccess(): Promise<ViewerAccess | null> {
  try {
    return await getViewerAccess();
  } catch (err) {
    void err;
    return null;
  }
}

function readCookieFromRequest(request: Request, cookieName: string): string | null {
  const cookieHeader = request.headers.get("cookie");
  if (!cookieHeader) return null;
  for (const part of cookieHeader.split(";")) {
    const trimmed = part.trim();
    const eqIndex = trimmed.indexOf("=");
    if (eqIndex <= 0) continue;
    const name = trimmed.slice(0, eqIndex).trim();
    if (name === cookieName) {
      return trimmed.slice(eqIndex + 1).trim();
    }
  }
  return null;
}

async function synthesizeAccessFromBetaRequestHeader(
  request: Request,
): Promise<ViewerAccess | null> {
  if (!isBetaPinEnabled()) return null;
  const rawToken = readCookieFromRequest(request, getBetaCookieName());
  if (!rawToken) return null;
  let token = rawToken;
  try {
    token = decodeURIComponent(rawToken);
  } catch (err) {
    void err;
  }
  const valid = await verifyBetaCookieToken(token);
  if (!valid) return null;
  return {
    via: "beta",
    signupComplete: true,
    fullAccess: true,
    isAdmin: false,
    isTipster: false,
    profile: null,
  };
}

async function synthesizeAccessFromMember(
  member: AuthenticatedMember,
  knownSignupComplete?: boolean,
  knownFullAccess?: boolean,
): Promise<ViewerAccess> {
  const verifiedAdmin = Boolean(member.emailVerified) && isAdminEmail(member.email);
  let complete = knownSignupComplete ?? false;
  if (knownSignupComplete === undefined) {
    try {
      complete = await signupCompleted(member.db, member.userId);
    } catch (err) {
      void err;
      complete = false;
    }
  }
  let hasPass = knownFullAccess ?? verifiedAdmin;
  if (knownFullAccess === undefined && !verifiedAdmin) {
    try {
      hasPass = await hasActivePaseTotal(member.db, member.userId, new Date());
    } catch (err) {
      void err;
      hasPass = false;
    }
  }
  return {
    via: "account",
    signupComplete: complete,
    fullAccess: complete && (hasPass || verifiedAdmin),
    isAdmin: complete && verifiedAdmin,
    isTipster: false,
    profile: null,
  };
}

async function isSubjectRevokedInPg(
  db: Db,
  subjectKey: string,
  nowMs: number,
): Promise<boolean> {
  const rows = await db
    .select({ expiresAt: securityRateBuckets.expiresAt })
    .from(securityRateBuckets)
    .where(
      and(
        eq(securityRateBuckets.bucket, VELOCITY_REVOKED_BUCKET),
        eq(securityRateBuckets.subjectKey, subjectKey),
        sql`${securityRateBuckets.expiresAt} > ${new Date(nowMs)}`,
      ),
    )
    .limit(1);
  return rows.length > 0;
}

function hasInMemoryRevokedBeta(subjectKey: string, nowMs: number): boolean {
  const prefix = `${subjectKey}:`;
  for (const [key, entry] of velocityStore) {
    if (key.startsWith(prefix) && entry.revoked && entry.resetAt > nowMs) {
      return true;
    }
  }
  return false;
}

async function isBetaSessionRevoked(subjectKey: string, nowMs: number): Promise<boolean> {
  if (hasInMemoryRevokedBeta(subjectKey, nowMs)) return true;
  const pgDb = resolveVelocityDb(null);
  if (!pgDb) return false;
  try {
    return await isSubjectRevokedInPg(pgDb, subjectKey, nowMs);
  } catch (err) {
    logSecurityEvent("warn", "beta_revocation_check_failed", { error: err });
    return false;
  }
}

function initialsFromDisplayName(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  const first = parts[0]?.[0] ?? "";
  const last = parts.length > 1 ? (parts[parts.length - 1]?.[0] ?? "") : (parts[0]?.[1] ?? "");
  return (first + last).toUpperCase() || "PL";
}

function buildViewerAccessFromSnapshot(
  member: AuthenticatedMember,
  snap: ViewerAccessSnapshot,
): ViewerAccess {
  const verifiedAdmin = Boolean(member.emailVerified) && isAdminEmail(member.email);
  const displayName =
    snap.profile.displayName?.trim() || member.email.split("@")[0] || "Socio";
  return {
    via: "account",
    signupComplete: snap.signupComplete,
    fullAccess: snap.signupComplete && (snap.hasActivePass || verifiedAdmin),
    isAdmin: snap.signupComplete && verifiedAdmin,
    isTipster: snap.signupComplete && snap.isTipster,
    profile: {
      handle: snap.profile.handle ?? null,
      displayName,
      initials: initialsFromDisplayName(displayName),
      avatarUrl: snap.profile.avatarUrl ?? null,
      referralCode: snap.profile.referralCode ?? null,
      suggestedHandle: null,
    },
  };
}

async function resolveAccessForMember(
  member: AuthenticatedMember,
  knownSignupComplete?: boolean,
  knownFullAccess?: boolean,
): Promise<ViewerAccess> {
  if (member.viewerSnapshot) {
    return buildViewerAccessFromSnapshot(member, member.viewerSnapshot);
  }
  const viewer = await safeGetViewerAccess();
  if (viewer && viewer.via === "account") {
    return viewer;
  }
  return synthesizeAccessFromMember(member, knownSignupComplete, knownFullAccess);
}

async function resolveSessionOrBetaAuth(
  req: Request,
  options: {
    readonly requireSocialHandle: boolean;
    readonly allowBeta: boolean;
    readonly allowStep1: boolean;
    readonly allowBetaHeaderFallback: boolean;
    readonly includeOkFalseOn401: boolean;
  },
): Promise<{ user: AuthenticatedMember | null; access: ViewerAccess } | { error: Response }> {
  const privateHeaders = {
    "Cache-Control": PRIVATE_NO_STORE,
    "X-Content-Type-Options": "nosniff",
  };

  if (options.requireSocialHandle) {
    const socialMemberRes = await requireSocialMember(req);
    if ("error" in socialMemberRes) {
      return { error: applyGuardHeaders(socialMemberRes.error, privateHeaders) };
    }
    const access = await resolveAccessForMember(socialMemberRes, true, true);
    return { user: socialMemberRes, access };
  }

  if (!options.allowBeta) {
    const memberRes = options.allowStep1
      ? await requireStep1Member(req)
      : await requireMember(req);
    if ("error" in memberRes) {
      return { error: applyGuardHeaders(memberRes.error, privateHeaders) };
    }
    const access = await resolveAccessForMember(memberRes, options.allowStep1 ? undefined : true);
    return { user: memberRes, access };
  }

  let user: AuthenticatedMember | null = null;
  let step1ErrorResponse: NextResponse | null = null;
  if (hasBetterAuthSessionHint(req.headers)) {
    try {
      if (getAuth()) {
        const memberRes = options.allowStep1
          ? await requireStep1Member(req)
          : await requireMember(req);
        if ("error" in memberRes) {
          if (memberRes.error.status === 403) {
            step1ErrorResponse = memberRes.error;
          }
        } else {
          user = memberRes;
        }
      }
    } catch (err) {
      void err;
    }
  }

  if (user) {
    const access = await resolveAccessForMember(user, options.allowStep1 ? undefined : true);
    return { user, access };
  }

  const viewer = await safeGetViewerAccess();
  if (step1ErrorResponse) {
    return { error: applyGuardHeaders(step1ErrorResponse, privateHeaders) };
  }
  if (viewer && viewer.via !== "none") {
    return { user: null, access: viewer };
  }
  if (options.allowBetaHeaderFallback) {
    const betaAccess = await synthesizeAccessFromBetaRequestHeader(req);
    if (betaAccess) {
      return { user: null, access: betaAccess };
    }
  }
  return {
    error: NextResponse.json(
      options.includeOkFalseOn401 ? { ok: false, error: "unauthorized" } : { error: "unauthorized" },
      { status: 401, headers: privateHeaders },
    ),
  };
}

async function evaluateScrapingVelocityInPg(params: {
  db: Db;
  subjectKey: string;
  bucket: string;
  resource: string;
  route: string;
  ipHash: string;
  user: AuthenticatedMember | null;
  nowMs: number;
}): Promise<Response | null> {
  const { db, nowMs } = params;
  const windowStart = Math.floor(nowMs / VELOCITY_WINDOW_MS) * VELOCITY_WINDOW_MS;
  const resetAtMs = windowStart + VELOCITY_WINDOW_MS;
  const expiresAt = new Date(resetAtMs);
  const nowIso = new Date(nowMs).toISOString();
  const expiresIso = expiresAt.toISOString();
  const resHash = createHash("sha256")
    .update(params.resource.slice(0, 160))
    .digest("hex")
    .slice(0, 24);
  const resBucket = `vel:res:${params.bucket}`;
  const resSubject = `${params.subjectKey}|${resHash}`;
  const prefixStart = `${params.subjectKey}|`;
  const prefixEnd = `${params.subjectKey}}`;

  const cteResult = await db.execute(sql`
    WITH rev AS (
      SELECT 1
      FROM ${securityRateBuckets}
      WHERE ${securityRateBuckets.bucket} = ${VELOCITY_REVOKED_BUCKET}
        AND ${securityRateBuckets.subjectKey} = ${params.subjectKey}
        AND ${securityRateBuckets.expiresAt} > ${nowIso}::timestamptz
      LIMIT 1
    ),
    ins AS (
      INSERT INTO ${securityRateBuckets} (bucket, subject_key, window_start, hits, expires_at)
      SELECT ${resBucket}::text, ${resSubject}::text, ${windowStart}::bigint, 1, ${expiresIso}::timestamptz
      WHERE NOT EXISTS (SELECT 1 FROM rev)
      ON CONFLICT (bucket, subject_key, window_start) DO NOTHING
      RETURNING 1
    )
    SELECT
      EXISTS (SELECT 1 FROM rev) AS revoked,
      CASE
        WHEN EXISTS (SELECT 1 FROM rev) THEN 0
        ELSE (
          SELECT count(*)::int
          FROM ${securityRateBuckets}
          WHERE ${securityRateBuckets.bucket} = ${resBucket}
            AND ${securityRateBuckets.windowStart} = ${windowStart}
            AND ${securityRateBuckets.subjectKey} COLLATE "C" >= ${prefixStart}::text COLLATE "C"
            AND ${securityRateBuckets.subjectKey} COLLATE "C" < ${prefixEnd}::text COLLATE "C"
            AND ${securityRateBuckets.expiresAt} > ${nowIso}::timestamptz
        ) + (SELECT count(*)::int FROM ins)
      END AS cnt
  `);
  const row = extractExecuteRows(cteResult)[0];
  if (row?.revoked === true || row?.revoked === "t") {
    return revokedSessionResponse(!params.user);
  }
  const distinctCount = parseStrictFiniteNumber(row?.cnt) ?? 1;

  if (distinctCount >= VELOCITY_REVOKE_THRESHOLD) {
    const existingRevoked = await db
      .select({ expiresAt: securityRateBuckets.expiresAt })
      .from(securityRateBuckets)
      .where(
        and(
          eq(securityRateBuckets.bucket, VELOCITY_REVOKED_BUCKET),
          eq(securityRateBuckets.subjectKey, params.subjectKey),
          eq(securityRateBuckets.windowStart, 0),
        ),
      )
      .limit(1);
    const alreadyRevoked = Boolean(
      existingRevoked[0] && existingRevoked[0].expiresAt.getTime() > nowMs,
    );
    const revokeExpiresAt = new Date(nowMs + VELOCITY_REVOKE_TTL_MS);

    await db
      .insert(securityRateBuckets)
      .values({
        bucket: VELOCITY_REVOKED_BUCKET,
        subjectKey: params.subjectKey,
        windowStart: 0,
        hits: distinctCount,
        expiresAt: revokeExpiresAt,
      })
      .onConflictDoUpdate({
        target: [
          securityRateBuckets.bucket,
          securityRateBuckets.subjectKey,
          securityRateBuckets.windowStart,
        ],
        set: {
          hits: distinctCount,
          expiresAt: revokeExpiresAt,
        },
      });

    logSecurityEvent("error", "session_revoked", {
      bucket: params.bucket,
      route: params.route,
      userId: params.user?.userId ?? null,
      ipHash: params.ipHash,
      distinctResources: distinctCount,
    });

    if (!alreadyRevoked) {
      if (params.user) {
        try {
          await revokeUserActiveSessions(params.user.db, params.user.userId);
        } catch (err) {
          logSecurityEvent("error", "session_revoke_failed", {
            route: params.route,
            userId: params.user.userId,
            error: err,
          });
        }
      }
      await safeRecordAbuse(db, {
        userId: params.user?.userId ?? null,
        ipHash: params.ipHash,
        route: params.route,
        kind: "session_revoked",
        severity: "critical",
        details: {
          bucket: params.bucket,
          distinctResources: distinctCount,
          windowMs: VELOCITY_WINDOW_MS,
          subjectKind: params.user ? "account" : "beta",
        },
      });
    }
    return revokedSessionResponse(!params.user);
  }

  if (distinctCount >= VELOCITY_THROTTLE_THRESHOLD) {
    const retryAfterSeconds = Math.max(1, Math.ceil((resetAtMs - nowMs) / 1000));
    const inserted = await db
      .insert(securityRateBuckets)
      .values({
        bucket: `vel:throttle:${params.bucket}`,
        subjectKey: params.subjectKey,
        windowStart,
        hits: distinctCount,
        expiresAt,
      })
      .onConflictDoNothing()
      .returning({ bucket: securityRateBuckets.bucket });
    if (inserted.length > 0) {
      logSecurityEvent("warn", "scraping_velocity", {
        bucket: params.bucket,
        route: params.route,
        userId: params.user?.userId ?? null,
        ipHash: params.ipHash,
        distinctResources: distinctCount,
        severity: "high",
      });
      await safeRecordAbuse(db, {
        userId: params.user?.userId ?? null,
        ipHash: params.ipHash,
        route: params.route,
        kind: "scraping_velocity",
        severity: "high",
        details: {
          bucket: params.bucket,
          distinctResources: distinctCount,
          windowMs: VELOCITY_WINDOW_MS,
        },
      });
    }
    return rateLimitResponse(
      retryAfterSeconds,
      "Actividad automatizada detectada. Intenta de nuevo más tarde.",
    );
  }

  if (distinctCount >= VELOCITY_WARN_THRESHOLD) {
    const inserted = await db
      .insert(securityRateBuckets)
      .values({
        bucket: `vel:warn:${params.bucket}`,
        subjectKey: params.subjectKey,
        windowStart,
        hits: distinctCount,
        expiresAt,
      })
      .onConflictDoNothing()
      .returning({ bucket: securityRateBuckets.bucket });
    if (inserted.length > 0) {
      logSecurityEvent("warn", "scraping_velocity", {
        bucket: params.bucket,
        route: params.route,
        userId: params.user?.userId ?? null,
        ipHash: params.ipHash,
        distinctResources: distinctCount,
        severity: "medium",
      });
      await safeRecordAbuse(db, {
        userId: params.user?.userId ?? null,
        ipHash: params.ipHash,
        route: params.route,
        kind: "scraping_velocity",
        severity: "medium",
        details: {
          bucket: params.bucket,
          distinctResources: distinctCount,
          windowMs: VELOCITY_WINDOW_MS,
        },
      });
    }
  }

  return null;
}

async function evaluateScrapingVelocity(params: {
  subjectKey: string;
  bucket: string;
  resource: string;
  route: string;
  ipHash: string;
  user: AuthenticatedMember | null;
}): Promise<Response | null> {
  const nowMs = Date.now();
  const pgDb = resolveVelocityDb(params.user);
  if (pgDb) {
    try {
      return await evaluateScrapingVelocityInPg({
        db: pgDb,
        subjectKey: params.subjectKey,
        bucket: params.bucket,
        resource: params.resource,
        route: params.route,
        ipHash: params.ipHash,
        user: params.user,
        nowMs,
      });
    } catch (err) {
      logSecurityEvent("warn", "scraping_velocity_pg_fallback", {
        route: params.route,
        bucket: params.bucket,
        error: err,
      });
    }
  }

  const mapKey = `${params.subjectKey}:${params.bucket}`;
  let entry = velocityStore.get(mapKey);
  if (!entry || entry.resetAt <= nowMs) {
    pruneVelocityStore(nowMs);
    entry = {
      resetAt: nowMs + VELOCITY_WINDOW_MS,
      resources: new Set<string>(),
      warned: false,
      throttledLogged: false,
      revoked: false,
    };
    velocityStore.set(mapKey, entry);
  }

  entry.resources.add(params.resource.slice(0, 160));
  const distinctCount = entry.resources.size;

  if (distinctCount >= VELOCITY_REVOKE_THRESHOLD) {
    const alreadyRevoked = entry.revoked;
    entry.revoked = true;
    logSecurityEvent("error", "session_revoked", {
      bucket: params.bucket,
      route: params.route,
      userId: params.user?.userId ?? null,
      ipHash: params.ipHash,
      distinctResources: distinctCount,
    });
    if (!alreadyRevoked) {
      if (params.user) {
        try {
          await revokeUserActiveSessions(params.user.db, params.user.userId);
        } catch (err) {
          logSecurityEvent("error", "session_revoke_failed", {
            route: params.route,
            userId: params.user.userId,
            error: err,
          });
        }
      }
      await safeRecordAbuse(params.user?.db ?? null, {
        userId: params.user?.userId ?? null,
        ipHash: params.ipHash,
        route: params.route,
        kind: "session_revoked",
        severity: "critical",
        details: {
          bucket: params.bucket,
          distinctResources: distinctCount,
          windowMs: VELOCITY_WINDOW_MS,
        },
      });
    }
    return revokedSessionResponse(!params.user);
  }

  if (distinctCount >= VELOCITY_THROTTLE_THRESHOLD) {
    const retryAfterSeconds = Math.max(1, Math.ceil((entry.resetAt - nowMs) / 1000));
    if (!entry.throttledLogged) {
      entry.throttledLogged = true;
      logSecurityEvent("warn", "scraping_velocity", {
        bucket: params.bucket,
        route: params.route,
        userId: params.user?.userId ?? null,
        ipHash: params.ipHash,
        distinctResources: distinctCount,
        severity: "high",
      });
      await safeRecordAbuse(params.user?.db ?? null, {
        userId: params.user?.userId ?? null,
        ipHash: params.ipHash,
        route: params.route,
        kind: "scraping_velocity",
        severity: "high",
        details: {
          bucket: params.bucket,
          distinctResources: distinctCount,
          windowMs: VELOCITY_WINDOW_MS,
        },
      });
    }
    return rateLimitResponse(
      retryAfterSeconds,
      "Actividad automatizada detectada. Intenta de nuevo más tarde.",
    );
  }

  if (distinctCount >= VELOCITY_WARN_THRESHOLD && !entry.warned) {
    entry.warned = true;
    logSecurityEvent("warn", "scraping_velocity", {
      bucket: params.bucket,
      route: params.route,
      userId: params.user?.userId ?? null,
      ipHash: params.ipHash,
      distinctResources: distinctCount,
      severity: "medium",
    });
    await safeRecordAbuse(params.user?.db ?? null, {
      userId: params.user?.userId ?? null,
      ipHash: params.ipHash,
      route: params.route,
      kind: "scraping_velocity",
      severity: "medium",
      details: {
        bucket: params.bucket,
        distinctResources: distinctCount,
        windowMs: VELOCITY_WINDOW_MS,
      },
    });
  }

  return null;
}

export function withPublicRead<TParams extends RouteParams = Record<string, never>>(
  config: PublicReadConfig,
  handler: (ctx: PublicReadContext<TParams>) => Promise<Response> | Response,
): GuardedRouteHandler<TParams> {
  const limit = config.limit ?? 60;
  const windowMs = config.windowMs ?? DEFAULT_WINDOW_MS;
  const failClosed = config.failClosed ?? false;
  const skipRateLimit = config.skipRateLimit === true;
  const verifySameOrigin = config.verifySameOrigin === true;
  const requireJson = config.requireJson === true;

  return async (request?: Request, ctx?: NextRouteContext<TParams>): Promise<Response> => {
    const req = normalizeRequest(request);
    const ip = trustedClientIp(req.headers) || "127.0.0.1";
    const ipHash = hashIpForAudit(ip);
    const route = routePathForAudit(req, config.bucket);

    if (verifySameOrigin && MUTATION_METHODS.has(req.method.toUpperCase())) {
      const csrfError = verifySameOriginMutation(req, { requireJson });
      if (csrfError) {
        logSecurityEvent("warn", "csrf_rejected", {
          bucket: config.bucket,
          route,
          ipHash,
          status: csrfError.status,
        });
        await safeRecordAbuse(null, {
          userId: null,
          ipHash,
          route,
          kind: "csrf_rejected",
          severity: "medium",
          details: { bucket: config.bucket, status: csrfError.status },
        });
        return applyGuardHeaders(csrfError, {
          "Cache-Control": NO_STORE,
          "X-Content-Type-Options": "nosniff",
        });
      }
    }

    if (!skipRateLimit) {
      const rl = await checkEndpointRateLimit({
        bucket: config.bucket,
        key: ip,
        limit,
        windowMs,
        failClosed,
      });
      if (rl.storeUnavailable) {
        return serviceUnavailableRateLimitResponse(rl.retryAfterSeconds);
      }
      if (!rl.allowed) {
        logSecurityEvent("warn", "rate_limit_exceeded", {
          bucket: config.bucket,
          route,
          ipHash,
        });
        await safeRecordAbuse(null, {
          userId: null,
          ipHash,
          route,
          kind: "rate_limit",
          severity: "low",
          details: { bucket: config.bucket },
        });
        return rateLimitResponse(rl.retryAfterSeconds);
      }
    }

    try {
      const params = await resolveParams(ctx);
      const response = await handler({
        request: req,
        params,
        ip,
        ipHash,
        user: null,
        access: null,
      });
      const headersToSet: Record<string, string> = {
        "X-Content-Type-Options": "nosniff",
      };
      if (config.cacheControl && !response.headers.has("cache-control")) {
        headersToSet["Cache-Control"] = config.cacheControl;
      }
      return applyGuardHeaders(response, headersToSet);
    } catch (err) {
      return sanitizeErrorResponse(err, route, ipHash, null, NO_STORE);
    }
  };
}

export function withSessionRead<TParams extends RouteParams = Record<string, never>>(
  config: SessionReadConfig<TParams> & { allowBeta: false },
  handler: (ctx: MemberSessionReadContext<TParams>) => Promise<Response> | Response,
): GuardedRouteHandler<TParams>;
export function withSessionRead<TParams extends RouteParams = Record<string, never>>(
  config: SessionReadConfig<TParams> & { allowBetaPin: false },
  handler: (ctx: MemberSessionReadContext<TParams>) => Promise<Response> | Response,
): GuardedRouteHandler<TParams>;
export function withSessionRead<TParams extends RouteParams = Record<string, never>>(
  config: SessionReadConfig<TParams> & { requireSocialHandle: true },
  handler: (ctx: MemberSessionReadContext<TParams>) => Promise<Response> | Response,
): GuardedRouteHandler<TParams>;
export function withSessionRead<TParams extends RouteParams = Record<string, never>>(
  config: SessionReadConfig<TParams> & { allowBeta?: true; allowBetaPin?: true },
  handler: (ctx: SessionReadContext<TParams>) => Promise<Response> | Response,
): GuardedRouteHandler<TParams>;
export function withSessionRead<TParams extends RouteParams = Record<string, never>>(
  config: SessionReadConfig<TParams>,
  handler: (ctx: SessionReadContext<TParams>) => Promise<Response> | Response,
): GuardedRouteHandler<TParams>;
export function withSessionRead<TParams extends RouteParams = Record<string, never>>(
  config: SessionReadConfig<TParams>,
  handler: (ctx: MemberSessionReadContext<TParams>) => Promise<Response> | Response,
): GuardedRouteHandler<TParams> {
  const limit = config.limit ?? 90;
  const ipLimit = config.ipLimit ?? Math.max(limit * 2, 120);
  const windowMs = config.windowMs ?? DEFAULT_WINDOW_MS;
  const failClosed = config.failClosed ?? true;
  const requireSocialHandle = config.requireSocialHandle === true;
  const allowBeta =
    !requireSocialHandle &&
    config.allowBeta !== false &&
    config.allowBetaPin !== false;
  const allowStep1 = config.allowStep1 === true || config.allowIncompleteSignup === true;
  const cacheControl = config.cacheControl ?? PRIVATE_NO_STORE;

  return async (request?: Request, ctx?: NextRouteContext<TParams>): Promise<Response> => {
    const req = normalizeRequest(request);
    const ip = trustedClientIp(req.headers) || "127.0.0.1";
    const ipHash = hashIpForAudit(ip);
    const route = routePathForAudit(req, config.bucket);

    const authResult = await resolveSessionOrBetaAuth(req, {
      requireSocialHandle,
      allowBeta,
      allowStep1,
      allowBetaHeaderFallback: true,
      includeOkFalseOn401: false,
    });
    if ("error" in authResult) {
      return authResult.error;
    }
    const { user, access } = authResult;

    if (config.requireFullAccess === true && !access.fullAccess) {
      return NextResponse.json(
        { ok: false, error: "pase_requerido" },
        {
          status: 403,
          headers: {
            "Cache-Control": PRIVATE_NO_STORE,
            "X-Content-Type-Options": "nosniff",
          },
        },
      );
    }

    const subjectKey = user ? `u:${user.userId}` : `b:${ipHash}`;
    const isBeta = !user && access.via === "beta";
    if (isBeta && hasInMemoryRevokedBeta(subjectKey, Date.now())) {
      return revokedSessionResponse(true);
    }

    try {
      const params = await resolveParams(ctx);
      const resource = config.resourceKey
        ? (config.resourceKey({ request: req, params })?.trim() || null)
        : null;
      const checkBetaRevokedSeparately =
        isBeta && !resource && resolveVelocityDb(null) !== null;

      const [subjectRl, ipRl, velocityBlocked, betaRevoked] = await Promise.all([
        checkEndpointRateLimit({
          bucket: config.bucket,
          key: subjectKey,
          limit,
          windowMs,
          failClosed,
          db: user?.db,
        }),
        checkEndpointRateLimit({
          bucket: `${config.bucket}:ip`,
          key: ip,
          limit: ipLimit,
          windowMs,
          failClosed,
          db: user?.db,
        }),
        resource
          ? evaluateScrapingVelocity({
              subjectKey,
              bucket: config.bucket,
              resource,
              route,
              ipHash,
              user,
            })
          : Promise.resolve(null),
        checkBetaRevokedSeparately
          ? isBetaSessionRevoked(subjectKey, Date.now())
          : Promise.resolve(false),
      ]);

      if (betaRevoked) {
        return revokedSessionResponse(true);
      }
      if (velocityBlocked && velocityBlocked.status === 403) {
        return velocityBlocked;
      }

      if (subjectRl.storeUnavailable || ipRl.storeUnavailable) {
        return serviceUnavailableRateLimitResponse(
          Math.max(subjectRl.retryAfterSeconds, ipRl.retryAfterSeconds),
        );
      }

      if (!subjectRl.allowed || !ipRl.allowed) {
        const retryAfterSeconds = Math.max(subjectRl.retryAfterSeconds, ipRl.retryAfterSeconds);
        logSecurityEvent("warn", "rate_limit_exceeded", {
          bucket: config.bucket,
          route,
          userId: user?.userId ?? null,
          ipHash,
        });
        await safeRecordAbuse(user?.db ?? null, {
          userId: user?.userId ?? null,
          ipHash,
          route,
          kind: "rate_limit",
          severity: "low",
          details: { bucket: config.bucket },
        });
        return rateLimitResponse(retryAfterSeconds);
      }

      if (velocityBlocked) {
        return velocityBlocked;
      }

      const rawResponse = await (
        handler as (ctx: SessionReadContext<TParams>) => Promise<Response> | Response
      )({
        request: req,
        params,
        ip,
        ipHash,
        user,
        access,
      });

      let response = applyGuardHeaders(
        rawResponse,
        {
          "Cache-Control": cacheControl,
          "X-Content-Type-Options": "nosniff",
        },
        config.preserveHandlerCacheControl === true,
      );

      if (config.watermark === true && user?.userId) {
        response = applyMemberWatermarkHeader(response, user.userId);
      }

      return response;
    } catch (err) {
      return sanitizeErrorResponse(err, route, ipHash, user?.userId ?? null, PRIVATE_NO_STORE);
    }
  };
}

export function withMemberMutation<TParams extends RouteParams = Record<string, never>>(
  config: MemberMutationConfig,
  handler: (ctx: MemberMutationContext<TParams>) => Promise<Response> | Response,
): GuardedRouteHandler<TParams> {
  const limit = config.limit ?? 30;
  const windowMs = config.windowMs ?? DEFAULT_WINDOW_MS;
  const failClosed = config.failClosed ?? true;
  const requireJson = config.requireJson ?? true;
  const allowStep1 = config.allowStep1 === true || config.allowIncompleteSignup === true;
  const requireSocialHandle = config.requireSocialHandle === true;

  return async (request?: Request, ctx?: NextRouteContext<TParams>): Promise<Response> => {
    const req = normalizeRequest(request);
    const ip = trustedClientIp(req.headers) || "127.0.0.1";
    const ipHash = hashIpForAudit(ip);
    const route = routePathForAudit(req, config.bucket);

    const csrfError = verifySameOriginMutation(req, { requireJson });
    if (csrfError) {
      logSecurityEvent("warn", "csrf_rejected", {
        bucket: config.bucket,
        route,
        ipHash,
        status: csrfError.status,
      });
      await safeRecordAbuse(null, {
        userId: null,
        ipHash,
        route,
        kind: "csrf_rejected",
        severity: "medium",
        details: { bucket: config.bucket, status: csrfError.status },
      });
      return applyGuardHeaders(csrfError, {
        "Cache-Control": PRIVATE_NO_STORE,
        "X-Content-Type-Options": "nosniff",
      });
    }

    const memberRes = requireSocialHandle
      ? await requireSocialMember(req)
      : allowStep1
        ? await requireStep1Member(req)
        : await requireMember(req);
    if ("error" in memberRes) {
      return applyGuardHeaders(memberRes.error, {
        "Cache-Control": PRIVATE_NO_STORE,
        "X-Content-Type-Options": "nosniff",
      });
    }

    const rl = await checkEndpointRateLimit({
      bucket: config.bucket,
      key: memberRes.userId,
      limit,
      windowMs,
      failClosed,
      db: memberRes.db,
    });
    if (rl.storeUnavailable) {
      return serviceUnavailableRateLimitResponse(rl.retryAfterSeconds);
    }
    if (!rl.allowed) {
      logSecurityEvent("warn", "rate_limit_exceeded", {
        bucket: config.bucket,
        route,
        userId: memberRes.userId,
        ipHash,
      });
      await safeRecordAbuse(memberRes.db, {
        userId: memberRes.userId,
        ipHash,
        route,
        kind: "rate_limit",
        severity: "low",
        details: { bucket: config.bucket },
      });
      return rateLimitResponse(rl.retryAfterSeconds);
    }

    try {
      const params = await resolveParams(ctx);
      const rawResponse = await handler({
        request: req,
        params,
        ip,
        ipHash,
        user: memberRes,
        access: null,
      });
      let response = applyGuardHeaders(rawResponse, {
        "Cache-Control": PRIVATE_NO_STORE,
        "X-Content-Type-Options": "nosniff",
      });
      if (config.watermark === true) {
        response = applyMemberWatermarkHeader(response, memberRes.userId);
      }
      return response;
    } catch (err) {
      return sanitizeErrorResponse(err, route, ipHash, memberRes.userId, PRIVATE_NO_STORE);
    }
  };
}

export function withActivePaseMutation<TParams extends RouteParams = Record<string, never>>(
  config: ActivePaseMutationConfig & { allowBeta: true },
  handler: (ctx: ActivePaseBetaMutationContext<TParams>) => Promise<Response> | Response,
): GuardedRouteHandler<TParams>;
export function withActivePaseMutation<TParams extends RouteParams = Record<string, never>>(
  config: ActivePaseMutationConfig & { allowBetaPin: true },
  handler: (ctx: ActivePaseBetaMutationContext<TParams>) => Promise<Response> | Response,
): GuardedRouteHandler<TParams>;
export function withActivePaseMutation<TParams extends RouteParams = Record<string, never>>(
  config: ActivePaseMutationConfig & { allowBeta?: false; allowBetaPin?: false },
  handler: (ctx: ActivePaseMutationContext<TParams>) => Promise<Response> | Response,
): GuardedRouteHandler<TParams>;
export function withActivePaseMutation<TParams extends RouteParams = Record<string, never>>(
  config: ActivePaseMutationConfig,
  handler: (ctx: ActivePaseBetaMutationContext<TParams>) => Promise<Response> | Response,
): GuardedRouteHandler<TParams>;
export function withActivePaseMutation<TParams extends RouteParams = Record<string, never>>(
  config: ActivePaseMutationConfig,
  handler: (ctx: ActivePaseMutationContext<TParams>) => Promise<Response> | Response,
): GuardedRouteHandler<TParams> {
  const limit = config.limit ?? 30;
  const windowMs = config.windowMs ?? DEFAULT_WINDOW_MS;
  const failClosed = config.failClosed ?? true;
  const requireJson = config.requireJson ?? true;
  const requireSocialHandle = config.requireSocialHandle === true;
  const allowBeta =
    !requireSocialHandle && (config.allowBeta === true || config.allowBetaPin === true);

  return async (request?: Request, ctx?: NextRouteContext<TParams>): Promise<Response> => {
    const req = normalizeRequest(request);
    const ip = trustedClientIp(req.headers) || "127.0.0.1";
    const ipHash = hashIpForAudit(ip);
    const route = routePathForAudit(req, config.bucket);

    const csrfError = verifySameOriginMutation(req, { requireJson });
    if (csrfError) {
      logSecurityEvent("warn", "csrf_rejected", {
        bucket: config.bucket,
        route,
        ipHash,
        status: csrfError.status,
      });
      await safeRecordAbuse(null, {
        userId: null,
        ipHash,
        route,
        kind: "csrf_rejected",
        severity: "medium",
        details: { bucket: config.bucket, status: csrfError.status },
      });
      return applyGuardHeaders(csrfError, {
        "Cache-Control": PRIVATE_NO_STORE,
        "X-Content-Type-Options": "nosniff",
      });
    }

    const authResult = await resolveSessionOrBetaAuth(req, {
      requireSocialHandle,
      allowBeta,
      allowStep1: false,
      allowBetaHeaderFallback: false,
      includeOkFalseOn401: true,
    });
    if ("error" in authResult) {
      return authResult.error;
    }
    const { user, access } = authResult;

    if (!access.fullAccess) {
      return NextResponse.json(
        { ok: false, error: "pase_requerido" },
        {
          status: 403,
          headers: {
            "Cache-Control": PRIVATE_NO_STORE,
            "X-Content-Type-Options": "nosniff",
          },
        },
      );
    }

    const rateSubject = user ? user.userId : `b:${ipHash}`;
    const isBeta = !user && access.via === "beta";
    if (isBeta && hasInMemoryRevokedBeta(rateSubject, Date.now())) {
      return revokedSessionResponse(true);
    }
    const [rl, betaRevoked] = await Promise.all([
      checkEndpointRateLimit({
        bucket: config.bucket,
        key: rateSubject,
        limit,
        windowMs,
        failClosed,
        db: user?.db,
      }),
      isBeta && resolveVelocityDb(null) !== null
        ? isBetaSessionRevoked(rateSubject, Date.now())
        : Promise.resolve(false),
    ]);
    if (betaRevoked) {
      return revokedSessionResponse(true);
    }
    if (rl.storeUnavailable) {
      return serviceUnavailableRateLimitResponse(rl.retryAfterSeconds);
    }
    if (!rl.allowed) {
      logSecurityEvent("warn", "rate_limit_exceeded", {
        bucket: config.bucket,
        route,
        userId: user?.userId ?? null,
        ipHash,
      });
      await safeRecordAbuse(user?.db ?? null, {
        userId: user?.userId ?? null,
        ipHash,
        route,
        kind: "rate_limit",
        severity: "low",
        details: { bucket: config.bucket },
      });
      return rateLimitResponse(rl.retryAfterSeconds);
    }

    try {
      const params = await resolveParams(ctx);
      const rawResponse = await (
        handler as (ctx: ActivePaseBetaMutationContext<TParams>) => Promise<Response> | Response
      )({
        request: req,
        params,
        ip,
        ipHash,
        user,
        access,
      });
      let response = applyGuardHeaders(rawResponse, {
        "Cache-Control": PRIVATE_NO_STORE,
        "X-Content-Type-Options": "nosniff",
      });
      if (config.watermark === true && user?.userId) {
        response = applyMemberWatermarkHeader(response, user.userId);
      }
      return response;
    } catch (err) {
      return sanitizeErrorResponse(err, route, ipHash, user?.userId ?? null, PRIVATE_NO_STORE);
    }
  };
}

export function withAdminMutation<TParams extends RouteParams = Record<string, never>>(
  config: AdminMutationConfig,
  handler: (ctx: AdminMutationContext<TParams>) => Promise<Response> | Response,
): GuardedRouteHandler<TParams> {
  const limit = config.limit ?? 30;
  const windowMs = config.windowMs ?? DEFAULT_WINDOW_MS;
  const failClosed = config.failClosed ?? true;
  const allowGet = config.allowGet === true;
  const requireJson = config.requireJson ?? true;

  return async (request?: Request, ctx?: NextRouteContext<TParams>): Promise<Response> => {
    const req = normalizeRequest(request);
    const ip = trustedClientIp(req.headers) || "127.0.0.1";
    const ipHash = hashIpForAudit(ip);
    const route = routePathForAudit(req, config.bucket);
    const method = req.method.toUpperCase();
    const isReadMethod = method === "GET" || method === "HEAD";

    if (isReadMethod && !allowGet) {
      return NextResponse.json(
        { ok: false, error: "metodo_no_permitido" },
        {
          status: 405,
          headers: {
            "Cache-Control": PRIVATE_NO_STORE,
            "X-Content-Type-Options": "nosniff",
          },
        },
      );
    }

    if (!isReadMethod) {
      const csrfError = verifySameOriginMutation(req, { requireJson });
      if (csrfError) {
        logSecurityEvent("warn", "csrf_rejected", {
          bucket: config.bucket,
          route,
          ipHash,
          status: csrfError.status,
        });
        await safeRecordAbuse(null, {
          userId: null,
          ipHash,
          route,
          kind: "csrf_rejected",
          severity: "high",
          details: { bucket: config.bucket, status: csrfError.status },
        });
        return applyGuardHeaders(csrfError, {
          "Cache-Control": PRIVATE_NO_STORE,
          "X-Content-Type-Options": "nosniff",
        });
      }
    }

    const adminRes = await requireAdmin(req);
    if ("error" in adminRes) {
      if (adminRes.error.status === 403) {
        logSecurityEvent("warn", "admin_access_denied", {
          bucket: config.bucket,
          route,
          ipHash,
        });
      }
      return applyGuardHeaders(adminRes.error, {
        "Cache-Control": PRIVATE_NO_STORE,
        "X-Content-Type-Options": "nosniff",
      });
    }

    const rl = await checkEndpointRateLimit({
      bucket: config.bucket,
      key: `admin:${adminRes.userId}`,
      limit,
      windowMs,
      failClosed,
      db: adminRes.db,
    });
    if (rl.storeUnavailable) {
      return serviceUnavailableRateLimitResponse(rl.retryAfterSeconds);
    }
    if (!rl.allowed) {
      logSecurityEvent("warn", "rate_limit_exceeded", {
        bucket: config.bucket,
        route,
        userId: adminRes.userId,
        ipHash,
      });
      await safeRecordAbuse(adminRes.db, {
        userId: adminRes.userId,
        ipHash,
        route,
        kind: "rate_limit",
        severity: "medium",
        details: { bucket: config.bucket },
      });
      return rateLimitResponse(rl.retryAfterSeconds);
    }

    const adminUser: AdminMember = {
      db: adminRes.db,
      userId: adminRes.userId,
      email: adminRes.email,
      emailVerified: true,
    };

    const viewer = await safeGetViewerAccess();
    const access: ViewerAccess =
      viewer && viewer.via === "account" && viewer.isAdmin
        ? viewer
        : {
            via: "account",
            signupComplete: true,
            fullAccess: true,
            isAdmin: true,
            isTipster: false,
            profile: null,
          };

    try {
      const params = await resolveParams(ctx);
      const rawResponse = await handler({
        request: req,
        params,
        ip,
        ipHash,
        user: adminUser,
        access,
      });
      return applyGuardHeaders(rawResponse, {
        "Cache-Control": PRIVATE_NO_STORE,
        "X-Content-Type-Options": "nosniff",
      });
    } catch (err) {
      return sanitizeErrorResponse(err, route, ipHash, adminRes.userId, PRIVATE_NO_STORE);
    }
  };
}

export function withCronSecret<TParams extends RouteParams = Record<string, never>>(
  config: CronSecretConfig,
  handler: (ctx: CronSecretContext<TParams>) => Promise<Response> | Response,
): GuardedRouteHandler<TParams> {
  const limit = config.limit ?? 60;
  const windowMs = config.windowMs ?? DEFAULT_WINDOW_MS;

  return async (request?: Request, ctx?: NextRouteContext<TParams>): Promise<Response> => {
    const req = normalizeRequest(request);
    const ip = trustedClientIp(req.headers) || "127.0.0.1";
    const ipHash = hashIpForAudit(ip);
    const route = routePathForAudit(req, config.bucket);

    const authError = requireCronAuth(req);
    if (authError) {
      logSecurityEvent("warn", "cron_auth_rejected", {
        bucket: config.bucket,
        route,
        ipHash,
        status: authError.status,
      });
      return applyGuardHeaders(authError, {
        "Cache-Control": NO_STORE,
        "X-Content-Type-Options": "nosniff",
      });
    }

    const rl = await checkEndpointRateLimit({
      bucket: config.bucket,
      key: `cron:${ip}`,
      limit,
      windowMs,
      failClosed: false,
    });
    if (!rl.allowed) {
      logSecurityEvent("warn", "rate_limit_exceeded", {
        bucket: config.bucket,
        route,
        ipHash,
      });
      return rateLimitResponse(rl.retryAfterSeconds);
    }

    try {
      const params = await resolveParams(ctx);
      const rawResponse = await handler({
        request: req,
        params,
        ip,
        ipHash,
        user: null,
        access: null,
      });
      return applyGuardHeaders(rawResponse, {
        "Cache-Control": NO_STORE,
        "X-Content-Type-Options": "nosniff",
      });
    } catch (err) {
      return sanitizeErrorResponse(err, route, ipHash, null, NO_STORE);
    }
  };
}
