import React from "react";
import { BrandLogo } from "../../brand-logo";
import { PublicNavBarClient, type PublicNavPath } from "./PublicNavBarClient";

export type { PublicNavPath };

export const PUBLIC_MPA_SPECULATION_RULES = {
  prefetch: [
    {
      tag: "pitchlab-public-prefetch",
      where: {
        and: [
          { href_matches: "/*" },
          { not: { href_matches: "/logout" } },
          { not: { href_matches: "/logout/*" } },
          { not: { href_matches: "/api" } },
          { not: { href_matches: "/api/*" } },
          { not: { href_matches: "/app" } },
          { not: { href_matches: "/app/*" } },
          { not: { href_matches: "/login" } },
          { not: { href_matches: "/login/*" } },
          { not: { href_matches: "/signup" } },
          { not: { href_matches: "/signup/*" } },
          { not: { href_matches: "/baja" } },
          { not: { href_matches: "/baja/*" } },
          { not: { href_matches: "/canjear" } },
          { not: { href_matches: "/canjear/*" } },
          { not: { href_matches: "/checkout" } },
          { not: { href_matches: "/checkout/*" } },
          { not: { href_matches: "/pricing/referral" } },
          { not: { href_matches: "/pricing/referral/*" } },
          { not: { href_matches: "/i" } },
          { not: { href_matches: "/i/*" } },
          { not: { href_matches: "/precio" } },
          { not: { href_matches: "/precio/*" } },
          { not: { selector_matches: "[rel~=nofollow]" } },
        ],
      },
      eagerness: "moderate",
    },
  ],
} as const;

const PUBLIC_MPA_SPECULATION_RULES_JSON = JSON.stringify(PUBLIC_MPA_SPECULATION_RULES).replace(
  /</g,
  "\\u003c",
);

export function shouldEmitPublicSpeculationRules(
  activePath?: PublicNavPath,
  className?: string,
): boolean {
  if (activePath === "/" || activePath === "/motores" || activePath === "/resultados") {
    return true;
  }
  if (!className) return false;
  const tokens = className.split(/\s+/);
  return tokens.includes("pl-lp--legal") || tokens.includes("pl-lp--blog");
}

function buildFooterLinks(activePath?: PublicNavPath) {
  const isHome = activePath === "/";
  return [
    {
      title: "Producto",
      links: [
        { href: isHome ? "#que-obtienes" : "/#que-obtienes", label: "Funciones" },
        { href: isHome ? "#hoy" : "/#hoy", label: "Análisis previo" },
        { href: "/precio", label: "Precio" },
        { href: "/blog", label: "Blog" },
      ],
    },
    {
      title: "Transparencia",
      links: [
        { href: "/motores", label: "Motores" },
        { href: "/resultados", label: "Resultados" },
        { href: "/legal/creditos", label: "Créditos" },
      ],
    },
    {
      title: "Legal",
      links: [
        { href: "/legal/terminos", label: "Términos" },
        { href: "/legal/privacidad", label: "Aviso de privacidad" },
        { href: "/legal/juego-responsable", label: "Juego responsable" },
      ],
    },
  ] as const;
}

export function PublicSiteShell({
  activePath,
  children,
  hasSession = false,
  className,
}: {
  activePath?: PublicNavPath;
  hasSession?: boolean;
  className?: string;
  children: React.ReactNode;
}): React.JSX.Element {
  const extraClass = className && className !== "pl-lp--clean" ? ` ${className}` : "";
  const footerColumns = buildFooterLinks(activePath);
  const emitSpeculationRules = shouldEmitPublicSpeculationRules(activePath, className);
  return (
    <div className={`pl-stage pl-lp pl-lp--clean${extraClass}`}>
      {emitSpeculationRules ? (
        <script
          type="speculationrules"
          dangerouslySetInnerHTML={{ __html: PUBLIC_MPA_SPECULATION_RULES_JSON }}
        />
      ) : null}
      <a className="skip-link" href="#main">
        Saltar al contenido principal
      </a>
      <PublicNavBarClient activePath={activePath} hasSession={hasSession} />
      <main id="main" tabIndex={-1}>{children}</main>
      <footer className="pl-clean-footer">
        <div className="pl-lp-wrap">
          <nav aria-label="Pie" className="pl-clean-footer-links">
            {footerColumns.map(({ title, links }) => (
              <div key={title}>
                <h2>{title}</h2>
                <ul>
                  {links.map(({ href, label }) => (
                    <li key={href}>
                      <a href={href}>{label}</a>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </nav>
          <div className="pl-clean-footer-note">
            <BrandLogo variant="horizontal" width={113} height={22} alt="PitchLab" lazy />
            <p>Información para decidir · No somos casa de apuestas · +18</p>
          </div>
        </div>
      </footer>
    </div>
  );
}
export function ClosingCtaSection({
  hasSession = false,
  variant,
}: {
  hasSession?: boolean;
  variant?: "banner";
} = {}): React.JSX.Element {
  const landing = variant === "banner";
  return (
    <section className="pl-clean-section pl-clean-closing" aria-labelledby="pl-clean-cta-title">
      <div className="pl-lp-wrap">
        <div className="pl-clean-banner">
          <div className="pl-clean-banner-copy">
            <h2 id="pl-clean-cta-title">{landing ? "¿A quién sigues?" : "Lee el juego con datos."}</h2>
            <p>{landing ? "Elige tu equipo y revisa el pronóstico de su próximo partido." : "Abre la jornada y compara el momio justo antes de decidir."}</p>
            <a className="pl-lp-btn" href={hasSession ? "/app" : "/signup"}>
              {landing && hasSession ? "Ir a la app" : "Probar 7 días gratis"} <span aria-hidden="true">→</span>
            </a>
          </div>
          <figure className="pl-clean-banner-render">
            <picture>
              <source
                type="image/avif"
                srcSet="/landing/cta-ball-cards-740w.avif 740w, /landing/cta-ball-cards.avif 1480w"
                sizes="(max-width: 768px) 92vw, 640px"
              />
              <source
                type="image/webp"
                srcSet="/landing/cta-ball-cards-740w.webp 740w, /landing/cta-ball-cards.webp 1480w"
                sizes="(max-width: 768px) 92vw, 640px"
              />
              <img
                src="/landing/cta-ball-cards.webp"
                width={1480}
                height={1010}
                loading="lazy"
                decoding="async"
                alt=""
              />
            </picture>
          </figure>
        </div>
      </div>
    </section>
  );
}
