"use client";

import React from "react";
import { ErrorBoundaryCard } from "../../../src/client/error-boundary-card";

export default function ParlaysErrorPage({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}): React.JSX.Element {
  return (
    <ErrorBoundaryCard
      error={error}
      reset={reset}
      scopeLabel="Parlays"
      title="No pudimos abrir el armador de parlays"
      description="Ocurrió un problema temporal al cargar esta vista. Tus selecciones guardadas y tu sesión siguen intactas."
      homeHref="/app"
      homeLabel="Volver a Hoy"
      secondaryHref="/app/picks"
      secondaryLabel="Explorar picks"
      headingId="parlays-error-title"
    />
  );
}
