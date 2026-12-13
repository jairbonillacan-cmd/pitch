import React from "react";
import { asLeagueId, asMarketKey, type MatchAnalysis } from "@pitchlab/contracts";
import { Button } from "./components/ui/button";
import {
  Tag,
  Panel,
  Notice,
  Field,
  Mascot,
  BrandLogo,
  Skeleton,
  EmptyState,
  ErrorState,
} from "./primitives";
import {
  EmblemSurfaceProvider,
  TeamBadge,
  LeagueBadge,
  PBar,
  ProbBar,
  ProbSplit,
  Freshness,
  MatchCard,
  MarketTable,
  OddsCompare,
  CalcTrace,
  FactorsList,
} from "./sports";
import {
  FloatingNav,
  PublicFooter,
  PinPad,
  AnalysisDialog,
} from "./shells";
import { DashboardLoading } from "./dashboard-loading";

export default {
  title: "PitchLab/D1 Design System",
};

const sampleMatch: MatchAnalysis = {
  id: "epl-ars-che",
  league: asLeagueId("premier-league"),
  leagueLabel: "Premier League",
  sport: "football",
  round: "Jornada 11",
  day: "2026-11-08",
  dayLabel: "domingo, 8 de noviembre",
  kickoffUtc: "2026-11-08T16:30:00Z",
  kickoffLocal: "16:30",
  venue: "Emirates Stadium",
  status: "NS",
  home: {
    code: "ARS",
    slug: "arsenal",
    name: "Arsenal",
    shortName: "ARS",
    record: "Ataque 1.54 · Defensa 0.90",
  },
  away: {
    code: "CHE",
    slug: "chelsea",
    name: "Chelsea",
    shortName: "CHE",
    record: "Ataque 1.24 · Defensa 1.12",
  },
  outcomes: [
    {
      key: "home",
      label: "Arsenal",
      probability: 0.453,
      fairOdds: { decimal: 2.21, american: 121 },
    },
    {
      key: "draw",
      label: "Empate",
      probability: 0.258,
      fairOdds: { decimal: 3.88, american: 288 },
    },
    {
      key: "away",
      label: "Chelsea",
      probability: 0.289,
      fairOdds: { decimal: 3.46, american: 246 },
    },
  ],
  projection: {
    home: 1.72,
    away: 1.38,
    total: 3.1,
    margin: 0.34,
  },
  x12: [0.453, 0.258, 0.289],
  marketGroups: [
    {
      group: "Resultado",
      rows: [
        {
          market: asMarketKey("h2h"),
          selection: "home",
          label: "Arsenal",
          p: 0.453,
          fairOdds: 2.21,
        },
        {
          market: asMarketKey("h2h"),
          selection: "draw",
          label: "Empate",
          p: 0.258,
          fairOdds: 3.88,
        },
        {
          market: asMarketKey("h2h"),
          selection: "away",
          label: "Chelsea",
          p: 0.289,
          fairOdds: 3.46,
        },
      ],
    },
    {
      group: "Goles totales",
      rows: [
        {
          market: asMarketKey("totals"),
          selection: "over_2_5",
          label: "Más de 2.5 goles",
          p: 0.592,
          fairOdds: 1.69,
        },
        {
          market: asMarketKey("totals"),
          selection: "under_2_5",
          label: "Menos de 2.5 goles",
          p: 0.408,
          fairOdds: 2.45,
        },
      ],
    },
  ],
  mostLikelyScore: { home: 1, away: 1, p: 0.118 },
  factors: [
    {
      label: "Goles esperados",
      impact: "1.72 vs 1.38",
      detail: "Emirates Stadium",
    },
    {
      label: "Ataque local vs defensa",
      impact: "1.54 × 1.12",
      detail: "Media de liga 1.42 goles",
    },
  ],
  trace: [
    { step: "Paso 1", value: "Arsenal (1.54 / 0.90) · Chelsea (1.24 / 1.12)" },
    { step: "Paso 2", value: "Goles esperados: 1.72 local · 1.38 visitante" },
  ],
  steps: [
    "Arsenal (1.54 / 0.90) · Chelsea (1.24 / 1.12)",
    "Goles esperados: 1.72 local · 1.38 visitante",
    "Matriz de 64 marcadores (0–7 goles) con ajuste de marcadores bajos",
    "Resultado: 45.3 % · Empate 25.8 % · 28.9 %",
  ],
  updatedAt: "8 nov 2026, 16:54",
};

