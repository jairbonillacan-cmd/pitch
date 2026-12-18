import React from "react";
import { pluralEs } from "@pitchlab/contracts/client";
import {
  getLeagueEmblemPath,
  getResolvedTeamEmblem,
  hasLeagueAsset,
} from "@pitchlab/sports-assets";
import { ProbSplit, PublicLeagueBadge, PublicTeamBadge } from "../../public-badges";
import { MEMBERSHIP_SPEC } from "../membership-spec";
import { INITIAL_SOCIAL_POSTS } from "../spacetime-catalog";
import { TIPSTER_CREATORS } from "../tipster-creators";
import { CalibrationCard } from "./CalibrationCard";
import { HeroMatchDemoIsland } from "./HeroMatchDemoIsland";
import { FaqSection } from "./LandingFaqSection";
import { EnginesSection, MotoresPageSurface } from "./MotoresPageSurface";
import {
  PrecioPageSurface,
  PricingSection,
  type PrecioTransferContext,
  type PrecioTransferRequestSummary,
} from "./PrecioPageSurface";
import {
  ClosingCtaSection,
  PublicSiteShell,
  type PublicNavPath,
} from "./PublicSiteShell";
import {
  RESULTS_BOARD_PROJECTION_LIMIT,
  ResultadosPageSurface,
  selectProjectedResultadosBoard,
} from "./ResultadosPageSurface";
import {
  DEFAULT_FEATURED_COMMUNITY_PICK,
  buildFeaturedCommunityPick,
  buildFinishedResultItems,
  buildHeroLeagueCards,
  buildParlayDemoData,
  formatFairAmericanFromProb,
  formatFairDecimalFromProb,
  formatPctEs,
  type LandingFeaturedCommunityPick,
  type LandingFinishedResultItem,
  type LandingHeroLeagueCard,
  type LandingParlayDemoData,
} from "./landing-builders";

export {
  CalibrationCard,
  ClosingCtaSection,
  EnginesSection,
  FaqSection,
  MEMBERSHIP_SPEC,
  MotoresPageSurface,
  PrecioPageSurface,
  PricingSection,
  PublicSiteShell,
  RESULTS_BOARD_PROJECTION_LIMIT,
  ResultadosPageSurface,
  buildFeaturedCommunityPick,
  buildFinishedResultItems,
  buildHeroLeagueCards,
  buildParlayDemoData,
  formatFairAmericanFromProb,
  formatFairDecimalFromProb,
  selectProjectedResultadosBoard,
};
export type {
  LandingFeaturedCommunityPick,
  LandingFinishedResultItem,
  LandingHeroLeagueCard,
  LandingParlayDemoData,
  PrecioTransferContext,
  PrecioTransferRequestSummary,
  PublicNavPath,
};

