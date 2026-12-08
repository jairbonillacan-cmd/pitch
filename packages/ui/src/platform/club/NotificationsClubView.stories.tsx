import React from "react";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { EmblemSurfaceProvider } from "../../sports";
import type { ServerSocialNotification } from "../notifications";
import { PlatformProvider } from "../platform-provider";
import { STORY_DATASET } from "../story-fixtures";
import { NotificationsClubView } from "./NotificationsClubView";

const meta = {
  title: "Platform v4 / Club / NotificationsClubView",
  parameters: { layout: "fullscreen" },
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

const NOW_ISO = "2026-12-08T18:00:00.000Z";

const ROWS: readonly ServerSocialNotification[] = [
  {
    id: "n-pick-won",
    kind: "pick_settled",
    actorHandle: null,
    actorName: null,
    postId: null,
    postExcerpt: "Monterrey vs Tigres · Más de 2.5 goles",
    likeCount: 0,
    createdAt: "2026-12-08T17:42:00.000Z",
    readAt: null,
    title: "Pick ganado en tu récord",
    body: "Más de 2.5 goles · Monterrey vs Tigres",
    href: "/app/lab",
    tone: "won",
  },
  {
    id: "n-alert",
    kind: "market_alert",
    actorHandle: null,
    actorName: null,
    postId: null,
    postExcerpt: null,
    likeCount: 0,
    createdAt: "2026-12-08T16:10:00.000Z",
    readAt: null,
    title: "Línea rezagada en Liga MX",
    body: "América vs Chivas · la casa paga por encima de la cuota justa.",
    href: "/app/alertas",
    tone: "alert",
  },
  {
    id: "n-comment",
    kind: "comment",
    actorHandle: "ana_mx",
    actorName: "Ana López",
    postId: "11111111-1111-4111-8111-111111111111",
    postExcerpt: "El xG de Rayados en casa sostiene el over.",
    likeCount: 0,
    createdAt: "2026-12-08T09:30:00.000Z",
    readAt: "2026-12-08T10:00:00.000Z",
  },
  {
    id: "n-follow",
    kind: "follow",
    actorHandle: "beto_nfl",
    actorName: "Beto Ruiz",
    postId: null,
    postExcerpt: null,
    likeCount: 0,
    createdAt: "2026-12-06T21:00:00.000Z",
    readAt: "2026-12-07T08:00:00.000Z",
  },
  {
    id: "n-pick-lost",
    kind: "pick_settled",
    actorHandle: null,
    actorName: null,
    postId: null,
    postExcerpt: null,
    likeCount: 0,
    createdAt: "2026-12-05T23:15:00.000Z",
    readAt: "2026-12-06T08:00:00.000Z",
    title: "Pick calificado como perdido",
    body: "Ambos anotan · Pumas vs Toluca",
    href: "/app/lab",
    tone: "lost",
  },
];

const noFetch = (async () =>
  new Response(JSON.stringify({ notifications: [], nextCursor: null }), {
    status: 200,
    headers: { "content-type": "application/json" },
  })) as unknown as typeof fetch;

function NotificationsStoryShell({
  children,
  mobile = false,
}: {
  readonly children: React.ReactNode;
  readonly mobile?: boolean;
}): React.JSX.Element {
  return (
    <EmblemSurfaceProvider surface="app">
      <PlatformProvider dataset={STORY_DATASET} initialRole="member">
        <div className="pl-stage" style={{ minHeight: "100vh", padding: mobile ? 12 : 24 }}>
          <div style={{ maxWidth: mobile ? 375 : 1140, width: "100%", margin: "0 auto" }}>{children}</div>
        </div>
      </PlatformProvider>
    </EmblemSurfaceProvider>
  );
}

export const BandejaOscuro: Story = {
  globals: { theme: "dark" },
  render: () => (
    <NotificationsStoryShell>
      <NotificationsClubView
        initialItems={ROWS}
        initialCursor="2026-12-05T23:15:00.000Z"
        accountReady
        nowIso={NOW_ISO}
        fetcher={noFetch}
      />
    </NotificationsStoryShell>
  ),
};

export const BandejaClaro: Story = {
  globals: { theme: "light" },
  render: BandejaOscuro.render,
};

export const VacioOscuro: Story = {
  globals: { theme: "dark" },
  render: () => (
    <NotificationsStoryShell>
      <NotificationsClubView initialItems={[]} initialCursor={null} accountReady nowIso={NOW_ISO} fetcher={noFetch} />
    </NotificationsStoryShell>
  ),
};

export const VacioClaro: Story = {
  globals: { theme: "light" },
  render: VacioOscuro.render,
};

export const SinSesionOscuro: Story = {
  globals: { theme: "dark" },
  render: () => (
    <NotificationsStoryShell>
      <NotificationsClubView initialItems={[]} initialCursor={null} accountReady={false} nowIso={NOW_ISO} />
    </NotificationsStoryShell>
  ),
};

export const SinSesionClaro: Story = {
  globals: { theme: "light" },
  render: SinSesionOscuro.render,
};

export const MovilOscuro: Story = {
  globals: { theme: "dark" },
  parameters: { viewport: { defaultViewport: "mobile1" } },
  render: () => (
    <NotificationsStoryShell mobile>
      <NotificationsClubView
        initialItems={ROWS}
        initialCursor={null}
        accountReady
        nowIso={NOW_ISO}
        fetcher={noFetch}
      />
    </NotificationsStoryShell>
  ),
};

export const MovilClaro: Story = {
  globals: { theme: "light" },
  parameters: { viewport: { defaultViewport: "mobile1" } },
  render: MovilOscuro.render,
};
