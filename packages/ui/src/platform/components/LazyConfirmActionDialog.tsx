"use client";

import React, { Suspense, lazy } from "react";
import type { ConfirmActionDialog } from "./CoreOverlays";
import { PanelErrorBoundary } from "./PanelErrorBoundary";

export type LazyConfirmActionDialogProps = React.ComponentProps<typeof ConfirmActionDialog>;

const loadConfirmActionDialog = () =>
  import("./CoreOverlays").then((mod) => ({
    default: mod.ConfirmActionDialog,
  }));

const LazyConfirmActionDialogInner = lazy(loadConfirmActionDialog);

let prefetched = false;

export function prefetchConfirmActionDialog(): void {
  if (prefetched) return;
  prefetched = true;
  void loadConfirmActionDialog().catch((err) => {
    void err;
    prefetched = false;
  });
}

export function LazyConfirmActionDialog(
  props: LazyConfirmActionDialogProps,
): React.JSX.Element | null {
  if (!props.open) return null;
  return (
    <PanelErrorBoundary
      variant="drawer"
      title="No pudimos abrir el diálogo de confirmación"
      resetKeys={[props.open, props.title]}
      onClose={props.onCancel}
    >
      <Suspense fallback={null}>
        <LazyConfirmActionDialogInner {...props} />
      </Suspense>
    </PanelErrorBoundary>
  );
}
