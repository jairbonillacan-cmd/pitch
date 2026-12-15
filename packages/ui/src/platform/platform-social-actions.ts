"use client";

import type { Dispatch, MutableRefObject, SetStateAction } from "react";
import { reparentDeletedComment } from "./club/comment-tree";
import { normalizePickLabelWithUnit } from "./club/record/record-audit-helpers";
import { invalidateClientJsonCache } from "./hooks/useClientJsonCache";
import { triggerHaptic } from "./navigation-helpers";
import { refreshInboxServerRows } from "./notification-inbox-store";
import { notifyPlanUpdatedIfExpired } from "./platform-contexts";
import {
  socialScopeKey,
  type SocialFeedPageState,
  type SocialFeedScope,
  type ToastMessage,
  type ToastOptions,
} from "./platform-storage";
import {
  buildSocialFeedQueryParams,
  getJson,
  postJson,
  sealOnServer,
} from "./platform-sync-client";
import { requestBlockSocialUser } from "./social-blocks-client";
import {
  fromServerComment,
  fromServerPost,
  mergeSocialPosts,
  type ServerSocialComment,
  type ServerSocialPost,
} from "./social-sync";
import type {
  JournalEntry,
  MatchPick,
  PlatformGame,
  SocialPost,
  SocialReportReason,
} from "./types";

type PushToastFn = (text: string, tone?: ToastMessage["tone"], options?: ToastOptions) => void;

export { triggerHaptic };

export function normalizeSealedSocialJournalEntry(input: {
  readonly entry: JournalEntry;
  readonly matchPick: MatchPick;
  readonly games: readonly PlatformGame[];
  readonly setJournal: Dispatch<SetStateAction<JournalEntry[]>>;
}): JournalEntry {
  const { entry, matchPick, games, setJournal } = input;
  const linkedGame = games.find((g) => g.id === matchPick.gameId);
  const normalizedLabel = normalizePickLabelWithUnit({
    pickLabel: matchPick.label,
    market: matchPick.market,
    leagueLabel: matchPick.leagueLabel,
    sport: linkedGame?.sport ?? null,
  });
  if (normalizedLabel === entry.pickLabel) return entry;
  const updated: JournalEntry = { ...entry, pickLabel: normalizedLabel };
  setJournal((prev) => prev.map((j) => (j.id === entry.id ? { ...j, pickLabel: normalizedLabel } : j)));
  return updated;
}

export async function syncPublishedSocialPost(input: {
  readonly tempId: string;
  readonly trimmed: string;
  readonly leagueLabel: string;
  readonly resolvedGameId: string | undefined;
  readonly matchLabel: string;
  readonly pickBadge: string;
  readonly originType: "Spacetime Suite" | "Bitácora Propia";
  readonly newPost: SocialPost;
  readonly sealedEntryId: string | undefined;
  readonly existingUuid: string | undefined;
  readonly sealedEntryToSync: JournalEntry | null;
  readonly matchPick: MatchPick | undefined;
  readonly hasAccountSessionAuth: boolean;
  readonly games: readonly PlatformGame[];
  readonly setJournal: Dispatch<SetStateAction<JournalEntry[]>>;
  readonly setSocialPosts: Dispatch<SetStateAction<SocialPost[]>>;
  readonly pushToast: PushToastFn;
}): Promise<void> {
  const {
    tempId,
    trimmed,
    leagueLabel,
    resolvedGameId,
    matchLabel,
    pickBadge,
    originType,
    newPost,
    sealedEntryId,
    existingUuid,
    hasAccountSessionAuth,
    games,
    setJournal,
    setSocialPosts,
    pushToast,
  } = input;
  const sealedEntry =
    input.sealedEntryToSync && input.matchPick
      ? normalizeSealedSocialJournalEntry({
          entry: input.sealedEntryToSync,
          matchPick: input.matchPick,
          games,
          setJournal,
        })
      : input.sealedEntryToSync;
  let resolvedSealedId = sealedEntryId ?? existingUuid;
  if (!resolvedSealedId && sealedEntry && hasAccountSessionAuth && sealedEntry.status === "pending") {
    const sealRes = await sealOnServer(sealedEntry);
    if (sealRes.ok && sealRes.id) {
      resolvedSealedId = sealRes.id;
      setJournal((prev) =>
        prev.map((j) => (j.id === sealedEntry.id ? { ...j, id: sealRes.id! } : j)),
      );
    } else {
      setJournal((prev) => prev.filter((j) => j.id !== sealedEntry.id));
      setSocialPosts((prev) => prev.filter((p) => p.id !== tempId));
      pushToast("No se publicó el pick. Revisa el registro en Mi récord antes de volver a intentarlo.", "warning");
      return;
    }
  }
  const res = await postJson("/api/social/posts", {
    body: trimmed,
    leagueLabel,
    gameId: resolvedGameId,
    matchLabel,
    pickBadge,
    originType,
    sealedJournalEntryId: resolvedSealedId,
    pick: newPost.pick
      ? {
          pickId: newPost.pick.pickId,
          gameId: newPost.pick.gameId,
          label: newPost.pick.label,
          units: newPost.pick.units,
          userDecimal: newPost.pick.userDecimal,
          fairDecimal: newPost.pick.fairDecimal,
          modelProbability: newPost.pick.modelProbability,
        }
      : undefined,
  });
  const data = res
    ? ((await res.json().catch(() => null)) as { post?: ServerSocialPost; error?: string } | null)
    : null;
  if (res?.ok && data?.post?.authorHandle) {
    const saved = fromServerPost(data.post, games, new Date());
    setSocialPosts((prev) => prev.map((p) => (p.id === tempId ? saved : p)));
    pushToast("Publicado en Comunidad.", "success");
  } else {
    setSocialPosts((prev) => prev.filter((p) => p.id !== tempId));
    pushToast(data?.error ?? "No pudimos publicar. Revisa tu conexión.", "danger");
  }
}

