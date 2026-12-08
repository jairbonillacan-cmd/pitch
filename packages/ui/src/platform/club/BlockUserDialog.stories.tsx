import React from "react";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { EmblemSurfaceProvider } from "../../sports";
import { PlatformProvider } from "../platform-provider";
import { STORY_DATASET } from "../story-fixtures";
import { BlockUserConfirmDialog } from "./BlockUserDialog";
import { SocialReportMenu } from "./community-ui";

const meta = {
  title: "Platform v4 / Club / Comunidad / Bloquear usuario",
  parameters: { layout: "fullscreen" },
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

function Shell({ children }: { readonly children: React.ReactNode }): React.JSX.Element {
  return (
    <EmblemSurfaceProvider surface="app">
      <PlatformProvider dataset={STORY_DATASET} initialRole="member">
        <div className="pl-stage" style={{ minHeight: "100vh", padding: 24 }}>
          {children}
        </div>
      </PlatformProvider>
    </EmblemSurfaceProvider>
  );
}

export const MenuConBloqueoOscuro: Story = {
  globals: { theme: "dark" },
  render: () => (
    <Shell>
      <div style={{ display: "flex", justifyContent: "flex-end", maxWidth: 480 }}>
        <SocialReportMenu
          triggerLabel="Más opciones de la publicación de @beto_nfl"
          onReport={() => undefined}
          onBlock={() => undefined}
        />
      </div>
    </Shell>
  ),
};

export const MenuConBloqueoClaro: Story = {
  globals: { theme: "light" },
  render: MenuConBloqueoOscuro.render,
};

export const ConfirmacionOscuro: Story = {
  globals: { theme: "dark" },
  render: () => (
    <Shell>
      <BlockUserConfirmDialog handle="beto_nfl" onConfirm={() => undefined} onCancel={() => undefined} />
    </Shell>
  ),
};

export const ConfirmacionClaro: Story = {
  globals: { theme: "light" },
  render: ConfirmacionOscuro.render,
};
