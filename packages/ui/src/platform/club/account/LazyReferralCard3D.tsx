"use client";

import React from "react";
import { PanelErrorBoundary } from "../../components/PanelErrorBoundary";
import { ReferralCard3D, type ReferralCard3DProps } from "../../public/ReferralCard3D";

function ReferralCardPlaceholder({
  bottomLeftLabel,
  code,
  tierLabel = "ULTRA",
}: {
  bottomLeftLabel?: string;
  code: string;
  tierLabel?: string;
}): React.JSX.Element {
  return (
    <span className="pl-acct-card-placeholder" aria-hidden="true">
      <span className="pl-acct-card-placeholder-row">
        <span className="pl-acct-card-placeholder-brand">PitchLab</span>
        <span className="pl-acct-card-placeholder-tier">{tierLabel}</span>
      </span>
      <span className="pl-acct-card-placeholder-row pl-acct-card-placeholder-row--bottom num">
        <span>{bottomLeftLabel ?? "@socio"}</span>
        <span className="pl-acct-mono">{code}</span>
      </span>
    </span>
  );
}

export function LazyReferralCard3D(props: ReferralCard3DProps): React.JSX.Element {
  const staticFallback = props.asDecorativeChild ? (
    <ReferralCardPlaceholder
      bottomLeftLabel={props.bottomLeftLabel}
      code={props.code}
      tierLabel={props.tierLabel}
    />
  ) : undefined;

  return (
    <PanelErrorBoundary
      variant="inline"
      title="Tarjeta 3D no disponible"
      resetKeys={[props.code]}
      fallback={staticFallback}
    >
      <ReferralCard3D {...props} />
    </PanelErrorBoundary>
  );
}
