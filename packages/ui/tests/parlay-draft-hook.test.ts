import { act, createElement, StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { draftKey, encodeDraft } from "../src/platform/parlay-draft";
import { useParlayDraft } from "../src/platform/hooks/useParlayDraft";
import { STORY_DATASET } from "../src/platform/story-fixtures";
import type { PlatformGame } from "../src/platform/types";

const games = STORY_DATASET.games.filter((g) => g.status === "NS" && g.picks.length).slice(0, 2);
const legs = games.map((game) => ({ pick: game.picks[0]! }));
const now = Math.min(...games.map((g) => Date.parse(g.kickoffUtc))) - 3_600_000;
const saved = encodeDraft("a", legs, false, now);

function mount() {
  const store = new Map([[draftKey, saved]]);
  const doc = { nodeType: 9, activeElement: null, addEventListener() {} };
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("window", { document: doc, HTMLIFrameElement: class {} });
  vi.stubGlobal("document", doc);
  vi.stubGlobal("sessionStorage", {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => store.set(k, v),
    removeItem: (k: string) => store.delete(k),
  });
  vi.spyOn(Date, "now").mockReturnValue(now);
  const container = Object.assign(Object.create(null), { nodeType: 1, tagName: "DIV", ownerDocument: doc, addEventListener() {} });
  const root = createRoot(container);
  const request = vi.fn();
  const discard = vi.fn();
  let current: ReturnType<typeof useParlayDraft>;
  function Harness({ scope, catalog }: { scope: string | null; catalog: readonly PlatformGame[] | null }) {
    current = useParlayDraft(scope, catalog, request, discard);
    return null;
  }
  async function render(scope: string | null, catalog: readonly PlatformGame[] | null) {
    await act(async () => root.render(createElement(StrictMode, null, createElement(Harness, { scope, catalog }))));
    return current;
  }
  return { store, render, request, discard, close: () => act(async () => root.unmount()) };
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("borrador durante la carga", () => {
  it("espera al catálogo, revalida y borra la selección al cambiar de cuenta", async () => {
    const h = mount();
    expect((await h.render("a", null)).parlayLegs).toEqual([]);
    expect(h.store.get(draftKey)).toBe(saved);
    expect(h.request).toHaveBeenCalledTimes(1);
    expect((await h.render("a", games)).parlayLegs).toEqual(legs);
    expect((await h.render("b", games)).parlayLegs).toEqual([]);
    expect(h.store.has(draftKey)).toBe(false);
    expect(h.discard).not.toHaveBeenCalled();
    await h.close();
  });

  it("un boleto nuevo prevalece sobre la respuesta demorada", async () => {
    const h = mount();
    const pending = await h.render("a", null);
    await act(async () => pending.setParlayLegs(legs.slice(1)));
    expect((await h.render("a", games)).parlayLegs).toEqual(legs.slice(1));
    expect((await h.render(null, games)).parlayLegs).toEqual([]);
    expect(h.store.has(draftKey)).toBe(false);
    await h.close();
  });

  it("descarta la cuota ausente una sola vez y nunca avisa a otra cuenta", async () => {
    const h = mount();
    await h.render("a", null);
    await h.render("a", games.slice(1));
    expect(h.store.has(draftKey)).toBe(false);
    expect(h.discard).toHaveBeenCalledTimes(1);
    await h.close();
    const other = mount();
    await other.render("b", null);
    expect(other.request).not.toHaveBeenCalled();
    expect(other.discard).not.toHaveBeenCalled();
    expect(other.store.has(draftKey)).toBe(false);
    await other.close();
  });
});