export function HowItWorksSection({
  variant = "teaser",
}: {
  variant?: "teaser" | "page";
}): React.JSX.Element {
  return (
    <section id="como-se-lee" className="pl-lp-section">
      <div className="pl-lp-wrap pl-lp-stack">
        <div className="pl-lp-section-head pl-lp-section-head--center">
          <p className="pl-lp-eyebrow">Cómo se lee</p>
          <h2 className="pl-lp-h2 text-balance">Tres números, en este orden.</h2>
          <p className="pl-lp-lede text-pretty">
            Siempre igual en cada partido, para que lo leas en segundos.
          </p>
        </div>

        <ol className="pl-lp-steps">
          <li>
            <span className="pl-lp-step-idx num">01</span>
            <p className="pl-lp-step-fig pl-lp-step-fig--ok num">72.3 %</p>
            <div className="pl-lp-step-body">
              <h3 className="pl-lp-step-title text-balance">La probabilidad</h3>
              <p className="pl-lp-step-desc text-pretty">
                Qué tan seguido pasaría ese resultado si el partido se jugara muchas veces, según el modelo.
              </p>
            </div>
          </li>

          <li>
            <span className="pl-lp-step-idx num">02</span>
            <p className="pl-lp-step-fig num">−261</p>
            <div className="pl-lp-step-body">
              <h3 className="pl-lp-step-title text-balance">El momio justo</h3>
              <p className="pl-lp-step-desc text-pretty">
                Lo que debería pagar ese resultado sin el margen de la casa. Es la probabilidad escrita como momio.
              </p>
            </div>
          </li>

          <li>
            <span className="pl-lp-step-idx num">03</span>
            <p className="pl-lp-step-fig num">
              −200{" "}
              <span className="pl-lp-step-delta">
                +5.6 pts
              </span>
            </p>
            <div className="pl-lp-step-body">
              <h3 className="pl-lp-step-title text-balance">Tu momio contra el justo</h3>
              <p className="pl-lp-step-desc text-pretty">
                Escribe el momio de tu casa y ves si paga más o menos que lo justo. La decisión y el monto son tuyos.
              </p>
            </div>
          </li>
        </ol>

        {variant === "teaser" ? (
          <a
            className="pl-lp-more pl-lp-more--center"
            href="/#hoy"
          >
            Ir al comparador{" "}
            <span className="pl-lp-arr" aria-hidden="true">
              →
            </span>
          </a>
        ) : null}
      </div>
    </section>
  );
}

function ParlayDemoCard({
  parlayDemo,
  showLink = true,
}: {
  parlayDemo: LandingParlayDemoData;
  showLink?: boolean;
}): React.JSX.Element {
  return (
    <div className="pl-lp-card pl-lp-panel glass-card glass-ring">
      <div className="pl-lp-card-head">
        <p className="pl-lp-card-title">Tu parlay</p>
        <div className="pl-lp-pill-group">
          {parlayDemo.isExample ? (
            <span className="pl-lp-pill" data-example-badge="">
              Ejemplo
            </span>
          ) : null}
          <span className="pl-lp-pill num">
            {pluralEs(parlayDemo.legs.length, "selección", "selecciones")}
          </span>
        </div>
      </div>

      <div className="pl-lp-parlay-legs">
        {parlayDemo.legs.map((leg) => (
          <div
            key={`${leg.matchLabel}-${leg.label}`}
            className="pl-lp-parlay-leg"
          >
            <PublicTeamBadge
              league={leg.league}
              slug={leg.teamSlug}
              name={leg.teamName}
              emblemSrc={
                getResolvedTeamEmblem(leg.league, leg.teamSlug, { editorialOnly: true }).src
              }
              size={32}
              decorative
            />
            <div className="pl-lp-parlay-leg-copy">
              <p className="pl-lp-parlay-leg-title">{leg.label}</p>
              <p className="pl-lp-parlay-leg-sub">{leg.matchLabel}</p>
            </div>
            <span className="pl-lp-parlay-leg-pct num">
              {formatPctEs(leg.p)}
            </span>
          </div>
        ))}

        <div className="pl-lp-parlay-leg pl-lp-parlay-leg--blocked">
          <span aria-hidden="true" className="pl-lp-ban-circle">
            <svg
              width="14"
              height="14"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              aria-hidden="true"
            >
              <circle cx="12" cy="12" r="9" />
              <path d="M5.6 5.6l12.8 12.8" />
            </svg>
          </span>
          <div className="pl-lp-parlay-leg-copy">
            <p className="pl-lp-parlay-leg-title pl-lp-strike">
              {parlayDemo.blockedLeg.label}
            </p>
            <p className="pl-lp-parlay-leg-conflict">
              Choca con «{parlayDemo.blockedLeg.conflictWithLabel}»
            </p>
          </div>
          <span className="pl-lp-parlay-blocked-tag">Bloqueada</span>
        </div>
      </div>

      <div className="pl-lp-parlay-total">
        <div>
          <p className="pl-lp-parlay-sum-label">Probabilidad combinada</p>
          <p className="pl-lp-parlay-sum-pct num">
            {formatPctEs(parlayDemo.combinedProbability)}
          </p>
        </div>
        <div className="pl-lp-parlay-sum-right">
          <p className="pl-lp-parlay-sum-label">Momio justo</p>
          <p className="pl-lp-parlay-sum-fair num">{parlayDemo.fairAmerican}</p>
        </div>
      </div>

      <p className="pl-lp-parlay-note text-pretty">{parlayDemo.note}</p>

      {showLink ? (
        <a className="pl-lp-more" href="/#que-obtienes">
          Así funciona el armador{" "}
          <span className="pl-lp-arr" aria-hidden="true">
            →
          </span>
        </a>
      ) : null}
    </div>
  );
}