export async function syncAddedSocialComment(input: {
  readonly postId: string;
  readonly tempId: string;
  readonly trimmed: string;
  readonly resolvedParentId: string | null;
  readonly setSocialPosts: Dispatch<SetStateAction<SocialPost[]>>;
  readonly pushToast: PushToastFn;
}): Promise<void> {
  const { postId, tempId, trimmed, resolvedParentId, setSocialPosts, pushToast } = input;
  const res = await postJson(`/api/social/posts/${postId}/comments`, {
    body: trimmed,
    ...(resolvedParentId ? { parentCommentId: resolvedParentId } : {}),
  });
  const data = res
    ? ((await res.json().catch(() => null)) as { comment?: ServerSocialComment; error?: string } | null)
    : null;
  if (res?.ok && data?.comment) {
    const saved = fromServerComment(data.comment, new Date());
    setSocialPosts((prev) =>
      prev.map((p) =>
        p.id === postId ? { ...p, comments: p.comments.map((c) => (c.id === tempId ? saved : c)) } : p,
      ),
    );
    pushToast("Respuesta agregada al hilo.", "success");
  } else {
    setSocialPosts((prev) =>
      prev.map((p) =>
        p.id === postId
          ? {
              ...p,
              commentsCount: Math.max(0, (p.commentsCount ?? p.comments.length) - 1),
              comments: p.comments.filter((c) => c.id !== tempId),
            }
          : p,
      ),
    );
    pushToast(data?.error ?? "No pudimos guardar tu comentario.", "danger");
  }
}

export async function execDeleteSocialComment(input: {
  readonly postId: string;
  readonly commentId: string;
  readonly snapshotComments: SocialPost["comments"];
  readonly snapshotCount: number;
  readonly shouldSyncServer: boolean;
  readonly setSocialPosts: Dispatch<SetStateAction<SocialPost[]>>;
  readonly pushToast: PushToastFn;
}): Promise<void> {
  const {
    postId,
    commentId,
    snapshotComments,
    snapshotCount,
    shouldSyncServer,
    setSocialPosts,
    pushToast,
  } = input;
  setSocialPosts((prev) =>
    prev.map((p) =>
      p.id === postId
        ? {
            ...p,
            commentsCount: Math.max(0, (p.commentsCount ?? p.comments.length) - 1),
            comments: reparentDeletedComment(p.comments, commentId),
          }
        : p,
    ),
  );
  if (!shouldSyncServer) {
    pushToast("Comentario borrado.", "default");
    return;
  }
  try {
    const res = await fetch(
      `/api/social/posts/${encodeURIComponent(postId)}/comments/${encodeURIComponent(commentId)}`,
      {
        method: "DELETE",
        credentials: "same-origin",
      },
    );
    if (!res.ok) throw new Error(String(res.status));
    pushToast("Comentario borrado.", "default");
  } catch (err) {
    void err;
    setSocialPosts((prev) =>
      prev.map((p) => (p.id === postId ? { ...p, comments: snapshotComments, commentsCount: snapshotCount } : p)),
    );
    pushToast("No pudimos borrar tu comentario.", "danger");
  }
}

