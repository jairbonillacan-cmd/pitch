import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { asLeagueId } from "@pitchlab/contracts";
import { AlertsClubView, type MarketAlertItem } from "../src/platform/club/AlertsClubView";
import { BitacoraClubView } from "../src/platform/club/BitacoraClubView";
import { NotificationsClubView } from "../src/platform/club/NotificationsClubView";
import {
  GLOSSARY_DICTIONARY,
  GlossaryHint,
  type GlossaryTermKey,
} from "../src/platform/components/GlossaryHint";
import { NotificationInboxPanel } from "../src/platform/components/NotificationInboxPanel";
import { buildPlatformDataset } from "../src/platform/match-picks-engine";
import { PlatformProvider } from "../src/platform/platform-provider";
import { OnboardingSurfaceV4 } from "../src/platform/public/AuthAndOnboardingSurfaces";
import type { JournalEntry, PlatformLeagueSummary } from "../src/platform/types";

const THIS_DIR = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(THIS_DIR, "../../..");

interface ListenerEntry {
  listener: EventListenerOrEventListenerObject;
  capture: boolean;
}

class MiniNode {
  readonly nodeType: number;
  readonly nodeName: string;
  readonly ownerDocument: MiniDocument;
  parentNode: MiniNode | null = null;
  readonly childNodes: MiniNode[] = [];
  private listeners = new Map<string, ListenerEntry[]>();
  private _nodeValue = "";

  constructor(nodeType: number, nodeName: string, ownerDocument: MiniDocument) {
    this.nodeType = nodeType;
    this.nodeName = nodeName;
    this.ownerDocument = ownerDocument;
  }

  get parentElement(): MiniElement | null {
    return this.parentNode instanceof MiniElement ? this.parentNode : null;
  }

  get firstChild(): MiniNode | null {
    return this.childNodes[0] ?? null;
  }

  get lastChild(): MiniNode | null {
    return this.childNodes[this.childNodes.length - 1] ?? null;
  }

  get nextSibling(): MiniNode | null {
    if (!this.parentNode) return null;
    const idx = this.parentNode.childNodes.indexOf(this);
    return idx >= 0 ? (this.parentNode.childNodes[idx + 1] ?? null) : null;
  }

  get previousSibling(): MiniNode | null {
    if (!this.parentNode) return null;
    const idx = this.parentNode.childNodes.indexOf(this);
    return idx > 0 ? (this.parentNode.childNodes[idx - 1] ?? null) : null;
  }

  get nodeValue(): string {
    return this._nodeValue;
  }

  set nodeValue(val: string | null) {
    this._nodeValue = val ?? "";
  }

  get textContent(): string {
    if (this.nodeType === 3 || this.nodeType === 8) return this._nodeValue;
    return this.childNodes.map((c) => c.textContent).join("");
  }

  set textContent(val: string | null) {
    if (this.nodeType === 3 || this.nodeType === 8) {
      this._nodeValue = val ?? "";
      return;
    }
    while (this.childNodes.length > 0) {
      this.removeChild(this.childNodes[this.childNodes.length - 1]!);
    }
    if (val) {
      this.appendChild(this.ownerDocument.createTextNode(val));
    }
  }

  appendChild<T extends MiniNode>(child: T): T {
    if (child.parentNode) child.parentNode.removeChild(child);
    child.parentNode = this;
    this.childNodes.push(child);
    return child;
  }

  insertBefore<T extends MiniNode>(newChild: T, refChild: MiniNode | null): T {
    if (!refChild) return this.appendChild(newChild);
    if (newChild.parentNode) newChild.parentNode.removeChild(newChild);
    const idx = this.childNodes.indexOf(refChild);
    if (idx < 0) return this.appendChild(newChild);
    newChild.parentNode = this;
    this.childNodes.splice(idx, 0, newChild);
    return newChild;
  }

  removeChild<T extends MiniNode>(child: T): T {
    const idx = this.childNodes.indexOf(child);
    if (idx >= 0) {
      this.childNodes.splice(idx, 1);
      child.parentNode = null;
    }
    return child;
  }

  contains(other: unknown): boolean {
    if (!(other instanceof MiniNode)) return false;
    let cur: MiniNode | null = other;
    while (cur) {
      if (cur === this) return true;
      cur = cur.parentNode;
    }
    return false;
  }

  addEventListener(
    type: string,
    listener: EventListenerOrEventListenerObject | null,
    options?: boolean | AddEventListenerOptions,
  ): void {
    if (!listener) return;
    const capture = typeof options === "boolean" ? options : Boolean(options?.capture);
    const list = this.listeners.get(type) ?? [];
    if (!list.some((item) => item.listener === listener && item.capture === capture)) {
      list.push({ listener, capture });
      this.listeners.set(type, list);
    }
  }

