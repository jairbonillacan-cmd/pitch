import React from "react";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { EmblemSurfaceProvider } from "../../../sports";
import { PlatformProvider } from "../../platform-provider";
import type { BlockedSocialUserView } from "../../social-blocks-client";
import { STORY_DATASET } from "../../story-fixtures";
import { BlockedUsersSection } from "./BlockedUsersSection";
import { PrefsTab } from "./PrefsTab";

const meta = {
  title: "Platform v4 / Club / Cuenta / Usuarios bloqueados",
  parameters: { layout: "fullscreen" },
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

const BLOCKED: readonly BlockedSocialUserView[] = [
  {
    userId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
    handle: "picks_express",
    displayName: "Picks Express",
    avatarUrl: null,
    blockedAt: "2026-12-04T18:20:00.000Z",
  },
  {
    userId: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
    handle: "beto_nfl",
    displayName: "Beto Ruiz",
    avatarUrl: null,
    blockedAt: "2026-11-28T09:05:00.000Z",
  },
];

const IDENTITY = {
  cleanHandle: "ana_mx",
  atHandle: "@ana_mx",
  initials: "AL",
  displayName: "Ana López",
  isTipster: false,
  avatarGrad: "var(--pl-brand)",
};

function Shell({ children, mobile = false }: { readonly children: React.ReactNode; readonly mobile?: boolean }): React.JSX.Element {
  return (
    <EmblemSurfaceProvider surface="app">
      <PlatformProvider dataset={STORY_DATASET} initialRole="member">
        <div className="pl-stage pl-acct" style={{ minHeight: "100vh", padding: mobile ? 12 : 24 }}>
          <div style={{ maxWidth: mobile ? 375 : 880, width: "100%", margin: "0 auto" }}>{children}</div>
        </div>
      </PlatformProvider>
    </EmblemSurfaceProvider>
  );
}

export const ListaOscuro: Story = {
  globals: { theme: "dark" },
  render: () => (
    <Shell>
      <BlockedUsersSection enabled initialBlocked={BLOCKED} />
    </Shell>
  ),
};

export const ListaClaro: Story = {
  globals: { theme: "light" },
  render: ListaOscuro.render,
};

export const VacioOscuro: Story = {
  globals: { theme: "dark" },
  render: () => (
    <Shell>
      <BlockedUsersSection enabled initialBlocked={[]} />
    </Shell>
  ),
};

export const VacioClaro: Story = {
  globals: { theme: "light" },
  render: VacioOscuro.render,
};

export const PreferenciasConBloqueadosOscuro: Story = {
  globals: { theme: "dark" },
  render: () => (
    <Shell>
      <PrefsTab identity={IDENTITY} storyOverride={{ accountsEnabled: true, email: "ana@example.com", blockedUsers: BLOCKED }} />
    </Shell>
  ),
};

export const PreferenciasConBloqueadosClaro: Story = {
  globals: { theme: "light" },
  render: PreferenciasConBloqueadosOscuro.render,
};

export const MovilOscuro: Story = {
  globals: { theme: "dark" },
  parameters: { viewport: { defaultViewport: "mobile1" } },
  render: () => (
    <Shell mobile>
      <BlockedUsersSection enabled initialBlocked={BLOCKED} />
    </Shell>
  ),
};

export const MovilClaro: Story = {
  globals: { theme: "light" },
  parameters: { viewport: { defaultViewport: "mobile1" } },
  render: MovilOscuro.render,
};
