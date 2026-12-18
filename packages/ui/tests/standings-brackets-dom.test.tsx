import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  KnockoutBracketSvgPanel,
  StandingsSplitsPanel,
  type BracketTeamSlotData,
  type LeagueKnockoutBracketData,
  type LeagueStandingsSplitsData,
  type StandingsSplitRow,
} from "../src/platform/club/StandingsBracketsSection";

const HTML_NS = "http://www.w3.org/1999/xhtml";
const SVG_NS = "http://www.w3.org/2000/svg";

function stubAs<T>(value: object | null): T {
  const holder = Object.create(null);
  holder.value = value;
  return holder.value;
}

interface ListenerEntry {
  readonly listener: EventListenerOrEventListenerObject;
  readonly capture: boolean;
}

class MiniNode {
  readonly nodeType: number;
  readonly nodeName: string;
  readonly ownerDocument: MiniDocument;
  parentNode: MiniNode | null = null;
  readonly childNodes: MiniNode[] = [];
  private readonly listeners = new Map<string, ListenerEntry[]>();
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
    return this.childNodes.map((child) => child.textContent).join("");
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
  readonly namespaceURI: string;
  readonly attrs = new Map<string, string>();
  readonly style: Record<string, string> = {};

  constructor(tagName: string, ownerDocument: MiniDocument, namespaceURI = HTML_NS) {
    const normalized = namespaceURI === SVG_NS ? tagName : tagName.toUpperCase();
    super(1, normalized, ownerDocument);
    this.tagName = normalized;
    this.namespaceURI = namespaceURI;
  }

  get className(): string {
    return this.attrs.get("class") ?? "";
  }

  set className(val: string) {
    this.setAttribute("class", val);
  }

  get type(): string {
    return this.attrs.get("type") ?? "";
  }

  set type(val: string) {
    this.setAttribute("type", val);
  }

  get open(): boolean {
    return this.attrs.has("open");
  }

  set open(val: boolean) {
    if (val) this.attrs.set("open", "");
    else this.attrs.delete("open");
  }

  get children(): MiniElement[] {
    return this.childNodes.filter((child): child is MiniElement => child instanceof MiniElement);
  }

  setAttribute(name: string, value: string): void {
    this.attrs.set(this.namespaceURI === SVG_NS ? name : name.toLowerCase(), String(value));
  }

  setAttributeNS(_ns: string | null, name: string, value: string): void {
    this.attrs.set(name, String(value));
  }

  getAttribute(name: string): string | null {
    return this.attrs.get(this.namespaceURI === SVG_NS ? name : name.toLowerCase()) ?? null;
  }

  removeAttribute(name: string): void {
    this.attrs.delete(this.namespaceURI === SVG_NS ? name : name.toLowerCase());
  }

  removeAttributeNS(_ns: string | null, name: string): void {
    this.attrs.delete(name);
  }

  hasAttribute(name: string): boolean {
    return this.attrs.has(this.namespaceURI === SVG_NS ? name : name.toLowerCase());
  }

  findAll(predicate: (el: MiniElement) => boolean): MiniElement[] {
    const out: MiniElement[] = [];
    for (const child of this.children) {
      if (predicate(child)) out.push(child);
      out.push(...child.findAll(predicate));
    }
    return out;
  }

  find(predicate: (el: MiniElement) => boolean): MiniElement | null {
    return this.findAll(predicate)[0] ?? null;
  }
}

class MiniDocument extends MiniNode {
  readonly documentElement: MiniElement;
  readonly head: MiniElement;
  readonly body: MiniElement;
  activeElement: MiniElement | null = null;
  defaultView: Window | null = null;

  constructor() {
    super(9, "#document", stubAs<MiniDocument>(null));
    Object.defineProperty(this, "ownerDocument", { value: this });
    this.documentElement = new MiniElement("html", this);
    this.head = new MiniElement("head", this);
    this.body = new MiniElement("body", this);
    this.documentElement.appendChild(this.head);
    this.documentElement.appendChild(this.body);
    this.appendChild(this.documentElement);
  }