function CommunitySampleCard({
  featuredPick = DEFAULT_FEATURED_COMMUNITY_PICK,
  showLink = true,
  id,
}: {
  featuredPick?: LandingFeaturedCommunityPick;
  showLink?: boolean;
  id?: string;
}): React.JSX.Element {
  const sofia = TIPSTER_CREATORS[0]!;
  const isWashingtonSample = featuredPick.matchLabel
    .toLowerCase()
    .includes("washington");
  const commentText = isWashingtonSample
    ? "Washington llega con la línea más amplia de la semana. El modelo le da margen para cubrir."
    : sofia.weeklyPickThesis;

  return (
    <div
      id={id}
      className="pl-lp-card pl-lp-panel glass-card glass-ring"
    >
      <div className="pl-lp-card-head">
        <p className="pl-lp-card-title">Comunidad de socios</p>
        <span className="pl-lp-pill" data-example-badge="">
          Ejemplo
        </span>
      </div>

      <article className="pl-lp-social-post">
        <span aria-hidden="true" className="pl-lp-social-avatar">
          {sofia.avatarInitials}
        </span>
        <div className="pl-lp-post-body">
          <p className="pl-lp-post-author">
            <strong>{sofia.name}</strong>{" "}
            <span>@{sofia.handle} · Tipster verificada</span>
          </p>
          <p className="pl-lp-post-text text-pretty">{commentText}</p>

          <div className="pl-lp-social-pick">
            <PublicTeamBadge
              league={featuredPick.league}
              slug={featuredPick.teamSlug}
              name={featuredPick.teamName}
              emblemSrc={
                getResolvedTeamEmblem(featuredPick.league, featuredPick.teamSlug, {
                  editorialOnly: true,
                }).src
              }
              size={32}
              decorative
            />
            <div className="pl-lp-post-pick-main">
              <p className="pl-lp-post-pick-label">{featuredPick.pickLabel}</p>
              <p className="pl-lp-post-pick-match">{featuredPick.matchLabel}</p>
            </div>
            <div className="pl-lp-post-pick-odds">
              <p className="pl-lp-post-pick-pct num">
                {formatPctEs(featuredPick.p)}
              </p>
              <p className="pl-lp-post-pick-fair num">
                justo {featuredPick.fairAmerican}
              </p>
            </div>
          </div>

          <p className="pl-lp-post-stamp num">
            Publicado antes del partido · no se puede editar
          </p>
        </div>
      </article>

      <div className="pl-lp-community-foot">
        <p className="pl-lp-check-row">
          <svg
            width="16"
            height="16"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
            className="pl-lp-check-icon"
          >
            <path d="M5 12l5 5 9-10" />
          </svg>
          <span>Récord de cada tipster calculado por PitchLab, no por ellos.</span>
        </p>
        <p className="pl-lp-check-row">
          <svg
            width="16"
            height="16"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
            className="pl-lp-check-icon"
          >
            <path d="M5 12l5 5 9-10" />
          </svg>
          <span>Sin spam: solo escriben socios con su pase activo.</span>
        </p>
        {showLink ? (
          <a className="pl-lp-more" href="/signup">
            Crear cuenta y abrir el tablero{" "}
            <span className="pl-lp-arr" aria-hidden="true">
              →
            </span>
          </a>
        ) : null}
      </div>
    </div>
  );
}

