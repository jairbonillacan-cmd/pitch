import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { JournalEntry, ParlayLeg, ViewerRole } from "../src/platform/types";
import type { ViewerIdentity } from "../src/platform/platform-storage";
import { STORY_DATASET } from "../src/platform/story-fixtures";

const THIS_DIR = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(THIS_DIR, "../../..");

const stateOverrides = vi.hoisted(() => ({
  journal: null as JournalEntry[] | null,
  parlayLegs: null as ParlayLeg[] | null,
}));

vi.mock("../src/platform/platform-provider", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../src/platform/platform-provider")>();
  return {
    ...actual,
    useJournalEntries: () => stateOverrides.journal ?? actual.useJournalEntries(),
    useParlayState: () => {
      const base = actual.useParlayState();
      if (!stateOverrides.parlayLegs) return base;
      return {
        ...base,
        parlayLegs: stateOverrides.parlayLegs,
      };
    },
  };
});

import { PlatformProvider } from "../src/platform/platform-provider";
import { CommandPaletteModal } from "../src/platform/components/CommandPaletteModal";
import { ClubLayoutShell, ProfileMenuBody } from "../src/platform/components/ShellChrome";

function extractSection(html: string, marker: string, closingTag: string): string {
  const start = html.indexOf(marker);
  if (start === -1) return "";
  const end = html.indexOf(closingTag, start);
  return end === -1 ? html.slice(start) : html.slice(start, end + closingTag.length);
}

function renderShell(
  activePath: string,
  options?: {
    role?: ViewerRole;
    viewerIdentity?: ViewerIdentity | null;
    allowRoleSimulation?: boolean;
  },
): string {
  return renderToStaticMarkup(
    <PlatformProvider
      dataset={STORY_DATASET}
      initialRole={options?.role ?? "member"}
      viewerIdentity={options?.viewerIdentity ?? null}
      allowRoleSimulation={options?.allowRoleSimulation ?? false}
    >
      <ClubLayoutShell activePath={activePath}>
        <div>Contenido</div>
      </ClubLayoutShell>
    </PlatformProvider>,
  );
}

function renderCmdk(options?: {
  role?: ViewerRole;
  allowRoleSimulation?: boolean;
  initialQuery?: string;
}): string {
  return renderToStaticMarkup(
    <PlatformProvider
      dataset={STORY_DATASET}
      initialRole={options?.role ?? "member"}
      allowRoleSimulation={options?.allowRoleSimulation ?? false}
      initialCmdkOpen
    >
      <CommandPaletteModal initialQuery={options?.initialQuery ?? ""} />
    </PlatformProvider>,
  );
}

afterEach(() => {
  stateOverrides.journal = null;
  stateOverrides.parlayLegs = null;
});

