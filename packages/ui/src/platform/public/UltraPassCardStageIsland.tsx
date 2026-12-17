"use client";

import React, { useState } from "react";
import { PanelErrorBoundary } from "../components/PanelErrorBoundary";
import { ReferralCard3D } from "./ReferralCard3D";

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
          <ReferralCard3D
            code="ACCESO TOTAL"
            tierLabel="ULTRA"
            bottomLeftLabel="Pase Ultra"
            backSubtitle="Pase PitchLab Ultra · Sin niveles"
            flipped={flipped}
            onFlipChange={setFlipped}
            asDecorativeChild
            autoRotate
          />
        </button>
      </PanelErrorBoundary>
    </div>
  );
}