export const Primitives = () => (
  <div style={{ display: "grid", gap: "16px", padding: "24px", maxWidth: "680px" }}>
    <BrandLogo variant="horizontal" />
    <div style={{ display: "flex", gap: "12px", flexWrap: "wrap" }}>
      <Button>Acción primaria</Button>
      <Button variant="outline">Contorno</Button>
      <Button variant="secondary">Secundaria</Button>
      <Button variant="ghost">Fantasma</Button>
    </div>
    <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
      <Tag variant="ok" dot>
        Activo
      </Tag>
      <Tag variant="info" dot>
        Beta privada
      </Tag>
      <Tag variant="model" dot>
        Modelo PitchLab · en validación
      </Tag>
      <Tag variant="demo">Demo</Tag>
    </div>
    <Panel style={{ padding: "16px" }}>
      <p style={{ margin: 0 }}>Panel base con tokens de superficie D1.</p>
    </Panel>
    <Notice>
      Las cuentas abren pronto. Mientras tanto, la beta es solo con código de socio.
    </Notice>
    <Field id="email" label="Correo" placeholder="tu@correo.com" />
    <Mascot edition="radar" size={140} />
    <Skeleton width="200px" height="16px" />
    <EmptyState />
    <ErrorState />
  </div>
);

export const BarsAndSplits = () => (
  <div style={{ display: "grid", gap: "20px", padding: "24px", maxWidth: "560px" }}>
    <PBar p={0.584} lead />
    <PBar p={0.258} />
    <ProbBar outcomes={sampleMatch.outcomes} />
    <ProbSplit outcomes={sampleMatch.outcomes} />
    <Freshness generatedAt="2026-11-08T16:54:00Z" />
  </div>
);

export const MatchCardStory = () => (
  <div style={{ maxWidth: "380px", padding: "24px" }}>
    <MatchCard match={sampleMatch} />
  </div>
);

export const MarketTableAndCompare = () => (
  <div style={{ display: "grid", gap: "24px", padding: "24px", maxWidth: "720px" }}>
    <MarketTable
      outcomes={sampleMatch.outcomes}
      groups={sampleMatch.marketGroups}
      selectedKey="Resultado:Arsenal"
    />
    <OddsCompare marketLabel="Arsenal" modelProb={0.453} />
    <FactorsList factors={sampleMatch.factors} />
    <CalcTrace trace={sampleMatch.trace} />
  </div>
);

export const NavigationAndFooter = () => (
  <div style={{ minHeight: "360px", paddingTop: "96px" }}>
    <FloatingNav activeAuthRoute="landing" />
    <PublicFooter />
  </div>
);

