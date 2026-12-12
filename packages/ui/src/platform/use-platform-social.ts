"use client";

import { useCallback, useEffect, type Dispatch, type MutableRefObject, type SetStateAction } from "react";
import { containsExternalLink, journalRecord } from "./access-guard";
import { reparentDeletedComment } from "./club/comment-tree";
import { normalizePickLabelWithUnit } from "./club/record/record-audit-helpers";
import { invalidateClientJsonCache } from "./hooks/useClientJsonCache";
import { triggerHaptic } from "./navigation-helpers";
import { refreshInboxServerRows } from "./notification-inbox-store";
import { notifyPlanUpdatedIfExpired } from "./platform-contexts";
import {
  formatClvBadge,
  isOwnSocialPost,
  ownHandleFor,
  socialScopeKey,
  type SocialFeedPageState,
  type SocialFeedScope,
  type ToastMessage,
  type ToastOptions,
  type ViewerIdentity,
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
  isPendingPost,
  mergeSocialPosts,
  type ServerSocialComment,
  type ServerSocialPost,
} from "./social-sync";
import type {
  JournalEntry,
  MatchPick,
  PlatformDataset,
  SocialPost,
  SocialReportReason,
  ViewerRole,
} from "./types";

function isSocialFeedRoutePath(pathname: string): boolean {
  return (
    pathname === "/app/social" ||
    pathname.startsWith("/app/social/") ||
    pathname.startsWith("/app/u/") ||
    pathname.startsWith("/app/partido/")
  );
}

export interface UsePlatformSocialParams {
  readonly viewerRole: ViewerRole;
  readonly viewerIdentity: ViewerIdentity | null;
  readonly hasAccountSessionAuth: boolean;
  readonly rawDataset: PlatformDataset;
  readonly journal: readonly JournalEntry[];
  readonly setJournal: Dispatch<SetStateAction<JournalEntry[]>>;
  readonly socialPosts: readonly SocialPost[];
  readonly setSocialPosts: Dispatch<SetStateAction<SocialPost[]>>;
  readonly socialPostsRef: MutableRefObject<SocialPost[]>;
  readonly socialOnServer: boolean;
  readonly setSocialOnServer: Dispatch<SetStateAction<boolean>>;
  readonly socialFeedPagesRef: MutableRefObject<Record<string, SocialFeedPageState>>;
  readonly updateFeedPage: (key: string, next: SocialFeedPageState) => void;
  readonly setBlockedSpamAttempts: Dispatch<SetStateAction<number>>;
  readonly setComposerPick: Dispatch<SetStateAction<MatchPick | null>>;
  readonly likeQueueRef: MutableRefObject<Map<string, Promise<void>>>;
  readonly likeSnapshotRef: MutableRefObject<Map<string, { likedByMe: boolean; likes: number }>>;
  readonly helpfulQueueRef: MutableRefObject<Map<string, Promise<void>>>;
  readonly helpfulSnapshotRef: MutableRefObject<
    Map<string, { helpfulByMe: boolean; helpfulCount: number }>
  >;
  readonly pushToast: (text: string, tone?: ToastMessage["tone"], options?: ToastOptions) => void;
}