export function ComoFuncionaPageSurface({
  heroCards,
  hasSession = false,
}: {
  heroCards: readonly LandingHeroLeagueCard[];
  hasSession?: boolean;
}): React.JSX.Element {
  return (
    <PublicSiteShell hasSession={hasSession}>
      <section className="pl-lp-section pl-lp-section--top">
        <div className="pl-lp-wrap pl-lp-stack">
          <div className="pl-lp-section-head" style={{ maxWidth: 720 }}>
            <p className="pl-lp-eyebrow">Cómo funciona</p>
            <h1 className="pl-lp-h1 pl-lp-h1--page text-balance">
              Tres números para leer cualquier partido.
            </h1>
            <p className="pl-lp-lede text-pretty">
              En cada encuentro ves qué resultado es más probable según los datos, cuál es su momio justo sin margen y cómo se compara con el momio de tu casa.
            </p>
            <div className="pl-lp-hero-ctas" style={{ marginTop: 8 }}>
              <a className="pl-lp-btn pl-lp-btn-primary" href={hasSession ? "/app" : "/signup"}>
                Probar 7 días gratis{" "}
                <span className="pl-lp-arr" aria-hidden="true">
                  →
                </span>
              </a>
              <a className="pl-lp-btn pl-lp-btn-ghost" href="#comparador">
                Probar el comparador
              </a>
            </div>
          </div>
        </div>
      </section>

      <HowItWorksSection variant="page" />

      <section id="comparador" className="pl-lp-section">
        <div className="pl-lp-wrap pl-lp-hero-grid">
          <div className="pl-lp-hero-copy">
            <p className="pl-lp-eyebrow">Comparador interactivo</p>
            <h2 className="pl-lp-h2 text-balance">Pon el momio de tu casa frente al justo.</h2>
            <p className="pl-lp-lede text-pretty">
              Acepta formato americano (−200, +150) o decimal (1.50). Al instante calculamos la probabilidad implícita y cuántos puntos paga de más o de menos.
            </p>
          </div>
          <HeroMatchDemoIsland
            cards={heroCards}
            inputId="tu-momio"
            containerId="comparador-card"
            maxLeagues={Math.max(4, heroCards.length)}
          />
        </div>
      </section>

      {heroCards.length > 0 ? (
        <section id="ejemplos-ligas" className="pl-lp-section">
          <div className="pl-lp-wrap pl-lp-stack">
            <div className="pl-lp-section-head">
              <p className="pl-lp-eyebrow">Ligas con datos reales</p>
              <h2 className="pl-lp-h2 text-balance">Un partido real por cada liga activa.</h2>
              <p className="pl-lp-lede text-pretty">
                La misma estructura aplica en fútbol y NFL: resultado más probable del partido, momio justo y mercados derivados.
              </p>
            </div>

            <div className="pl-lp-grid-2">
              {heroCards.map((card) => (
                <article
                  key={card.league}
                  className="pl-lp-card pl-lp-league-example glass-card glass-ring"
                >
                  <div className="pl-lp-match-meta">
                    <span className="pl-lp-inline-league">
                      <PublicLeagueBadge
                        league={card.league}
                        emblemSrc={
                          card.leagueEmblemSrc ??
                          (hasLeagueAsset(card.league)
                            ? getLeagueEmblemPath(card.league)
                            : null)
                        }
                        size={18}
                      />
                      <span>{card.roundLabel}</span>
                    </span>
                    <span className="num">{card.whenLabel}</span>
                  </div>

                  <div className="pl-lp-teams">
                    <div className="pl-lp-team">
                      <PublicTeamBadge
                        league={card.league}
                        slug={card.home.slug}
                        name={card.home.name}
                        emblemSrc={
                          card.home.emblemSrc ??
                          getResolvedTeamEmblem(card.league, card.home.slug, {
                            editorialOnly: true,
                          }).src
                        }
                        size={36}
                        decorative
                      />
                      <span className="pl-lp-team-name">{card.home.name}</span>
                    </div>
                    <span className="pl-lp-vs">vs</span>
                    <div className="pl-lp-team pl-lp-team--away">
                      <span className="pl-lp-team-name">{card.away.name}</span>
                      <PublicTeamBadge
                        league={card.league}
                        slug={card.away.slug}
                        name={card.away.name}
                        emblemSrc={
                          card.away.emblemSrc ??
                          getResolvedTeamEmblem(card.league, card.away.slug, {
                            editorialOnly: true,
                          }).src
                        }
                        size={36}
                        decorative
                      />
                    </div>
                  </div>

                  <div className="pl-lp-most-box">
                    <div className="pl-lp-most-copy">
                      <p className="pl-lp-most-kicker">Lo más probable</p>
                      <p className="pl-lp-most-label">{card.mostProbable.label}</p>
                      <p className="pl-lp-most-sub num">
                        Momio justo <strong>{card.mostProbable.fairAmerican}</strong> · decimal{" "}
                        {card.mostProbable.fairDecimal}
                      </p>
                    </div>
                    <p className="pl-lp-most-prob num">
                      {formatPctEs(card.mostProbable.p)}
                    </p>
                  </div>

                  <ProbSplit
                    probabilities={card.splitProbabilities}
                    labels={card.splitLabels}
                    showLabels
                  />
                </article>
              ))}
            </div>
          </div>
        </section>
      ) : null}

      <ClosingCtaSection hasSession={hasSession} />
    </PublicSiteShell>
  );
}