  removeEventListener(
    type: string,
    listener: EventListenerOrEventListenerObject | null,
    options?: boolean | AddEventListenerOptions,
  ): void {
    if (!listener) return;
    const capture = typeof options === "boolean" ? options : Boolean(options?.capture);
    const list = this.listeners.get(type);
    if (!list) return;
    this.listeners.set(
      type,
      list.filter((item) => !(item.listener === listener && item.capture === capture)),
    );
  }

  private invokeListeners(event: Event, capture: boolean): void {
    const list = [...(this.listeners.get(event.type) ?? [])];
    for (const entry of list) {
      if (entry.capture !== capture) continue;
      if (typeof entry.listener === "function") {
        entry.listener.call(this, event);
      } else {
        entry.listener.handleEvent(event);
      }
    }
  }

  dispatchEvent(event: Event): boolean {
    const path: MiniNode[] = [];
    let cur: MiniNode | null = this;
    while (cur) {
      path.push(cur);
      cur = cur.parentNode;
    }
    Object.defineProperty(event, "target", { value: this, configurable: true });
    let stopped = false;
    const origStop = event.stopPropagation.bind(event);
    event.stopPropagation = () => {
      stopped = true;
      origStop();
    };
    for (let i = path.length - 1; i >= 1 && !stopped; i -= 1) {
      const node = path[i]!;
      Object.defineProperty(event, "currentTarget", { value: node, configurable: true });
      node.invokeListeners(event, true);
    }
    if (!stopped) {
      Object.defineProperty(event, "currentTarget", { value: this, configurable: true });
      this.invokeListeners(event, true);
      this.invokeListeners(event, false);
    }
    if (event.bubbles && !stopped) {
      for (let i = 1; i < path.length && !stopped; i += 1) {
        const node = path[i]!;
        Object.defineProperty(event, "currentTarget", { value: node, configurable: true });
        node.invokeListeners(event, false);
      }
    }
    return !event.defaultPrevented;
  }
}

class MiniElement extends MiniNode {
  readonly tagName: string;
  readonly attrs = new Map<string, string>();
  clientWidth = 390;
  open = false;
  focusCount = 0;
  readonly style: Record<string, unknown> & {
    setProperty: (prop: string, value: string | null) => void;
    removeProperty: (prop: string) => void;
    getPropertyValue: (prop: string) => string;
  };
  readonly dataset: Record<string, string | undefined>;
  readonly classList: {
    contains: (token: string) => boolean;
    add: (...tokens: string[]) => void;
    remove: (...tokens: string[]) => void;
  };

  constructor(tagName: string, ownerDocument: MiniDocument) {
    super(1, tagName.toUpperCase(), ownerDocument);
    this.tagName = tagName.toUpperCase();
    const styleStore = new Map<string, string>();
    const styleObj: Record<string, unknown> = {
      setProperty: (prop: string, value: string | null) => {
        if (value === null || value === "") styleStore.delete(prop);
        else styleStore.set(prop, value);
      },
      removeProperty: (prop: string) => {
        styleStore.delete(prop);
      },
      getPropertyValue: (prop: string) => styleStore.get(prop) ?? "",
    };
    this.style = new Proxy(styleObj, {
      get(target, prop) {
        if (prop in target) return target[prop as string];
        if (typeof prop === "string") return styleStore.get(prop) ?? "";
        return undefined;
      },
      set(target, prop, value) {
        if (typeof prop === "string" && !(prop in target)) {
          styleStore.set(prop, value == null ? "" : String(value));
          return true;
        }
        return false;
      },
    }) as MiniElement["style"];

    this.dataset = new Proxy(
      {},
      {
        get: (_, prop) => {
          if (typeof prop !== "string") return undefined;
          const kebab = prop.replace(/[A-Z]/g, (m) => `-${m.toLowerCase()}`);
          return this.attrs.get(`data-${kebab}`);
        },
        set: (_, prop, value) => {
          if (typeof prop !== "string") return false;
          const kebab = prop.replace(/[A-Z]/g, (m) => `-${m.toLowerCase()}`);
          this.setAttribute(`data-${kebab}`, String(value));
          return true;
        },
      },
    );

    this.classList = {
      contains: (token) => this.classTokens().includes(token),
      add: (...tokens) => {
        const next = new Set(this.classTokens());
        for (const t of tokens) next.add(t);
        this.setAttribute("class", [...next].join(" "));
      },
      remove: (...tokens) => {
        const removeSet = new Set(tokens);
        this.setAttribute(
          "class",
          this.classTokens()
            .filter((t) => !removeSet.has(t))
            .join(" "),
        );
      },
    };
  }

  private classTokens(): string[] {
    return (this.attrs.get("class") ?? "").split(/\s+/).filter(Boolean);
  }

  get id(): string {
    return this.attrs.get("id") ?? "";
  }

  set id(val: string) {
    this.setAttribute("id", val);
  }

