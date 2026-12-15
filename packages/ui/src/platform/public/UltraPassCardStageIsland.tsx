"use client";

import React, { Suspense, lazy, useState } from "react";
import { PanelErrorBoundary } from "../components/PanelErrorBoundary";

const LazyPublicReferralCard3D = lazy(() =>
  import("./ReferralCard3D").then((m) => ({ default: m.ReferralCard3D })),
);

export function UltraPassCardStageIsland(): React.JSX.Element {
  const [flipped, setFlipped] = useState(false);

  return (
    <div className="pl-lp-ultra-3d-stage">
      <div className="pl-referral-glass-horizon" aria-hidden="true" />
      <PanelErrorBoundary variant="inline" title="No pudimos cargar la tarjeta 3D">
        <button
          type="button"
          className="pl-lp-ultra-3d-btn"
          aria-label={
            flipped
              ? "Tarjeta Pase PitchLab Ultra, reverso. Clic para ver el frente"
              : "Tarjeta Pase PitchLab Ultra. Arrastra para inclinar o haz clic para voltear"
          }
          onClick={() => setFlipped((prev) => !prev)}
        >
          <Suspense fallback={<div className="pl-referral-card-fallback" aria-hidden="true" />}>
            <LazyPublicReferralCard3D
              code="ACCESO TOTAL"
              tierLabel="ULTRA"
              bottomLeftLabel="Pase Ultra"
              backSubtitle="Pase PitchLab Ultra · Sin niveles"
              flipped={flipped}
              onFlipChange={setFlipped}
              asDecorativeChild
              autoRotate
            />
          </Suspense>
        </button>
      </PanelErrorBoundary>
    </div>
  );
}
