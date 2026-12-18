"use client";

import React from "react";
import { ErrorBoundaryCard } from "../../../src/client/error-boundary-card";

export default function PicksErrorPage({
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
      scopeLabel="Picks"
      title="No pudimos cargar los picks"
      description="Tuvimos un fallo temporal al consultar el tablero de selecciones. Reintenta o vuelve a la jornada de hoy."
      homeHref="/app"
      homeLabel="Volver a Hoy"
      secondaryHref="/app/parlays"
      secondaryLabel="Ir a parlays"
      headingId="picks-error-title"
    />
  );
}