const BadgesRow = () => (
  <div style={{ display: "grid", gap: "20px", padding: "24px" }}>
    <EmblemSurfaceProvider surface="app">
      <div style={{ display: "grid", gap: "10px" }}>
        <strong style={{ fontSize: "13px", opacity: 0.78 }}>
          En /app · Con escudo externo verificado + NFL local
        </strong>
        <div style={{ display: "flex", flexWrap: "wrap", gap: "16px", alignItems: "center" }}>
          <LeagueBadge
            league="liga-mx"
            label="Liga MX"
            logoUrl="https://sports.bzzoiro.com/img/league/154/?bg=transparent"
            size={44}
          />
          <LeagueBadge
            league="premier-league"
            label="Premier League"
            logoUrl="https://sports.bzzoiro.com/img/league/1/?bg=transparent"
            size={44}
          />
          <LeagueBadge league="nfl" label="NFL" size={44} />
          <TeamBadge league="premier-league" slug="arsenal" name="Arsenal" size={40} decorative={false} />
          <TeamBadge league="serie-a" slug="juventus" name="Juventus" size={40} decorative={false} />
          <TeamBadge league="liga-mx" slug="monterrey" name="Monterrey" size={40} decorative={false} />
          <TeamBadge league="liga-mx" slug="queretaro" name="Querétaro" size={40} decorative={false} />
          <TeamBadge league="nba" slug="los-angeles-lakers" name="Lakers" size={40} decorative={false} />
          <TeamBadge league="nfl" slug="kansas-city-chiefs" name="Chiefs" size={40} decorative={false} />
        </div>
      </div>

      <div style={{ display: "grid", gap: "10px" }}>
        <strong style={{ fontSize: "13px", opacity: 0.78 }}>
          En /app · Sin escudo (logoUrl null o club sin mapa → iniciales)
        </strong>
        <div style={{ display: "flex", flexWrap: "wrap", gap: "16px", alignItems: "center" }}>
          <LeagueBadge league="premier-league" label="Premier League" logoUrl={null} size={44} />
          <LeagueBadge league="liga-mx" label="Liga MX" logoUrl="" size={44} />
          <TeamBadge league="liga-mx" slug="sin-logo" name="Club Deportivo" logoUrl={null} size={40} />
          <TeamBadge league="premier-league" slug="club-inexistente" name="Sin Escudo" size={40} />
          <TeamBadge league="nba" slug="equipo-nuevo" name="Nuevo Club" logoUrl={null} size={40} />
        </div>
      </div>

      <div style={{ display: "grid", gap: "10px" }}>
        <strong style={{ fontSize: "13px", opacity: 0.78 }}>
          En /app · Escudo local o iniciales si la imagen falla o tarda más de tres segundos
        </strong>
        <div style={{ display: "flex", flexWrap: "wrap", gap: "16px", alignItems: "center" }}>
          <LeagueBadge
            league="liga-mx"
            label="Liga MX"
            editorialOnly
            size={44}
          />
          <LeagueBadge
            league="bundesliga"
            label="Bundesliga Rota"
            logoUrl="/_escudo-roto-demo.png"
            size={44}
          />
          <TeamBadge
            league="liga-mx"
            slug="imagen-rota"
            name="Imagen Rota"
            logoUrl="/_escudo-roto-demo.png"
            size={40}
          />
          <TeamBadge
            league="premier-league"
            slug="bzzoiro-vacio"
            name="Respuesta Vacía"
            logoUrl="https://sports.bzzoiro.com/img/team/0/?bg=transparent"
            size={40}
          />
        </div>
      </div>
    </EmblemSurfaceProvider>

    <EmblemSurfaceProvider surface="public">
      <div style={{ display: "grid", gap: "10px" }}>
        <strong style={{ fontSize: "13px", opacity: 0.78 }}>
          Landing y público · Solo emblemas e iniciales locales
        </strong>
        <div style={{ display: "flex", flexWrap: "wrap", gap: "16px", alignItems: "center" }}>
          <LeagueBadge league="liga-mx" label="Liga MX" size={44} />
          <LeagueBadge league="premier-league" label="Premier League" size={44} />
          <TeamBadge league="premier-league" slug="arsenal" name="Arsenal" size={40} />
          <TeamBadge league="nba" slug="los-angeles-lakers" name="Lakers" size={40} />
        </div>
      </div>
    </EmblemSurfaceProvider>
  </div>
);

export const BadgesShowcase = () => <BadgesRow />;

export const BadgesShowcaseDark = () => (
  <div
    data-theme="dark"
    style={{ background: "var(--background-primary)", color: "var(--text-primary)", borderRadius: "16px" }}
  >
    <BadgesRow />
  </div>
);

export const BadgesShowcaseLight = () => (
  <div
    data-theme="light"
    style={{ background: "var(--background-primary)", color: "var(--text-primary)", borderRadius: "16px" }}
  >
    <BadgesRow />
  </div>
);

export const ClubEscudosEstadosDark = BadgesShowcaseDark;
export const ClubEscudosEstadosLight = BadgesShowcaseLight;

export const PinPadDialog = () => {
  const [entered, setEntered] = React.useState(false);
  if (entered) {
    return (
      <div className="dashboard-entry-overlay">
        <DashboardLoading confirmed />
      </div>
    );
  }
  return (
    <PinPad
      open
      onClose={() => setEntered(false)}
      onSubmitPin={async (code) =>
        code === "2026"
          ? { ok: true, continueToApp: () => setEntered(true) }
          : { ok: false, error: "Ese código no es. Revisa con quien te invitó." }
      }
    />
  );
};

export const AnalysisModalResult = () => (
  <AnalysisDialog
    match={sampleMatch}
    open
    skipTrace
    onClose={() => {}}
  />
);