describe("Navegación Limpia (Fase 1) · ShellChrome y CommandPaletteModal", () => {
  it("renderiza exactamente 5 pestañas primarias en escritorio con texto visible, icono, badges y una sola campana", () => {
    const firstGame = STORY_DATASET.games.find((g) => g.picks.length > 0) ?? STORY_DATASET.games[0]!;
    const firstPick = firstGame.picks[0]!;
    stateOverrides.parlayLegs = [
      { pick: firstPick },
      { pick: firstPick },
    ];
    stateOverrides.journal = [
      {
        id: "j-1",
        pickId: firstPick.id,
        gameId: firstGame.id,
        leagueLabel: firstGame.leagueLabel,
        matchLabel: `${firstGame.home.name} vs ${firstGame.away.name}`,
        pickLabel: firstPick.label,
        origin: "Spacetime Suite",
        units: 2,
        userDecimal: 2.1,
        fairDecimal: 1.95,
        clvPct: 4.2,
        status: "won",
        sealedAt: "14/12/2026 10:00",
        sealedAtIso: "2026-12-14T16:00:00Z",
      },
      {
        id: "j-2",
        pickId: `${firstPick.id}-2`,
        gameId: firstGame.id,
        leagueLabel: firstGame.leagueLabel,
        matchLabel: `${firstGame.home.name} vs ${firstGame.away.name}`,
        pickLabel: "Más de 2.5 goles",
        origin: "Spacetime Suite",
        units: 1,
        userDecimal: 1.9,
        fairDecimal: 1.85,
        clvPct: 1.5,
        status: "pending",
        sealedAt: "14/12/2026 11:00",
        sealedAtIso: "2026-12-14T17:00:00Z",
      },
    ];

    const html = renderShell("/app");
    const desktopNav = extractSection(html, 'aria-label="Menú de PitchLab"', "</nav>");
    const navLinks = desktopNav.match(/<a\b[^>]*>/g) ?? [];
    expect(navLinks).toHaveLength(5);

    const expectedTabs = [
      { href: "/app", label: "Hoy" },
      { href: "/app/picks", label: "Picks" },
      { href: "/app/parlays", label: "Parlays" },
      { href: "/app/social", label: "Comunidad" },
      { href: "/app/lab", label: "Mi récord" },
    ];
    for (const tab of expectedTabs) {
      expect(desktopNav).toContain(`href="${tab.href}"`);
      expect(desktopNav).toContain(`class="pl-header-nav-label">${tab.label}</span>`);
    }

    expect(desktopNav).toContain("pl-header-nav-badge num pl-header-nav-badge--brand");
    expect(desktopNav).toContain(">2</span>");
    expect(desktopNav).toContain('<span class="sr-only"> (2)</span>');
    expect(desktopNav).not.toContain('data-nav-group="explore"');
    expect(desktopNav).not.toContain("pl-header-nav-overlay");
    expect(desktopNav).not.toContain("pl-header-nav-toggle");
    expect(desktopNav).not.toContain("rail-group-toggle");

    const bellMatches = html.match(/class="[^"]*pl-bell-btn/g) ?? [];
    expect(bellMatches).toHaveLength(1);
  });

  it("marca Picks como activo en /app/picks, /app/props, /app/momios y /app/historial (escritorio y móvil)", () => {
    for (const pathVariant of [
      "/app/picks",
      "/app/props",
      "/app/momios",
      "/app/historial",
      "/app/momios/?book=bet365",
      "/app/historial/",
    ]) {
      const html = renderShell(pathVariant);
      const desktopNav = extractSection(html, 'aria-label="Menú de PitchLab"', "</nav>");
      const mobileDock = extractSection(html, 'aria-label="Navegación móvil"', "</nav>");

      expect(desktopNav).toContain('href="/app/picks" aria-current="page" data-active="true"');
      expect(desktopNav.match(/aria-current="page"/g)).toHaveLength(1);
      expect(desktopNav.match(/data-active="true"/g)).toHaveLength(1);

      expect(mobileDock).toContain('href="/app/picks" aria-current="page" data-active="true"');
      expect(mobileDock.match(/aria-current="page"/g)).toHaveLength(1);
      expect(mobileDock.match(/data-active="true"/g)).toHaveLength(1);
    }
  });

  it("hace clickeable la cabecera del perfil hacia /app/u/${handle} con ownRecord, agrega Invitar amigos, elimina Mi récord duplicado y v0.0.1-alpha", () => {
    const firstGame = STORY_DATASET.games.find((g) => g.picks.length > 0) ?? STORY_DATASET.games[0]!;
    const firstPick = firstGame.picks[0]!;
    stateOverrides.journal = [
      {
        id: "rec-1",
        pickId: firstPick.id,
        gameId: firstGame.id,
        leagueLabel: firstGame.leagueLabel,
        matchLabel: `${firstGame.home.name} vs ${firstGame.away.name}`,
        pickLabel: firstPick.label,
        origin: "Spacetime Suite",
        units: 2,
        userDecimal: 2.2,
        fairDecimal: 2.0,
        clvPct: 5,
        status: "won",
        sealedAt: "14/12/2026 10:00",
        sealedAtIso: "2026-12-14T16:00:00Z",
      },
      {
        id: "rec-2",
        pickId: `${firstPick.id}-loss`,
        gameId: firstGame.id,
        leagueLabel: firstGame.leagueLabel,
        matchLabel: `${firstGame.home.name} vs ${firstGame.away.name}`,
        pickLabel: "Empate",
        origin: "Spacetime Suite",
        units: 1,
        userDecimal: 3.1,
        fairDecimal: 3.0,
        clvPct: 2,
        status: "lost",
        sealedAt: "14/12/2026 11:00",
        sealedAtIso: "2026-12-14T17:00:00Z",
      },
    ];

    const identity: ViewerIdentity = {
      displayName: "Carlos Vega",
      handle: "carlos_vega",
      initials: "CV",
      avatarUrl: null,
      referralCode: "CARLOS7",
    };

    const html = renderShell("/app", { role: "member", viewerIdentity: identity });
    expect(html).toContain('aria-label="Menú de tu cuenta"');
    const profileMenu = renderToStaticMarkup(
      <PlatformProvider dataset={STORY_DATASET} initialRole="member" viewerIdentity={identity}>
        <ProfileMenuBody
          activePath="/app"
          normalizedPath="/app"
          profileMenuId="test-profile-menu"
          ownHandle="carlos_vega"
          profileHandle="@carlos_vega"
          profileAvatarUrl={null}
          showProfileAvatarImg={false}
          profileInitials="CV"
          profileGrad="var(--avatar-grad-1)"
          onAvatarError={() => undefined}
          onClose={() => undefined}
        />
      </PlatformProvider>,
    );

    expect(profileMenu).toContain('<a href="/app/u/carlos_vega" class="pl-profile-menu-head pl-profile-menu-head--link"');
    expect(profileMenu).toContain("@carlos_vega");
    expect(profileMenu).toContain("+1.4u");
    expect(profileMenu).toContain("1 de 2");
    expect(profileMenu).not.toContain('href="/app/lab"');
    expect(profileMenu).not.toContain(">Mi récord<");
    expect(profileMenu).not.toContain(">Ver mi perfil<");

    const accountGroup = extractSection(profileMenu, 'aria-label="Tu cuenta"', "</nav>");
    expect(accountGroup).toContain('href="/app/account?tab=plan"');
    expect(accountGroup).toContain(">Mi plan Ultra<");
    expect(accountGroup).toContain('href="/app/account?tab=referrals"');
    expect(accountGroup).toContain(">Invitar amigos<");
    expect(accountGroup).toContain('href="/app/account?tab=prefs"');
    expect(accountGroup).toContain(">Preferencias<");

    expect(profileMenu).toContain(">Momio<");
    expect(profileMenu).toContain(">Americano<");
    expect(profileMenu).toContain(">Decimal<");
    expect(profileMenu).toContain(">Tema<");
    expect(profileMenu).toContain(">Oscuro<");
    expect(profileMenu).toContain(">Claro<");
    expect(profileMenu).not.toContain("v0.0.1-alpha");

    const visitorHtml = renderShell("/app", { role: "visitor" });
    const visitorMenu = renderToStaticMarkup(
      <PlatformProvider dataset={STORY_DATASET} initialRole="visitor">
        <ProfileMenuBody
          activePath="/app"
          normalizedPath="/app"
          profileMenuId="test-profile-menu-visitor"
          ownHandle=""
          profileHandle="Invitado"
          profileAvatarUrl={null}
          showProfileAvatarImg={false}
          profileInitials="IN"
          profileGrad="var(--avatar-grad-1)"
          onAvatarError={() => undefined}
          onClose={() => undefined}
        />
      </PlatformProvider>,
    );
    expect(visitorHtml).not.toContain("v0.0.1-alpha");
    expect(visitorMenu).not.toContain("v0.0.1-alpha");
  });

  it("muestra exactamente las 5 pestañas primarias en el dock móvil sin botón ni hoja Explorar y conserva objetivos >= 44px en CSS", () => {
    const html = renderShell("/app");
    const mobileDock = extractSection(html, 'aria-label="Navegación móvil"', "</nav>");
    const dockLinks = mobileDock.match(/<a\b[^>]*>/g) ?? [];
    expect(dockLinks).toHaveLength(5);

    expect(mobileDock).toContain('href="/app"');
    expect(mobileDock).toContain('href="/app/picks"');
    expect(mobileDock).toContain('href="/app/parlays"');
    expect(mobileDock).toContain('href="/app/social"');
    expect(mobileDock).toContain('href="/app/lab"');
    expect(mobileDock).toContain("Hoy");
    expect(mobileDock).toContain("Picks");
    expect(mobileDock).toContain("Parlays");
    expect(mobileDock).toContain("Comunidad");
    expect(mobileDock).toContain("Mi récord");

    expect(mobileDock).not.toContain("data-mobile-more-trigger");
    expect(mobileDock).not.toContain("Explorar");
    expect(html).not.toContain("pl-more-sheet-dialog");

    const legacyCss = fs.readFileSync(path.join(REPO_ROOT, "apps/web/app/club-legacy.css"), "utf8");
    const ergoCss = fs.readFileSync(path.join(REPO_ROOT, "apps/web/app/shell-ergonomics.css"), "utf8");

    expect(legacyCss).toContain("grid-template-columns: repeat(5, minmax(0, 1fr))");
    expect(legacyCss).toContain("min-height: 44px;");
    expect(legacyCss).toContain("min-inline-size: 44px;");
    expect(legacyCss).not.toContain("backdrop-filter");
    expect(ergoCss).not.toContain("backdrop-filter");
  });

  it("filtra /app/tipster y /app/admin por rol en CommandPaletteModal y limpia vistas y copy", () => {
    const memberHtml = renderCmdk({ role: "member", allowRoleSimulation: false });
    expect(memberHtml).not.toContain('href="/app/tipster"');
    expect(memberHtml).not.toContain('href="/app/admin"');
    expect(memberHtml).not.toContain("Consola Founder Admin");
    expect(memberHtml).not.toContain("Mi récord y vigilancia");
    expect(memberHtml).not.toContain("facturación SAT");
    expect(memberHtml).not.toContain("Escudo, Principal, Totales, Táctico");

    expect(memberHtml).toContain('href="/app/picks"');
    expect(memberHtml).toContain('href="/app/props"');
    expect(memberHtml).toContain('href="/app/momios"');
    expect(memberHtml).toContain('href="/app/historial"');
    expect(memberHtml).toContain('href="/app/comparar"');
    expect(memberHtml).toContain('href="/app/notifications"');
    expect(memberHtml).toContain('href="/app/alertas"');
    expect(memberHtml).toContain(">Mi récord<");

    const memberTipsterSearch = renderCmdk({
      role: "member",
      allowRoleSimulation: false,
      initialQuery: "portal tipster",
    });
    expect(memberTipsterSearch).not.toContain('href="/app/tipster"');

    const visitorHtml = renderCmdk({ role: "visitor", allowRoleSimulation: false });
    expect(visitorHtml).not.toContain('href="/app/tipster"');
    expect(visitorHtml).not.toContain('href="/app/admin"');

    const tipsterHtml = renderCmdk({ role: "tipster", allowRoleSimulation: false });
    expect(tipsterHtml).toContain('href="/app/tipster"');
    expect(tipsterHtml).not.toContain('href="/app/admin"');

    const adminHtml = renderCmdk({ role: "admin", allowRoleSimulation: false });
    expect(adminHtml).toContain('href="/app/tipster"');
    expect(adminHtml).toContain('href="/app/admin"');
    expect(adminHtml).toContain(">Consola<");
    expect(adminHtml).not.toContain("Consola Founder Admin");

    const simHtml = renderCmdk({ role: "member", allowRoleSimulation: true });
    expect(simHtml).toContain('href="/app/tipster"');
    expect(simHtml).toContain('href="/app/admin"');
  });
});
