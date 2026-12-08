export interface BlockedSocialUserView {
  readonly userId: string;
  readonly handle: string;
  readonly displayName: string;
  readonly avatarUrl: string | null;
  readonly blockedAt: string;
}

export type SocialBlockRequestResult =
  | { readonly ok: true; readonly user: BlockedSocialUserView | null }
  | { readonly ok: false; readonly error: string };

const GENERIC_ERROR = "No pudimos completar el bloqueo. Inténtalo de nuevo.";
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function readBlockedUser(raw: unknown): BlockedSocialUserView | null {
  if (!raw || typeof raw !== "object") return null;
  const userId: unknown = Reflect.get(raw, "userId");
  const handle: unknown = Reflect.get(raw, "handle");
  const displayName: unknown = Reflect.get(raw, "displayName");
  const avatarUrl: unknown = Reflect.get(raw, "avatarUrl");
  const blockedAt: unknown = Reflect.get(raw, "blockedAt");
  if (typeof userId !== "string" || !UUID_RE.test(userId) || typeof handle !== "string") return null;
  return {
    userId,
    handle,
    displayName: typeof displayName === "string" && displayName.length > 0 ? displayName : handle,
    avatarUrl: typeof avatarUrl === "string" ? avatarUrl : null,
    blockedAt: typeof blockedAt === "string" ? blockedAt : "",
  };
}

async function readError(res: Response): Promise<string> {
  const data: unknown = await res.json().catch(() => null);
  const error: unknown = data && typeof data === "object" ? Reflect.get(data, "error") : null;
  return typeof error === "string" && error.length > 0 && error.length <= 160 ? error : GENERIC_ERROR;
}

export async function requestBlockSocialUser(
  handle: string,
  fetcher: typeof fetch = fetch,
): Promise<SocialBlockRequestResult> {
  try {
    const res = await fetcher("/api/social/blocks", {
      method: "POST",
      credentials: "same-origin",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ handle }),
    });
    if (!res.ok) return { ok: false, error: await readError(res) };
    const data: unknown = await res.json().catch(() => null);
    return { ok: true, user: data && typeof data === "object" ? readBlockedUser(Reflect.get(data, "blocked")) : null };
  } catch (err) {
    void err;
    return { ok: false, error: GENERIC_ERROR };
  }
}

export async function requestUnblockSocialUser(
  userId: string,
  fetcher: typeof fetch = fetch,
): Promise<SocialBlockRequestResult> {
  if (!UUID_RE.test(userId)) return { ok: false, error: GENERIC_ERROR };
  try {
    const res = await fetcher(`/api/social/blocks/${encodeURIComponent(userId)}`, {
      method: "DELETE",
      credentials: "same-origin",
    });
    if (!res.ok) return { ok: false, error: await readError(res) };
    return { ok: true, user: null };
  } catch (err) {
    void err;
    return { ok: false, error: GENERIC_ERROR };
  }
}

export async function requestBlockedSocialUsers(
  fetcher: typeof fetch = fetch,
): Promise<readonly BlockedSocialUserView[] | null> {
  try {
    const res = await fetcher("/api/social/blocks", { credentials: "same-origin" });
    if (!res.ok) return null;
    const data: unknown = await res.json().catch(() => null);
    const list: unknown = data && typeof data === "object" ? Reflect.get(data, "blocked") : null;
    if (!Array.isArray(list)) return null;
    return list.map(readBlockedUser).filter((u): u is BlockedSocialUserView => u !== null).slice(0, 40);
  } catch (err) {
    void err;
    return null;
  }
}