export function usePlatformSocial(params: UsePlatformSocialParams) {
  const {
    viewerRole,
    viewerIdentity,
    hasAccountSessionAuth,
    rawDataset,
    journal,
    setJournal,
    socialPosts,
    setSocialPosts,
    socialPostsRef,
    socialOnServer,
    setSocialOnServer,
    socialFeedPagesRef,
    updateFeedPage,
    setBlockedSpamAttempts,
    setComposerPick,
    likeQueueRef,
    likeSnapshotRef,
    helpfulQueueRef,
    helpfulSnapshotRef,
    pushToast,
  } = params;

  const publishSocialPost = useCallback(
    (payload: {
      leagueLabel: string;
      gameId?: string;
      matchLabel: string;
      pickBadge: string;
      originType: "Spacetime Suite" | "Bitácora Propia";
      body: string;
      pick?: { matchPick: MatchPick; units: number; userDecimal: number; sealedEntryId?: string };
    }): { ok: boolean; error?: string } => {
      if (viewerRole === "visitor") {
        return {
          ok: false,
          error: "La comunidad es para socios.",
        };
      }
      const trimmed = payload.body.trim();
      if (trimmed.length < 8) {
        return { ok: false, error: "Escribe al menos una frase sobre tu pick." };
      }
      const myHandle = ownHandleFor(viewerIdentity, viewerRole);
      const repeated = socialPosts
        .filter((p) => p.authorHandle === myHandle)
        .slice(0, 5)
        .some((p) => p.body.trim().toLowerCase() === trimmed.toLowerCase());
      if (repeated) {
        setBlockedSpamAttempts((n) => n + 1);
        return { ok: false, error: "Ya publicaste ese mismo texto." };
      }
      if (containsExternalLink(trimmed)) {
        setBlockedSpamAttempts((n) => n + 1);
        pushToast(
          "Enlace externo bloqueado: por seguridad anti-spam no se permiten links ni grupos externos.",
          "danger",
        );
        return {
          ok: false,
          error: "Enlaces externos (Telegram, WhatsApp, URLs) bloqueados automáticamente.",
        };
      }
      const resolvedGameId = payload.pick?.matchPick.gameId ?? payload.gameId;
      const existingSealed = payload.pick
        ? journal.find(
            (j) =>
              (payload.pick?.sealedEntryId ? j.id === payload.pick.sealedEntryId : j.pickId === payload.pick?.matchPick.id),
          )
        : undefined;
      const existingUuid = existingSealed && /^[0-9a-f-]{36}$/i.test(existingSealed.id) ? existingSealed.id : undefined;

      const newPost: SocialPost = {
        id: `sp-${Date.now()}`,
        authorHandle: myHandle,
        authorName:
          viewerIdentity?.displayName ?? (viewerRole === "tipster" ? "Sofía Méndez" : "Socio PitchLab"),
        authorAvatarUrl: viewerRole === "tipster" ? null : (viewerIdentity?.avatarUrl ?? null),
        authorIsTipster: viewerRole === "tipster",
        roleBadge:
          viewerRole === "tipster" ? "Tipster Oficial" : "Socio Pase PitchLab Ultra",
        avatarGradVar:
          viewerRole === "tipster" ? "var(--avatar-grad-1)" : "var(--avatar-grad-4)",
        verifiedRecord:
          viewerRole === "tipster" ? "+18.4u · 142 picks" : journalRecord(journal).label,
        clvBadge:
          viewerRole === "tipster"
            ? "Ventaja +4.2 %"
            : formatClvBadge(journalRecord(journal).avgClvPct),
        isExample: viewerRole === "tipster",
        leagueLabel: payload.leagueLabel,
        gameId: resolvedGameId,
        matchLabel: payload.matchLabel,
        pickBadge: payload.pickBadge,
        originType: payload.originType,
        createdAt: "Ahora mismo",
        body: trimmed,
        likes: 0,
        likedByMe: false,
        comments: [],
        commentsCount: 0,
        copiesCount: 0,
        pick: payload.pick
          ? {
              pickId: payload.pick.matchPick.id,
              gameId: payload.pick.matchPick.gameId,
              label: payload.pick.matchPick.label,
              units: payload.pick.units,
              userDecimal: payload.pick.userDecimal,
              fairDecimal: payload.pick.matchPick.fairDecimal,
              modelProbability: payload.pick.matchPick.p,
              status:
                existingSealed?.status === "won"
                  ? "won"
                  : existingSealed?.status === "lost"
                    ? "lost"
                    : payload.pick.matchPick.gameStatus === "FT"
                      ? payload.pick.matchPick.result === "miss"
                        ? "lost"
                        : "won"
                      : "open",
            }
          : undefined,
      };

      let sealedEntryToSync: JournalEntry | null = null;
      if (payload.pick && !payload.pick.sealedEntryId && !existingSealed) {
        const mp = payload.pick.matchPick;
        const pFair = 1 / Math.max(1.04, mp.fairDecimal);
        const pUser = 1 / Math.max(1.04, payload.pick.userDecimal);
        const clvPct = Math.round((pFair - pUser) * 1000) / 10;
        const linkedSocialGame = rawDataset.games.find((g) => g.id === mp.gameId);
        const normalizedSocialPickLabel = normalizePickLabelWithUnit({
          pickLabel: mp.label,
          market: mp.market,
          leagueLabel: mp.leagueLabel,
          sport: linkedSocialGame?.sport ?? null,
        });
        sealedEntryToSync = {
          id: `j-${Date.now()}`,
          pickId: mp.id,
          gameId: mp.gameId,
          leagueLabel: mp.leagueLabel,
          matchLabel: mp.matchLabel,
          pickLabel: normalizedSocialPickLabel,
          origin: payload.originType === "Spacetime Suite" ? "Spacetime Suite" : "Propio",
          units: Math.max(0.25, Math.min(5, payload.pick.units)),
          userDecimal: payload.pick.userDecimal,
          fairDecimal: mp.fairDecimal,
          clvPct,
          status:
            mp.gameStatus === "FT" ? (mp.result === "miss" ? "lost" : "won") : "pending",
          sealedAt: "Sellado ahora",
          sealedAtIso: new Date().toISOString(),
        };
        setJournal((prev) => [sealedEntryToSync!, ...prev]);
        setComposerPick(null);
      }

      if (socialOnServer && !newPost.isExample) {
        const tempId = `tmp-${Date.now()}`;
        setSocialPosts((prev) => [{ ...newPost, id: tempId, isMine: true }, ...prev]);
        void (async () => {
          let resolvedSealedId = payload.pick?.sealedEntryId ?? existingUuid;
          if (!resolvedSealedId && sealedEntryToSync && hasAccountSessionAuth && sealedEntryToSync.status === "pending") {
            const sealRes = await sealOnServer(sealedEntryToSync);
            if (sealRes.ok && sealRes.id) {
              resolvedSealedId = sealRes.id;
              setJournal((prev) =>
                prev.map((j) => (j.id === sealedEntryToSync!.id ? { ...j, id: sealRes.id! } : j)),
              );
            } else {
              setJournal((prev) => prev.filter((j) => j.id !== sealedEntryToSync!.id));
              setSocialPosts((prev) => prev.filter((p) => p.id !== tempId));
              pushToast("No se publicó el pick. Revisa el registro en Mi récord antes de volver a intentarlo.", "warning");
              return;
            }
          }
          const res = await postJson("/api/social/posts", {
            body: trimmed,
            leagueLabel: payload.leagueLabel,
            gameId: resolvedGameId,
            matchLabel: payload.matchLabel,
            pickBadge: payload.pickBadge,
            originType: payload.originType,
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
            const saved = fromServerPost(data.post, rawDataset.games, new Date());
            setSocialPosts((prev) => prev.map((p) => (p.id === tempId ? saved : p)));
            pushToast("Publicado en Comunidad.", "success");
          } else {
            setSocialPosts((prev) => prev.filter((p) => p.id !== tempId));
            pushToast(data?.error ?? "No pudimos publicar. Revisa tu conexión.", "danger");
          }
        })();
        return { ok: true };
      }

      setSocialPosts((prev) => [newPost, ...prev]);
      pushToast("Publicado en Comunidad.", "success");
      return { ok: true };
    },
    [viewerRole, viewerIdentity, pushToast, journal, socialPosts, socialOnServer, hasAccountSessionAuth, rawDataset.games],
  );

  const addSocialComment = useCallback(
    (
      postId: string,
      body: string,
      parentCommentId?: string | null,
    ): { ok: boolean; error?: string; pending?: boolean } => {
      if (viewerRole === "visitor") {
        return { ok: false, error: "Activa Pase PitchLab Ultra para comentar." };
      }
      const trimmed = body.trim();
      if (!trimmed) {
        return { ok: false, error: "Escribe un comentario." };
      }
      if (trimmed.length > 400) {
        return { ok: false, error: "Máximo 400 caracteres." };
      }
      if (containsExternalLink(trimmed)) {
        setBlockedSpamAttempts((n) => n + 1);
        pushToast("Enlace externo bloqueado por el filtro anti-spam.", "danger");
        return { ok: false, error: "No se permiten enlaces externos." };
      }
      const target = socialPosts.find((p) => p.id === postId);
      if (target && isPendingPost(target)) {
        return { ok: false, error: "Espera a que termine de publicarse." };
      }
      const cleanParentArg = typeof parentCommentId === "string" && parentCommentId.trim() ? parentCommentId.trim() : null;
      const clickedParent = cleanParentArg ? target?.comments.find((c) => c.id === cleanParentArg) : undefined;
      if (clickedParent?.pending) {
        return { ok: false, error: "Espera a que se guarde ese comentario antes de responderle." };
      }
      const resolvedParentId = clickedParent ? clickedParent.id : null;
      const replyToHandle = clickedParent ? clickedParent.authorHandle : null;
      const needsServerSync = Boolean(socialOnServer && target?.fromServer);
      const tempId = `${needsServerSync ? "pending" : "local"}-sc-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

      setSocialPosts((prev) =>
        prev.map((post) =>
          post.id === postId
            ? {
                ...post,
                commentsCount: (post.commentsCount ?? post.comments.length) + 1,
                comments: [
                  ...post.comments,
                  {
                    id: tempId,
                    parentCommentId: resolvedParentId,
                    replyToHandle,
                    authorHandle: ownHandleFor(viewerIdentity, viewerRole),
                    authorName:
                      viewerIdentity?.displayName ??
                      (viewerRole === "tipster" ? "Sofía Méndez" : "Socio Pase PitchLab Ultra"),
                    authorAvatarUrl: viewerRole === "tipster" ? null : (viewerIdentity?.avatarUrl ?? null),
                    verifiedBadge:
                      viewerRole === "tipster"
                        ? "Perfil de ejemplo"
                        : journalRecord(journal).label,
                    createdAt: "Ahora",
                    body: trimmed,
                    fromServer: needsServerSync,
                    pending: needsServerSync,
                    isMine: true,
                    helpfulCount: 0,
                    helpfulByMe: false,
                  },
                ],
              }
            : post,
        ),
      );

      if (needsServerSync) {
        void (async () => {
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
        })();
        return { ok: true, pending: true };
      }

      pushToast("Respuesta agregada al hilo.", "success");
      return { ok: true };
    },
    [viewerRole, viewerIdentity, pushToast, journal, socialPosts, socialOnServer],
  );

  const deleteSocialComment = useCallback(
    (postId: string, commentId: string) => {
      const targetPost = socialPosts.find((p) => p.id === postId);
      const targetComment = targetPost?.comments.find((c) => c.id === commentId);
      if (!targetPost || !targetComment || !targetComment.isMine || targetComment.pending) return;

      const snapshotComments = targetPost.comments;
      const snapshotCount = targetPost.commentsCount ?? targetPost.comments.length;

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

      if (!socialOnServer || !targetComment.fromServer) {
        pushToast("Comentario borrado.", "default");
        return;
      }

      void (async () => {
        try {
          const res = await fetch(`/api/social/posts/${encodeURIComponent(postId)}/comments/${encodeURIComponent(commentId)}`, {
            method: "DELETE",
            credentials: "same-origin",
          });
          if (!res.ok) throw new Error(String(res.status));
          pushToast("Comentario borrado.", "default");
        } catch (err) {
          void err;
          setSocialPosts((prev) =>
            prev.map((p) => (p.id === postId ? { ...p, comments: snapshotComments, commentsCount: snapshotCount } : p)),
          );
          pushToast("No pudimos borrar tu comentario.", "danger");
        }
      })();
    },
    [socialPosts, socialOnServer, pushToast],
  );

  const toggleSocialCommentHelpful = useCallback(
    (postId: string, commentId: string) => {
      if (viewerRole === "visitor") return;
      const targetPost = socialPostsRef.current.find((p) => p.id === postId);
      const targetComment = targetPost?.comments.find((c) => c.id === commentId);
      if (!targetPost || !targetComment || targetComment.pending) return;

      const queueKey = `${postId}:${commentId}`;
      const currentSnapshot = helpfulSnapshotRef.current.get(queueKey) ?? {
        helpfulByMe: Boolean(targetComment.helpfulByMe),
        helpfulCount: targetComment.helpfulCount ?? 0,
      };
      const nextHelpful = !currentSnapshot.helpfulByMe;
      const nextCount = nextHelpful
        ? currentSnapshot.helpfulCount + 1
        : Math.max(0, currentSnapshot.helpfulCount - 1);
      helpfulSnapshotRef.current.set(queueKey, {
        helpfulByMe: nextHelpful,
        helpfulCount: nextCount,
      });

      setSocialPosts((prev) =>
        prev.map((p) =>
          p.id === postId
            ? {
                ...p,
                comments: p.comments.map((c) =>
                  c.id === commentId ? { ...c, helpfulByMe: nextHelpful, helpfulCount: nextCount } : c,
                ),
              }
            : p,
        ),
      );

      if (!socialOnServer || !targetComment.fromServer) return;
      const prevTask = helpfulQueueRef.current.get(queueKey) ?? Promise.resolve();
      const nextTask = prevTask.then(async () => {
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
      });
      helpfulQueueRef.current.set(queueKey, nextTask.catch(() => {}));
    },
    [viewerRole, socialOnServer],
  );

  const loadAllPostComments = useCallback(
    async (postId: string): Promise<void> => {
      if (!hasAccountSessionAuth || !postId) return;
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
    },
    [hasAccountSessionAuth],
  );

  const recordSocialPostCopy = useCallback(
    (postId: string) => {
      const target = socialPosts.find((p) => p.id === postId);
      if (!target || target.isMine || isPendingPost(target)) return;
      setSocialPosts((prev) =>
        prev.map((p) => (p.id === postId ? { ...p, copiesCount: (p.copiesCount ?? 0) + 1 } : p)),
      );
      if (!socialOnServer || !target.fromServer) return;
      void (async () => {
        const res = await postJson(`/api/social/posts/${encodeURIComponent(postId)}/copy`, {});
        const data = res
          ? ((await res.json().catch(() => null)) as { copiesCount?: number } | null)
          : null;
        if (res?.ok && typeof data?.copiesCount === "number") {
          setSocialPosts((prev) =>
            prev.map((p) => (p.id === postId ? { ...p, copiesCount: data.copiesCount } : p)),
          );
        }
      })();
    },
    [socialPosts, socialOnServer],
  );

  const toggleSocialLike = useCallback(
    (postId: string) => {
      const target = socialPostsRef.current.find((p) => p.id === postId);
      if (!target || isPendingPost(target)) return;
      const currentSnapshot = likeSnapshotRef.current.get(postId) ?? {
        likedByMe: Boolean(target.likedByMe),
        likes: target.likes,
      };
      const liked = !currentSnapshot.likedByMe;
      const nextLikes = liked ? currentSnapshot.likes + 1 : Math.max(0, currentSnapshot.likes - 1);
      likeSnapshotRef.current.set(postId, { likedByMe: liked, likes: nextLikes });
      triggerHaptic(6);
      setSocialPosts((prev) =>
        prev.map((p) => (p.id === postId ? { ...p, likedByMe: liked, likes: nextLikes } : p)),
      );
      if (!socialOnServer || !target.fromServer) return;
      const prevTask = likeQueueRef.current.get(postId) ?? Promise.resolve();
      const nextTask = prevTask.then(async () => {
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
      });
      likeQueueRef.current.set(postId, nextTask.catch(() => {}));
    },
    [socialOnServer],
  );

  const deleteSocialPost = useCallback(
    (postId: string) => {
      const target = socialPosts.find((p) => p.id === postId);
      if (!target?.fromServer || !target.isMine) return;
      setSocialPosts((prev) => prev.filter((p) => p.id !== postId));
      void (async () => {
        try {
          const res = await fetch(`/api/social/posts/${postId}`, { method: "DELETE", credentials: "same-origin" });
          if (!res.ok) throw new Error(String(res.status));
          pushToast("Publicación borrada.", "default");
        } catch (err) {
          void err;
          setSocialPosts((prev) => mergeSocialPosts(prev, [target], "extra"));
          pushToast("No pudimos borrarla. Inténtalo de nuevo.", "danger");
        }
      })();
    },
    [socialPosts, pushToast],
  );

  const blockSocialAuthor = useCallback(
    async (handle: string): Promise<boolean> => {
      const clean = handle.replace(/^@/, "").trim().toLowerCase();
      if (!clean) return false;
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
    },
    [pushToast],
  );

  const buildFeedParams = useCallback(
    (limit: number, scope?: SocialFeedScope, before?: string | null) =>
      buildSocialFeedQueryParams(limit, scope, before),
    [],
  );

  const refreshSocialFeed = useCallback(
    (scope?: SocialFeedScope) => {
      if (!hasAccountSessionAuth) return;
      void (async () => {
        const params = buildFeedParams(50, scope);
        const data = await getJson<{ posts?: ServerSocialPost[] }>(`/api/social/posts?${params.toString()}`);
        if (!data?.posts) return;
        const now = new Date();
        const incoming = data.posts.map((p) => fromServerPost(p, rawDataset.games, now));
        const incomingOldest = data.posts.at(-1)?.createdAt ?? null;
        const key = socialScopeKey(scope);
        const prevPage = socialFeedPagesRef.current[key];
        const keepOlderCursor = Boolean(prevPage?.cursor && incomingOldest && prevPage.cursor < incomingOldest);
        updateFeedPage(
          key,
          keepOlderCursor
            ? { cursor: prevPage!.cursor, hasMore: prevPage!.hasMore, loading: false }
            : { cursor: incomingOldest, hasMore: data.posts.length >= 50, loading: false },
        );
        setSocialOnServer(true);
        const mergeMode = key === "feed" ? "feed" : "extra";
        setSocialPosts((prev) => mergeSocialPosts(prev, incoming, mergeMode));
      })();
    },
    [buildFeedParams, hasAccountSessionAuth, rawDataset.games, updateFeedPage],
  );

  const loadFollowingSocialPosts = useCallback(() => {
    if (!hasAccountSessionAuth) return;
    void (async () => {
      const data = await getJson<{ posts?: ServerSocialPost[] }>("/api/social/posts?following=1&limit=50");
      if (!data?.posts) return;
      const now = new Date();
      const incoming = data.posts.map((p) => fromServerPost(p, rawDataset.games, now));
      const incomingOldest = data.posts.at(-1)?.createdAt ?? null;
      const prevPage = socialFeedPagesRef.current.following;
      const keepOlderCursor = Boolean(prevPage?.cursor && incomingOldest && prevPage.cursor < incomingOldest);
      updateFeedPage(
        "following",
        keepOlderCursor
          ? { cursor: prevPage!.cursor, hasMore: prevPage!.hasMore, loading: false }
          : { cursor: incomingOldest, hasMore: data.posts.length >= 50, loading: false },
      );
      setSocialOnServer(true);
      setSocialPosts((prev) => mergeSocialPosts(prev, incoming, "extra"));
    })();
  }, [hasAccountSessionAuth, rawDataset.games, updateFeedPage]);

  const loadSocialPostsByAuthor = useCallback(
    (handle: string) => {
      const clean = handle.trim().toLowerCase();
      if (!hasAccountSessionAuth || !clean) return;
      void (async () => {
        const data = await getJson<{ posts?: ServerSocialPost[] }>(
          `/api/social/posts?limit=50&author=${encodeURIComponent(clean)}`,
        );
        if (!data?.posts) return;
        const now = new Date();
        const incoming = data.posts.map((p) => fromServerPost(p, rawDataset.games, now));
        const incomingOldest = data.posts.at(-1)?.createdAt ?? null;
        const key = `author:${clean}`;
        const prevPage = socialFeedPagesRef.current[key];
        const keepOlderCursor = Boolean(prevPage?.cursor && incomingOldest && prevPage.cursor < incomingOldest);
        updateFeedPage(
          key,
          keepOlderCursor
            ? { cursor: prevPage!.cursor, hasMore: prevPage!.hasMore, loading: false }
            : { cursor: incomingOldest, hasMore: data.posts.length >= 50, loading: false },
        );
        setSocialOnServer(true);
        setSocialPosts((prev) => mergeSocialPosts(prev, incoming, "extra"));
      })();
    },
    [hasAccountSessionAuth, rawDataset.games, updateFeedPage],
  );

  const loadMatchSocialPosts = useCallback(
    async (gameId: string): Promise<void> => {
      const clean = gameId.trim();
      if (!hasAccountSessionAuth || !clean) return;
      const data = await getJson<{ posts?: ServerSocialPost[] }>(
        `/api/social/posts?limit=30&gameId=${encodeURIComponent(clean)}`,
      );
      if (!data?.posts) return;
      const now = new Date();
      const incoming = data.posts.map((p) => fromServerPost(p, rawDataset.games, now));
      const incomingOldest = data.posts.at(-1)?.createdAt ?? null;
      const key = `game:${clean}`;
      const prevPage = socialFeedPagesRef.current[key];
      const keepOlderCursor = Boolean(prevPage?.cursor && incomingOldest && prevPage.cursor < incomingOldest);
      updateFeedPage(
        key,
        keepOlderCursor
          ? { cursor: prevPage!.cursor, hasMore: prevPage!.hasMore, loading: false }
          : { cursor: incomingOldest, hasMore: data.posts.length >= 30, loading: false },
      );
      setSocialOnServer(true);
      setSocialPosts((prev) => mergeSocialPosts(prev, incoming, "extra"));
    },
    [hasAccountSessionAuth, rawDataset.games, updateFeedPage],
  );

  const loadOlderSocialPosts = useCallback(
    async (scope?: SocialFeedScope): Promise<boolean> => {
      if (!hasAccountSessionAuth) return false;
      const key = socialScopeKey(scope);
      const current = socialFeedPagesRef.current[key];
      if (current?.loading || current?.hasMore === false) return false;

      let cursor = current?.cursor ?? null;
      if (!cursor) {
        const cleanAuthor = scope?.author?.trim().toLowerCase() ?? null;
        const cleanGame = scope?.gameId?.trim() ?? null;
        cursor = socialPosts.reduce<string | null>((oldest, p) => {
          if (!p.fromServer || p.isExample || !p.createdAtIso) return oldest;
          if (cleanAuthor && p.authorHandle.toLowerCase() !== cleanAuthor) return oldest;
          if (cleanGame && (p.pick?.gameId ?? p.gameId) !== cleanGame) return oldest;
          if (scope?.leagueLabel && scope.leagueLabel !== "all" && p.leagueLabel !== scope.leagueLabel) return oldest;
          return !oldest || p.createdAtIso < oldest ? p.createdAtIso : oldest;
        }, null);
      }
      if (!cursor) {
        updateFeedPage(key, { cursor: null, hasMore: false, loading: false });
        return false;
      }

      updateFeedPage(key, { cursor, hasMore: current?.hasMore ?? true, loading: true });
      const params = buildFeedParams(30, scope, cursor);

      const data = await getJson<{ posts?: ServerSocialPost[] }>(`/api/social/posts?${params.toString()}`);
      if (!data?.posts) {
        updateFeedPage(key, { cursor, hasMore: current?.hasMore ?? true, loading: false });
        return false;
      }

      const incoming = data.posts.map((p) => fromServerPost(p, rawDataset.games, new Date()));
      const nextCursor = data.posts.at(-1)?.createdAt ?? cursor;
      const nextHasMore = data.posts.length >= 30;
      setSocialOnServer(true);
      if (incoming.length > 0) {
        setSocialPosts((prev) => mergeSocialPosts(prev, incoming, "extra"));
      }
      updateFeedPage(key, { cursor: nextCursor, hasMore: nextHasMore, loading: false });
      return incoming.length > 0;
    },
    [buildFeedParams, hasAccountSessionAuth, rawDataset.games, socialPosts, updateFeedPage],
  );

  const ensureSocialPostLoaded = useCallback(
    (postId: string) => {
      if (!hasAccountSessionAuth || !postId) return;
      if (socialPosts.some((p) => p.id === postId)) return;
      void (async () => {
        const data = await getJson<{ post?: ServerSocialPost }>(
          `/api/social/posts/${encodeURIComponent(postId)}`,
        );
        if (!data?.post) return;
        const saved = fromServerPost(data.post, rawDataset.games, new Date());
        setSocialOnServer(true);
        setSocialPosts((prev) => mergeSocialPosts(prev, [saved], "extra"));
      })();
    },
    [hasAccountSessionAuth, rawDataset.games, socialPosts],
  );

  const reportSocialContent = useCallback(
    async (input: {
      postId?: string;
      commentId?: string;
      reason: SocialReportReason;
    }): Promise<{ ok: boolean; autoHidden?: boolean; error?: string }> => {
      if (viewerRole === "visitor") {
        return { ok: false, error: "Inicia sesión para reportar contenido." };
      }
      if (!socialOnServer) {
        pushToast("Reporte enviado al equipo de moderación.", "success");
        return { ok: true, autoHidden: false };
      }
      const res = await postJson("/api/social/reports", input);
      const data = res
        ? ((await res.json().catch(() => null)) as { ok?: boolean; autoHidden?: boolean; error?: string } | null)
        : null;
      if (!res?.ok || !data?.ok) {
        return { ok: false, error: data?.error ?? "No se pudo enviar el reporte." };
      }
      if (data.autoHidden) {
        if (input.postId) {
          setSocialPosts((prev) => prev.filter((p) => p.id !== input.postId));
        } else if (input.commentId) {
          setSocialPosts((prev) =>
            prev.map((p) => ({
              ...p,
              comments: p.comments.filter((c) => c.id !== input.commentId),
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
    },
    [viewerRole, socialOnServer, pushToast],
  );

  useEffect(() => {
    if (!hasAccountSessionAuth || typeof window === "undefined") return;
    if (isSocialFeedRoutePath(window.location.pathname)) {
      refreshSocialFeed();
    }
    const onVisible = (): void => {
      if (document.visibilityState === "visible" && isSocialFeedRoutePath(window.location.pathname)) {
        refreshSocialFeed();
      }
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [hasAccountSessionAuth, refreshSocialFeed]);

  return {
    publishSocialPost,
    addSocialComment,
    deleteSocialComment,
    toggleSocialCommentHelpful,
    loadAllPostComments,
    recordSocialPostCopy,
    toggleSocialLike,
    deleteSocialPost,
    blockSocialAuthor,
    refreshSocialFeed,
    loadFollowingSocialPosts,
    loadSocialPostsByAuthor,
    loadMatchSocialPosts,
    loadOlderSocialPosts,
    ensureSocialPostLoaded,
    reportSocialContent,
  };
}
