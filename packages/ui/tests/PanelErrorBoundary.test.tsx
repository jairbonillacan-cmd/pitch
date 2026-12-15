import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DrawerErrorBoundary } from "../src/platform/components/DrawerErrorBoundary";
import { PanelErrorBoundary } from "../src/platform/components/PanelErrorBoundary";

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
  readonly attrs = new Map<string, string>();
  readonly style: Record<string, string> = {};

  constructor(tagName: string, ownerDocument: MiniDocument) {
    super(1, tagName.toUpperCase(), ownerDocument);
    this.tagName = tagName.toUpperCase();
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

  get children(): MiniElement[] {
    return this.childNodes.filter((child): child is MiniElement => child instanceof MiniElement);
  }

  setAttribute(name: string, value: string): void {
    this.attrs.set(name.toLowerCase(), String(value));
  }

  getAttribute(name: string): string | null {
    return this.attrs.get(name.toLowerCase()) ?? null;
  }

  removeAttribute(name: string): void {
    this.attrs.delete(name.toLowerCase());
  }

  hasAttribute(name: string): boolean {
    return this.attrs.has(name.toLowerCase());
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

function setupMiniDom(): {
  readonly container: MiniElement;
  readonly reload: ReturnType<typeof vi.fn>;
  readonly caught: unknown[];
  readonly root: Root;
} {
  const doc = new MiniDocument();
  const reload = vi.fn();
  const caught: unknown[] = [];
  class MiniIFrameElement {}
  const win = Object.assign(new EventTarget(), {
    document: doc,
    navigator: { userAgent: "vitest" },
    HTMLElement: MiniElement,
    HTMLIFrameElement: MiniIFrameElement,
    Element: MiniElement,
    Node: MiniNode,
    location: {
      pathname: "/app/account",
      search: "",
      origin: "http://127.0.0.1",
      href: "http://127.0.0.1/app/account",
      reload,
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
  vi.stubGlobal("HTMLIFrameElement", MiniIFrameElement);
  vi.stubGlobal("Element", MiniElement);
  vi.stubGlobal("Node", MiniNode);
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  const container = doc.createElement("div");
  doc.body.appendChild(container);
  const root = createRoot(stubAs<Element>(container), {
    onCaughtError: (err) => {
      caught.push(err);
    },
  });
  return { container, reload, caught, root };
}

function clickElement(target: MiniElement): void {
  const ev = new Event("click", { bubbles: true, cancelable: true });
  Object.assign(ev, { button: 0 });
  target.dispatchEvent(ev);
}

function Bomb({
  getError,
  onRender,
}: {
  readonly getError: () => unknown;
  readonly onRender?: () => void;
}): React.JSX.Element {
  onRender?.();
  const error = getError();
  if (error !== null) {
    throw error;
  }
  return <div data-testid="healthy-child">Vista recuperada</div>;
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("PanelErrorBoundary y DrawerErrorBoundary", () => {
  it("renderiza hijos sanos en SSR sin nodos envoltorio extra", () => {
    const panelHtml = renderToStaticMarkup(
      <PanelErrorBoundary title="Referidos">
        <div data-testid="panel-ok">Contenido sano</div>
      </PanelErrorBoundary>,
    );
    expect(panelHtml).toBe('<div data-testid="panel-ok">Contenido sano</div>');

    const drawerHtml = renderToStaticMarkup(
      <DrawerErrorBoundary title="Bet Lab">
        <div data-testid="drawer-ok">Drawer sano</div>
      </DrawerErrorBoundary>,
    );
    expect(drawerHtml).toBe('<div data-testid="drawer-ok">Drawer sano</div>');
  });

  it("captura errores, muestra fallback role=alert con botón min-h-11 y reintenta llamando onRetry", async () => {
    const { container, caught, root } = setupMiniDom();
    const onRetry = vi.fn();
    let currentError: unknown = new Error("fallo inesperado");
    let renders = 0;

    function Host(): React.JSX.Element {
      return (
        <PanelErrorBoundary title="No pudimos cargar preferencias" onRetry={onRetry}>
          <Bomb
            getError={() => currentError}
            onRender={() => {
              renders += 1;
            }}
          />
        </PanelErrorBoundary>
      );
    }

    try {
      await act(async () => {
        root.render(<Host />);
      });

      expect(caught).toHaveLength(1);
      const alert = container.find((el) => el.getAttribute("role") === "alert");
      expect(alert).not.toBeNull();
      expect(alert!.getAttribute("data-error-boundary-variant")).toBe("panel");
      expect(alert!.textContent).toContain("No pudimos cargar preferencias");
      expect(alert!.textContent).toContain("tu sesión sigue activa");
      expect(alert!.textContent.toLowerCase()).not.toContain("sofascore");

      const retryBtn = alert!.find((el) => el.tagName === "BUTTON");
      expect(retryBtn).not.toBeNull();
      expect(retryBtn!.getAttribute("type")).toBe("button");
      expect(retryBtn!.className).toContain("min-h-11");
      expect(retryBtn!.textContent).toBe("Reintentar");

      const rendersBeforeRetry = renders;
      currentError = null;
      await act(async () => {
        clickElement(retryBtn!);
      });

      expect(onRetry).toHaveBeenCalledTimes(1);
      expect(renders).toBeGreaterThan(rendersBeforeRetry);
      expect(container.find((el) => el.getAttribute("role") === "alert")).toBeNull();
      expect(container.textContent).toContain("Vista recuperada");
    } finally {
      await act(async () => {
        root.unmount();
      });
    }
  });

  it("se reinicia automáticamente solo cuando cambian resetKeys", async () => {
    const { container, root } = setupMiniDom();
    const onRetry = vi.fn();
    let currentError: unknown = new Error("fallo en pestaña");

    function Host({ tab }: { readonly tab: string }): React.JSX.Element {
      return (
        <PanelErrorBoundary resetKeys={[tab]} onRetry={onRetry}>
          <Bomb getError={() => currentError} />
        </PanelErrorBoundary>
      );
    }

    try {
      await act(async () => {
        root.render(<Host tab="prefs" />);
      });
      expect(container.find((el) => el.getAttribute("role") === "alert")).not.toBeNull();

      currentError = null;
      await act(async () => {
        root.render(<Host tab="prefs" />);
      });
      expect(container.find((el) => el.getAttribute("role") === "alert")).not.toBeNull();

      await act(async () => {
        root.render(<Host tab="referrals" />);
      });
      expect(container.find((el) => el.getAttribute("role") === "alert")).toBeNull();
      expect(container.textContent).toContain("Vista recuperada");
      expect(onRetry).not.toHaveBeenCalled();
    } finally {
      await act(async () => {
        root.unmount();
      });
    }
  });

  it("detecta ChunkLoadError (y causa anidada), muestra copy de recarga y respeta onRetry o reload", async () => {
    const chunkErr = new Error("Loading chunk 482 failed.");
    const nestedErr = new Error("import wrapper", {
      cause: new Error("Failed to fetch dynamically imported module: /_next/static/x.js"),
    });
    const namedErr = new Error("network");
    namedErr.name = "ChunkLoadError";

    for (const err of [chunkErr, nestedErr, namedErr]) {
      const { container, reload, root } = setupMiniDom();
      try {
        await act(async () => {
          root.render(
            <PanelErrorBoundary>
              <Bomb getError={() => err} />
            </PanelErrorBoundary>,
          );
        });
        const alert = container.find((el) => el.getAttribute("role") === "alert");
        expect(alert).not.toBeNull();
        expect(alert!.textContent).toContain("Actualizamos PitchLab");
        expect(alert!.textContent).toContain("Recarga la página");

        const btn = alert!.find((el) => el.tagName === "BUTTON");
        expect(btn!.textContent).toBe("Recargar página");
        expect(btn!.className).toContain("min-h-11");

        await act(async () => {
          clickElement(btn!);
        });
        expect(reload).toHaveBeenCalledTimes(1);
      } finally {
        await act(async () => {
          root.unmount();
        });
      }
    }

    const { container, reload, root } = setupMiniDom();
    const onRetry = vi.fn();
    let currentError: unknown = chunkErr;
    try {
      await act(async () => {
        root.render(
          <PanelErrorBoundary onRetry={onRetry}>
            <Bomb getError={() => currentError} />
          </PanelErrorBoundary>,
        );
      });
      const btn = container.find((el) => el.tagName === "BUTTON")!;
      currentError = null;
      await act(async () => {
        clickElement(btn);
      });
      expect(onRetry).toHaveBeenCalledTimes(1);
      expect(reload).not.toHaveBeenCalled();
      expect(container.textContent).toContain("Vista recuperada");
    } finally {
      await act(async () => {
        root.unmount();
      });
    }
  });

  it("soporta variant=drawer con onClose y variant=inline compacto sin h2", async () => {
    const { container, root } = setupMiniDom();
    const onClose = vi.fn();
    try {
      await act(async () => {
        root.render(
          <PanelErrorBoundary variant="drawer" title="Bet Builder" onClose={onClose}>
            <Bomb getError={() => new Error("boom")} />
          </PanelErrorBoundary>,
        );
      });
      const drawerAlert = container.find((el) => el.getAttribute("role") === "alert")!;
      expect(drawerAlert.getAttribute("data-error-boundary-variant")).toBe("drawer");
      expect(drawerAlert.find((el) => el.tagName === "H2")?.textContent).toBe("Bet Builder");
      const buttons = drawerAlert.findAll((el) => el.tagName === "BUTTON");
      expect(buttons).toHaveLength(2);
      expect(buttons[1]!.textContent).toBe("Cerrar");
      expect(buttons[1]!.getAttribute("type")).toBe("button");
      expect(buttons[1]!.className).toContain("min-h-11");

      await act(async () => {
        clickElement(buttons[1]!);
      });
      expect(onClose).toHaveBeenCalledTimes(1);

      await act(async () => {
        root.render(
          <PanelErrorBoundary key="inline" variant="inline">
            <Bomb getError={() => new Error("boom inline")} />
          </PanelErrorBoundary>,
        );
      });
      const inlineAlert = container.find((el) => el.getAttribute("role") === "alert")!;
      expect(inlineAlert.getAttribute("data-error-boundary-variant")).toBe("inline");
      expect(inlineAlert.find((el) => el.tagName === "H2")).toBeNull();
      expect(inlineAlert.textContent).toContain("Bloque no disponible");
      expect(inlineAlert.findAll((el) => el.tagName === "BUTTON")).toHaveLength(1);
      expect(inlineAlert.find((el) => el.tagName === "BUTTON")!.className).toContain("min-h-11");
    } finally {
      await act(async () => {
        root.unmount();
      });
    }
  });

  it("mantiene paridad retrocompatible en DrawerErrorBoundary", async () => {
    const { container, root } = setupMiniDom();
    const onClose = vi.fn();
    let currentError: unknown = new Error("drawer crash");

    function Host(): React.JSX.Element {
      return (
        <DrawerErrorBoundary onClose={onClose}>
          <Bomb getError={() => currentError} />
        </DrawerErrorBoundary>
      );
    }

    try {
      await act(async () => {
        root.render(<Host />);
      });
      const alert = container.find((el) => el.getAttribute("role") === "alert")!;
      expect(alert.getAttribute("data-error-boundary-variant")).toBe("drawer");
      expect(alert.textContent).toContain("Panel temporalmente no disponible");
      expect(alert.textContent).toContain("No pudimos mostrar esta vista. Reintenta; tu sesión sigue activa.");

      const [retryBtn, closeBtn] = alert.findAll((el) => el.tagName === "BUTTON");
      expect(retryBtn?.textContent).toBe("Reintentar");
      expect(closeBtn?.textContent).toBe("Cerrar");

      await act(async () => {
        clickElement(closeBtn!);
      });
      expect(onClose).toHaveBeenCalledTimes(1);

      currentError = null;
      await act(async () => {
        clickElement(retryBtn!);
      });
      expect(container.find((el) => el.getAttribute("role") === "alert")).toBeNull();
      expect(container.textContent).toContain("Vista recuperada");
    } finally {
      await act(async () => {
        root.unmount();
      });
    }
  });
});
