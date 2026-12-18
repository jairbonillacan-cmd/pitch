"use client";

import React from "react";
import { ErrorBoundaryCard } from "../../../src/client/error-boundary-card";

export default function AccountErrorPage({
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
      scopeLabel="Mi cuenta"
      title="No pudimos abrir tu cuenta"
      description="Tuvimos un problema temporal al cargar tus preferencias y datos de pase. Tu sesión sigue activa."
      homeHref="/app"
      homeLabel="Volver a Hoy"
      secondaryHref="/precio"
      secondaryLabel="Ver planes"
      headingId="account-error-title"
    />
  );
}
