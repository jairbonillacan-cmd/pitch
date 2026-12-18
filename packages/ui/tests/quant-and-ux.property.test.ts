import fc from "fast-check";
import {
  act,
  createElement,
  type PointerEvent as ReactPointerEvent,
  type RefObject,
  type TouchEvent as ReactTouchEvent,
} from "react";
import { createRoot } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { computeStatBarWidths } from "../src/platform/atomic/AtomicStatComparisonBar";
import { computeDeVigProbs } from "../src/platform/bookmakers";
import {
  MAX_CREDIBLE_PARLAY_CLV_PCT,
  MAX_CREDIBLE_SINGLE_CLV_PCT,
  MIN_CREDIBLE_CLV_PCT,
  isCredibleClvPct,
} from "../src/platform/clv-bounds";
import { SportOutlookCard } from "../src/platform/club/match/sport-outlook/SportOutlookCard";
import type { SportOutlookInput } from "../src/platform/club/match/sport-outlook/sport-outlook-types";
import {
  hasScrolledAncestor,
  shouldDismissSheetSwipe,
  useSheetSwipeDismiss,
} from "../src/platform/components/use-sheet-swipe-dismiss";
import {
  pickStatusFor,
  relativeTimeLabel,
  type ServerSocialPick,
} from "../src/platform/social-sync";
import { STORY_DATASET } from "../src/platform/story-fixtures";
import type { PlatformGame, SocialPostPick } from "../src/platform/types";

const NUM_RUNS = 150;
const DAY_MS = 86_400_000;
const MX_TIME_ZONE = "America/Mexico_City";

const MX_SHORT_DATE_FMT = new Intl.DateTimeFormat("es-MX", {
  day: "numeric",
  month: "short",
  timeZone: MX_TIME_ZONE,
});

const MX_TIME_H23_FMT = new Intl.DateTimeFormat("es-MX", {
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
  timeZone: MX_TIME_ZONE,
});

const BASE_OUTLOOK: SportOutlookInput = {
  sport: "nhl",
  homeTeam: "Edmonton",
  awayTeam: "Vancouver",
  pHome: 0.57,
  pAway: 0.43,
  pHomeReg: 0.47,
  pOtReg: 0.21,
  pAwayReg: 0.32,
  expectedHome: 3.4,
  expectedAway: 2.9,
  drivers: [
    { factor: "starting_goalie_matchup", impactLogit: -0.09, impactUnits: -0.17 },
    { factor: "even_strength_xg_possession", impactLogit: 0.21, impactUnits: 0.38 },
  ],
  lines: [{ kind: "total", line: 6.5, p: 0.46 }],
  confirmations: [],
  rest: { away: { backToBack: false }, home: { restDays: 1 } },
  generatedAtUtc: "2026-12-16T06:00:00Z",
};

const BASE_SOCIAL_PICK: ServerSocialPick = {
  pickId: "pick-prop-1",
  gameId: "game-prop-1",
  label: "Más de 2.5 goles",
  units: 1,
  userDecimal: 1.9,
  fairDecimal: 1.85,
  modelProbability: 0.54,
};

function stubAs<T>(value: object): T {
  const holder = Object.create(null);
  holder.value = value;
  return holder.value;
}

class MiniNode {
  readonly nodeType: number;
  readonly nodeName: string;
  readonly ownerDocument: MiniDocument | null;
  parentNode: MiniNode | null = null;
  readonly childNodes: MiniNode[] = [];
  private _nodeValue = "";

