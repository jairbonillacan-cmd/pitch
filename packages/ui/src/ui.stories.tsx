import type { OutcomeMarket } from "@pitchlab/contracts";
import { Button } from "./components/ui/button";
import { BrandLogo, Panel, Tag, ThemeToggle } from "./primitives";
import {
  EmblemSurfaceProvider,
  LeagueBadge,
  PBar,
  ProbBar,
  ProbSplit,
  TeamBadge,
} from "./sports-badges";

export default {
  title: "PitchLab/D1 Design System",
};

const sampleOutcomes: OutcomeMarket[] = [
  { key: "home", label: "Arsenal", probability: 0.453, fairOdds: { decimal: 2.21, american: 121 } },
  { key: "draw", label: "Empate", probability: 0.258, fairOdds: { decimal: 3.88, american: 288 } },
  { key: "away", label: "Chelsea", probability: 0.289, fairOdds: { decimal: 3.46, american: 246 } },
];

export const Primitives = () => (
  <div style={{ display: "grid", gap: "16px", padding: "24px", maxWidth: "680px" }}>
    <BrandLogo variant="horizontal" />
    <div style={{ display: "flex", gap: "12px", flexWrap: "wrap", alignItems: "center" }}>
      <Button>Acción primaria</Button>
      <Button variant="outline">Contorno</Button>
      <Button variant="secondary">Secundaria</Button>
      <Button variant="ghost">Fantasma</Button>
      <ThemeToggle />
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
      <p style={{ margin: 0 }}>Panel base con tokens de superficie.</p>
    </Panel>
  </div>
);

export const BarsAndSplits = () => (
  <div style={{ display: "grid", gap: "20px", padding: "24px", maxWidth: "560px" }}>
    <PBar p={0.584} lead />
    <PBar p={0.258} />
    <ProbBar outcomes={sampleOutcomes} />
    <ProbSplit outcomes={sampleOutcomes} />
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
          <LeagueBadge league="liga-mx" label="Liga MX" editorialOnly size={44} />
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
