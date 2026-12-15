import React from "react";
import { MEMBERSHIP_SPEC } from "../membership-spec";
import { FaqSection } from "./LandingFaqSection";
import { PricingCardIsland } from "./PricingCardIsland";
import { ClosingCtaSection, PublicSiteShell } from "./PublicSiteShell";
import { SpeiTransferPricingIsland } from "./SpeiTransferPricingIsland";
import { UltraPassCardStageIsland } from "./UltraPassCardStageIsland";
import type { PrecioTransferContext, PrecioTransferRequestSummary } from "./pricing-types";

export { MEMBERSHIP_SPEC };
export type { PrecioTransferContext, PrecioTransferRequestSummary };

export function PricingSection({
  variant = "teaser",
  hasSession = false,
}: {
  variant?: "teaser" | "page";
  hasSession?: boolean;
}): React.JSX.Element {
  const isPage = variant === "page";
  return (
    <section
      id="precio"
      className={isPage ? "pl-lp-section pl-lp-section--top" : "pl-lp-section"}
    >
      {isPage ? (
        <div
          className="pl-lp-wrap pl-lp-pricing-grid"
          style={{ position: "relative", zIndex: 1 }}
        >
          <div className="pl-lp-pricing-copy">
            <p className="pl-lp-eyebrow">Precio</p>
            <h1 className="pl-lp-h1 pl-lp-h1--page text-balance">
              Un solo pase. Todo incluido.
            </h1>
            <p className="pl-lp-lede text-pretty">
              Pase PitchLab Ultra: todos los partidos, todos los mercados, parlays y comunidad. IVA incluido y factura CFDI si la pides.
            </p>
            <UltraPassCardStageIsland />
          </div>

          <PricingCardIsland hasSession={hasSession} animated layout="single" />
        </div>
      ) : (
        <div className="pl-lp-wrap pl-lp-stack">
          <div className="pl-lp-section-head pl-lp-section-head--center">
            <p className="pl-lp-eyebrow">Precio</p>
            <h2 className="pl-lp-h2 text-balance">Elige tu plan.</h2>
            <p className="pl-lp-lede text-pretty">
              Un solo pase desbloquea las 7 ligas, los 5 motores y el armador de parlays. IVA incluido y CFDI bajo solicitud.
            </p>
          </div>

          <PricingCardIsland hasSession={hasSession} layout="compare" />

          <div className="pl-lp-pricing-subfoot">
            <a className="pl-lp-more" href="/precio">
              Ver detalles completos del pase y pago SPEI{" "}
              <span className="pl-lp-arr" aria-hidden="true">
                →
              </span>
            </a>
          </div>
        </div>
      )}
    </section>
  );
}

export function PrecioPageSurface({
  hasSession = false,
  transferContext,
}: {
  hasSession?: boolean;
  transferContext?: PrecioTransferContext;
} = {}): React.JSX.Element {
  const effectiveContext: PrecioTransferContext = transferContext ?? {
    paymentMode: "transfer",
    accountsEnabled: true,
    viewerState: "guest",
    memberHandle: null,
    speiReferenceCode: null,
    bank: null,
    quotes: {
      monthlyCentavos: MEMBERSHIP_SPEC.monthlyMxn * 100,
      annualCentavos: MEMBERSHIP_SPEC.annualMxn * 100,
      referralDiscountApplied: false,
    },
    activePending: null,
    latestApproved: null,
    latestRejected: null,
    activePass: false,
  };

  return (
    <PublicSiteShell activePath="/precio" hasSession={hasSession} className="pl-lp--precio">
      <PricingSection variant="page" hasSession={hasSession} />

      <SpeiTransferPricingIsland context={effectiveContext} />

      <section id="referidos" className="pl-lp-section">
        <div className="pl-lp-wrap pl-lp-stack">
          <div className="pl-lp-section-head">
            <p className="pl-lp-eyebrow">Programa de referidos</p>
            <h2 className="pl-lp-h2 text-balance">Invita a tus amigos y los dos suman días.</h2>
            <p className="pl-lp-lede text-pretty">
              Cuando un amigo entra con tu código y paga su primer mes, los dos suman{" "}
              {MEMBERSHIP_SPEC.referralBothRewardDays} días en su pase.
            </p>
          </div>

          <ol className="pl-lp-steps">
            <li>
              <span className="pl-lp-step-idx num">01</span>
              <p className="pl-lp-step-fig num">7 días</p>
              <div className="pl-lp-step-body">
                <h3 className="pl-lp-step-title text-balance">Tu invitado prueba y ahorra</h3>
                <p className="pl-lp-step-desc text-pretty">
                  Recibe {MEMBERSHIP_SPEC.referralFriendBenefit}.
                </p>
              </div>
            </li>
            <li>
              <span className="pl-lp-step-idx num">02</span>
              <p className="pl-lp-step-fig pl-lp-step-fig--ok num">
                +{MEMBERSHIP_SPEC.referralBothRewardDays} días
              </p>
              <div className="pl-lp-step-body">
                <h3 className="pl-lp-step-title text-balance">Los dos suman tiempo</h3>
                <p className="pl-lp-step-desc text-pretty">
                  Cuando tu amigo paga su primer mes, cada uno recibe{" "}
                  {MEMBERSHIP_SPEC.referralBothRewardDays} días.
                </p>
              </div>
            </li>
            <li>
              <span className="pl-lp-step-idx num">03</span>
              <p className="pl-lp-step-fig num">
                +{MEMBERSHIP_SPEC.referralAmbassadorBonusDays} días
              </p>
              <div className="pl-lp-step-body">
                <h3 className="pl-lp-step-title text-balance">Nivel Embajador</h3>
                <p className="pl-lp-step-desc text-pretty">
                  Al llegar a {MEMBERSHIP_SPEC.referralAmbassadorThreshold} amigos activos, sumas{" "}
                  {MEMBERSHIP_SPEC.referralAmbassadorBonusDays} días adicionales en tu cuenta.
                </p>
              </div>
            </li>
          </ol>
        </div>
      </section>

      <FaqSection />
      <ClosingCtaSection hasSession={hasSession} />
    </PublicSiteShell>
  );
}
