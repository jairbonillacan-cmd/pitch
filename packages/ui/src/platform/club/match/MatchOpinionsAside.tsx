"use client";

import React, { useMemo, useState } from "react";
import { useSafeEffect } from "../../hooks";
import { MaestroIcon, StackedAvatars } from "../../components/MaestroPrimitives";
import {
  useJournalEntries,
  usePlatformActions,
  usePlatformCore,
  useSocialState,
} from "../../platform-provider";
import type { PlatformGame } from "../../types";
import {
  SocialReportDialog,
  ownIdentityFor,
  useFollowing,
  type SocialReportTarget,
} from "../community-ui";
import {
  SOCIAL_POST_MAX_CHARS,
  SocialPostCard,
  copyPostPickToJournal,
  copyPostPickToParlay,
  isPlainClick,
  resolvePostAuthor,
  shareSocialPost,
} from "../SocialPostCard";

export function MatchOpinionsAside({
  game,
  matchLabelShort,
}: {
  readonly game: PlatformGame;
  readonly matchLabelShort: string;
}): React.JSX.Element {
  const { dataset, viewerRole, viewerIdentity, oddsFormat } = usePlatformCore();
  const {
    publishSocialPost,
    addSocialComment,
    deleteSocialComment,
    toggleSocialCommentHelpful,
    loadAllPostComments,
    deleteSocialPost,
    toggleSocialLike,
    loadMatchSocialPosts,
    sealPickToJournal,
    recordSocialPostCopy,
    addPickToParlay,
    navigateTo,
    pushToast,
  } = usePlatformActions();
  const { socialPosts } = useSocialState();
  const journal = useJournalEntries();
  const follows = useFollowing();
  const [reportTarget, setReportTarget] = useState<SocialReportTarget | null>(null);
  const [debateBody, setDebateBody] = useState<string>("");
  const [debateError, setDebateError] = useState<string>("");

  const own = useMemo(
    () => ownIdentityFor(viewerRole, viewerIdentity),
    [viewerRole, viewerIdentity],
  );

  useSafeEffect(() => {
    void loadMatchSocialPosts(game.id);
  }, [game.id, loadMatchSocialPosts]);

  const matchDebatePosts = useMemo(() => {
    const homeShort = game.home.shortName.toLowerCase();
    const awayShort = game.away.shortName.toLowerCase();
    return socialPosts.filter((p) => {
      if (p.gameId === game.id || p.pick?.gameId === game.id) return true;
      if (!p.gameId && p.isExample) {
        const lower = p.matchLabel.toLowerCase();
        return lower.includes(homeShort) || lower.includes(awayShort);
      }
      return false;
    });
  }, [game.away.shortName, game.home.shortName, game.id, socialPosts]);

  const goProfile = (handle: string) => (e: React.MouseEvent<HTMLAnchorElement>) => {
    if (!isPlainClick(e)) return;
    e.preventDefault();
    navigateTo(`/app/u/${handle}`);
  };

  const handlePublishDebate = (e: React.FormEvent) => {
    e.preventDefault();
    setDebateError("");
    const res = publishSocialPost({
      leagueLabel: game.leagueLabel,
      gameId: game.id,
      matchLabel: matchLabelShort,
      pickBadge: game.picks[0]?.categoryLabel ?? "Lectura Socio",
      originType: "Spacetime Suite",
      body: debateBody,
    });
    if (!res.ok) {
      setDebateError(res.error ?? "No se pudo publicar tu comentario.");
      return;
    }
    setDebateBody("");
  };

  return (
    <aside
      aria-label="Opiniones de socios sobre el partido"
      className="pl-ctx-card glass-lens glass-ring"
    >
      <div className="flex items-center justify-between gap-2">
        <div>
          <h2 className="m-0 text-lg font-extrabold">Opiniones de socios</h2>
        </div>
        {matchDebatePosts.length > 0 ? (
          <StackedAvatars
            items={matchDebatePosts.slice(0, 3).map((post, idx) => ({
              initials: post.authorHandle.slice(0, 2).toUpperCase(),
              gradVar: post.avatarGradVar || `var(--avatar-grad-${(idx % 3) + 1})`,
              label: `@${post.authorHandle}`,
            }))}
            extraCount={Math.max(0, matchDebatePosts.length - 3)}
          />
        ) : (
          <span
            className="text-xs font-semibold"
            style={{ color: "var(--pl-text-muted)" }}
          >
            0 publicaciones
          </span>
        )}
      </div>

      {matchDebatePosts.length > 0 ? (
        <div className="pl-studio-debate-list space-y-2.5 max-h-[540px] overflow-y-auto pr-1">
          {matchDebatePosts.map((post) => (
            <SocialPostCard
              key={post.id}
              variant="compact"
              post={post}
              author={resolvePostAuthor(post, own, [])}
              own={own}
              dataset={dataset}
              journal={journal}
              oddsFormat={oddsFormat}
              following={follows.isFollowing(post.authorHandle)}
              onToggleFollow={(handle) => {
                const now = follows.toggle(handle);
                pushToast(
                  now
                    ? `Ahora sigues a @${handle}.`
                    : `Dejaste de seguir a @${handle}.`,
                  "default",
                );
              }}
              onCopy={(p) =>
                copyPostPickToJournal(p, {
                  dataset,
                  sealPickToJournal,
                  recordSocialPostCopy,
                  pushToast,
                })
              }
              onCopyToParlay={(p) =>
                copyPostPickToParlay(p, {
                  dataset,
                  addPickToParlay,
                  pushToast,
                })
              }
              onShare={(p) => shareSocialPost(p, pushToast)}
              toggleSocialLike={toggleSocialLike}
              addSocialComment={addSocialComment}
              onDeleteComment={deleteSocialComment}
              onToggleCommentHelpful={toggleSocialCommentHelpful}
              onLoadAllComments={loadAllPostComments}
              onDeletePost={deleteSocialPost}
              onOpenReport={setReportTarget}
              onNavigate={navigateTo}
              goProfile={goProfile}
            />
          ))}
        </div>
      ) : (
        <p
          className="m-0 rounded-2xl p-3.5 text-xs leading-relaxed"
          style={{
            background: "var(--pl-surface)",
            color: "var(--pl-text-muted)",
          }}
        >
          Aún no hay opiniones publicadas para este partido. Sé el primero en
          compartir tu lectura.
        </p>
      )}

      <form
        onSubmit={handlePublishDebate}
        noValidate
        className="space-y-2 pt-2 hairline-t"
      >
        <label
          htmlFor="studio-debate-input"
          className="text-xs font-bold block"
        >
          Tu opinión sobre {matchLabelShort}
        </label>
        <textarea
          id="studio-debate-input"
          rows={2}
          maxLength={SOCIAL_POST_MAX_CHARS}
          value={debateBody}
          onChange={(e) => {
            setDebateBody(e.target.value);
            if (debateError) setDebateError("");
          }}
          placeholder="¿Qué ves en este partido?"
          className="glass-input w-full p-2.5 text-base sm:text-xs resize-none"
        />
        {debateError ? (
          <p
            role="alert"
            className="m-0 text-xs font-semibold"
            style={{ color: "var(--pl-danger)" }}
          >
            {debateError}
          </p>
        ) : null}
        <div className="flex items-center justify-between gap-2">
          <span>
            {debateBody.length >= Math.round(SOCIAL_POST_MAX_CHARS * 0.7) ? (
              <span className="pl-com-char-count num">
                {debateBody.length}/{SOCIAL_POST_MAX_CHARS}
              </span>
            ) : null}
          </span>
          <button
            type="submit"
            className="pl-btn-primary text-xs min-h-11 px-3.5 inline-flex items-center gap-1.5"
          >
            <MaestroIcon name="users" size={12} />
            <span>Publicar opinión</span>
          </button>
        </div>
      </form>
      <SocialReportDialog
        target={reportTarget}
        onClose={() => setReportTarget(null)}
      />
    </aside>
  );
}
