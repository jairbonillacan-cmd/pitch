import React from "react";
import { LANDING_FAQS } from "../spacetime-catalog";

export function FaqSection({ variant }: { variant?: "landing" } = {}): React.JSX.Element {
  const landing = variant === "landing";
  const items = landing ? [
    ...LANDING_FAQS,
    {
      question: "¿Qué es el momio justo?",
      answer: "Es la cuota que corresponde a la probabilidad estimada por el modelo. Te sirve como referencia para comparar el momio de tu casa.",
      defaultOpen: false,
    },
  ] : LANDING_FAQS;
  return (
    <section id="faq" className="pl-clean-section pl-clean-faq" aria-labelledby="pl-lp-faq-heading">
      <div className="pl-lp-wrap pl-lp-wrap--narrow pl-lp-stack" style={{ gap: 28 }}>
        <div className="pl-lp-section-head pl-lp-section-head--center">
          <h2 id="pl-lp-faq-heading" className="pl-lp-h2 pl-lp-h2--faq text-balance">
            Preguntas frecuentes
          </h2>
        </div>

        <div className="pl-lp-faq-list">
          {items.map((item) => (
            <details
              key={item.question}
              name="pl-lp-faq"
              className="pl-lp-faq pl-lp-faq--card"
              open={item.defaultOpen || undefined}
            >
              <summary>
                <span>{item.question}</span>
                <svg className="pl-clean-chevron" viewBox="0 0 20 20" width="20" height="20" fill="none" aria-hidden="true">
                  <path d="m5 8 5 5 5-5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </summary>
              <p className="pl-lp-faq-body text-pretty">{item.answer}</p>
            </details>
          ))}
        </div>
      </div>
    </section>
  );
}
