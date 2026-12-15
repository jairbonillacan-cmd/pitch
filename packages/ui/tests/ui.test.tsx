import { describe, it, expect } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import {
  Button,
  Tag,
  ThemeToggle,
  Panel,
  BrandLogo,
  EmblemSurfaceProvider,
  LeagueBadge,
  TeamBadge,
  ProbSplit,
} from "../src/index";

describe("@pitchlab/ui components", () => {
  it("renders primitives cleanly", () => {
    const html = renderToStaticMarkup(
      <div>
        <Button>Entrar</Button>
        <Panel>Contenido</Panel>
        <BrandLogo variant="horizontal" />
      </div>,
    );
    expect(html).toContain('data-slot="button"');
    expect(html).toContain("bg-primary");
  });

  it("renders Tag and ThemeToggle with expected slots and theme icons", () => {
    const tag = renderToStaticMarkup(
      <Tag variant="info" dot>
        Beta
      </Tag>,
    );
    const toggle = renderToStaticMarkup(<ThemeToggle />);

    expect(tag).toContain('data-slot="badge"');
    expect(tag).toContain('data-variant="pill-info"');
    expect(tag).toContain('class="dot"');
    expect(toggle).toContain('data-slot="button"');
    expect(toggle).toContain('data-theme-toggle=""');
    expect(toggle).toContain("min-h-11 min-w-11");
    expect(toggle).toContain("moon");
    expect(toggle).toContain("sun");
  });

  it("renders ProbSplit cleanly without leaking internal model names", () => {
    const outcomes = [
      { key: "home" as const, label: "Arsenal", probability: 0.453, fairOdds: { decimal: 2.21, american: 121 } },
      { key: "draw" as const, label: "Empate", probability: 0.258, fairOdds: { decimal: 3.88, american: 288 } },
      { key: "away" as const, label: "Chelsea", probability: 0.289, fairOdds: { decimal: 3.46, american: 246 } },
    ];
    const html = renderToStaticMarkup(<ProbSplit outcomes={outcomes} />);
    expect(html).toContain("Arsenal");
    expect(html.toLowerCase()).not.toContain("dixon");
  });

  it("renders Bzzoiro crests only inside /app surface, with lazy/no-referrer attributes and initials fallback", () => {
    const publicHtml = renderToStaticMarkup(
      <div>
        <TeamBadge
          league="premier-league"
          slug="arsenal"
          name="Arsenal"
          logoUrl="https://sports.bzzoiro.com/img/team/18/?bg=transparent"
          size={36}
          decorative={false}
        />
        <LeagueBadge
          league="premier-league"
          label="Premier League"
          logoUrl="https://sports.bzzoiro.com/img/league/1/?bg=transparent"
          size={24}
        />
        <TeamBadge league="nba" slug="los-angeles-lakers" name="Lakers" size={36} />
      </div>,
    );
    expect(publicHtml).toContain('data-emblem-source="editorial"');
    expect(publicHtml).toContain('src="/brand/sports/premier-league/r2/svg/arsenal.svg"');
    expect(publicHtml).toContain('src="/brand/sports/premier-league/r2/svg/premier-league.svg"');
    expect(publicHtml).toContain("badge-fallback");
    expect(publicHtml).not.toContain("sports.bzzoiro.com");

    const appHtml = renderToStaticMarkup(
      <EmblemSurfaceProvider surface="app">
        <div>
          <TeamBadge league="premier-league" slug="arsenal" name="Arsenal" size={36} decorative={false} />
          <TeamBadge
            league="liga-mx"
            slug="club-promocion"
            name="Club Promoción"
            logoUrl="https://sports.bzzoiro.com/img/team/7777/?bg=transparent"
            size={40}
            decorative={false}
          />
          <LeagueBadge
            league="liga-mx"
            label="Liga MX"
            logoUrl="https://sports.bzzoiro.com/img/league/154/?bg=transparent"
            size={28}
          />
          <LeagueBadge league="ligue-1" label="Ligue 1" size={20} />
          <TeamBadge league="nba" slug="los-angeles-lakers" name="Lakers" size={36} />
        </div>
      </EmblemSurfaceProvider>,
    );
    expect(appHtml).toContain('data-emblem-source="external"');
    expect(appHtml).not.toContain('data-emblem-source="bzzoiro"');
    expect(appHtml).toContain('data-emblem-kind="league" data-emblem-source="external" data-emblem-league="ligue-1"');
    expect(appHtml).toContain('src="https://sports.bzzoiro.com/img/league/6/?bg=transparent"');
    expect(appHtml).toContain('src="https://sports.bzzoiro.com/img/team/18/?bg=transparent"');
    expect(appHtml).toContain('src="https://sports.bzzoiro.com/img/team/7777/?bg=transparent"');
    expect(appHtml).toContain('src="https://sports.bzzoiro.com/img/league/154/?bg=transparent"');
    expect(appHtml).toContain('src="https://sports.bzzoiro.com/img/basketball/team/13/?bg=transparent"');
    expect(appHtml).toContain('loading="lazy"');
    expect(appHtml).toContain('decoding="async"');
    expect(appHtml).toContain('referrerPolicy="no-referrer"');
    expect(appHtml).toContain('width="36"');
    expect(appHtml).toContain('height="36"');
    expect(appHtml).toContain('alt="Arsenal"');

    const localHtml = renderToStaticMarkup(
      <EmblemSurfaceProvider surface="app">
        <div>
          <TeamBadge league="premier-league" slug="arsenal" name="Arsenal" size={36} editorialOnly />
          <TeamBadge league="nfl" slug="kansas-city-chiefs" name="Chiefs" size={36} />
          <LeagueBadge league="nfl" label="NFL" size={24} />
          <TeamBadge league="nhl" slug="boston-bruins" name="Bruins" size={36} />
          <LeagueBadge league="nhl" label="NHL" size={24} />
          <TeamBadge league="mlb" slug="new-york-yankees" name="Yankees" size={36} />
        </div>
      </EmblemSurfaceProvider>,
    );
    expect(localHtml).toContain('src="/brand/sports/premier-league/r2/svg/arsenal.svg"');
    expect(localHtml).toContain('src="/brand/official/nfl/kansas-city-chiefs.png"');
    expect(localHtml).toContain('src="/brand/official/nfl/nfl.png"');
    expect(localHtml).toContain('src="/brand/official/nhl/boston-bruins.png"');
    expect(localHtml).toContain('src="/brand/official/nhl/nhl.png"');
    expect(localHtml).toContain('src="/brand/official/mlb/new-york-yankees.png"');
    expect(localHtml).not.toContain("sports.bzzoiro.com");

    const fallbackHtml = renderToStaticMarkup(
      <EmblemSurfaceProvider surface="app">
        <div>
          <TeamBadge league="premier-league" slug="club-inexistente" name="Club Prueba" size={36} />
          <TeamBadge league="premier-league" slug="arsenal" name="Arsenal" logoUrl={null} size={36} />
          <LeagueBadge league="premier-league" label="Premier League" logoUrl={null} size={28} />
        </div>
      </EmblemSurfaceProvider>,
    );
    expect(fallbackHtml).toContain("badge-fallback");
    expect(fallbackHtml).toContain(">CP<");
    expect(fallbackHtml).toContain(">ARS<");
    expect(fallbackHtml).toContain(">PL<");
    expect(fallbackHtml).not.toContain("<img");
  });
});
