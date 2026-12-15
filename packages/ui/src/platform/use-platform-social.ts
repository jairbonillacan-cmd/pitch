"use client";

import { useCallback, useEffect, type Dispatch, type MutableRefObject, type SetStateAction } from "react";
import { containsExternalLink, journalRecord } from "./access-guard";
import {
  formatClvBadge,
  ownHandleFor,
  socialScopeKey,
  type SocialFeedPageState,
  type SocialFeedScope,
  type ToastMessage,
  type ToastOptions,
  type ViewerIdentity,
} from "./platform-storage";
import type {
  JournalEntry,
  MatchPick,
  PlatformDataset,
  SocialPost,
  SocialReportReason,
  ViewerRole,
} from "./types";

type SocialActionsModule = typeof import("./platform-social-actions");

let socialActionsPromise: Promise<SocialActionsModule> | null = null;

function loadSocialActions(): Promise<SocialActionsModule> {
  if (!socialActionsPromise) {
    socialActionsPromise = import("./platform-social-actions").catch((err) => {
      socialActionsPromise = null;
      throw err;
    });
  }
  return socialActionsPromise;
}

function isPendingPost(post: SocialPost): boolean {
  return post.id.startsWith("tmp-");
}

export function isSocialFeedRoutePath(pathname: string): boolean {
  const cleanPath = (pathname.split(/[?#]/, 1)[0] ?? "").replace(/\/+$/, "") || "/";
  return (
    cleanPath === "/app/social" ||
    cleanPath.startsWith("/app/social/") ||
    cleanPath.startsWith("/app/u/") ||
    cleanPath.startsWith("/app/partido/") ||
    /^\/app\/[^/]+\/g\/[^/]+$/.test(cleanPath)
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
  readonly onSocialRequested?: () => void;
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
    onSocialRequested,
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
      onSocialRequested?.();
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
        ? journal.find((j) =>
            payload.pick?.sealedEntryId
              ? j.id === payload.pick.sealedEntryId
              : j.pickId === payload.pick?.matchPick.id,
          )
        : undefined;
      const existingUuid =
        existingSealed && /^[0-9a-f-]{36}$/i.test(existingSealed.id) ? existingSealed.id : undefined;

      const record = viewerRole === "tipster" ? null : journalRecord(journal);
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
        verifiedRecord: record ? record.label : "+18.4u · 142 picks",
        clvBadge: record ? formatClvBadge(record.avgClvPct) : "Ventaja +4.2 %",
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
        sealedEntryToSync = {
          id: `j-${Date.now()}`,
          pickId: mp.id,
          gameId: mp.gameId,
          leagueLabel: mp.leagueLabel,
          matchLabel: mp.matchLabel,
          pickLabel: mp.label,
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
        const createdEntry = sealedEntryToSync;
        setJournal((prev) => [createdEntry, ...prev]);
        setComposerPick(null);
      }

      if (socialOnServer && !newPost.isExample) {
        const tempId = `tmp-${Date.now()}`;
        setSocialPosts((prev) => [{ ...newPost, id: tempId, isMine: true }, ...prev]);
        void loadSocialActions()
          .then((mod) =>
            mod.syncPublishedSocialPost({
              tempId,
              trimmed,
              leagueLabel: payload.leagueLabel,
              resolvedGameId,
              matchLabel: payload.matchLabel,
              pickBadge: payload.pickBadge,
              originType: payload.originType,
              newPost,
              sealedEntryId: payload.pick?.sealedEntryId,
              existingUuid,
              sealedEntryToSync,
              matchPick: payload.pick?.matchPick,
              hasAccountSessionAuth,
              games: rawDataset.games,
              setJournal,
              setSocialPosts,
              pushToast,
            }),
          )
          .catch(() => {
            setSocialPosts((prev) => prev.filter((p) => p.id !== tempId));
            pushToast("No pudimos publicar. Revisa tu conexión.", "danger");
          });
        return { ok: true };
      }

      if (sealedEntryToSync && payload.pick) {
        const createdEntry = sealedEntryToSync;
        const matchPick = payload.pick.matchPick;
        void loadSocialActions()
          .then((mod) => {
            mod.normalizeSealedSocialJournalEntry({
              entry: createdEntry,
              matchPick,
              games: rawDataset.games,
              setJournal,
            });
          })
          .catch(() => undefined);
      }

      setSocialPosts((prev) => [newPost, ...prev]);
      pushToast("Publicado en Comunidad.", "success");
      return { ok: true };
    },
    [
      onSocialRequested,
      viewerRole,
      viewerIdentity,
      pushToast,
      journal,
      socialPosts,
      socialOnServer,
      hasAccountSessionAuth,
      rawDataset.games,
      setBlockedSpamAttempts,
      setComposerPick,
      setJournal,
      setSocialPosts,
    ],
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
      const cleanParentArg =
        typeof parentCommentId === "string" && parentCommentId.trim() ? parentCommentId.trim() : null;
      const clickedParent = cleanParentArg
        ? target?.comments.find((c) => c.id === cleanParentArg)
        : undefined;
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
        void loadSocialActions()
          .then((mod) =>
            mod.syncAddedSocialComment({
              postId,
              tempId,
              trimmed,
              resolvedParentId,
              setSocialPosts,
              pushToast,
            }),
          )
          .catch(() => {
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
            pushToast("No pudimos guardar tu comentario.", "danger");
          });
        return { ok: true, pending: true };
      }

      pushToast("Respuesta agregada al hilo.", "success");
      return { ok: true };
    },
    [
      viewerRole,
      viewerIdentity,
      pushToast,
      journal,
      socialPosts,
      socialOnServer,
      setBlockedSpamAttempts,
      setSocialPosts,
    ],
  );

  const deleteSocialComment = useCallback(
    (postId: string, commentId: string) => {
      const targetPost = socialPosts.find((p) => p.id === postId);
      const targetComment = targetPost?.comments.find((c) => c.id === commentId);
      if (!targetPost || !targetComment || !targetComment.isMine || targetComment.pending) return;

      const snapshotComments = targetPost.comments;
      const snapshotCount = targetPost.commentsCount ?? targetPost.comments.length;
      const shouldSyncServer = Boolean(socialOnServer && targetComment.fromServer);

      void loadSocialActions()
        .then((mod) =>
          mod.execDeleteSocialComment({
            postId,
            commentId,
            snapshotComments,
            snapshotCount,
            shouldSyncServer,
            setSocialPosts,
            pushToast,
          }),
        )
        .catch(() => {
          pushToast("No pudimos borrar tu comentario.", "danger");
        });
    },
    [socialPosts, socialOnServer, pushToast, setSocialPosts],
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
        const mod = await loadSocialActions();
        await mod.syncSocialCommentHelpful({
          postId,
          commentId,
          queueKey,
          nextHelpful,
          currentSnapshot,
          helpfulSnapshotRef,
          setSocialPosts,
        });
      });
      helpfulQueueRef.current.set(queueKey, nextTask.catch(() => {}));
    },
    [viewerRole, socialOnServer, socialPostsRef, helpfulSnapshotRef, helpfulQueueRef, setSocialPosts],
  );

  const loadAllPostComments = useCallback(
    async (postId: string): Promise<void> => {
      if (!hasAccountSessionAuth || !postId) return;
      const mod = await loadSocialActions();
      await mod.fetchAllPostComments(postId, setSocialPosts);
    },
    [hasAccountSessionAuth, setSocialPosts],
  );

  const recordSocialPostCopy = useCallback(
    (postId: string) => {
      const target = socialPosts.find((p) => p.id === postId);
      if (!target || target.isMine || isPendingPost(target)) return;
      setSocialPosts((prev) =>
        prev.map((p) => (p.id === postId ? { ...p, copiesCount: (p.copiesCount ?? 0) + 1 } : p)),
      );
      if (!socialOnServer || !target.fromServer) return;
      void loadSocialActions()
        .then((mod) => mod.syncSocialPostCopy(postId, setSocialPosts))
        .catch(() => undefined);
    },
    [socialPosts, socialOnServer, setSocialPosts],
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
      setSocialPosts((prev) =>
        prev.map((p) => (p.id === postId ? { ...p, likedByMe: liked, likes: nextLikes } : p)),
      );
      void loadSocialActions()
        .then((mod) => mod.triggerHaptic(6))
        .catch(() => undefined);
      if (!socialOnServer || !target.fromServer) return;
      const prevTask = likeQueueRef.current.get(postId) ?? Promise.resolve();
      const nextTask = prevTask.then(async () => {
        const mod = await loadSocialActions();
        await mod.syncSocialPostLike({
          postId,
          liked,
          currentSnapshot,
          likeSnapshotRef,
          setSocialPosts,
        });
      });
      likeQueueRef.current.set(postId, nextTask.catch(() => {}));
    },
    [socialOnServer, socialPostsRef, likeSnapshotRef, likeQueueRef, setSocialPosts],
  );

  const deleteSocialPost = useCallback(
    (postId: string) => {
      const target = socialPosts.find((p) => p.id === postId);
      if (!target?.fromServer || !target.isMine) return;
      setSocialPosts((prev) => prev.filter((p) => p.id !== postId));
      void loadSocialActions()
        .then((mod) => mod.syncDeleteSocialPost({ postId, target, setSocialPosts, pushToast }))
        .catch(() => {
          pushToast("No pudimos borrarla. Inténtalo de nuevo.", "danger");
        });
    },
    [socialPosts, pushToast, setSocialPosts],
  );

  const blockSocialAuthor = useCallback(
    async (handle: string): Promise<boolean> => {
      const clean = handle.replace(/^@/, "").trim().toLowerCase();
      if (!clean) return false;
      const mod = await loadSocialActions();
      return mod.execBlockSocialAuthor({ clean, setSocialPosts, pushToast });
    },
    [pushToast, setSocialPosts],
  );

  const refreshSocialFeed = useCallback(
    (scope?: SocialFeedScope) => {
      onSocialRequested?.();
      if (!hasAccountSessionAuth) return;
      void loadSocialActions()
        .then((mod) =>
          mod.fetchSocialFeed({
            scope,
            games: rawDataset.games,
            socialFeedPagesRef,
            updateFeedPage,
            setSocialOnServer,
            setSocialPosts,
          }),
        )
        .catch(() => undefined);
    },
    [
      onSocialRequested,
      hasAccountSessionAuth,
      rawDataset.games,
      socialFeedPagesRef,
      updateFeedPage,
      setSocialOnServer,
      setSocialPosts,
    ],
  );

  const loadFollowingSocialPosts = useCallback(() => {
    onSocialRequested?.();
    if (!hasAccountSessionAuth) return;
    void loadSocialActions()
      .then((mod) =>
        mod.fetchFollowingSocialPosts({
          games: rawDataset.games,
          socialFeedPagesRef,
          updateFeedPage,
          setSocialOnServer,
          setSocialPosts,
        }),
      )
      .catch(() => undefined);
  }, [
    onSocialRequested,
    hasAccountSessionAuth,
    rawDataset.games,
    socialFeedPagesRef,
    updateFeedPage,
    setSocialOnServer,
    setSocialPosts,
  ]);

  const loadSocialPostsByAuthor = useCallback(
    (handle: string) => {
      onSocialRequested?.();
      const clean = handle.trim().toLowerCase();
      if (!hasAccountSessionAuth || !clean) return;
      void loadSocialActions()
        .then((mod) =>
          mod.fetchSocialPostsByAuthor({
            clean,
            games: rawDataset.games,
            socialFeedPagesRef,
            updateFeedPage,
            setSocialOnServer,
            setSocialPosts,
          }),
        )
        .catch(() => undefined);
    },
    [
      onSocialRequested,
      hasAccountSessionAuth,
      rawDataset.games,
      socialFeedPagesRef,
      updateFeedPage,
      setSocialOnServer,
      setSocialPosts,
    ],
  );

  const loadMatchSocialPosts = useCallback(
    async (gameId: string): Promise<void> => {
      onSocialRequested?.();
      const clean = gameId.trim();
      if (!hasAccountSessionAuth || !clean) return;
      const mod = await loadSocialActions();
      await mod.fetchMatchSocialPosts({
        clean,
        games: rawDataset.games,
        socialFeedPagesRef,
        updateFeedPage,
        setSocialOnServer,
        setSocialPosts,
      });
    },
    [
      onSocialRequested,
      hasAccountSessionAuth,
      rawDataset.games,
      socialFeedPagesRef,
      updateFeedPage,
      setSocialOnServer,
      setSocialPosts,
    ],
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
          if (scope?.leagueLabel && scope.leagueLabel !== "all" && p.leagueLabel !== scope.leagueLabel) {
            return oldest;
          }
          return !oldest || p.createdAtIso < oldest ? p.createdAtIso : oldest;
        }, null);
      }
      if (!cursor) {
        updateFeedPage(key, { cursor: null, hasMore: false, loading: false });
        return false;
      }

      const hasMore = current?.hasMore ?? true;
      updateFeedPage(key, { cursor, hasMore, loading: true });
      const mod = await loadSocialActions();
      return mod.fetchOlderSocialPosts({
        scope,
        key,
        cursor,
        hasMore,
        games: rawDataset.games,
        updateFeedPage,
        setSocialOnServer,
        setSocialPosts,
      });
    },
    [
      hasAccountSessionAuth,
      rawDataset.games,
      socialFeedPagesRef,
      socialPosts,
      updateFeedPage,
      setSocialOnServer,
      setSocialPosts,
    ],
  );

  const ensureSocialPostLoaded = useCallback(
    (postId: string) => {
      onSocialRequested?.();
      if (!hasAccountSessionAuth || !postId) return;
      if (socialPosts.some((p) => p.id === postId)) return;
      void loadSocialActions()
        .then((mod) =>
          mod.fetchSingleSocialPost({
            postId,
            games: rawDataset.games,
            setSocialOnServer,
            setSocialPosts,
          }),
        )
        .catch(() => undefined);
    },
    [onSocialRequested, hasAccountSessionAuth, rawDataset.games, socialPosts, setSocialOnServer, setSocialPosts],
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
      const mod = await loadSocialActions();
      return mod.execReportSocialContent({ payload: input, setSocialPosts, pushToast });
    },
    [viewerRole, socialOnServer, pushToast, setSocialPosts],
  );

  useEffect(() => {
    if (typeof window === "undefined") return;
    if (isSocialFeedRoutePath(window.location.pathname)) {
      onSocialRequested?.();
      if (hasAccountSessionAuth) refreshSocialFeed();
    }
    if (!hasAccountSessionAuth) return;
    const onVisible = (): void => {
      if (document.visibilityState === "visible" && isSocialFeedRoutePath(window.location.pathname)) {
        refreshSocialFeed();
      }
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [hasAccountSessionAuth, onSocialRequested, refreshSocialFeed]);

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
