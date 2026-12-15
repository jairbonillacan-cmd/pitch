"use client";

import React from "react";
import { ErrorBoundaryCard } from "../../../src/client/error-boundary-card";

export default function AdminErrorPage({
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
      scopeLabel="Administración"
      title="No pudimos cargar el panel interno"
      description="Ocurrió un error temporal al consultar las métricas internas. Reintenta o vuelve a la jornada de hoy."
      homeHref="/app"
      homeLabel="Volver a Hoy"
      secondaryHref="/app/account"
      secondaryLabel="Mi cuenta"
      headingId="admin-error-title"
    />
  );
}
