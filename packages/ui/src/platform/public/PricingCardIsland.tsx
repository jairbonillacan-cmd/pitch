"use client";

import React, { useState } from "react";
import { LensGlowOrbs } from "../components/MaestroIcon";
import {
  MEMBERSHIP_SPEC,
  ULTRA_LANDING_FEATURES,
} from "../membership-spec";
import { CountUpNumber } from "./CountUpNumber";

function formatMxnAmount(amount: number): string {
  return String(Math.round(amount)).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}

export function PricingCardIsland({
  hasSession = false,
  animated = false,
  layout = "single",
}: {
  hasSession?: boolean;
  animated?: boolean;
  layout?: "single" | "compare" | "landing";
} = {}): React.JSX.Element {
  const [billing, setBilling] = useState<"monthly" | "annual">("monthly");
  const selectBilling = (next: "monthly" | "annual") => {
    setBilling(next);
    if (typeof window !== "undefined") {
      window.dispatchEvent(new CustomEvent("pitchlab:pricing-cycle", { detail: next }));
    }
  };
  const isAnnual = billing === "annual";
  const amount = isAnnual ? MEMBERSHIP_SPEC.annualMxn : MEMBERSHIP_SPEC.monthlyMxn;
  const amountLabel = formatMxnAmount(amount);
  const noteLabel = isAnnual
    ? `MXN al año · equivale a $${MEMBERSHIP_SPEC.annualMonthlyEquivalentMxn} al mes · IVA incluido`
    : "MXN al mes · IVA incluido · cancela cuando quieras";
  const planTitle =
    animated && MEMBERSHIP_SPEC.name.endsWith("Ultra") ? (
      <>
        {MEMBERSHIP_SPEC.name.slice(0, -"Ultra".length)}
        <span className="pl-lp-ultra-word">Ultra</span>
      </>
    ) : (
      MEMBERSHIP_SPEC.name
    );
  if (layout !== "single") {
    const landing = layout === "landing";
    return (
      <div className="pl-lp-pricing-compare-wrap">
        <div className="pl-lp-billing-center">
          <div
            role="group"
            aria-label="Periodo de pago"
            className="pl-lp-billing-toggle pl-lp-billing-toggle--centered"
          >
            <button
              type="button"
              className="pl-lp-tab"
              aria-pressed={!isAnnual}
              onClick={() => selectBilling("monthly")}
            >
              Mensual
            </button>
            <button
              type="button"
              className="pl-lp-tab"
              aria-pressed={isAnnual}
              onClick={() => selectBilling("annual")}
            >
              {landing ? `Anual · Ahorra ${MEMBERSHIP_SPEC.annualSavingsPct} %` : `Anual (Ahorras ${MEMBERSHIP_SPEC.annualSavingsPct} %)`}
            </button>
          </div>
        </div>
        <div className="pl-lp-pricing-compare-grid">
          <article className="pl-lp-card pl-lp-pricing-card pl-lp-pricing-card--free glass-card glass-ring">
            <div className="pl-lp-pricing-plan-head">
              <h3 className="pl-lp-plan-name">Gratis</h3>
            </div>
            <div>
              <p className="pl-lp-price-figure num">
                <span className="pl-lp-price-currency">$</span>
                <span className="pl-lp-price-amount">0</span>
              </p>
              <p className="pl-lp-price-note">
                Vista previa pública
              </p>
            </div>
            <ul className="pl-lp-features">
              {(landing ? ["Un partido por liga", "Estadísticas y probabilidades", "Metodología e historial público"] : [
                "Partido destacado por liga",
                "Probabilidades del modelo",
                "Comparador de momio justo",
                "Metodología de los cinco motores",
                "Muestra del historial público",
              ]).map((item) => (
                <li key={item} className="pl-lp-row" style={{ alignItems: "flex-start" }}>
                  <svg
                    width="18"
                    height="18"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                    style={{ flex: "none", color: "var(--pl-text-muted)", marginTop: 2 }}
                  >
                    <path d="M5 12l5 5 9-10" pathLength={1} />
                  </svg>
                  <span>{item}</span>
                </li>
              ))}
            </ul>
            <a className="pl-lp-btn pl-lp-btn--full pl-lp-btn-ghost" href="#hoy">
              {landing ? "Ver el pronóstico" : "Explorar comparador gratis"}
            </a>
            <p className="pl-lp-pricing-foot">
              Sin cuenta ni tarjeta.
            </p>
          </article>
          <article className="pl-lp-card pl-lp-pricing-card pl-lp-pricing-card--featured glass-lens glass-ring glass-ring--featured">
            <div className="pl-lp-pricing-plan-head">
              <h3 className="pl-lp-plan-name">{planTitle}</h3>
              <span className="pl-lp-pill pl-lp-pill--brand">7 días gratis</span>
            </div>
            <div>
              <p className="pl-lp-price-figure num">
                <span className="pl-lp-price-currency">$</span>
                <span className="pl-lp-price-amount" key={billing}>{amountLabel}</span>
              </p>
              <p className="pl-lp-price-note num" aria-live="polite">
                {landing ? (isAnnual ? `Al año · $${MEMBERSHIP_SPEC.annualMonthlyEquivalentMxn} al mes` : "Al mes") : noteLabel}
              </p>
            </div>
            <ul className="pl-lp-features">
              {(landing ? ["Análisis de Cortex IA para toda la jornada", "Parlays de 2 a 6 selecciones", "Comunidad e historial de tipsters"] : ULTRA_LANDING_FEATURES).map((feature) => (
                <li key={feature} className="pl-lp-row" style={{ alignItems: "flex-start" }}>
                  <svg
                    width="18"
                    height="18"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                    style={{ flex: "none", color: "var(--pl-success)", marginTop: 2 }}
                  >
                    <path d="M5 12l5 5 9-10" pathLength={1} />
                  </svg>
                  <span>{feature}</span>
                </li>
              ))}
              <li className="pl-lp-row" style={{ alignItems: "flex-start" }}>
                <svg
                  width="18"
                  height="18"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                  style={{ flex: "none", color: "var(--pl-brand)", marginTop: 2 }}
                >
                  <path d="M5 12l5 5 9-10" pathLength={1} />
                </svg>
                <span>
                  {landing ? "Si invitas a un amigo y activa su pase, los dos suman" : "Programa de referidos: cuando un amigo activa su pase, los dos suman"}{" "}
                  {MEMBERSHIP_SPEC.referralBothRewardDays} días sin costo.
                </span>
              </li>
            </ul>
            <a
              className="pl-lp-btn pl-lp-btn--full pl-lp-btn-primary"
              href={hasSession ? "/app/account?tab=plan" : "/signup"}
            >
              {hasSession ? "Administrar o activar plan" : "Empezar 7 días gratis"}{" "}
              <span className="pl-lp-arr" aria-hidden="true">
                →
              </span>
            </a>
            <p className="pl-lp-pricing-foot">
              {landing ? "Sin tarjeta ni cobros automáticos." : "Sin tarjeta para la prueba · al terminar no se cobra nada si no eliges pagar"}
            </p>
          </article>
        </div>
      </div>
    );
  }
  return (
    <div className="pl-lp-card pl-lp-pricing-card glass-lens glass-ring glass-ring--featured">
      {animated ? (
        <LensGlowOrbs
          primaryColor="var(--pl-brand)"
          secondaryColor="var(--brand-accent)"
          subtle
        />
      ) : null}
      <div
        role="group"
        aria-label="Periodo de pago"
        className="pl-lp-billing-toggle"
      >
        <button
          type="button"
          className="pl-lp-tab"
          aria-pressed={!isAnnual}
          onClick={() => selectBilling("monthly")}
        >
          Mensual
        </button>
        <button
          type="button"
          className="pl-lp-tab"
          aria-pressed={isAnnual}
          onClick={() => selectBilling("annual")}
        >
          Anual · ahorras 4 meses
        </button>
      </div>
      <div>
        <p style={{ margin: "0 0 8px", fontWeight: 700, fontSize: 18 }}>
          {planTitle}
        </p>
        <p className="pl-lp-price-figure num">
          <span className="pl-lp-price-currency">$</span>
          <span className="pl-lp-price-amount">
            {animated ? (
              <CountUpNumber
                value={amount}
                decimals={0}
                delayMs={240}
                durationMs={700}
                format={formatMxnAmount}
              />
            ) : (
              amountLabel
            )}
          </span>
        </p>
        <p
          key={animated ? billing : undefined}
          className={animated ? "num pl-lp-price-note-live" : "num"}
          style={{ margin: "8px 0 0", fontSize: 14, color: "var(--pl-text-muted)" }}
        >
          {noteLabel}
        </p>
      </div>
      <ul className="pl-lp-features">
        {ULTRA_LANDING_FEATURES.map((feature) => (
          <li
            key={feature}
            className="pl-lp-row"
            style={{ alignItems: "flex-start" }}
          >
            <svg
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
              style={{ flex: "none", color: "var(--pl-success)", marginTop: 2 }}
            >
              <path d="M5 12l5 5 9-10" pathLength={1} />
            </svg>
            <span>{feature}</span>
          </li>
        ))}
      </ul>
      <a
        className="pl-lp-btn pl-lp-btn--full pl-lp-btn-primary"
        href={hasSession ? "/app/account?tab=plan" : "/signup"}
      >
        {hasSession ? "Administrar o activar plan" : "Empezar 7 días gratis"}{" "}
        <span className="pl-lp-arr" aria-hidden="true">
          →
        </span>
      </a>
      <p className="pl-lp-pricing-foot">
        Sin tarjeta para la prueba · al terminar no se cobra nada si no eliges pagar
      </p>
    </div>
  );
}