  constructor(nodeType: number, nodeName: string, ownerDocument: MiniDocument | null) {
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
    if (val && this.ownerDocument) {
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

  addEventListener(): void {}
  removeEventListener(): void {}
  dispatchEvent(): boolean {
    return true;
  }
}

class MiniElement extends MiniNode {
  readonly tagName: string;
  readonly namespaceURI = "http://www.w3.org/1999/xhtml";
  scrollTop = 0;
  readonly capturedPointers = new Set<number>();
  readonly style: Record<string, string | ((...args: string[]) => string | void)> = {
    setProperty: () => undefined,
    removeProperty: () => undefined,
    getPropertyValue: () => "",
  };

  constructor(tagName: string, ownerDocument: MiniDocument) {
    super(1, tagName.toUpperCase(), ownerDocument);
    this.tagName = tagName.toUpperCase();
  }

  get children(): MiniElement[] {
    return this.childNodes.filter((child): child is MiniElement => child instanceof MiniElement);
  }

  setAttribute(): void {}
  getAttribute(): string | null {
    return null;
  }
  removeAttribute(): void {}
  hasAttribute(): boolean {
    return false;
  }
  closest(): MiniElement | null {
    return null;
  }
  setPointerCapture(pointerId: number): void {
    this.capturedPointers.add(pointerId);
  }
  hasPointerCapture(pointerId: number): boolean {
    return this.capturedPointers.has(pointerId);
  }
  releasePointerCapture(pointerId: number): void {
    this.capturedPointers.delete(pointerId);
  }
}

class MiniDocument extends MiniNode {
  readonly documentElement: MiniElement;
  readonly head: MiniElement;
  readonly body: MiniElement;
  activeElement: MiniElement | null = null;
  defaultView: Window | null = null;

  constructor() {
    super(9, "#document", null);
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

function makeTouchEvent(clientY: number, target: MiniElement): ReactTouchEvent<HTMLElement> {
  return stubAs<ReactTouchEvent<HTMLElement>>({
    target,
    currentTarget: target,
    touches: [{ clientY }],
  });
}

function makePointerEvent(
  clientY: number,
  target: MiniElement,
  pointerId = 1,
): ReactPointerEvent<HTMLElement> {
  return stubAs<ReactPointerEvent<HTMLElement>>({
    target,
    currentTarget: target,
    clientY,
    pointerId,
    button: 0,
    pointerType: "touch",
  });
}

function setupMiniDom(): { doc: MiniDocument; container: MiniElement } {
  const doc = new MiniDocument();
  const container = doc.createElement("div");
  doc.body.appendChild(container);
  class MiniIFrameElement extends MiniElement {}
  const win = Object.assign(new EventTarget(), {
    document: doc,
    HTMLIFrameElement: MiniIFrameElement,
    navigator: { userAgent: "Mozilla/5.0", platform: "Linux x86_64" },
    matchMedia: () => ({
      matches: false,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
      addListener: () => undefined,
      removeListener: () => undefined,
    }),
    setTimeout: globalThis.setTimeout.bind(globalThis),
    clearTimeout: globalThis.clearTimeout.bind(globalThis),
    setInterval: globalThis.setInterval.bind(globalThis),
    clearInterval: globalThis.clearInterval.bind(globalThis),
    requestAnimationFrame: (cb: FrameRequestCallback) =>
      globalThis.setTimeout(() => cb(Date.now()), 0),
    cancelAnimationFrame: (id: number) => globalThis.clearTimeout(id),
    getComputedStyle: () => ({ scrollbarWidth: "none" }),
    scrollY: 0,
  });
  doc.defaultView = stubAs<Window>(win);

  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("window", win);
  vi.stubGlobal("document", doc);
  vi.stubGlobal("navigator", win.navigator);
  vi.stubGlobal("Node", MiniNode);
  vi.stubGlobal("Element", MiniElement);
  vi.stubGlobal("HTMLElement", MiniElement);
  vi.stubGlobal("HTMLIFrameElement", MiniIFrameElement);
  return { doc, container };
}

function extractRenderedOutlookTime(html: string): string | null {
  const match = html.match(
    /<time class="pl-so-time num"[^>]*>Calculado\s+(?:<!--\s*-->)?([^<]+)<\/time>/,
  );
  return match?.[1] ? match[1].trim() : null;
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("@pitchlab/ui · quant & UX fast-check properties", () => {
  describe("isCredibleClvPct", () => {
    it("enforces [-60, 25] for singles and [-60, 50] for parlays while rejecting non-finite and nullish inputs", () => {
      expect(MIN_CREDIBLE_CLV_PCT).toBe(-60);
      expect(MAX_CREDIBLE_SINGLE_CLV_PCT).toBe(25);
      expect(MAX_CREDIBLE_PARLAY_CLV_PCT).toBe(50);

      fc.assert(
        fc.property(
          fc.double({ noNaN: true, noDefaultInfinity: true, min: -1_000, max: 1_000 }),
          fc.boolean(),
          (value, isParlay) => {
            const max = isParlay ? 50 : 25;
            expect(isCredibleClvPct(value, isParlay)).toBe(value >= -60 && value <= max);
          },
        ),
        { numRuns: NUM_RUNS },
      );

      expect(isCredibleClvPct(-60, false)).toBe(true);
      expect(isCredibleClvPct(25, false)).toBe(true);
      expect(isCredibleClvPct(25.0001, false)).toBe(false);
      expect(isCredibleClvPct(25.0001, true)).toBe(true);
      expect(isCredibleClvPct(50, true)).toBe(true);
      expect(isCredibleClvPct(50.0001, true)).toBe(false);
      expect(isCredibleClvPct(-60.0001, true)).toBe(false);
      expect(isCredibleClvPct(-0, false)).toBe(true);

      for (const invalid of [
        Number.NaN,
        Number.POSITIVE_INFINITY,
        Number.NEGATIVE_INFINITY,
        null,
        undefined,
      ]) {
        expect(isCredibleClvPct(invalid, false)).toBe(false);
        expect(isCredibleClvPct(invalid, true)).toBe(false);
      }
    });
  });

  describe("computeStatBarWidths", () => {
    it("stays finite within [0, 100], respects swap(h, a) symmetry, and handles MAX_VALUE without overflow", () => {
      const arbValue = fc.oneof(
        fc.double(),
        fc.constantFrom(
          0,
          -0,
          Number.MAX_VALUE,
          -Number.MAX_VALUE,
          Number.MIN_VALUE,
          Number.NaN,
          Number.POSITIVE_INFINITY,
          Number.NEGATIVE_INFINITY,
        ),
      );
      const arbOpts = fc.record(
        {
          pct: fc.boolean(),
          signed: fc.boolean(),
          lowerIsBetter: fc.boolean(),
        },
        { requiredKeys: [] },
      );

      fc.assert(
        fc.property(arbValue, arbValue, arbOpts, (home, away, opts) => {
          const forward = computeStatBarWidths(home, away, opts);
          const swapped = computeStatBarWidths(away, home, opts);

          for (const res of [forward, swapped]) {
            expect(Number.isFinite(res.homePct)).toBe(true);
            expect(Number.isFinite(res.awayPct)).toBe(true);
            expect(res.homePct).toBeGreaterThanOrEqual(0);
            expect(res.homePct).toBeLessThanOrEqual(100);
            expect(res.awayPct).toBeGreaterThanOrEqual(0);
            expect(res.awayPct).toBeLessThanOrEqual(100);
          }

          expect(swapped.homePct).toBe(forward.awayPct);
          expect(swapped.awayPct).toBe(forward.homePct);
          expect(swapped.homeNegative).toBe(forward.awayNegative);
          expect(swapped.awayNegative).toBe(forward.homeNegative);
          const expectedLead =
            forward.lead === "home" ? "away" : forward.lead === "away" ? "home" : "tie";
          expect(swapped.lead).toBe(expectedLead);
        }),
        { numRuns: NUM_RUNS },
      );

      expect(computeStatBarWidths(Number.MAX_VALUE, Number.MAX_VALUE)).toEqual({
        homePct: 50,
        awayPct: 50,
        homeNegative: false,
        awayNegative: false,
        lead: "tie",
      });
      expect(computeStatBarWidths(Number.MAX_VALUE, 0)).toEqual({
        homePct: 100,
        awayPct: 0,
        homeNegative: false,
        awayNegative: false,
        lead: "home",
      });
      expect(computeStatBarWidths(-Number.MAX_VALUE, Number.MAX_VALUE)).toEqual({
        homePct: 100,
        awayPct: 100,
        homeNegative: true,
        awayNegative: false,
        lead: "away",
      });
    });
  });

  describe("computeDeVigProbs", () => {
    it("returns finite probabilities in [0, 1] summing within 4-dp rounding tolerance for valid odds and null otherwise", () => {
      const arbValidDecimal = fc.double({
        min: 1.0010001,
        max: 1_000_000,
        noNaN: true,
        noDefaultInfinity: true,
      });

      fc.assert(
        fc.property(fc.array(arbValidDecimal, { minLength: 2, maxLength: 16 }), (decimals) => {
          const probs = computeDeVigProbs(decimals);
          expect(probs).not.toBeNull();
          if (!probs) return;
          expect(probs).toHaveLength(decimals.length);
          let sum = 0;
          for (const prob of probs) {
            expect(Number.isFinite(prob)).toBe(true);
            expect(prob).toBeGreaterThanOrEqual(0);
            expect(prob).toBeLessThanOrEqual(1);
            sum += prob;
          }
          expect(Math.abs(sum - 1)).toBeLessThanOrEqual(decimals.length * 0.00005 + 1e-9);

          for (let i = 0; i < decimals.length; i += 1) {
            for (let j = i + 1; j < decimals.length; j += 1) {
              if (decimals[i]! < decimals[j]!) {
                expect(probs[i]!).toBeGreaterThanOrEqual(probs[j]!);
              }
            }
          }
        }),
        { numRuns: NUM_RUNS },
      );

      expect(computeDeVigProbs([])).toBeNull();
      expect(computeDeVigProbs([2])).toBeNull();
      expect(computeDeVigProbs([1.001, 2])).toBeNull();
      expect(computeDeVigProbs([1, 2])).toBeNull();
      expect(computeDeVigProbs([-2, 2])).toBeNull();
      expect(computeDeVigProbs([Number.NaN, 2])).toBeNull();
      expect(computeDeVigProbs([Number.POSITIVE_INFINITY, 2])).toBeNull();
      expect(computeDeVigProbs([Number.MAX_VALUE, Number.MAX_VALUE])).toEqual([0.5, 0.5]);
    });
  });

  describe("pickStatusFor", () => {
    it("never marks FT picks with null/undefined result as won and preserves non-open serverPickStatus precedence", () => {
      const templateGame = STORY_DATASET.games.find((game) => game.picks.length > 0);
      expect(templateGame).toBeDefined();
      if (!templateGame) return;
      const templatePick = templateGame.picks[0]!;

      const arbServerStatus = fc.constantFrom<SocialPostPick["status"] | undefined>(
        undefined,
        "open",
        "won",
        "lost",
        "void",
      );
      const arbGameStatus = fc.constantFrom<"NS" | "LIVE" | "FT">("NS", "LIVE", "FT");
      const arbResult = fc.constantFrom<"hit" | "miss" | null | undefined>(
        "hit",
        "miss",
        null,
        undefined,
      );

      fc.assert(
        fc.property(
          arbServerStatus,
          arbGameStatus,
          arbResult,
          fc.boolean(),
          (serverStatus, gameStatus, result, includeGame) => {
            const games: readonly PlatformGame[] = includeGame
              ? [
                  {
                    ...templateGame,
                    id: BASE_SOCIAL_PICK.gameId,
                    status: gameStatus,
                    picks: [
                      {
                        ...templatePick,
                        id: BASE_SOCIAL_PICK.pickId,
                        gameId: BASE_SOCIAL_PICK.gameId,
                        gameStatus,
                        result,
                      },
                    ],
                  },
                ]
              : [];

            const status = pickStatusFor(BASE_SOCIAL_PICK, games, serverStatus);
            if (serverStatus && serverStatus !== "open") {
              expect(status).toBe(serverStatus);
              return;
            }
            if (!includeGame || gameStatus !== "FT" || !result) {
              expect(status).toBe("open");
              return;
            }
            expect(status).toBe(result === "hit" ? "won" : "lost");
          },
        ),
        { numRuns: NUM_RUNS },
      );
    });
  });

  describe("useSheetSwipeDismiss & swipe helpers", () => {
    it("shouldDismissSheetSwipe rejects non-positive/non-finite offsets and enforces threshold or velocity gate", () => {
      fc.assert(
        fc.property(
          fc.double({ min: -500, max: 500, noNaN: true, noDefaultInfinity: true }),
          fc.double({ min: -5, max: 5, noNaN: true, noDefaultInfinity: true }),
          (offsetY, velocity) => {
            const dismiss = shouldDismissSheetSwipe(offsetY, velocity, 92, 0.55);
            if (offsetY <= 0) {
              expect(dismiss).toBe(false);
            } else if (offsetY >= 92) {
              expect(dismiss).toBe(true);
            } else if (offsetY >= 32 && velocity >= 0.55) {
              expect(dismiss).toBe(true);
            } else {
              expect(dismiss).toBe(false);
            }
          },
        ),
        { numRuns: NUM_RUNS },
      );

      expect(shouldDismissSheetSwipe(Number.NaN, 10)).toBe(false);
      expect(shouldDismissSheetSwipe(Number.POSITIVE_INFINITY, 10)).toBe(false);
      expect(shouldDismissSheetSwipe(50, Number.NaN)).toBe(false);
      expect(shouldDismissSheetSwipe(50, Number.POSITIVE_INFINITY)).toBe(false);

      const { doc } = setupMiniDom();
      const boundary = doc.createElement("div");
      const child = doc.createElement("div");
      boundary.appendChild(child);
      expect(hasScrolledAncestor(stubAs<EventTarget>(child), stubAs<EventTarget>(boundary))).toBe(
        false,
      );
      child.scrollTop = 12;
      expect(hasScrolledAncestor(stubAs<EventTarget>(child), stubAs<EventTarget>(boundary))).toBe(
        true,
      );
    });

    it("cancels and blocks mid-gesture dismiss drag when scrollTop becomes > 0 after starting at 0 (touch and pointer)", async () => {
      const { doc, container } = setupMiniDom();
      const scroller = doc.createElement("div");
      const target = doc.createElement("div");
      const scrollContainerRef: RefObject<HTMLElement | null> = {
        current: stubAs<HTMLElement>(scroller),
      };
      const onDismiss = vi.fn();
      let latest: ReturnType<typeof useSheetSwipeDismiss> | null = null;

      function SwipeHarness(): null {
        latest = useSheetSwipeDismiss({ onDismiss, scrollContainerRef });
        return null;
      }

      const root = createRoot(stubAs<Element>(container));
      try {
        await act(async () => {
          root.render(createElement(SwipeHarness));
        });
        expect(latest).not.toBeNull();

        await fc.assert(
          fc.asyncProperty(
            fc.integer({ min: 150, max: 500 }),
            fc.integer({ min: 1, max: 140 }),
            fc.integer({ min: 8, max: 350 }),
            fc.integer({ min: 1, max: 400 }),
            fc.boolean(),
            async (startY, upDelta, downDelta, scrolledTop, usePointer) => {
              onDismiss.mockClear();
              scroller.scrollTop = 0;

              await act(async () => {
                if (usePointer) {
                  latest!.handleProps.onPointerDown(makePointerEvent(startY, target, 1));
                  latest!.handleProps.onPointerMove(makePointerEvent(startY - upDelta, target, 1));
                  scroller.scrollTop = scrolledTop;
                  latest!.handleProps.onPointerMove(
                    makePointerEvent(startY + downDelta, target, 1),
                  );
                } else {
                  latest!.handleProps.onTouchStart(makeTouchEvent(startY, target));
                  latest!.handleProps.onTouchMove(makeTouchEvent(startY - upDelta, target));
                  scroller.scrollTop = scrolledTop;
                  latest!.handleProps.onTouchMove(makeTouchEvent(startY + downDelta, target));
                }
              });

              expect(latest!.dragging).toBe(false);
              expect(latest!.offsetY).toBe(0);

              await act(async () => {
                scroller.scrollTop = 0;
                if (usePointer) {
                  latest!.handleProps.onPointerMove(
                    makePointerEvent(startY + downDelta + 200, target, 1),
                  );
                  latest!.handleProps.onPointerUp(makePointerEvent(startY + downDelta + 200, target, 1));
                } else {
                  latest!.handleProps.onTouchMove(makeTouchEvent(startY + downDelta + 200, target));
                  latest!.handleProps.onTouchEnd();
                }
              });

              expect(latest!.dragging).toBe(false);
              expect(latest!.offsetY).toBe(0);
              expect(onDismiss).not.toHaveBeenCalled();
            },
          ),
          { numRuns: 20 },
        );

        onDismiss.mockClear();
        scroller.scrollTop = 0;
        await act(async () => {
          latest!.handleProps.onTouchStart(makeTouchEvent(100, target));
          latest!.handleProps.onTouchMove(makeTouchEvent(220, target));
        });
        expect(latest!.dragging).toBe(true);
        expect(latest!.offsetY).toBe(120);
        await act(async () => {
          latest!.handleProps.onTouchEnd();
        });
        expect(onDismiss).toHaveBeenCalledTimes(1);

        onDismiss.mockClear();
        let reads = 0;
        scrollContainerRef.current = stubAs<HTMLElement>({
          get scrollTop(): number {
            reads += 1;
            return reads <= 2 ? 0 : 80;
          },
        });
        await act(async () => {
          latest!.handleProps.onTouchStart(makeTouchEvent(300, target));
          latest!.handleProps.onTouchMove(makeTouchEvent(450, target));
          latest!.handleProps.onTouchEnd();
        });
        expect(latest!.dragging).toBe(false);
        expect(latest!.offsetY).toBe(0);
        expect(onDismiss).not.toHaveBeenCalled();
      } finally {
        await act(async () => {
          root.unmount();
        });
      }
    });
  });

  describe("relativeTimeLabel & SportOutlookCard MX h23 formatting", () => {
    it("formats relativeTimeLabel deterministically in America/Mexico_City across arbitrary timestamps and now values", () => {
      const arbDate = fc.date({
        min: new Date("2020-01-01T00:00:00Z"),
        max: new Date("2035-12-31T23:59:59Z"),
        noInvalidDate: true,
      });

      fc.assert(
        fc.property(arbDate, arbDate, (at, now) => {
          const iso = at.toISOString();
          const label = relativeTimeLabel(iso, now);
          const diff = Math.max(0, now.getTime() - at.getTime());
          const min = Math.floor(diff / 60_000);
          if (min < 1) {
            expect(label).toBe("Ahora");
          } else if (min < 60) {
            expect(label).toBe(`Hace ${min} min`);
          } else {
            const hours = Math.floor(min / 60);
            if (hours < 24) {
              expect(label).toBe(`Hace ${hours} h`);
            } else {
              const days = Math.floor(hours / 24);
              if (days < 7) {
                expect(label).toBe(`Hace ${days} d`);
              } else {
                expect(label).toBe(MX_SHORT_DATE_FMT.format(at));
              }
            }
          }
          expect(relativeTimeLabel(iso, now)).toBe(label);
        }),
        { numRuns: NUM_RUNS },
      );

      expect(relativeTimeLabel("2026-12-16T02:00:00Z", new Date(Date.parse("2026-12-16T02:00:00Z") + 10 * DAY_MS))).toBe(
        MX_SHORT_DATE_FMT.format(new Date("2026-12-16T02:00:00Z")),
      );
      expect(relativeTimeLabel("2026-12-16T02:00:00Z", new Date("2026-12-30T00:00:00Z"))).toContain(
        "15",
      );
      expect(relativeTimeLabel("invalid-date", new Date("2026-12-30T00:00:00Z"))).toBe("");
    });

    it("renders SportOutlookCard timestamp pinned to America/Mexico_City h23 and never emits 24:xx", () => {
      const midnightHtml = renderToStaticMarkup(
        createElement(SportOutlookCard, {
          outlook: { ...BASE_OUTLOOK, generatedAtUtc: "2026-12-16T06:00:00Z" },
          oddsFormat: "decimal",
        }),
      );
      expect(extractRenderedOutlookTime(midnightHtml)).toBe("00:00");
      expect(midnightHtml).not.toContain("24:");

      const arbDate = fc.date({
        min: new Date("2024-01-01T00:00:00Z"),
        max: new Date("2030-12-31T23:59:59Z"),
        noInvalidDate: true,
      });

      fc.assert(
        fc.property(arbDate, (at) => {
          const iso = at.toISOString();
          const html = renderToStaticMarkup(
            createElement(SportOutlookCard, {
              outlook: { ...BASE_OUTLOOK, generatedAtUtc: iso },
              oddsFormat: "decimal",
            }),
          );
          const rendered = extractRenderedOutlookTime(html);
          expect(rendered).toBe(MX_TIME_H23_FMT.format(at));
          expect(rendered).toMatch(/^(?:[01]\d|2[0-3]):[0-5]\d$/);
          expect(rendered?.startsWith("24:")).toBe(false);
        }),
        { numRuns: 30 },
      );
    });
  });
});
