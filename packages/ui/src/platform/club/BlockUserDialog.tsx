"use client";

import React, { useCallback, useState } from "react";
import { LazyConfirmActionDialog } from "../components/LazyConfirmActionDialog";
import { useOptionalPlatformActions } from "../platform-provider";

export interface BlockUserConfirmDialogProps {
  readonly handle: string | null;
  readonly onConfirm: (handle: string) => void;
  readonly onCancel: () => void;
}

export function BlockUserConfirmDialog({ handle, onConfirm, onCancel }: BlockUserConfirmDialogProps): React.JSX.Element | null {
  return (
    <LazyConfirmActionDialog
      open={handle !== null}
      title={handle ? `¿Bloquear a @${handle}?` : "Bloquear usuario"}
      description="Dejarás de ver sus publicaciones, comentarios y votos en Comunidad, no podrá seguirte ni enviarte avisos. Puedes desbloquearlo después en Preferencias."
      confirmLabel="Bloquear"
      cancelLabel="Cancelar"
      tone="danger"
      onConfirm={() => {
        if (handle) onConfirm(handle);
      }}
      onCancel={onCancel}
    />
  );
}

export interface BlockAuthorFlow {
  readonly requestBlock: ((handle: string) => void) | undefined;
  readonly dialog: React.JSX.Element | null;
}

export function useBlockAuthorFlow(enabled: boolean, onBlocked?: (handle: string) => void): BlockAuthorFlow {
  const actions = useOptionalPlatformActions();
  const [pendingHandle, setPendingHandle] = useState<string | null>(null);
  const requestBlock = useCallback((handle: string) => setPendingHandle(handle), []);
  const canBlock = Boolean(enabled && actions?.blockSocialAuthor);

  return {
    requestBlock: canBlock ? requestBlock : undefined,
    dialog: canBlock ? (
      <BlockUserConfirmDialog
        handle={pendingHandle}
        onCancel={() => setPendingHandle(null)}
        onConfirm={(handle) => {
          void actions!.blockSocialAuthor(handle).then((ok) => {
            if (ok) onBlocked?.(handle);
          });
        }}
      />
    ) : null,
  };
}
