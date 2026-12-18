"use client";

import React from "react";
import { ErrorBoundaryCard } from "../../../src/client/error-boundary-card";

export default function SocialErrorPage({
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
      scopeLabel="Comunidad"
      title="No pudimos cargar la comunidad"
      description="El muro de la comunidad tuvo un fallo temporal. Reintenta en unos segundos o regresa al resumen de hoy."
      homeHref="/app"
      homeLabel="Volver a Hoy"
      secondaryHref="/app/picks"
      secondaryLabel="Explorar picks"
      headingId="social-error-title"
    />
  );
}
