import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  requestJson,
  useJsonMutation,
  type JsonMutationRequest,
  type JsonMutationResult,
  type UseJsonMutationOptions,
  type UseJsonMutationResult,
} from "../src/platform/hooks";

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

function setupMiniDom(): MiniElement {
  const doc = new MiniDocument();
  const container = doc.createElement("div");
  doc.body.appendChild(container);
  class MiniIFrameElement extends MiniElement {}
  const win = Object.assign(new EventTarget(), {
    document: doc,
    HTMLIFrameElement: MiniIFrameElement,
    navigator: { userAgent: "Mozilla/5.0", platform: "Linux x86_64" },
    setTimeout: globalThis.setTimeout.bind(globalThis),
    clearTimeout: globalThis.clearTimeout.bind(globalThis),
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
  return container;
}

interface Deferred<T> {
  readonly promise: Promise<T>;
  readonly resolve: (value: T) => void;
  readonly reject: (reason?: unknown) => void;
}

function createDeferred<T>(): Deferred<T> {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

async function mountMutation<TInput, TData>(
  buildRequest: (input: TInput) => JsonMutationRequest,
  options?: UseJsonMutationOptions<TInput, TData>,
): Promise<{
  readonly current: () => UseJsonMutationResult<TInput, TData>;
  readonly unmount: () => Promise<void>;
}> {
  const container = setupMiniDom();
  let latest: UseJsonMutationResult<TInput, TData> | null = null;
  function Harness(): null {
    latest = useJsonMutation(buildRequest, options);
    return null;
  }
  const root: Root = createRoot(stubAs<Element>(container));
  await act(async () => {
    root.render(createElement(Harness));
  });
  return {
    current: () => {
      if (!latest) throw new Error("Mutation harness not mounted");
      return latest;
    },
    unmount: async () => {
      await act(async () => {
        root.unmount();
      });
    },
  };
}

describe("requestJson", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("serializes plain object and array bodies with JSON headers and same-origin credentials", async () => {
    const fetcher = vi.fn<typeof fetch>(async () => jsonResponse({ ok: true, id: "1" }, 201));
    const objectRes = await requestJson<{ ok: boolean; id: string }>("/api/me/feedback", {
      method: "POST",
      body: { message: "Hola", skipped: undefined },
      fetcher,
    });
    expect(objectRes).toEqual({ ok: true, status: 201, data: { ok: true, id: "1" } });
    const [objUrl, objInit] = fetcher.mock.calls[0]!;
    expect(objUrl).toBe("/api/me/feedback");
    expect(objInit?.credentials).toBe("same-origin");
    expect(objInit?.body).toBe('{"message":"Hola"}');
    const objHeaders = new Headers(objInit?.headers);
    expect(objHeaders.get("accept")).toBe("application/json");
    expect(objHeaders.get("content-type")).toBe("application/json");

    await requestJson("/api/batch", {
      method: "PUT",
      body: [1, 2, 3],
      headers: { "Content-Type": "application/merge-patch+json", Accept: "application/vnd.pl+json" },
      credentials: "include",
      fetcher,
    });
    const [, arrInit] = fetcher.mock.calls[1]!;
    expect(arrInit?.credentials).toBe("include");
    expect(arrInit?.body).toBe("[1,2,3]");
    const arrHeaders = new Headers(arrInit?.headers);
    expect(arrHeaders.get("content-type")).toBe("application/merge-patch+json");
    expect(arrHeaders.get("accept")).toBe("application/vnd.pl+json");

    await requestJson("/api/ping", { method: "DELETE", fetcher });
    const [, emptyInit] = fetcher.mock.calls[2]!;
    expect(emptyInit?.body).toBeUndefined();
    expect(new Headers(emptyInit?.headers).has("content-type")).toBe(false);
  });

  it("passes FormData, string, Blob, and URLSearchParams through without forcing content-type", async () => {
    const fetcher = vi.fn<typeof fetch>(async () => jsonResponse({ saved: true }));
    const form = new FormData();
    form.set("file", "abc");
    const blob = new Blob(["raw"], { type: "text/plain" });
    const params = new URLSearchParams({ a: "1" });
    const bodies = [form, "raw-text", blob, params] as const;

    for (let idx = 0; idx < bodies.length; idx += 1) {
      const payload = bodies[idx]!;
      const res = await requestJson<{ saved: boolean }>("/api/upload", {
        method: "POST",
        body: payload,
        fetcher,
      });
      expect(res.ok).toBe(true);
      const [, init] = fetcher.mock.calls[idx]!;
      expect(init?.body).toBe(payload);
      const headers = new Headers(init?.headers);
      expect(headers.get("accept")).toBe("application/json");
      expect(headers.has("content-type")).toBe(false);
    }
  });

  it("handles non-JSON 204 success and non-JSON error responses safely", async () => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(new Response(null, { status: 204 }))
      .mockResolvedValueOnce(new Response("<html>Bad Gateway</html>", { status: 502 }));

    const okEmpty = await requestJson<null>("/api/me/avatar", { method: "DELETE", fetcher });
    expect(okEmpty).toEqual({ ok: true, status: 204, data: null });

    const badGateway = await requestJson("/api/me/avatar", { method: "DELETE", fetcher });
    expect(badGateway).toEqual({
      ok: false,
      status: 502,
      error: "No se pudo cargar la información.",
      data: null,
      aborted: false,
    });
  });

  it("extracts server error/message and applies Spanish HTTP fallbacks or fallbackError", async () => {
    const cases: ReadonlyArray<{ status: number; body: unknown; fallback?: string; expected: string }> = [
      { status: 400, body: { error: "Campo requerido", message: "Ignorado" }, expected: "Campo requerido" },
      { status: 422, body: { error: "   ", message: "Detalle del servidor" }, expected: "Detalle del servidor" },
      { status: 401, body: {}, expected: "Inicia sesión para consultar esta información." },
      { status: 403, body: null, expected: "Tu cuenta no tiene acceso a este recurso." },
      { status: 404, body: {}, expected: "No encontramos datos disponibles para esta vista." },
      { status: 500, body: {}, expected: "No se pudo cargar la información." },
      { status: 500, body: {}, fallback: "No se pudo enviar tu mensaje.", expected: "No se pudo enviar tu mensaje." },
      {
        status: 400,
        body: { error: "Cupón vencido" },
        fallback: "No se pudo enviar tu mensaje.",
        expected: "Cupón vencido",
      },
    ];

    for (const testCase of cases) {
      const fetcher = vi.fn<typeof fetch>(async () => jsonResponse(testCase.body, testCase.status));
      const res = await requestJson("/api/test", {
        method: "POST",
        fallbackError: testCase.fallback,
        fetcher,
      });
      expect(res).toEqual({
        ok: false,
        status: testCase.status,
        error: testCase.expected,
        data: testCase.body,
        aborted: false,
      });
    }
  });

  it("returns network error on fetch rejection and aborted result on abort", async () => {
    const failingFetch = vi.fn<typeof fetch>(async () => {
      throw new TypeError("Failed to fetch");
    });
    vi.stubGlobal("fetch", failingFetch);
    expect(await requestJson("/api/net")).toEqual({
      ok: false,
      status: 0,
      error: "Error de conexión. Intenta de nuevo.",
      data: null,
      aborted: false,
    });
    expect(await requestJson("/api/net", { networkError: "Sin red." })).toEqual({
      ok: false,
      status: 0,
      error: "Sin red.",
      data: null,
      aborted: false,
    });

    const controller = new AbortController();
    const abortingFetch = vi.fn<typeof fetch>(async () => {
      controller.abort();
      const err = new Error("Aborted");
      err.name = "AbortError";
      throw err;
    });
    expect(await requestJson("/api/abort", { signal: controller.signal, fetcher: abortingFetch })).toEqual({
      ok: false,
      status: 0,
      error: "",
      data: null,
      aborted: true,
    });
  });
});

describe("useJsonMutation", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("tracks busy/error state, invokes callbacks, and supports reset", async () => {
    const first = createDeferred<Response>();
    const second = createDeferred<Response>();
    const fetcher = vi
      .fn<typeof fetch>()
      .mockReturnValueOnce(first.promise)
      .mockReturnValueOnce(second.promise);
    const onSuccess = vi.fn();
    const onError = vi.fn();
    const onSettled = vi.fn();

    const harness = await mountMutation<{ text: string }, { message: string }>(
      (input) => ({ url: "/api/me/feedback", method: "POST", body: input, fetcher }),
      { onSuccess, onError, onSettled },
    );
    try {
      expect(harness.current().busy).toBe(false);
      expect(harness.current().error).toBeNull();

      let pending!: Promise<JsonMutationResult<{ message: string }> | null>;
      await act(async () => {
        pending = harness.current().run({ text: "hola" });
      });
      expect(harness.current().busy).toBe(true);

      await act(async () => {
        first.resolve(jsonResponse({ message: "Enviado" }, 201));
        await pending;
      });
      expect(harness.current().busy).toBe(false);
      expect(harness.current().error).toBeNull();
      expect(onSuccess).toHaveBeenCalledWith({ message: "Enviado" }, { text: "hola" }, 201);
      expect(onError).not.toHaveBeenCalled();
      expect(onSettled).toHaveBeenCalledWith(
        { ok: true, status: 201, data: { message: "Enviado" } },
        { text: "hola" },
      );

      await act(async () => {
        pending = harness.current().run({ text: "falla" });
      });
      await act(async () => {
        second.resolve(jsonResponse({ error: "Límite alcanzado" }, 429));
        await pending;
      });
      expect(harness.current().busy).toBe(false);
      expect(harness.current().error).toBe("Límite alcanzado");
      expect(onError).toHaveBeenCalledWith(
        {
          ok: false,
          status: 429,
          error: "Límite alcanzado",
          data: { error: "Límite alcanzado" },
          aborted: false,
        },
        { text: "falla" },
      );

      await act(async () => {
        harness.current().reset();
      });
      expect(harness.current().error).toBeNull();
    } finally {
      await harness.unmount();
    }
  });

  it("blocks duplicate submits by default until the in-flight request settles", async () => {
    const deferred = createDeferred<Response>();
    const fetcher = vi.fn<typeof fetch>(() => deferred.promise);
    const onSuccess = vi.fn();
    const harness = await mountMutation<string, { ok: boolean }>(
      (id) => ({ url: `/api/items/${id}`, method: "POST", fetcher }),
      { onSuccess },
    );
    try {
      let firstRun!: Promise<JsonMutationResult<{ ok: boolean }> | null>;
      let secondResult: JsonMutationResult<{ ok: boolean }> | null = {
        ok: true,
        status: 200,
        data: { ok: false },
      };
      await act(async () => {
        firstRun = harness.current().run("a");
        secondResult = await harness.current().run("b");
      });
      expect(secondResult).toBeNull();
      expect(fetcher).toHaveBeenCalledTimes(1);

      await act(async () => {
        deferred.resolve(jsonResponse({ ok: true }));
        const firstResult = await firstRun;
        expect(firstResult).toEqual({ ok: true, status: 200, data: { ok: true } });
      });
      expect(onSuccess).toHaveBeenCalledTimes(1);
    } finally {
      await harness.unmount();
    }
  });

  it("aborts the previous request when cancelPrevious is enabled", async () => {
    const signals: AbortSignal[] = [];
    const first = createDeferred<Response>();
    const second = createDeferred<Response>();
    const fetcher = vi.fn<typeof fetch>((_url, init) => {
      if (init?.signal) signals.push(init.signal);
      return signals.length === 1 ? first.promise : second.promise;
    });
    const onSuccess = vi.fn();
    const onError = vi.fn();
    const onSettled = vi.fn();

    const harness = await mountMutation<number, { value: number }>(
      (value) => ({ url: "/api/save", method: "PUT", body: { value }, fetcher }),
      { cancelPrevious: true, onSuccess, onError, onSettled },
    );
    try {
      let run1!: Promise<JsonMutationResult<{ value: number }> | null>;
      let run2!: Promise<JsonMutationResult<{ value: number }> | null>;
      await act(async () => {
        run1 = harness.current().run(1);
      });
      await act(async () => {
        run2 = harness.current().run(2);
      });
      expect(signals[0]?.aborted).toBe(true);
      expect(signals[1]?.aborted).toBe(false);

      await act(async () => {
        first.reject(new TypeError("network after abort"));
        const res1 = await run1;
        expect(res1).toEqual({ ok: false, status: 0, error: "", data: null, aborted: true });
      });
      expect(harness.current().busy).toBe(true);
      expect(onError).not.toHaveBeenCalled();

      await act(async () => {
        second.resolve(jsonResponse({ value: 2 }));
        await run2;
      });
      expect(harness.current().busy).toBe(false);
      expect(onSuccess).toHaveBeenCalledTimes(1);
      expect(onSuccess).toHaveBeenCalledWith({ value: 2 }, 2, 200);
      expect(onSettled).toHaveBeenCalledTimes(1);
    } finally {
      await harness.unmount();
    }
  });

  it("aborts in-flight requests on manual abort and unmount without invoking callbacks", async () => {
    const signals: AbortSignal[] = [];
    const deferreds = [createDeferred<Response>(), createDeferred<Response>(), createDeferred<Response>()];
    let callIdx = 0;
    const fetcher = vi.fn<typeof fetch>((_url, init) => {
      if (init?.signal) signals.push(init.signal);
      const current = deferreds[callIdx]!;
      callIdx += 1;
      return current.promise;
    });
    const onSuccess = vi.fn();
    const onError = vi.fn();
    const onSettled = vi.fn();

    const harness = await mountMutation<string, { ok: boolean }>(
      (tag) => ({ url: `/api/${tag}`, method: "POST", fetcher }),
      { onSuccess, onError, onSettled },
    );
    let abortedRun!: Promise<JsonMutationResult<{ ok: boolean }> | null>;
    let restartedRun!: Promise<JsonMutationResult<{ ok: boolean }> | null>;
    await act(async () => {
      abortedRun = harness.current().run("one");
      harness.current().abort();
    });
    expect(signals[0]?.aborted).toBe(true);
    expect(harness.current().busy).toBe(false);

    await act(async () => {
      restartedRun = harness.current().run("two");
      deferreds[0]!.resolve(jsonResponse({ ok: true }));
      const res0 = await abortedRun;
      expect(res0).toEqual({ ok: false, status: 0, error: "", data: null, aborted: true });
    });
    expect(harness.current().busy).toBe(true);

    await act(async () => {
      deferreds[1]!.resolve(jsonResponse({ ok: true }));
      await restartedRun;
    });
    expect(harness.current().busy).toBe(false);
    expect(onSuccess).toHaveBeenCalledTimes(1);

    let unmountRun!: Promise<JsonMutationResult<{ ok: boolean }> | null>;
    await act(async () => {
      unmountRun = harness.current().run("three");
    });
    await harness.unmount();
    expect(signals[2]?.aborted).toBe(true);

    deferreds[2]!.resolve(jsonResponse({ ok: false, error: "late" }, 500));
    const lateResult = await unmountRun;
    expect(lateResult).toEqual({ ok: false, status: 0, error: "", data: null, aborted: true });
    expect(onError).not.toHaveBeenCalled();
    expect(onSettled).toHaveBeenCalledTimes(1);
  });
});