const PARLAY_CONFLICT_EXAMPLES: ReadonlyArray<{
  firstSelection: string;
  secondSelection: string;
  rule: string;
}> = [
  {
    firstSelection: "Local gana / Local o empate",
    secondSelection: "Visitante gana",
    rule: "Bloqueado: resultados de lado opuesto en el mismo partido",
  },
  {
    firstSelection: "Más de 2.5 goles",
    secondSelection: "Menos de 2.5 goles",
    rule: "Bloqueado: totales opuestos sobre el mismo marcador",
  },
  {
    firstSelection: "Ambos anotan: Sí",
    secondSelection: "Ambos anotan: No",
    rule: "Bloqueado: condiciones mutuamente excluyentes",
  },
  {
    firstSelection: "2 selecciones del mismo partido",
    secondSelection: "3.ª selección del mismo partido",
    rule: "Bloqueado: máximo 2 selecciones compatibles por partido (SGP)",
  },
];

export function ParlaysPageSurface({
  parlayDemo,
  hasSession = false,
}: {
  parlayDemo: LandingParlayDemoData;
  hasSession?: boolean;
}): React.JSX.Element {
  return (
    <PublicSiteShell hasSession={hasSession}>
      <section className="pl-lp-section pl-lp-section--top">
        <div className="pl-lp-wrap pl-lp-stack">
          <div className="pl-lp-section-head" style={{ maxWidth: 720 }}>
            <p className="pl-lp-eyebrow">Armador de parlays</p>
            <h1 className="pl-lp-h1 pl-lp-h1--page text-balance">
              Arma parlays que tengan sentido.
            </h1>
            <p className="pl-lp-lede text-pretty">
              Combina de 2 a 6 selecciones entre distintas ligas o hasta 2 selecciones compatibles del mismo partido, con probabilidad conjunta ajustada por correlación.
            </p>
            <div className="pl-lp-hero-ctas" style={{ marginTop: 8 }}>
              <a className="pl-lp-btn pl-lp-btn-primary" href="/app/parlays">
                Abrir el armador{" "}
                <span className="pl-lp-arr" aria-hidden="true">
                  →
                </span>
              </a>
            </div>
          </div>
        </div>
      </section>

      <section className="pl-lp-section">
        <div className="pl-lp-wrap pl-lp-pricing-grid">
          <div className="pl-lp-pricing-copy">
            <p className="pl-lp-eyebrow">Correlación y reglas</p>
            <h2 className="pl-lp-h2 text-balance">De 2 a 6 selecciones, sin contradicciones.</h2>
            <p className="pl-lp-lede text-pretty">
              Cuando juntas dos mercados del mismo encuentro, sus probabilidades no son independientes. Geodesic ajusta la probabilidad combinada y bloquea choques lógicos antes de armar tu boleto.
            </p>
          </div>
          <ParlayDemoCard parlayDemo={parlayDemo} showLink={false} />
        </div>
      </section>

      <section id="choques-logicos" className="pl-lp-section">
        <div className="pl-lp-wrap pl-lp-stack">
          <div className="pl-lp-section-head">
            <p className="pl-lp-eyebrow">Protección lógica</p>
            <h2 className="pl-lp-h2 text-balance">Choques que el armador bloquea en automático.</h2>
          </div>

          <div className="pl-lp-card pl-lp-table-card glass-card glass-ring">
            <div
              className="pl-lp-table-scroll"
              tabIndex={0}
              role="region"
              aria-labelledby="pl-lp-conflicts-caption"
            >
              <table className="pl-lp-vs-table">
                <caption id="pl-lp-conflicts-caption">
                  Reglas de compatibilidad en el mismo partido
                </caption>
                <thead>
                  <tr>
                    <th scope="col">Selección en tu parlay</th>
                    <th scope="col">Selección que intentas sumar</th>
                    <th scope="col">Respuesta del motor</th>
                  </tr>
                </thead>
                <tbody>
                  {PARLAY_CONFLICT_EXAMPLES.map((row) => (
                    <tr key={row.firstSelection}>
                      <th scope="row">{row.firstSelection}</th>
                      <td>{row.secondSelection}</td>
                      <td>{row.rule}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </section>

      <ClosingCtaSection hasSession={hasSession} />
    </PublicSiteShell>
  );
}

export function ComunidadPageSurface({
  featuredPick,
  hasSession = false,
}: {
  featuredPick?: LandingFeaturedCommunityPick;
  hasSession?: boolean;
}): React.JSX.Element {
  const commissionPct = TIPSTER_CREATORS[0]?.commissionPct ?? 25;
  const promoFreeDays = TIPSTER_CREATORS[0]?.freeDays ?? 5;

  return (
    <PublicSiteShell hasSession={hasSession}>
      <section className="pl-lp-section pl-lp-section--top">
        <div className="pl-lp-wrap pl-lp-stack">
          <div className="pl-lp-section-head" style={{ maxWidth: 740 }}>
            <p className="pl-lp-eyebrow">Comunidad de socios</p>
            <h1 className="pl-lp-h1 pl-lp-h1--page text-balance">
              Récord calculado por PitchLab, nunca por quien publica.
            </h1>
            <p className="pl-lp-lede text-pretty">
              Solo escriben socios con su pase activo. Cada publicación queda registrada antes del partido y no acepta enlaces externos ni grupos de spam.
            </p>
            <div className="pl-lp-hero-ctas" style={{ marginTop: 8 }}>
              <a className="pl-lp-btn pl-lp-btn-primary" href={hasSession ? "/app" : "/signup"}>
                Probar 7 días gratis{" "}
                <span className="pl-lp-arr" aria-hidden="true">
                  →
                </span>
              </a>
              <a className="pl-lp-btn pl-lp-btn-ghost" href="#tipsters">
                ¿Eres tipster?
              </a>
            </div>
          </div>
        </div>
      </section>

      <section className="pl-lp-section">
        <div className="pl-lp-wrap pl-lp-stack">
          <div className="pl-lp-section-head">
            <p className="pl-lp-eyebrow">Vista previa de publicaciones</p>
            <h2 className="pl-lp-h2 text-balance">Conversación limpia, centrada en el partido.</h2>
            <p className="pl-lp-lede text-pretty">
              Las publicaciones y perfiles de abajo son ejemplos demostrativos de cómo se ve el muro de socios en PitchLab.
            </p>
          </div>

          <div className="pl-lp-panels">
            <CommunitySampleCard featuredPick={featuredPick} showLink={false} />

            <div className="pl-lp-card pl-lp-panel glass-card glass-ring">
              <div className="pl-lp-card-head">
                <p className="pl-lp-card-title">Muro de comunidad</p>
                <span className="pl-lp-pill" data-example-badge="">
                  Ejemplo
                </span>
              </div>
              <div className="pl-lp-feed-list">
                {INITIAL_SOCIAL_POSTS.slice(0, 3).map((post) => (
                  <article key={post.id} className="pl-lp-feed-item">
                    <div className="pl-lp-feed-item-head">
                      <p className="pl-lp-post-author">
                        <strong>{post.authorName}</strong>{" "}
                        <span>
                          @{post.authorHandle} · {post.roleBadge}
                        </span>
                      </p>
                      <span className="pl-lp-pill" data-example-badge="">
                        Ejemplo
                      </span>
                    </div>
                    <p className="pl-lp-post-text text-pretty">{post.body}</p>
                    <p className="pl-lp-post-stamp num">
                      {post.leagueLabel} · {post.pickBadge} · {post.verifiedRecord}
                    </p>
                  </article>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>

      <section id="tipsters" className="pl-lp-section">
        <div className="pl-lp-wrap pl-lp-stack">
          <div className="pl-lp-section-head">
            <p className="pl-lp-eyebrow">Programa Tipster Oficial</p>
            <h2 className="pl-lp-h2 text-balance">
              ¿Tienes comunidad deportiva? Publica tu récord verificado con nosotros.
            </h2>
            <p className="pl-lp-lede text-pretty">
              Los Tipsters Oficiales comparten 1 pick abierto por semana, regalan{" "}
              <span className="num">{promoFreeDays}</span> días de prueba con su código y reciben{" "}
              <span className="num">{commissionPct} %</span> de comisión recurrente por cada referido con pase activo.
            </p>
          </div>

          <div className="pl-lp-grid-3">
            {TIPSTER_CREATORS.map((creator) => (
              <article
                key={creator.handle}
                className="pl-lp-card pl-lp-tipster-card glass-card glass-ring"
              >
                <div className="pl-lp-card-head">
                  <div className="pl-lp-tipster-id">
                    <span aria-hidden="true" className="pl-lp-social-avatar">
                      {creator.avatarInitials}
                    </span>
                    <div className="pl-lp-engine-titles">
                      <p className="pl-lp-engine-name">{creator.name}</p>
                      <p className="pl-lp-post-stamp">@{creator.handle}</p>
                    </div>
                  </div>
                  <span className="pl-lp-pill" data-example-badge="">
                    Ejemplo
                  </span>
                </div>
                <p className="pl-lp-post-text text-pretty">{creator.specialty}</p>
                <p className="pl-lp-post-stamp num">
                  Unidades verificadas: <strong>{creator.verifiedUnits}</strong> · Ventaja{" "}
                  {creator.clvAvg} · {pluralEs(creator.settledCount, "pick calificado", "picks calificados")}
                </p>
              </article>
            ))}
          </div>

          <div>
            <a className="pl-lp-btn pl-lp-btn-primary" href="/signup">
              Crear cuenta y solicitar perfil Tipster{" "}
              <span className="pl-lp-arr" aria-hidden="true">
                →
              </span>
            </a>
          </div>
        </div>
      </section>

      <ClosingCtaSection hasSession={hasSession} />
    </PublicSiteShell>
  );
}

