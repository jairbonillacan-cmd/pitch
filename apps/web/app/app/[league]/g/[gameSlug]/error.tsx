"use client";

import React from "react";
import { ErrorBoundaryCard } from "../../../../../src/client/error-boundary-card";

export default function MatchErrorPage({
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
      scopeLabel="Partido"
      title="No pudimos cargar la ficha del partido"
      description="Tuvimos un problema temporal al abrir este encuentro. Reintenta o regresa al resumen de hoy."
      homeHref="/app"
      homeLabel="Volver a Hoy"
      secondaryHref="/app/picks"
      secondaryLabel="Explorar picks"
      headingId="match-error-title"
    />
  );
}