export async function syncSocialCommentHelpful(input: {
  readonly postId: string;
  readonly commentId: string;
  readonly queueKey: string;
  readonly nextHelpful: boolean;
  readonly currentSnapshot: { helpfulByMe: boolean; helpfulCount: number };
  readonly helpfulSnapshotRef: MutableRefObject<Map<string, { helpfulByMe: boolean; helpfulCount: number }>>;
  readonly setSocialPosts: Dispatch<SetStateAction<SocialPost[]>>;
}): Promise<void> {
  const {
    postId,
    commentId,
    queueKey,
    nextHelpful,
    currentSnapshot,
    helpfulSnapshotRef,
    setSocialPosts,
  } = input;
  try {
    const res = await fetch(
      `/api/social/posts/${encodeURIComponent(postId)}/comments/${encodeURIComponent(commentId)}/like`,
      {
        method: "PUT",
        credentials: "same-origin",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ helpful: nextHelpful }),
      },
    );
    const data = (await res.json().catch(() => null)) as {
      helpfulCount?: number;
      helpfulByMe?: boolean;
      error?: string;
    } | null;
    if (!res.ok || typeof data?.helpfulCount !== "number") {
      notifyPlanUpdatedIfExpired(res.status, data?.error);
      throw new Error(String(res.status));
    }
    const resolvedHelpful = Boolean(data.helpfulByMe);
    const latestSnapshot = helpfulSnapshotRef.current.get(queueKey);
    if (!latestSnapshot || latestSnapshot.helpfulByMe === nextHelpful) {
      helpfulSnapshotRef.current.set(queueKey, {
        helpfulByMe: resolvedHelpful,
        helpfulCount: data.helpfulCount,
      });
      setSocialPosts((prev) =>
        prev.map((p) =>
          p.id === postId
            ? {
                ...p,
                comments: p.comments.map((c) =>
                  c.id === commentId
                    ? { ...c, helpfulCount: data.helpfulCount, helpfulByMe: resolvedHelpful }
                    : c,
                ),
              }
            : p,
        ),
      );
    }
  } catch (err) {
    void err;
    const latestSnapshot = helpfulSnapshotRef.current.get(queueKey);
    if (!latestSnapshot || latestSnapshot.helpfulByMe === nextHelpful) {
      helpfulSnapshotRef.current.set(queueKey, currentSnapshot);
      setSocialPosts((prev) =>
        prev.map((p) =>
          p.id === postId
            ? {
                ...p,
                comments: p.comments.map((c) =>
                  c.id === commentId
                    ? {
                        ...c,
                        helpfulCount: currentSnapshot.helpfulCount,
                        helpfulByMe: currentSnapshot.helpfulByMe,
                      }
                    : c,
                ),
              }
            : p,
        ),
      );
    }
  }
}

export async function fetchAllPostComments(
  postId: string,
  setSocialPosts: Dispatch<SetStateAction<SocialPost[]>>,
): Promise<void> {
  const data = await getJson<{ comments?: ServerSocialComment[]; commentsCount?: number }>(
    `/api/social/posts/${encodeURIComponent(postId)}/comments?limit=200`,
  );
  if (!data?.comments) return;
  const now = new Date();
  const mapped = data.comments.map((c) => fromServerComment(c, now));
  const total = typeof data.commentsCount === "number" ? Math.max(data.commentsCount, mapped.length) : mapped.length;
  setSocialPosts((prev) =>
    prev.map((p) => (p.id === postId ? { ...p, comments: mapped, commentsCount: total } : p)),
  );
}

