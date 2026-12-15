import React from "react";
import type { PlatformDataset } from "../types";
import { SPACETIME_ENGINES, SPACETIME_METRICS_HEADLINE } from "../spacetime-catalog";
import { LandingMatchdayIsland } from "./LandingMatchdayIsland";
import { PricingCardIsland } from "./PricingCardIsland";
import { FaqSection } from "./LandingFaqSection";
import { ClosingCtaSection, PublicSiteShell } from "./PublicSiteShell";
import {
  buildFinishedResultItems,
  buildHeroLeagueCards,
  buildParlayDemoData,
  type LandingFinishedResultItem,
  type LandingHeroLeagueCard,
  type LandingParlayDemoData,
} from "./landing-builders";

export interface LandingSurfaceProps {
  hasSession?: boolean;
  heroCards?: readonly LandingHeroLeagueCard[];
  recentResults?: readonly LandingFinishedResultItem[];
  parlayDemo?: LandingParlayDemoData;
  dataset?: PlatformDataset;
}

const MATCH_ORDER = { NS: 0, LIVE: 1, FT: 2 };
const PHONE_SIZES = "(min-width: 1120px) 470px, (min-width: 900px) 42vw, (min-width: 520px) 360px, 82vw";
const STADIUM_SIZES = "(min-width: 1120px) 1140px, 94vw";
const HERO_BG_SIZES = "(min-width: 900px) 520px, 92vw";
const BALL_SIZES = "(min-width: 900px) 320px, (min-width: 520px) 240px, 168px";

