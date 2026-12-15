import { Writable } from "node:stream";
import type React from "react";
import { renderToPipeableStream, renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { asLeagueId } from "@pitchlab/contracts";
import { clearClientJsonCache, writeClientJsonCache } from "../src/platform/hooks/useClientJsonCache";
import { PlatformProvider } from "../src/platform/platform-provider";
import { CommandPaletteModal } from "../src/platform/components/PlatformOverlays";
import { ClubLayoutShell } from "../src/platform/components/ShellChrome";
import { STORY_DATASET } from "../src/platform/story-fixtures";

async function renderHtmlAsync(element: React.ReactElement): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    const writable = new Writable({
      write(chunk, _enc, cb) {
        chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
        cb();
      },
    });
    const { pipe } = renderToPipeableStream(element, {
      onAllReady() {
        pipe(writable);
      },
      onError(err) {
        reject(err);
      },
    });
    writable.on("finish", () =>
      resolve(Buffer.concat(chunks).toString("utf8").replace(/<!--\s*-->/g, "")),
    );
    writable.on("error", reject);
  });
}

describe("ClubLayoutShell header navigation", () => {
  it("renderiza la barra superior limpia de 5 pestañas primarias sin aside lateral ni mega-menú", () => {
    const html = renderToStaticMarkup(
      <PlatformProvider dataset={STORY_DATASET} initialRole="member">
        <ClubLayoutShell activePath="/app">
          <div>Contenido principal</div>
        </ClubLayoutShell>
      </PlatformProvider>,
    );

    expect(html).not.toContain('class="app-rail');
    expect(html).not.toContain("app-rail");
    expect(html).toContain("pl-header-nav");
    expect(html).toContain("pl-header-nav-bar");
    expect(html).toContain("pl-header-nav-label");
    expect(html).not.toContain("pl-header-nav-overlay");
    expect(html).not.toContain("rail-group-toggle");
    expect(html).not.toContain('data-nav-group="explore"');
    expect(html).not.toContain("pl-header-nav-ligas");
    expect(html).toContain(">Hoy<");
    expect(html).toContain(">Picks<");
    expect(html).toContain(">Parlays<");
    expect(html).toContain(">Comunidad<");
    expect(html).toContain(">Mi récord<");
    expect(html).toContain('href="/app"');
    expect(html).toContain('href="/app/picks"');
    expect(html).toContain('href="/app/parlays"');
    expect(html).toContain('href="/app/social"');
    expect(html).toContain('href="/app/lab"');
    expect(html).toContain('aria-label="PitchLab Inicio"');
    expect(html).not.toContain('href="/" aria-label="PitchLab Inicio"');
    expect(html).not.toContain('aria-label="Simulador de rol"');
    expect(html).not.toContain("data-role-option");
  });

  it("oculta la tira de deportes en vistas de liga y activa Picks en sus sub-rutas", () => {
    const firstLeague = STORY_DATASET.leagues[0]!;
    const href = `/app/${firstLeague.league}`;
    const leagueHtml = renderToStaticMarkup(
      <PlatformProvider dataset={STORY_DATASET} initialRole="member">
        <ClubLayoutShell activePath={href}>
          <div>Vista liga</div>
        </ClubLayoutShell>
      </PlatformProvider>,
    );
    expect(leagueHtml).not.toContain("pl-header-sportband");

    const picksSubHtml = renderToStaticMarkup(
      <PlatformProvider dataset={STORY_DATASET} initialRole="member">
        <ClubLayoutShell activePath="/app/momios">
          <div>Vista momios</div>
        </ClubLayoutShell>
      </PlatformProvider>,
    );
    expect(picksSubHtml).toContain('href="/app/picks" aria-current="page" data-active="true"');
  });

  it("muestra la tira de deportes en el header solo en /app y la oculta en partido o jugador", async () => {
    const homeHtml = await renderHtmlAsync(
      <PlatformProvider dataset={STORY_DATASET} initialRole="member">
        <ClubLayoutShell activePath="/app">
          <div>Inicio</div>
        </ClubLayoutShell>
      </PlatformProvider>,
    );
    expect(homeHtml).toContain("pl-header-sportband");
    expect(homeHtml).not.toContain('aria-label="Ligas rápidas móvil"');
    expect(homeHtml).toContain('data-sport-filter="all"');
    expect(homeHtml).toContain('data-sport-filter="futbol"');
    expect(homeHtml).toContain('data-sport-filter="mlb"');

    for (const hiddenPath of [
      "/app/liga-mx/games/match-123",
      "/app/player/henry-martin",
      "/app/team/america",
      "/app/parlays",
    ]) {
      const subHtml = renderToStaticMarkup(
        <PlatformProvider dataset={STORY_DATASET} initialRole="member">
          <ClubLayoutShell activePath={hiddenPath}>
            <div>Vista secundaria</div>
          </ClubLayoutShell>
        </PlatformProvider>,
      );
      expect(subHtml).not.toContain("pl-header-sportband");
      expect(subHtml).not.toContain("pl-astro-sports");
      expect(subHtml).not.toContain('aria-label="Ligas rápidas móvil"');
      expect(subHtml).not.toContain("pl-mobile-league-strip");
    }
  });

  it("renderiza CommandPaletteModal con el estilo sólido PitchLab (tokens oscuros sólidos), sin glass-ring ni texto @tipster", () => {
    const closedHtml = renderToStaticMarkup(
      <PlatformProvider dataset={STORY_DATASET} initialRole="member">
        <CommandPaletteModal />
      </PlatformProvider>,
    );
    expect(closedHtml).toBe("");

    const openHtml = renderToStaticMarkup(
      <PlatformProvider dataset={STORY_DATASET} initialRole="member" initialCmdkOpen>
        <CommandPaletteModal />
      </PlatformProvider>,
    );
    expect(openHtml).toContain("pl-cmd-dialog");
    expect(openHtml).toContain("pl-cmd-shell");
    expect(openHtml).toContain("pl-cmd-searchbox");
    expect(openHtml).toContain("pl-cmd-results");
    expect(openHtml).toContain("pl-cmd-league-tile");
    expect(openHtml).toContain('placeholder="Buscar en PitchLab"');
    expect(openHtml).toMatch(/maxlength="80"/i);
    expect(openHtml).not.toContain("glass-ring--featured");
    expect(openHtml).not.toContain("@tipster");
    expect(openHtml).toContain('>Cerrar</span>');
    expect(openHtml).not.toContain('aria-label="Cerrar buscador"');
    expect(openHtml).toContain("Ligas oficiales");
    expect(openHtml).toContain("1 juego");
    expect(openHtml).not.toContain("1 juegos");

    const filteredHtml = renderToStaticMarkup(
      <PlatformProvider dataset={STORY_DATASET} initialRole="member" initialCmdkOpen>
        <CommandPaletteModal initialQuery="Monterrey" />
      </PlatformProvider>,
    );
    expect(filteredHtml).toContain("Equipos y selecciones");
    expect(filteredHtml).toContain('aria-label="Limpiar búsqueda"');

    const emptyHtml = renderToStaticMarkup(
      <PlatformProvider dataset={STORY_DATASET} initialRole="member" initialCmdkOpen>
        <CommandPaletteModal initialQuery="ClubInexistenteXYZ" />
      </PlatformProvider>,
    );
    expect(emptyHtml).toContain("pl-cmd-empty");
    expect(emptyHtml).toContain("Buscando");
    expect(emptyHtml).not.toContain("Sin coincidencias");
  });

  it("limita las sugerencias iniciales sin excluir ligas del índice de búsqueda", () => {
    const leagues = (["liga-mx", "nba", "nfl", "mlb", "nhl", "laliga", "serie-a"] as const).map((league) => ({
      ...STORY_DATASET.leagues[0]!, league: asLeagueId(league), label: league === "serie-a" ? "Calcio" : league,
    }));
    const render = (query: string) => renderToStaticMarkup(
      <PlatformProvider dataset={{ ...STORY_DATASET, leagues }} initialRole="member" initialCmdkOpen>
        <CommandPaletteModal initialQuery={query} />
      </PlatformProvider>,
    );
    expect(render("").match(/pl-cmd-league-tile/g)).toHaveLength(6);
    expect(render("calcio")).toContain('href="/app/serie-a"');
  });

  it("reutiliza solo los resultados de la consulta y sesión actuales y descarta destinos externos", () => {
    const render = (query: string, role: "visitor" | "member") => renderToStaticMarkup(
      <PlatformProvider dataset={STORY_DATASET} initialRole={role} initialCmdkOpen>
        <CommandPaletteModal initialQuery={query} />
      </PlatformProvider>,
    );
    const player = {
      id: "p1", name: "Alonso", teamName: "Monterrey", leagueLabel: "Liga MX",
      positionLabel: "Defensa", href: "/app/liga-mx/p/alonso",
    };
    try {
      writeClientJsonCache("/api/search/players?q=alon&limit=6", {
        items: [player, { ...player, id: "p2", name: "Destino externo", href: "https://example.org" }],
      }, { viewerScope: "member:anon:0" });
      const html = render(" AlOn ", "member");
      expect(html).toContain(player.href);
      expect(html).not.toContain("Destino externo");
      expect(render("alberto", "member")).not.toContain(player.href);
      expect(render("alon", "visitor")).not.toContain(player.href);
    } finally {
      clearClientJsonCache();
    }
  });

  it("muestra exactamente las 5 pestañas primarias en el dock móvil sin botón ni hoja Explorar", () => {
    const html = renderToStaticMarkup(
      <PlatformProvider dataset={STORY_DATASET} initialRole="member">
        <ClubLayoutShell activePath="/app">
          <div>Contenido</div>
        </ClubLayoutShell>
      </PlatformProvider>,
    );

    expect(html).not.toContain("data-mobile-more-trigger");
    expect(html).not.toContain(">Explorar<");
    expect(html).not.toContain(">Más<");
    expect(html).not.toContain("pl-header-overlay-emblem-ph");
    expect(html).not.toContain("Parlays (");
  });

  it("mantiene las ligas accesibles desde CommandPaletteModal al entrar directo a /app/[league]", () => {
    const activeSlugs = [
      "premier-league",
      "laliga",
      "bundesliga",
      "serie-a",
      "ligue-1",
      "champions-league",
      "liga-mx",
    ] as const;
    const templateLeague = STORY_DATASET.leagues[0]!;
    const deferredLeagues = activeSlugs.map((slug) => ({
      ...templateLeague,
      league: asLeagueId(slug),
      label: slug,
      totalGames: 20,
      upcomingCount: 10,
      finishedCount: 10,
      activeInWindow: true,
      standings: [],
    }));
    const scopedDataset = {
      ...STORY_DATASET,
      leagues: deferredLeagues,
    };

    const html = renderToStaticMarkup(
      <PlatformProvider dataset={scopedDataset} initialRole="member" initialCmdkOpen>
        <CommandPaletteModal initialQuery="premier" />
      </PlatformProvider>,
    );
    expect(html).toContain('href="/app/premier-league"');
  });
});