export async function syncSocialPostCopy(
  postId: string,
  setSocialPosts: Dispatch<SetStateAction<SocialPost[]>>,
): Promise<void> {
  const res = await postJson(`/api/social/posts/${encodeURIComponent(postId)}/copy`, {});
  const data = res
    ? ((await res.json().catch(() => null)) as { copiesCount?: number } | null)
    : null;
  if (res?.ok && typeof data?.copiesCount === "number") {
    setSocialPosts((prev) =>
      prev.map((p) => (p.id === postId ? { ...p, copiesCount: data.copiesCount } : p)),
    );
  }
}

export async function syncSocialPostLike(input: {
  readonly postId: string;
  readonly liked: boolean;
  readonly currentSnapshot: { likedByMe: boolean; likes: number };
  readonly likeSnapshotRef: MutableRefObject<Map<string, { likedByMe: boolean; likes: number }>>;
  readonly setSocialPosts: Dispatch<SetStateAction<SocialPost[]>>;
}): Promise<void> {
  const { postId, liked, currentSnapshot, likeSnapshotRef, setSocialPosts } = input;
  try {
    const res = await fetch(`/api/social/posts/${encodeURIComponent(postId)}/like`, {
      method: "PUT",
      credentials: "same-origin",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ liked }),
    });
    const data = (await res.json().catch(() => null)) as { likes?: number; error?: string } | null;
    const likes = data?.likes;
    if (!res.ok || typeof likes !== "number") {
      notifyPlanUpdatedIfExpired(res.status, data?.error);
      throw new Error(String(res.status));
    }
    const latestSnapshot = likeSnapshotRef.current.get(postId);
    if (!latestSnapshot || latestSnapshot.likedByMe === liked) {
      likeSnapshotRef.current.set(postId, { likedByMe: liked, likes });
      setSocialPosts((prev) =>
        prev.map((p) => (p.id === postId ? { ...p, likes, likedByMe: liked } : p)),
      );
    }
  } catch (err) {
    void err;
    const latestSnapshot = likeSnapshotRef.current.get(postId);
    if (!latestSnapshot || latestSnapshot.likedByMe === liked) {
      likeSnapshotRef.current.set(postId, currentSnapshot);
      setSocialPosts((prev) =>
        prev.map((p) =>
          p.id === postId
            ? { ...p, likedByMe: currentSnapshot.likedByMe, likes: currentSnapshot.likes }
            : p,
        ),
      );
    }
  }
}

export async function syncDeleteSocialPost(input: {
  readonly postId: string;
  readonly target: SocialPost;
  readonly setSocialPosts: Dispatch<SetStateAction<SocialPost[]>>;
  readonly pushToast: PushToastFn;
}): Promise<void> {
  const { postId, target, setSocialPosts, pushToast } = input;
  try {
    const res = await fetch(`/api/social/posts/${postId}`, { method: "DELETE", credentials: "same-origin" });
    if (!res.ok) throw new Error(String(res.status));
    pushToast("Publicación borrada.", "default");
  } catch (err) {
    void err;
    setSocialPosts((prev) => mergeSocialPosts(prev, [target], "extra"));
    pushToast("No pudimos borrarla. Inténtalo de nuevo.", "danger");
  }
}

export async function execBlockSocialAuthor(input: {
  readonly clean: string;
  readonly setSocialPosts: Dispatch<SetStateAction<SocialPost[]>>;
  readonly pushToast: PushToastFn;
}): Promise<boolean> {
  const { clean, setSocialPosts, pushToast } = input;
  const result = await requestBlockSocialUser(clean);
  if (!result.ok) {
    pushToast(result.error, "warning");
    return false;
  }
  setSocialPosts((prev) =>
    prev
      .filter((p) => p.authorHandle.toLowerCase() !== clean)
      .map((p) =>
        p.comments.some((c) => c.authorHandle.toLowerCase() === clean)
          ? { ...p, comments: p.comments.filter((c) => c.authorHandle.toLowerCase() !== clean) }
          : p,
      ),
  );
  invalidateClientJsonCache("/api/social/blocks");
  void refreshInboxServerRows();
  pushToast(`Bloqueaste a @${clean}. Ya no verás su actividad.`, "default");
  return true;
}