  createElement(tagName: string): MiniElement {
    return new MiniElement(tagName, this, HTML_NS);
  }

  createElementNS(ns: string, tagName: string): MiniElement {
    return new MiniElement(tagName, this, ns);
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

function setupMiniDom(): { readonly container: MiniElement; readonly root: Root } {
  const doc = new MiniDocument();
  class MiniIFrameElement {}
  const win = Object.assign(new EventTarget(), {
    document: doc,
    navigator: { userAgent: "vitest" },
    HTMLElement: MiniElement,
    SVGElement: MiniElement,
    HTMLDetailsElement: MiniElement,
    HTMLIFrameElement: MiniIFrameElement,
    Element: MiniElement,
    Node: MiniNode,
    location: {
      pathname: "/app/nba/t/orlando-magic",
      search: "",
      origin: "http://127.0.0.1",
      href: "http://127.0.0.1/app/nba/t/orlando-magic",
    },
    setTimeout: globalThis.setTimeout.bind(globalThis),
    clearTimeout: globalThis.clearTimeout.bind(globalThis),
    requestAnimationFrame: (cb: FrameRequestCallback) => globalThis.setTimeout(() => cb(0), 0),
    cancelAnimationFrame: (id: number) => globalThis.clearTimeout(id),
  });
  doc.defaultView = stubAs<Window>(win);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("window", win);
  vi.stubGlobal("document", doc);
  vi.stubGlobal("HTMLElement", MiniElement);
  vi.stubGlobal("SVGElement", MiniElement);
  vi.stubGlobal("HTMLDetailsElement", MiniElement);
  vi.stubGlobal("HTMLIFrameElement", MiniIFrameElement);
  vi.stubGlobal("Element", MiniElement);
  vi.stubGlobal("Node", MiniNode);
  const container = doc.createElement("div");
  doc.body.appendChild(container);
  const root = createRoot(stubAs<Element>(container));
  return { container, root };
}

function clickElement(target: MiniElement): void {
  const ev = new Event("click", { bubbles: true, cancelable: true });
  Object.assign(ev, { button: 0 });
  target.dispatchEvent(ev);
}

function makeRow(params: {
  readonly league: string;
  readonly rank: number;
  readonly slug: string;
  readonly name: string;
  readonly conference: string | null;
  readonly basketball?: boolean;
}): StandingsSplitRow {
  const { league, rank, slug, name, conference, basketball = false } = params;
  const won = Math.max(1, 35 - rank);
  const lost = Math.max(1, rank);
  return {
    rank,
    teamId: `${league}.${slug}`,
    teamSlug: slug,
    name,
    shortName: name,
    code: slug.slice(0, 3).toUpperCase(),
    teamHref: `/app/${league}/t/${slug}`,
    conference,
    division: null,
    played: won + lost,
    won,
    drawn: 0,
    lost,
    goalsFor: won * (basketball ? 112 : 2),
    goalsAgainst: lost * (basketball ? 105 : 1),
    goalDiff: (won - lost) * (basketball ? 7 : 1),
    points: won * 3,
    winPct: basketball ? won / (won + lost) : null,
    gamesBehind: basketball ? (rank === 1 ? "—" : `${rank - 1}.0`) : null,
    seed: rank,
    form: ["W", "W", "L", "W", "L"],
    zoneId: null,
    zoneLabel: null,
    zoneTone: null,
  };
}

function makeNbaStandings(): LeagueStandingsSplitsData {
  const east: StandingsSplitRow[] = Array.from({ length: 15 }, (_, idx) => {
    const rank = idx + 1;
    const isMagic = rank === 5;
    return makeRow({
      league: "nba",
      rank,
      slug: isMagic ? "orlando-magic" : `east-team-${rank}`,
      name: isMagic ? "Orlando Magic" : `East Team ${rank}`,
      conference: "Este",
      basketball: true,
    });
  });
  const west: StandingsSplitRow[] = Array.from({ length: 15 }, (_, idx) => {
    const rank = idx + 1;
    return makeRow({
      league: "nba",
      rank,
      slug: `west-team-${rank}`,
      name: `West Team ${rank}`,
      conference: "Oeste",
      basketball: true,
    });
  });
  const all = [...east, ...west];
  return {
    league: "nba",
    leagueLabel: "NBA",
    sport: "basketball",
    season: "2026-27",
    roundLabel: "Temporada regular",
    updatedAt: "2026-12-17T00:00:00Z",
    hasRelegationZones: false,
    hasConferences: true,
    conferences: ["Este", "Oeste"],
    total: all,
    home: all,
    away: all,
    zones: [],
  };
}

function makeSingleConfStandings(count: number): LeagueStandingsSplitsData {
  const rows: StandingsSplitRow[] = Array.from({ length: count }, (_, idx) => {
    const rank = idx + 1;
    return makeRow({
      league: `liga-${count}`,
      rank,
      slug: `club-${rank}`,
      name: `Club ${rank}`,
      conference: null,
    });
  });
  return {
    league: `liga-${count}`,
    leagueLabel: `Liga ${count}`,
    sport: "football",
    season: "2026",
    roundLabel: "Jornada 20",
    updatedAt: "2026-12-17T00:00:00Z",
    hasRelegationZones: false,
    hasConferences: false,
    conferences: [],
    total: rows,
    home: rows,
    away: rows,
    zones: [],
  };
}

function makeSlot(slug: string, name: string, seed: number): BracketTeamSlotData {
  return {
    teamId: `nba.${slug}`,
    teamSlug: slug,
    name,
    shortName: name,
    code: slug.slice(0, 3).toUpperCase(),
    seed,
    conference: "Este",
    gamesBehind: null,
    teamHref: `/app/nba/t/${slug}`,
    placeholder: null,
  };
}

function makeBracket(): LeagueKnockoutBracketData {
  const tie = {
    id: "east-r1-1",
    roundKey: "first_round",
    conference: "Este",
    slotIndex: 0,
    teamA: makeSlot("boston-celtics", "Celtics", 1),
    teamB: makeSlot("orlando-magic", "Magic", 8),
    aggregateA: null,
    aggregateB: null,
    penaltiesA: null,
    penaltiesB: null,
    seriesWinsA: 2,
    seriesWinsB: 1,
    bestOf: 7,
    legs: [
      {
        legNumber: 3,
        matchSlug: "celtics-vs-magic",
        dateIso: "2026-12-16",
        status: "FT" as const,
        homeTeamSlug: "orlando-magic",
        awayTeamSlug: "boston-celtics",
        homeScore: 108,
        awayScore: 101,
        extraTimeScore: null,
        penaltyShootout: null,
        href: "/app/nba/g/celtics-vs-magic",
      },
    ],
    status: "in_progress" as const,
    winnerSide: null,
    winnerTeamSlug: null,
    note: null,
  };
  return {
    league: "nba",
    leagueLabel: "NBA",
    sport: "basketball",
    season: "2026-27",
    updatedAt: "2026-12-17T00:00:00Z",
    mode: "active_knockout",
    format: "nba_playoffs",
    hasRelegationZones: false,
    rounds: [],
    conferences: [
      {
        conference: "Este",
        label: "Este",
        playIn: [],
        rounds: [
          {
            key: "first_round",
            label: "Primera ronda",
            order: 1,
            twoLegged: false,
            bestOf: 7,
            ties: [tie],
          },
        ],
      },
    ],
    finalsTie: null,
    championSlug: null,
    championName: null,
  };
}

function countTbodyRows(html: string): number {
  const match = html.match(/<tbody>([\s\S]*?)<\/tbody>/);
  if (!match) return 0;
  return (match[1]!.match(/<tr\b/g) ?? []).length;
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("StandingsBracketsSection · P3 DOM budget & lazy details", () => {
  it("defaults compact multi-conference standings to the highlighted team conference while keeping Todas and other pills", () => {
    const standings = makeNbaStandings();
    const html = renderToStaticMarkup(
      <StandingsSplitsPanel standings={standings} highlightTeamSlug="orlando-magic" compact />,
    );

    expect(countTbodyRows(html)).toBe(15);
    expect(html).toContain("/app/nba/t/orlando-magic");
    expect(html).not.toContain("/app/nba/t/west-team-1");
    expect(html).toMatch(/class="pl-sb-conf-btn is-active" aria-pressed="true">Este<\/button>/);
    expect(html).toMatch(/class="pl-sb-conf-btn" aria-pressed="false">Todas<\/button>/);
    expect(html).toMatch(/class="pl-sb-conf-btn" aria-pressed="false">Oeste<\/button>/);
    expect(html.toLowerCase()).not.toContain("sofascore");
  });

  it("resets user conference selection when navigating to a team in the opposite conference", () => {
    const standings = makeNbaStandings();
    const { container, root } = setupMiniDom();

    act(() => {
      root.render(
        <StandingsSplitsPanel standings={standings} highlightTeamSlug="orlando-magic" compact />,
      );
    });
    expect(container.findAll((el) => el.tagName === "TR" && el.parentElement?.tagName === "TBODY")).toHaveLength(15);

    const todasBtn = container.find((el) => el.tagName === "BUTTON" && el.textContent === "Todas");
    expect(todasBtn).not.toBeNull();
    act(() => {
      clickElement(todasBtn!);
    });
    expect(container.findAll((el) => el.tagName === "TR" && el.parentElement?.tagName === "TBODY")).toHaveLength(30);

    act(() => {
      root.render(
        <StandingsSplitsPanel standings={standings} highlightTeamSlug="west-team-2" compact />,
      );
    });
    const westRows = container.findAll((el) => el.tagName === "TR" && el.parentElement?.tagName === "TBODY");
    expect(westRows).toHaveLength(15);
    expect(container.textContent).toContain("West Team 2");
    expect(container.textContent).not.toContain("Orlando Magic");

    act(() => {
      root.unmount();
    });
  });

  it("defaults compact multi-conference standings to all when highlightTeamSlug is omitted or unknown", () => {
    const standings = makeNbaStandings();
    const withoutSlug = renderToStaticMarkup(<StandingsSplitsPanel standings={standings} compact />);
    const unknownSlug = renderToStaticMarkup(
      <StandingsSplitsPanel standings={standings} highlightTeamSlug="equipo-inexistente" compact />,
    );

    expect(countTbodyRows(withoutSlug)).toBe(30);
    expect(withoutSlug).toMatch(/class="pl-sb-conf-btn is-active" aria-pressed="true">Todas<\/button>/);
    expect(countTbodyRows(unknownSlug)).toBe(30);
    expect(unknownSlug).toMatch(/class="pl-sb-conf-btn is-active" aria-pressed="true">Todas<\/button>/);
  });

  it("keeps non-compact multi-conference standings on all even with highlightTeamSlug", () => {
    const standings = makeNbaStandings();
    const html = renderToStaticMarkup(
      <StandingsSplitsPanel standings={standings} highlightTeamSlug="orlando-magic" />,
    );

    expect(countTbodyRows(html)).toBe(30);
    expect(html).toContain("/app/nba/t/orlando-magic");
    expect(html).toContain("/app/nba/t/west-team-1");
    expect(html).toMatch(/class="pl-sb-conf-btn is-active" aria-pressed="true">Todas<\/button>/);
  });

  it("renders KnockoutBracketSvgPanel summary without .pl-sb-details-list until details is toggled open", () => {
    const bracket = makeBracket();
    const ssrHtml = renderToStaticMarkup(
      <KnockoutBracketSvgPanel bracket={bracket} highlightTeamSlug="orlando-magic" />,
    );

    expect(ssrHtml).toContain("Ver detalle tabular de cruces (1)");
    expect(ssrHtml).not.toContain("pl-sb-details-list");
    expect(ssrHtml).not.toContain("pl-sb-detail-row");
    expect(ssrHtml.toLowerCase()).not.toContain("sofascore");

    const { container, root } = setupMiniDom();
    act(() => {
      root.render(<KnockoutBracketSvgPanel bracket={bracket} highlightTeamSlug="orlando-magic" />);
    });
    const details = container.find((el) => el.tagName === "DETAILS");
    expect(details).not.toBeNull();
    expect(container.find((el) => el.className.includes("pl-sb-details-list"))).toBeNull();

    act(() => {
      details!.open = true;
      details!.dispatchEvent(new Event("toggle", { bubbles: false }));
    });
    expect(container.find((el) => el.className.includes("pl-sb-details-list"))).not.toBeNull();
    expect(container.findAll((el) => el.className.includes("pl-sb-detail-row"))).toHaveLength(1);

    act(() => {
      details!.open = false;
      details!.dispatchEvent(new Event("toggle", { bubbles: false }));
    });
    expect(container.find((el) => el.className.includes("pl-sb-details-list"))).toBeNull();

    act(() => {
      root.unmount();
    });
  });

  it("caps 28-team single-conference compact standings to a centered 16-row window with expand button, leaving 20-team leagues untouched", () => {
    const league28 = makeSingleConfStandings(28);
    const centeredHtml = renderToStaticMarkup(
      <StandingsSplitsPanel standings={league28} highlightTeamSlug="club-15" compact />,
    );
    expect(countTbodyRows(centeredHtml)).toBe(16);
    expect(centeredHtml).toContain("/app/liga-28/t/club-7\"");
    expect(centeredHtml).toContain("/app/liga-28/t/club-15\"");
    expect(centeredHtml).toContain("/app/liga-28/t/club-22\"");
    expect(centeredHtml).not.toContain("/app/liga-28/t/club-6\"");
    expect(centeredHtml).not.toContain("/app/liga-28/t/club-23\"");
    expect(centeredHtml).toContain("Ver tabla completa (28)");
    expect(centeredHtml).toContain("min-h-11");

    const topHtml = renderToStaticMarkup(<StandingsSplitsPanel standings={league28} compact />);
    expect(countTbodyRows(topHtml)).toBe(16);
    expect(topHtml).toContain("/app/liga-28/t/club-1\"");
    expect(topHtml).toContain("/app/liga-28/t/club-16\"");
    expect(topHtml).not.toContain("/app/liga-28/t/club-17\"");

    const { container, root } = setupMiniDom();
    act(() => {
      root.render(
        <StandingsSplitsPanel standings={league28} highlightTeamSlug="club-15" compact />,
      );
    });
    const expandBtn = container.find((el) => el.hasAttribute("data-standings-expand"));
    expect(expandBtn).not.toBeNull();
    expect(expandBtn!.type).toBe("button");
    expect(expandBtn!.textContent).toBe("Ver tabla completa (28)");
    act(() => {
      clickElement(expandBtn!);
    });
    expect(container.findAll((el) => el.tagName === "TR" && el.parentElement?.tagName === "TBODY")).toHaveLength(28);
    expect(container.find((el) => el.hasAttribute("data-standings-expand"))).toBeNull();
    act(() => {
      root.unmount();
    });

    const league20 = makeSingleConfStandings(20);
    const html20 = renderToStaticMarkup(
      <StandingsSplitsPanel standings={league20} highlightTeamSlug="club-10" compact />,
    );
    expect(countTbodyRows(html20)).toBe(20);
    expect(html20).not.toContain("Ver tabla completa");
  });
});