export function LandingSurface({
  hasSession = false,
  heroCards,
  recentResults,
  parlayDemo,
  dataset,
}: LandingSurfaceProps = {}): React.JSX.Element {
  const cards = heroCards ?? (dataset ? buildHeroLeagueCards(dataset.games, dataset.leagues) : []);
  const visibleCards = cards.slice(0, 4).sort((first, second) =>
    MATCH_ORDER[first.status ?? "NS"] - MATCH_ORDER[second.status ?? "NS"],
  );
  const results = recentResults ?? (dataset ? buildFinishedResultItems(dataset.games, 4) : []);
  const parlay = parlayDemo ?? buildParlayDemoData(dataset?.games ?? []);

  return (
    <PublicSiteShell activePath="/" hasSession={hasSession} className="pl-lp--landing">
      <section id="top" className="pl-lp-wrap pl-clean-hero" aria-labelledby="pl-clean-title">
        <header className="pl-clean-hero-copy">
          <p className="pl-clean-kicker">
            <span className="pl-clean-kicker-dot" aria-hidden="true" />
            <span>Análisis deportivo con IA</span>
          </p>
          <h1 id="pl-clean-title">¿Quién gana? <em>¿Cuánto paga?</em></h1>
          <p className="pl-clean-lede">
            Probabilidades reales, lectura de Cortex IA y momio justo para cada partido antes de apostar.
          </p>
          <div className="pl-clean-actions">
            <a className="pl-lp-btn pl-lp-btn-primary" href={hasSession ? "/app" : "/signup"}>
              {hasSession ? "Ver la jornada" : "Probar 7 días gratis"} <span className="pl-lp-arr" aria-hidden="true">→</span>
            </a>
            <a href="#hoy" className="pl-lp-btn pl-lp-btn-ghost">Ver análisis <span aria-hidden="true">↓</span></a>
          </div>
          <p className="pl-lp-fine">{!hasSession && "Sin tarjeta · "}Solo para mayores de 18 años</p>
        </header>
        <div className="pl-clean-phones">
          <div className="pl-parallax-hero-bg" aria-hidden="true">
            <picture
              className="only-dark"
              style={{ inlineSize: "100%", blockSize: "100%" }}
            >
              <source
                type="image/avif"
                srcSet="/landing/parallax-stadium-bg-760w.avif 760w, /landing/parallax-stadium-bg.avif 1480w"
                sizes={HERO_BG_SIZES}
              />
              <img
                className="only-dark"
                src="/landing/parallax-stadium-bg.webp"
                srcSet="/landing/parallax-stadium-bg-760w.webp 760w, /landing/parallax-stadium-bg.webp 1480w"
                sizes={HERO_BG_SIZES}
                width={1480}
                height={833}
                fetchPriority="high"
                decoding="async"
                alt=""
              />
            </picture>
            <picture
              className="only-light"
              style={{ inlineSize: "100%", blockSize: "100%" }}
            >
              <source
                type="image/avif"
                srcSet="/landing/parallax-hero-light-640w.avif 640w, /landing/parallax-hero-light.avif 1200w"
                sizes={HERO_BG_SIZES}
              />
              <img
                className="only-light"
                src="/landing/parallax-hero-light.webp"
                srcSet="/landing/parallax-hero-light-640w.webp 640w, /landing/parallax-hero-light.webp 1200w"
                sizes={HERO_BG_SIZES}
                width={1200}
                height={900}
                fetchPriority="low"
                decoding="async"
                alt=""
              />
            </picture>
          </div>
          <div className="pl-clean-phones-grid" aria-hidden="true" />
          <picture className="pl-parallax-hero-phones">
            <source type="image/avif" srcSet="/landing/app-phones-520w.avif 520w, /landing/app-phones.avif 913w" sizes={PHONE_SIZES} />
            <img src="/landing/app-phones.webp" srcSet="/landing/app-phones-520w.webp 520w, /landing/app-phones.webp 913w" sizes={PHONE_SIZES}
              width={913} height={1000} fetchPriority="high" alt="Jornada de PitchLab y pronóstico de Pumas contra Monterrey en móvil" />
          </picture>
        </div>
      </section>

      <LandingMatchdayIsland cards={visibleCards} parlayDemo={parlay} results={results} />

      <section id="motores" className="pl-clean-section" aria-labelledby="pl-clean-method">
        <div className="pl-lp-wrap">
          <div className="pl-parallax-stage">
            <div className="pl-parallax-layer pl-parallax-layer--bg" aria-hidden="true">
              <picture style={{ display: "block", inlineSize: "100%", blockSize: "100%" }}>
                <source
                  type="image/avif"
                  srcSet="/landing/parallax-stadium-bg-760w.avif 760w, /landing/parallax-stadium-bg.avif 1480w"
                  sizes={STADIUM_SIZES}
                />
                <img
                  src="/landing/parallax-stadium-bg.webp"
                  srcSet="/landing/parallax-stadium-bg-760w.webp 760w, /landing/parallax-stadium-bg.webp 1480w"
                  sizes={STADIUM_SIZES}
                  width={1480}
                  height={833}
                  loading="lazy"
                  decoding="async"
                  alt=""
                />
              </picture>
            </div>
            <div className="pl-parallax-scrim" aria-hidden="true" />
            <div className="pl-parallax-layer pl-parallax-layer--ball" aria-hidden="true">
              <img
                src="/landing/parallax-ball-fg.webp"
                srcSet="/landing/parallax-ball-fg-360w.webp 360w, /landing/parallax-ball-fg.webp 640w"
                sizes={BALL_SIZES}
                width={640}
                height={643}
                loading="lazy"
                decoding="async"
                alt=""
              />
            </div>
            <div className="pl-parallax-layer pl-parallax-layer--copy">
              <p className="pl-parallax-kicker">Del estadio a los números</p>
              <p className="pl-parallax-title">
                Cinco motores leyendo cada jornada antes del silbatazo.
              </p>
              <ul className="pl-parallax-pills num">
                <li>{SPACETIME_METRICS_HEADLINE.historicalMatches} partidos</li>
                <li>{SPACETIME_METRICS_HEADLINE.variablesPerMatch} variables</li>
                <li>5 motores propios</li>
              </ul>
            </div>
          </div>
        </div>
        <div className="pl-lp-wrap pl-clean-method-grid">
          <header className="pl-clean-heading">
            <h2 id="pl-clean-method">¿De dónde sale el pronóstico?</h2>
            <p>PitchLab compara el rendimiento de los equipos en casa y de visita. Cortex IA explica qué pesa más en el partido, desde la forma reciente hasta las bajas confirmadas.</p>
            <dl className="pl-clean-metrics">
              <div><dt>Partidos históricos</dt><dd className="num">{SPACETIME_METRICS_HEADLINE.historicalMatches}</dd></div>
              <div><dt>Partidos de prueba</dt><dd className="num">{SPACETIME_METRICS_HEADLINE.holdoutTestMatches}</dd></div>
            </dl>
            <p>Para medir la precisión usamos partidos que no formaron parte del entrenamiento.</p>
            <a href="/resultados">Ver el historial de pronósticos <span aria-hidden="true">→</span></a>
          </header>
          <div className="pl-clean-engines">
            <div className="pl-clean-engines-head">
              <h3>Qué analiza cada motor</h3>
              <span className="pl-clean-engines-count num">5 motores</span>
            </div>
            <dl>
              {SPACETIME_ENGINES.map((engine) => (
                <div key={engine.key}>
                  <dt>
                    <span className="pl-clean-engine-mono" data-engine={engine.key} aria-hidden="true">{engine.mono}</span>
                    <span>{engine.shortName}</span>
                  </dt>
                  <dd>{engine.roleLabel}</dd>
                </div>
              ))}
            </dl>
            <a href="/motores">Ver metodología <span className="pl-lp-arr" aria-hidden="true">→</span></a>
          </div>
        </div>
      </section>

      <section id="precio" className="pl-clean-section" aria-labelledby="pl-clean-pricing">
        <div className="pl-lp-wrap pl-clean-pricing">
          <header className="pl-clean-heading">
            <h2 id="pl-clean-pricing">Planes y precios</h2>
            <p>Precios en MXN con IVA incluido.</p>
          </header>
          <PricingCardIsland layout="landing" hasSession={hasSession} />
        </div>
      </section>

      <FaqSection variant="landing" />
      <ClosingCtaSection variant="banner" hasSession={hasSession} />
    </PublicSiteShell>
  );
}