async function applyFeedPage(input: {
  readonly url: string;
  readonly key: string;
  readonly limit: number;
  readonly mergeMode: "feed" | "extra";
  readonly games: readonly PlatformGame[];
  readonly socialFeedPagesRef: MutableRefObject<Record<string, SocialFeedPageState>>;
  readonly updateFeedPage: (key: string, next: SocialFeedPageState) => void;
  readonly setSocialOnServer: Dispatch<SetStateAction<boolean>>;
  readonly setSocialPosts: Dispatch<SetStateAction<SocialPost[]>>;
}): Promise<void> {
  const {
    url,
    key,
    limit,
    mergeMode,
    games,
    socialFeedPagesRef,
    updateFeedPage,
    setSocialOnServer,
    setSocialPosts,
  } = input;
  const data = await getJson<{ posts?: ServerSocialPost[] }>(url);
  if (!data?.posts) return;
  const now = new Date();
  const incoming = data.posts.map((p) => fromServerPost(p, games, now));
  const incomingOldest = data.posts.at(-1)?.createdAt ?? null;
  const prevPage = socialFeedPagesRef.current[key];
  const keepOlderCursor = Boolean(prevPage?.cursor && incomingOldest && prevPage.cursor < incomingOldest);
  updateFeedPage(
    key,
    keepOlderCursor
      ? { cursor: prevPage!.cursor, hasMore: prevPage!.hasMore, loading: false }
      : { cursor: incomingOldest, hasMore: data.posts.length >= limit, loading: false },
  );
  setSocialOnServer(true);
  setSocialPosts((prev) => mergeSocialPosts(prev, incoming, mergeMode));
}

export function fetchSocialFeed(input: {
  readonly scope: SocialFeedScope | undefined;
  readonly games: readonly PlatformGame[];
  readonly socialFeedPagesRef: MutableRefObject<Record<string, SocialFeedPageState>>;
  readonly updateFeedPage: (key: string, next: SocialFeedPageState) => void;
  readonly setSocialOnServer: Dispatch<SetStateAction<boolean>>;
  readonly setSocialPosts: Dispatch<SetStateAction<SocialPost[]>>;
}): Promise<void> {
  const params = buildSocialFeedQueryParams(50, input.scope);
  const key = socialScopeKey(input.scope);
  return applyFeedPage({
    ...input,
    url: `/api/social/posts?${params.toString()}`,
    key,
    limit: 50,
    mergeMode: key === "feed" ? "feed" : "extra",
  });
}

export function fetchFollowingSocialPosts(input: {
  readonly games: readonly PlatformGame[];
  readonly socialFeedPagesRef: MutableRefObject<Record<string, SocialFeedPageState>>;
  readonly updateFeedPage: (key: string, next: SocialFeedPageState) => void;
  readonly setSocialOnServer: Dispatch<SetStateAction<boolean>>;
  readonly setSocialPosts: Dispatch<SetStateAction<SocialPost[]>>;
}): Promise<void> {
  return applyFeedPage({
    ...input,
    url: "/api/social/posts?following=1&limit=50",
    key: "following",
    limit: 50,
    mergeMode: "extra",
  });
}

export function fetchSocialPostsByAuthor(input: {
  readonly clean: string;
  readonly games: readonly PlatformGame[];
  readonly socialFeedPagesRef: MutableRefObject<Record<string, SocialFeedPageState>>;
  readonly updateFeedPage: (key: string, next: SocialFeedPageState) => void;
  readonly setSocialOnServer: Dispatch<SetStateAction<boolean>>;
  readonly setSocialPosts: Dispatch<SetStateAction<SocialPost[]>>;
}): Promise<void> {
  return applyFeedPage({
    ...input,
    url: `/api/social/posts?limit=50&author=${encodeURIComponent(input.clean)}`,
    key: `author:${input.clean}`,
    limit: 50,
    mergeMode: "extra",
  });
}

