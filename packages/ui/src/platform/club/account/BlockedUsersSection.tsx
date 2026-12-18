"use client";

import React, { useState } from "react";
import { Button, SofascoreCard, SofascoreEmptyState } from "../../../components/ui/primitives";
import {
  LazyConfirmActionDialog,
  prefetchConfirmActionDialog,
} from "../../components/LazyConfirmActionDialog";
import { useAbortableJson } from "../../hooks";
import { invalidateClientJsonCache } from "../../hooks/useClientJsonCache";
import { useOptionalPlatformActions } from "../../platform-provider";
import { requestUnblockSocialUser, type BlockedSocialUserView } from "../../social-blocks-client";

export interface BlockedUsersSectionProps {
  readonly enabled: boolean;
  readonly initialBlocked?: readonly BlockedSocialUserView[];
  readonly fetcher?: typeof fetch;
}

interface BlockedEnvelope {
  readonly blocked?: readonly BlockedSocialUserView[];
}

const BLOCKED_DATE = new Intl.DateTimeFormat("es-MX", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "America/Mexico_City",
});

function formatBlockedAt(iso: string): string {
  const ms = Date.parse(iso);
  return Number.isNaN(ms) ? "" : `Desde ${BLOCKED_DATE.format(new Date(ms)).replace(".", "")}`;
}

export function BlockedUsersSection({ enabled, initialBlocked, fetcher }: BlockedUsersSectionProps): React.JSX.Element {
  const actions = useOptionalPlatformActions();
  const remote = useAbortableJson<BlockedEnvelope>(enabled && !initialBlocked ? "/api/social/blocks" : null, {
    enabled: enabled && !initialBlocked,
  });
  const [removedIds, setRemovedIds] = useState<ReadonlySet<string>>(() => new Set());
  const [pending, setPending] = useState<BlockedSocialUserView | null>(null);
  const source = initialBlocked ?? remote.data?.blocked ?? [];
  const blocked = source.filter((user) => !removedIds.has(user.userId)).slice(0, 40);

  const unblock = (user: BlockedSocialUserView): void => {
    setRemovedIds((prev) => new Set(prev).add(user.userId));
    void requestUnblockSocialUser(user.userId, fetcher).then((result) => {
      if (result.ok) {
        invalidateClientJsonCache("/api/social/blocks");
        actions?.refreshSocialFeed();
        actions?.pushToast(`Desbloqueaste a @${user.handle}.`, "default");
        return;
      }
      setRemovedIds((prev) => {
        const next = new Set(prev);
        next.delete(user.userId);
        return next;
      });
      actions?.pushToast(result.error, "warning");
    });
  };

  return (
    <SofascoreCard id="pl-prefs-bloqueados" title="Usuarios bloqueados" className="pl-acct-prefs-card">
      {!enabled ? (
        <SofascoreEmptyState title="Inicia sesión para administrar a quién bloqueas en Comunidad." />
      ) : remote.loading && blocked.length === 0 ? (
        <div
          className="space-y-2.5 py-1"
          role="status"
          aria-busy="true"
          aria-label="Cargando usuarios bloqueados"
        >
          <span className="sr-only">Cargando usuarios bloqueados</span>
          {[0, 1].map((idx) => (
            <div key={`blk-sk-${idx}`} className="flex items-center justify-between gap-3">
              <div className="space-y-1.5 flex-1">
                <span className="pl-skel-bar h-4 w-36 rounded" />
                <span className="pl-skel-bar h-3 w-24 rounded" />
              </div>
              <span className="pl-skel-bar h-9 w-24 rounded-xl shrink-0" />
            </div>
          ))}
        </div>
      ) : remote.error && blocked.length === 0 ? (
        <p className="pl-acct-blocked-status" role="alert">
          No pudimos cargar la lista. Inténtalo de nuevo más tarde.
        </p>
      ) : blocked.length === 0 ? (
        <SofascoreEmptyState title="No has bloqueado a nadie. Puedes hacerlo desde el menú de cualquier publicación o perfil." />
      ) : (
        <ul className="pl-acct-blocked-list pl-soft-reveal" aria-label="Usuarios bloqueados">
          {blocked.map((user) => {
            const blockedLabel = user.blockedAt ? formatBlockedAt(user.blockedAt) : "";
            return (
              <li key={user.userId} className="pl-acct-blocked-row" data-blocked-user={user.handle}>
                <span className="pl-acct-blocked-copy">
                  <b className="pl-acct-prefs-row-title">{user.displayName}</b>
                  <span className="pl-acct-prefs-row-detail num">
                    {[`@${user.handle}`, blockedLabel].filter(Boolean).join(" · ")}
                  </span>
                </span>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  className="pl-acct-blocked-btn"
                  aria-label={`Desbloquear a @${user.handle}`}
                  onPointerEnter={prefetchConfirmActionDialog}
                  onFocus={prefetchConfirmActionDialog}
                  onClick={() => setPending(user)}
                >
                  Desbloquear
                </Button>
              </li>
            );
          })}
        </ul>
      )}
      <LazyConfirmActionDialog
        open={pending !== null}
        title={pending ? `¿Desbloquear a @${pending.handle}?` : "Desbloquear usuario"}
        description="Volverás a ver su actividad en Comunidad y podrá seguirte e interactuar contigo de nuevo."
        confirmLabel="Desbloquear"
        cancelLabel="Cancelar"
        tone="brand"
        onConfirm={() => {
          if (pending) unblock(pending);
        }}
        onCancel={() => setPending(null)}
      />
    </SofascoreCard>
  );
}