  get className(): string {
    return this.attrs.get("class") ?? "";
  }

  set className(val: string) {
    this.setAttribute("class", val);
  }

  get children(): MiniElement[] {
    return this.childNodes.filter((c): c is MiniElement => c instanceof MiniElement);
  }

  setAttribute(name: string, value: string): void {
    const key = name.toLowerCase();
    this.attrs.set(key, String(value));
    if (key === "open") this.open = true;
  }

  getAttribute(name: string): string | null {
    return this.attrs.get(name.toLowerCase()) ?? null;
  }

  removeAttribute(name: string): void {
    const key = name.toLowerCase();
    this.attrs.delete(key);
    if (key === "open") this.open = false;
  }

  hasAttribute(name: string): boolean {
    return this.attrs.has(name.toLowerCase());
  }

  getBoundingClientRect() {
    return {
      top: 100,
      left: 40,
      right: 84,
      bottom: 144,
      width: 44,
      height: 44,
      x: 40,
      y: 100,
      toJSON: () => ({}),
    };
  }

  focus(): void {
    this.focusCount += 1;
    this.ownerDocument.activeElement = this;
  }

  blur(): void {
    if (this.ownerDocument.activeElement === this) {
      this.ownerDocument.activeElement = null;
    }
  }

  private matchesSimpleSelector(part: string): boolean {
    const trimmed = part.trim();
    if (!trimmed) return false;
    const tokens = trimmed.match(/(\.[a-zA-Z0-9_-]+|#[a-zA-Z0-9_-]+|\[[^\]]+\]|[a-zA-Z0-9_-]+)/g);
    if (!tokens || tokens.join("") !== trimmed) return false;
    for (const token of tokens) {
      if (token.startsWith(".")) {
        if (!this.classTokens().includes(token.slice(1))) return false;
      } else if (token.startsWith("#")) {
        if (this.id !== token.slice(1)) return false;
      } else if (token.startsWith("[") && token.endsWith("]")) {
        const inner = token.slice(1, -1);
        const eqIdx = inner.indexOf("=");
        if (eqIdx === -1) {
          if (!this.hasAttribute(inner)) return false;
        } else {
          const attrName = inner.slice(0, eqIdx).trim();
          const expected = inner.slice(eqIdx + 1).trim().replace(/^["']|["']$/g, "");
          if (this.getAttribute(attrName) !== expected) return false;
        }
      } else if (this.tagName.toLowerCase() !== token.toLowerCase()) {
        return false;
      }
    }
    return true;
  }

  matches(selectorList: string): boolean {
    return selectorList.split(",").some((part) => this.matchesSimpleSelector(part));
  }

  querySelector(selectorList: string): MiniElement | null {
    for (const child of this.children) {
      if (child.matches(selectorList)) return child;
      const nested = child.querySelector(selectorList);
      if (nested) return nested;
    }
    return null;
  }

  querySelectorAll(selectorList: string): MiniElement[] {
    const out: MiniElement[] = [];
    for (const child of this.children) {
      if (child.matches(selectorList)) out.push(child);
      out.push(...child.querySelectorAll(selectorList));
    }
    return out;
  }
}

class MiniDocument extends MiniNode {
  readonly documentElement: MiniElement;
  readonly head: MiniElement;
  readonly body: MiniElement;
  activeElement: MiniElement | null = null;
  defaultView: Window | null = null;

  constructor() {
    super(9, "#document", null as unknown as MiniDocument);
    Object.defineProperty(this, "ownerDocument", { value: this });
    this.documentElement = new MiniElement("html", this);
    this.head = new MiniElement("head", this);
    this.body = new MiniElement("body", this);
    this.documentElement.appendChild(this.head);
    this.documentElement.appendChild(this.body);
    this.appendChild(this.documentElement);
  }

  createElement(tagName: string): MiniElement {
    return new MiniElement(tagName, this);
  }

  createElementNS(_ns: string, tagName: string): MiniElement {
    return new MiniElement(tagName, this);
  }

  createTextNode(text: string): MiniNode {
    const node = new MiniNode(3, "#text", this);
    node.nodeValue = text;
    return node;
  }

  createComment(text: string): MiniNode {
    const node = new MiniNode(8, "#comment", this);
    node.nodeValue = text;
    return node;
  }
}

function createMemoryStorage(initial: Record<string, string> = {}): Storage {
  const store = new Map<string, string>(Object.entries(initial));
  return {
    get length() {
      return store.size;
    },
    clear: () => store.clear(),
    getItem: (key: string) => store.get(key) ?? null,
    key: (index: number) => [...store.keys()][index] ?? null,
    removeItem: (key: string) => {
      store.delete(key);
    },
    setItem: (key: string, value: string) => {
      store.set(key, String(value));
    },
  };
}

function setupMiniDom(initialLocalStorage: Record<string, string> = {}) {
  const doc = new MiniDocument();
  const ls = createMemoryStorage(initialLocalStorage);
  const ss = createMemoryStorage();
  class MiniIFrameElement {}
  class MiniMutationObserver {
    observe() {}
    disconnect() {}
  }
  class MiniResizeObserver {
    observe() {}
    disconnect() {}
  }
  const win = Object.assign(new EventTarget(), {
    document: doc,
    innerWidth: 390,
    innerHeight: 844,
    localStorage: ls,
    sessionStorage: ss,
    navigator: { userAgent: "vitest" },
    HTMLIFrameElement: MiniIFrameElement,
    HTMLElement: MiniElement,
    Element: MiniElement,
    Node: MiniNode,
    location: {
      pathname: "/app/lab",
      search: "",
      origin: "http://127.0.0.1",
      href: "http://127.0.0.1/app/lab",
      assign: vi.fn(),
    },
    history: {
      replaceState: vi.fn(),
      pushState: vi.fn(),
    },
    matchMedia: () => ({
      matches: false,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    }),
    setTimeout: globalThis.setTimeout.bind(globalThis),
    clearTimeout: globalThis.clearTimeout.bind(globalThis),
    setInterval: globalThis.setInterval.bind(globalThis),
    clearInterval: globalThis.clearInterval.bind(globalThis),
    requestAnimationFrame: (cb: FrameRequestCallback) => globalThis.setTimeout(() => cb(0), 0),
    cancelAnimationFrame: (id: number) => globalThis.clearTimeout(id),
    getComputedStyle: () => ({ direction: "ltr" }),
  });
  doc.defaultView = win as unknown as Window;
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("window", win);
  vi.stubGlobal("document", doc);
  vi.stubGlobal("localStorage", ls);
  vi.stubGlobal("sessionStorage", ss);
  vi.stubGlobal("HTMLElement", MiniElement);
  vi.stubGlobal("HTMLIFrameElement", MiniIFrameElement);
  vi.stubGlobal("Element", MiniElement);
  vi.stubGlobal("Node", MiniNode);
  vi.stubGlobal("MutationObserver", MiniMutationObserver);
  vi.stubGlobal("ResizeObserver", MiniResizeObserver);
  const container = doc.createElement("div");
  doc.body.appendChild(container);
  return { doc, win, container };
}

function makeLeagueSummary(
  id: Parameters<typeof asLeagueId>[0],
  label: string,
): PlatformLeagueSummary {
  return {
    league: asLeagueId(id),
    label,
    sport: id === "nba" ? "basketball" : id === "nfl" ? "american-football" : id === "mlb" ? "baseball" : id === "nhl" ? "ice-hockey" : "football",
    season: "2026",
    roundLabel: "Jornada 1",
    generatedAt: "2026-12-01T12:00:00Z",
    totalGames: 2,
    upcomingCount: 2,
    finishedCount: 0,
    standings: [],
  };
}

function buildManyLeaguesDataset() {
  const base = buildPlatformDataset([
    {
      league: asLeagueId("liga-mx"),
      leagueLabel: "Liga MX",
      sport: "football",
      season: "2026",
      roundLabel: "J1",
      generatedAt: "2026-12-01T12:00:00Z",
      games: [],
      standings: [],
    },
  ]);
  const leagues: PlatformLeagueSummary[] = [
    makeLeagueSummary("serie-a", "Serie A"),
    makeLeagueSummary("bundesliga", "Bundesliga"),
    makeLeagueSummary("liga-mx", "Liga MX"),
    makeLeagueSummary("nfl", "NFL"),
    makeLeagueSummary("premier-league", "Premier League"),
    makeLeagueSummary("champions-league", "Champions League"),
    makeLeagueSummary("laliga", "LaLiga"),
    makeLeagueSummary("nba", "NBA"),
    makeLeagueSummary("mlb", "MLB"),
    makeLeagueSummary("nhl", "NHL"),
    makeLeagueSummary("ligue-1", "Ligue 1"),
    makeLeagueSummary("eredivisie", "Eredivisie"),
  ];
  return { ...base, leagues };
}

function sampleAlert(id: string): MarketAlertItem {
  return {
    id,
    name: "América EV+ Liga MX",
    trigger: "stale_line_ev",
    league: "liga-mx",
    marketFamily: "1x2",
    selection: "América",
    thresholdEvPct: 4,
    minDecimal: 1.75,
    maxDecimal: 2.5,
    direction: "home",
    bookmaker: "caliente",
    cooldownMinutes: 60,
    channel: "push",
    active: true,
    lastFiredAtIso: null,
    lastFiredHash: null,
    firedCount: 0,
    createdAtIso: "2026-12-01T10:00:00Z",
    updatedAtIso: "2026-12-01T10:00:00Z",
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("Fase 2B · Centro Único de Avisos, Onboarding 20 s y Glosario Inline", () => {
  it("NotificationInboxPanel corrige cuota justa -> momio justo y ofrece Ver bandeja y Mis alertas", () => {
    const emptyHtml = renderToStaticMarkup(
      <NotificationInboxPanel
        items={[]}
        readIds={new Set()}
        now={new Date("2026-12-01T14:00:00Z")}
        hasWatchlist={false}
        onOpenItem={() => undefined}
        onMarkAllRead={() => undefined}
        onBrowse={() => undefined}
      />,
    );
    expect(emptyHtml).toContain("momio justo");
    expect(emptyHtml.toLowerCase()).not.toContain("cuota justa");
    expect(emptyHtml).toContain("Ver bandeja");
    expect(emptyHtml).toContain('href="/app/notifications"');
    expect(emptyHtml).toContain("Mis alertas");
    expect(emptyHtml).toContain('href="/app/alertas"');

    const withWatchlistEmptyHtml = renderToStaticMarkup(
      <NotificationInboxPanel
        items={[]}
        readIds={new Set()}
        now={new Date("2026-12-01T14:00:00Z")}
        hasWatchlist={true}
        onOpenItem={() => undefined}
        onMarkAllRead={() => undefined}
        onBrowse={() => undefined}
      />,
    );
    expect(withWatchlistEmptyHtml).toContain("momio justo");
    expect(withWatchlistEmptyHtml.toLowerCase()).not.toContain("cuota justa");

    const itemHtml = renderToStaticMarkup(
      <NotificationInboxPanel
        items={[
          {
            id: "val:g1",
            kind: "cuotas",
            priority: "urgent",
            title: "Cruz Azul gana: la casa paga +105, la cuota justa es -116",
            context: { lead: "Superó la cuota justa", text: " · cuota justa 1.86" },
            atIso: "2026-12-01T13:45:00Z",
            href: "/app/liga-mx/g/g1",
            actionLabel: "Ver partido",
          },
        ]}
        readIds={new Set()}
        now={new Date("2026-12-01T14:00:00Z")}
        hasWatchlist={true}
        onOpenItem={() => undefined}
        onMarkAllRead={() => undefined}
        onBrowse={() => undefined}
      />,
    );
    expect(itemHtml).toContain("el momio justo es -116");
    expect(itemHtml).toContain("momio justo 1.86");
    expect(itemHtml.toLowerCase()).not.toContain("cuota justa");
  });

  it("NotificationInboxPanel dispara callbacks de Ver bandeja y Mis alertas al hacer clic", async () => {
    const { container } = setupMiniDom();
    const onViewAll = vi.fn();
    const onOpenAlerts = vi.fn();
    const root = createRoot(container as unknown as Element);

    await act(async () => {
      root.render(
        <NotificationInboxPanel
          items={[]}
          readIds={new Set()}
          now={new Date("2026-12-01T14:00:00Z")}
          hasWatchlist={false}
          onOpenItem={() => undefined}
          onMarkAllRead={() => undefined}
          onBrowse={() => undefined}
          onViewAll={onViewAll}
          onOpenAlerts={onOpenAlerts}
        />,
      );
    });

    const inboxLink = container.querySelector('a[href="/app/notifications"]');
    const alertsLink = container.querySelector('a[href="/app/alertas"]');
    expect(inboxLink).not.toBeNull();
    expect(alertsLink).not.toBeNull();

    await act(async () => {
      const ev1 = new Event("click", { bubbles: true, cancelable: true });
      Object.assign(ev1, { button: 0 });
      inboxLink!.dispatchEvent(ev1);
      const ev2 = new Event("click", { bubbles: true, cancelable: true });
      Object.assign(ev2, { button: 0 });
      alertsLink!.dispatchEvent(ev2);
    });

    expect(onViewAll).toHaveBeenCalledTimes(1);
    expect(onOpenAlerts).toHaveBeenCalledTimes(1);

    await act(async () => {
      root.unmount();
    });
  });

  it("NotificationsClubView y AlertsClubView muestran la barra coherente Bandeja | Mis alertas y Canales push y correo", () => {
    const inboxHtml = renderToStaticMarkup(
      <NotificationsClubView
        initialItems={[]}
        initialCursor={null}
        accountReady={true}
        nowIso="2026-12-01T14:00:00Z"
      />,
    );
    expect(inboxHtml).toContain('aria-label="Centro de avisos"');
    expect(inboxHtml).toContain('data-avisos-nav="bandeja"');
    expect(inboxHtml).toContain('href="/app/notifications" aria-current="page"');
    expect(inboxHtml).toContain("Bandeja");
    expect(inboxHtml).toContain('href="/app/alertas"');
    expect(inboxHtml).toContain("Mis alertas");
    expect(inboxHtml).toContain('href="/app/account?tab=prefs"');
    expect(inboxHtml).toContain("Canales push y correo");

    const alertsHtml = renderToStaticMarkup(
      <AlertsClubView
        initialAlerts={[sampleAlert("a1")]}
        accountReady={true}
        hasActivePass={false}
      />,
    );
    expect(alertsHtml).toContain('aria-label="Centro de avisos"');
    expect(alertsHtml).toContain('data-avisos-nav="alertas"');
    expect(alertsHtml).toContain('href="/app/alertas" aria-current="page"');
    expect(alertsHtml).toContain("Bandeja");
    expect(alertsHtml).toContain("Mis alertas");
    expect(alertsHtml).toContain('href="/app/account?tab=prefs"');
    expect(alertsHtml).toContain("Canales push y correo");
    expect(alertsHtml).toContain("Copiloto de alertas");
    expect(alertsHtml).toContain("Activa tu Pase Ultra para guardar alertas");
    expect(alertsHtml).toContain("Apertura de línea");
    expect(alertsHtml).toContain("Movimiento fuerte de línea");
    expect(alertsHtml).toContain("Casa atrasada con valor");
    expect(alertsHtml).toContain("Titular confirmado");
    expect(alertsHtml).toContain("Cambio de calendario");
  });

  it("OnboardingSurfaceV4 muestra primero las 8 ligas populares en México, formato de momio visible y ajustes opcionales colapsados", async () => {
    const { container } = setupMiniDom();
    const dataset = buildManyLeaguesDataset();
    const root = createRoot(container as unknown as Element);

    await act(async () => {
      root.render(
        <PlatformProvider dataset={dataset} initialRole="member" accountsEnabled={true}>
          <OnboardingSurfaceV4 hasSession={true} />
        </PlatformProvider>,
      );
    });

    const leaguesContainer = container.querySelector("[data-onboarding-leagues]");
    expect(leaguesContainer).not.toBeNull();
    const initialButtons = leaguesContainer!.querySelectorAll("button");
    expect(initialButtons).toHaveLength(8);
    expect(initialButtons.map((b) => b.getAttribute("data-league-id"))).toEqual([
      "liga-mx",
      "nfl",
      "premier-league",
      "champions-league",
      "laliga",
      "nba",
      "mlb",
      "nhl",
    ]);

    const toggleLeaguesBtn = container.querySelector("[data-onboarding-toggle-leagues]");
    expect(toggleLeaguesBtn).not.toBeNull();
    expect(toggleLeaguesBtn!.textContent).toContain("Ver todas las competencias (12)");
    expect(toggleLeaguesBtn!.getAttribute("aria-expanded")).toBe("false");

    expect(container.textContent).toContain("Formato de momio");
    expect(container.textContent).toContain("Americano −110");
    expect(container.textContent).toContain("Decimal 1.91");

    const optionalDetails = container.querySelector("[data-onboarding-optional]");
    expect(optionalDetails).not.toBeNull();
    expect(optionalDetails!.hasAttribute("open")).toBe(false);
    expect(optionalDetails!.textContent).toContain("Ajustes opcionales: perfil de riesgo y unidades");
    expect(optionalDetails!.textContent).toContain("Una unidad (1u)");

    await act(async () => {
      toggleLeaguesBtn!.dispatchEvent(new Event("click", { bubbles: true, cancelable: true }));
    });

    const expandedButtons = container.querySelector("[data-onboarding-leagues]")!.querySelectorAll("button");
    expect(expandedButtons).toHaveLength(12);
    expect(toggleLeaguesBtn!.getAttribute("aria-expanded")).toBe("true");
    expect(expandedButtons.map((b) => b.getAttribute("data-league-id"))).toContain("serie-a");
    expect(expandedButtons.map((b) => b.getAttribute("data-league-id"))).toContain("eredivisie");

    await act(async () => {
      root.unmount();
    });

    const emptyDataset = { ...dataset, leagues: [] };
    const fallbackRoot = createRoot(container as unknown as Element);
    await act(async () => {
      fallbackRoot.render(
        <PlatformProvider dataset={emptyDataset} initialRole="member" accountsEnabled={true}>
          <OnboardingSurfaceV4 hasSession={true} />
        </PlatformProvider>,
      );
    });

    const fallbackButtons = container.querySelector("[data-onboarding-leagues]")!.querySelectorAll("button");
    expect(fallbackButtons).toHaveLength(8);
    expect(fallbackButtons.filter((b) => b.getAttribute("aria-pressed") === "true")).toHaveLength(3);
    expect(container.textContent).toContain("3 ligas activas");

    const nbaButton = fallbackButtons.find((b) => b.getAttribute("data-league-id") === "nba");
    expect(nbaButton).toBeDefined();
    await act(async () => {
      nbaButton!.dispatchEvent(new Event("click", { bubbles: true, cancelable: true }));
    });
    expect(nbaButton!.getAttribute("aria-pressed")).toBe("true");
    expect(container.textContent).toContain("4 ligas activas");

    await act(async () => {
      fallbackRoot.unmount();
    });
  });

  it("GlossaryHint define los 5 términos, abre al clic y cierra con Escape y clic fuera sin useEffect", async () => {
    const terms: readonly GlossaryTermKey[] = [
      "momio_justo",
      "valor",
      "unidades",
      "sellar",
      "clv",
    ];
    for (const term of terms) {
      expect(GLOSSARY_DICTIONARY[term].term.length).toBeGreaterThan(2);
      expect(GLOSSARY_DICTIONARY[term].summary.length).toBeGreaterThan(20);
    }

    const { container } = setupMiniDom();
    const root = createRoot(container as unknown as Element);

    await act(async () => {
      root.render(<GlossaryHint term="clv" />);
    });

    const trigger = container.querySelector('[data-glossary-trigger="clv"]');
    const panel = container.querySelector('[data-glossary-panel="clv"]');
    expect(trigger).not.toBeNull();
    expect(panel).not.toBeNull();
    expect(trigger!.getAttribute("aria-expanded")).toBe("false");
    expect(panel!.getAttribute("data-open")).toBe("false");

    await act(async () => {
      trigger!.dispatchEvent(new Event("click", { bubbles: true, cancelable: true }));
    });

    expect(trigger!.getAttribute("aria-expanded")).toBe("true");
    expect(panel!.getAttribute("data-open")).toBe("true");
    expect(panel!.textContent).toContain(GLOSSARY_DICTIONARY.clv.term);
    expect(panel!.textContent).toContain(GLOSSARY_DICTIONARY.clv.summary);

    const dismissBackdrop = container.querySelector("[data-glossary-dismiss]");
    expect(dismissBackdrop).not.toBeNull();

    await act(async () => {
      dismissBackdrop!.dispatchEvent(new Event("click", { bubbles: true, cancelable: true }));
    });
    expect(trigger!.getAttribute("aria-expanded")).toBe("false");
    expect(panel!.getAttribute("data-open")).toBe("false");

    await act(async () => {
      trigger!.dispatchEvent(new Event("click", { bubbles: true, cancelable: true }));
    });
    expect(trigger!.getAttribute("aria-expanded")).toBe("true");

    const closeBtn = panel!.querySelector("[data-glossary-close]");
    expect(closeBtn).not.toBeNull();
    const closeSvg = closeBtn!.querySelector("svg");
    expect(closeSvg).not.toBeNull();
    expect(closeSvg!.getAttribute("stroke")).toBe("currentColor");

    await act(async () => {
      closeBtn!.dispatchEvent(new Event("click", { bubbles: true, cancelable: true }));
    });
    expect(trigger!.getAttribute("aria-expanded")).toBe("false");
    expect(panel!.getAttribute("data-open")).toBe("false");
    expect(trigger!.focusCount).toBeGreaterThanOrEqual(1);

    await act(async () => {
      trigger!.dispatchEvent(new Event("click", { bubbles: true, cancelable: true }));
    });
    expect(trigger!.getAttribute("aria-expanded")).toBe("true");

    await act(async () => {
      const esc = new Event("keydown", { bubbles: true, cancelable: true });
      Object.assign(esc, { key: "Escape" });
      panel!.dispatchEvent(esc);
    });
    expect(trigger!.getAttribute("aria-expanded")).toBe("false");
    expect(trigger!.focusCount).toBeGreaterThanOrEqual(2);

    await act(async () => {
      root.unmount();
    });
  });

  it("BitacoraClubView muestra GlossaryHint, Ver mi perfil público y la tarjeta Empieza en 1 minuto cuando journal está vacío", async () => {
    const dataset = buildManyLeaguesDataset();
    const emptyHtml = renderToStaticMarkup(
      <PlatformProvider
        dataset={dataset}
        initialRole="member"
        accountsEnabled={true}
        viewerIdentity={{
          handle: "jair_mx",
          displayName: "Jair",
          initials: "JA",
          referralCode: null,
        }}
      >
        <BitacoraClubView initialTab="picks" />
      </PlatformProvider>,
    );

    expect(emptyHtml).toContain("Ver mi perfil público");
    expect(emptyHtml).toContain('href="/app/u/jair_mx"');
    expect(emptyHtml).toContain('data-glossary-trigger="clv"');
    expect(emptyHtml).toContain('data-glossary-trigger="unidades"');
    expect(emptyHtml).toContain("Empieza en 1 minuto");
    expect(emptyHtml).toContain("Abre un partido en Hoy");
    expect(emptyHtml).toContain("Compara tu momio contra el momio justo");
    expect(emptyHtml).toContain("Guarda tu primer pick");
    expect(emptyHtml).toContain('href="/app"');
    expect(emptyHtml).toContain('href="/app/picks"');

    const seededEntry: JournalEntry = {
      id: "j-1",
      pickId: "p-1",
      gameId: "g-1",
      leagueLabel: "Liga MX",
      matchLabel: "América vs Chivas",
      pickLabel: "América gana",
      origin: "Spacetime Suite",
      units: 1,
      userDecimal: 1.95,
      fairDecimal: 1.85,
      clvPct: 2.1,
      status: "pending",
      sealedAt: "hoy",
      sealedAtIso: "2026-12-01T12:00:00Z",
    };

    const { container } = setupMiniDom({
      "pl-journal-v1": JSON.stringify([seededEntry]),
    });
    const root = createRoot(container as unknown as Element);

    await act(async () => {
      root.render(
        <PlatformProvider
          dataset={dataset}
          initialRole="member"
          accountsEnabled={false}
          viewerIdentity={{
            handle: "jair_mx",
            displayName: "Jair",
            initials: "JA",
            referralCode: null,
          }}
        >
          <BitacoraClubView initialTab="picks" />
        </PlatformProvider>,
      );
    });

    expect(container.querySelector("[data-record-quickstart]")).toBeNull();
    expect(container.querySelector("[data-public-profile-cta]")?.getAttribute("href")).toBe(
      "/app/u/jair_mx",
    );

    await act(async () => {
      root.unmount();
    });
  });

  it("respeta guardrails estáticos y CSS en GlossaryHint.tsx, shell-ergonomics.css y alerts-referees.css", () => {
    const glossarySrc = fs.readFileSync(
      path.join(REPO_ROOT, "packages/ui/src/platform/components/GlossaryHint.tsx"),
      "utf8",
    );
    const shellCss = fs.readFileSync(
      path.join(REPO_ROOT, "apps/web/app/shell-ergonomics.css"),
      "utf8",
    );
    const appLayout = fs.readFileSync(
      path.join(REPO_ROOT, "apps/web/app/app/layout.tsx"),
      "utf8",
    );
    const splitCss = (
      ["alerts.css", "referees.css", "standings-brackets.css"] as const
    ).map((file) => fs.readFileSync(path.join(REPO_ROOT, "apps/web/app", file), "utf8"));
    const onboardingPageSrc = fs.readFileSync(
      path.join(REPO_ROOT, "apps/web/app/onboarding/page.tsx"),
      "utf8",
    );

    expect(onboardingPageSrc).toContain('import "../public-surfaces.css"');
    expect(onboardingPageSrc).toContain("state.dataset.leagues");
    expect(onboardingPageSrc).not.toMatch(/leagues:\s*\[\]/);
    expect(onboardingPageSrc).toContain("AuthNavBridge");
    expect(onboardingPageSrc).toContain("OnboardingSurfaceV4");
    expect(onboardingPageSrc).not.toContain("PlatformClientBridge");

    expect(glossarySrc).not.toMatch(/\buse(?:Layout)?Effect\s*\(/);
    expect(glossarySrc).not.toMatch(/backdrop-filter|backdrop-blur/i);
    expect(glossarySrc).not.toMatch(/\bas\s+any\b|\bas\s+unknown\s+as\b/);
    expect(glossarySrc).not.toMatch(/(?<![.\w$])Number\s*\(/);
    expect(glossarySrc).toContain('stroke="currentColor"');
    expect(glossarySrc).toContain("text-[var(--pl-text-secondary)]");
    expect(glossarySrc).toContain("hover:text-[var(--pl-text)]");
    expect(glossarySrc).toContain("hover:bg-[var(--pl-surface-hover)]");

    expect(appLayout).toContain("../shell-ergonomics.css");
    expect(shellCss).toContain(".pl-avisos-bar");
    expect(shellCss).toContain(".pl-avisos-tab");
    expect(shellCss).toContain(".pl-glossary-popover");
    expect(shellCss).toContain(".pl-glossary-close");
    expect(shellCss).toContain("color: var(--pl-text-secondary)");
    expect(shellCss).toContain("background: var(--pl-surface-hover)");
    expect(shellCss).toContain("min-inline-size: 44px");
    expect(shellCss).toContain("min-block-size: 44px");
    expect(shellCss).not.toMatch(/backdrop-filter/i);
    expect(shellCss).not.toMatch(/transition[^;{}]*box-shadow/i);
    expect(shellCss).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    expect(shellCss).not.toMatch(/sofascore/i);

    for (const css of splitCss) {
      expect(css).toContain("min-inline-size: 44px");
      expect(css).toContain("min-block-size: 44px");
      expect(css).not.toMatch(/backdrop-filter/i);
      expect(css).not.toMatch(/transition[^;{}]*box-shadow/i);
      expect(css).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
      expect(css).not.toMatch(/sofascore/i);
    }
  });
});