export function fetchMatchSocialPosts(input: {
  readonly clean: string;
  readonly games: readonly PlatformGame[];
  readonly socialFeedPagesRef: MutableRefObject<Record<string, SocialFeedPageState>>;
  readonly updateFeedPage: (key: string, next: SocialFeedPageState) => void;
  readonly setSocialOnServer: Dispatch<SetStateAction<boolean>>;
  readonly setSocialPosts: Dispatch<SetStateAction<SocialPost[]>>;
}): Promise<void> {
  return applyFeedPage({
    ...input,
    url: `/api/social/posts?limit=30&gameId=${encodeURIComponent(input.clean)}`,
    key: `game:${input.clean}`,
    limit: 30,
    mergeMode: "extra",
  });
}

export async function fetchOlderSocialPosts(input: {
  readonly scope: SocialFeedScope | undefined;
  readonly key: string;
  readonly cursor: string;
  readonly hasMore: boolean;
  readonly games: readonly PlatformGame[];
  readonly updateFeedPage: (key: string, next: SocialFeedPageState) => void;
  readonly setSocialOnServer: Dispatch<SetStateAction<boolean>>;
  readonly setSocialPosts: Dispatch<SetStateAction<SocialPost[]>>;
}): Promise<boolean> {
  const { scope, key, cursor, hasMore, games, updateFeedPage, setSocialOnServer, setSocialPosts } = input;
  const params = buildSocialFeedQueryParams(30, scope, cursor);
  const data = await getJson<{ posts?: ServerSocialPost[] }>(`/api/social/posts?${params.toString()}`);
  if (!data?.posts) {
    updateFeedPage(key, { cursor, hasMore, loading: false });
    return false;
  }
  const incoming = data.posts.map((p) => fromServerPost(p, games, new Date()));
  const nextCursor = data.posts.at(-1)?.createdAt ?? cursor;
  const nextHasMore = data.posts.length >= 30;
  setSocialOnServer(true);
  if (incoming.length > 0) {
    setSocialPosts((prev) => mergeSocialPosts(prev, incoming, "extra"));
  }
  updateFeedPage(key, { cursor: nextCursor, hasMore: nextHasMore, loading: false });
  return incoming.length > 0;
}

export async function fetchSingleSocialPost(input: {
  readonly postId: string;
  readonly games: readonly PlatformGame[];
  readonly setSocialOnServer: Dispatch<SetStateAction<boolean>>;
  readonly setSocialPosts: Dispatch<SetStateAction<SocialPost[]>>;
}): Promise<void> {
  const { postId, games, setSocialOnServer, setSocialPosts } = input;
  const data = await getJson<{ post?: ServerSocialPost }>(
    `/api/social/posts/${encodeURIComponent(postId)}`,
  );
  if (!data?.post) return;
  const saved = fromServerPost(data.post, games, new Date());
  setSocialOnServer(true);
  setSocialPosts((prev) => mergeSocialPosts(prev, [saved], "extra"));
}

export async function execReportSocialContent(input: {
  readonly payload: { postId?: string; commentId?: string; reason: SocialReportReason };
  readonly setSocialPosts: Dispatch<SetStateAction<SocialPost[]>>;
  readonly pushToast: PushToastFn;
}): Promise<{ ok: boolean; autoHidden?: boolean; error?: string }> {
  const { payload, setSocialPosts, pushToast } = input;
  const res = await postJson("/api/social/reports", payload);
  const data = res
    ? ((await res.json().catch(() => null)) as { ok?: boolean; autoHidden?: boolean; error?: string } | null)
    : null;
  if (!res?.ok || !data?.ok) {
    return { ok: false, error: data?.error ?? "No se pudo enviar el reporte." };
  }
  if (data.autoHidden) {
    if (payload.postId) {
      setSocialPosts((prev) => prev.filter((p) => p.id !== payload.postId));
    } else if (payload.commentId) {
      setSocialPosts((prev) =>
        prev.map((p) => ({
          ...p,
          comments: p.comments.filter((c) => c.id !== payload.commentId),
        })),
      );
    }
  }
  pushToast(
    data.autoHidden
      ? "Reporte recibido. El contenido se ocultó mientras se revisa."
      : "Reporte enviado al equipo de moderación.",
    "success",
  );
  return { ok: true, autoHidden: Boolean(data.autoHidden) };
}
