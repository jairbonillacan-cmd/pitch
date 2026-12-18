"use client";

import { useCallback, useEffect, useRef, useState } from "react";

const DEFAULT_NETWORK_ERROR = "Error de conexión. Intenta de nuevo.";

export type JsonMutationFailure = {
  readonly ok: false;
  readonly status: number;
  readonly error: string;
  readonly data: unknown;
  readonly aborted: boolean;
};

export type JsonMutationResult<TData> =
  | { readonly ok: true; readonly status: number; readonly data: TData }
  | JsonMutationFailure;

export interface RequestJsonInit extends Omit<RequestInit, "body"> {
  readonly body?: BodyInit | object | null;
  readonly fallbackError?: string;
  readonly networkError?: string;
  readonly fetcher?: typeof fetch;
}

export interface JsonMutationRequest extends RequestJsonInit {
  readonly url: string;
}

export interface UseJsonMutationOptions<TInput, TData> {
  readonly allowConcurrent?: boolean;
  readonly cancelPrevious?: boolean;
  readonly onSuccess?: (data: TData, input: TInput, status: number) => void;
  readonly onError?: (failure: JsonMutationFailure, input: TInput) => void;
  readonly onSettled?: (result: JsonMutationResult<TData>, input: TInput) => void;
}

export interface UseJsonMutationResult<TInput, TData> {
  readonly run: (input: TInput) => Promise<JsonMutationResult<TData> | null>;
  readonly busy: boolean;
  readonly error: string | null;
  readonly reset: () => void;
  readonly abort: () => void;
}

function mapHttpErrorMessage(status: number): string {
  if (status === 401) return "Inicia sesión para consultar esta información.";
  if (status === 403) return "Tu cuenta no tiene acceso a este recurso.";
  if (status === 404) return "No encontramos datos disponibles para esta vista.";
  return "No se pudo cargar la información.";
}

function isPassThroughBody(body: BodyInit | object): body is BodyInit {
  return (
    typeof body === "string" ||
    (typeof FormData !== "undefined" && body instanceof FormData) ||
    (typeof Blob !== "undefined" && body instanceof Blob) ||
    (typeof URLSearchParams !== "undefined" && body instanceof URLSearchParams) ||
    body instanceof ArrayBuffer ||
    ArrayBuffer.isView(body) ||
    (typeof ReadableStream !== "undefined" && body instanceof ReadableStream)
  );
}

function extractServerError(data: unknown): string | null {
  if (typeof data !== "object" || data === null) return null;
  if ("error" in data && typeof data.error === "string" && data.error.trim()) return data.error.trim();
  if ("message" in data && typeof data.message === "string" && data.message.trim()) return data.message.trim();
  return null;
}

function fail(status: number, error: string, data: unknown = null, aborted = false): JsonMutationFailure {
  return { ok: false, status, error, data, aborted };
}

function abortAll(controllers: Set<AbortController>): void {
  for (const controller of controllers) controller.abort();
  controllers.clear();
}

export async function requestJson<TData = unknown>(
  url: string,
  init?: RequestJsonInit,
): Promise<JsonMutationResult<TData>> {
  const { body: rawBody, fallbackError, networkError, fetcher, headers: rawHeaders, ...rest } = init ?? {};
  const runFetch = fetcher ?? (typeof fetch === "function" ? fetch : null);
  if (!runFetch) return fail(0, networkError ?? DEFAULT_NETWORK_ERROR);
  const headers = new Headers(rawHeaders);
  if (!headers.has("accept")) headers.set("accept", "application/json");
  let body: BodyInit | undefined;
  if (rawBody !== undefined && rawBody !== null) {
    if (isPassThroughBody(rawBody)) {
      body = rawBody;
    } else {
      body = JSON.stringify(rawBody);
      if (!headers.has("content-type")) headers.set("content-type", "application/json");
    }
  }
  try {
    const response = await runFetch(url, {
      ...rest,
      credentials: rest.credentials ?? "same-origin",
      headers,
      ...(body !== undefined ? { body } : {}),
    });
    if (rest.signal?.aborted) return fail(0, "", null, true);
    const data: unknown = await response.json().catch(() => null);
    if (rest.signal?.aborted) return fail(0, "", null, true);
    if (!response.ok) {
      return fail(
        response.status,
        extractServerError(data) ?? fallbackError ?? mapHttpErrorMessage(response.status),
        data,
      );
    }
    return { ok: true, status: response.status, data: data as TData };
  } catch (err: unknown) {
    const isAbort =
      Boolean(rest.signal?.aborted) ||
      (typeof err === "object" && err !== null && "name" in err && err.name === "AbortError");
    return isAbort ? fail(0, "", null, true) : fail(0, networkError ?? DEFAULT_NETWORK_ERROR);
  }
}

export function useJsonMutation<TInput, TData = unknown>(
  buildRequest: (input: TInput) => JsonMutationRequest,
  options?: UseJsonMutationOptions<TInput, TData>,
): UseJsonMutationResult<TInput, TData> {
  const mountedRef = useRef(true);
  const seqRef = useRef(0);
  const controllersRef = useRef<Set<AbortController>>(new Set());
  const buildRef = useRef(buildRequest);
  const optionsRef = useRef(options);
  buildRef.current = buildRequest;
  optionsRef.current = options;

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const abort = useCallback(() => {
    abortAll(controllersRef.current);
    if (mountedRef.current) setBusy(false);
  }, []);

  const reset = useCallback(() => {
    if (mountedRef.current) setError(null);
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    const controllers = controllersRef.current;
    return () => {
      mountedRef.current = false;
      abortAll(controllers);
    };
  }, []);

  const run = useCallback(async (input: TInput): Promise<JsonMutationResult<TData> | null> => {
    const controllers = controllersRef.current;
    if (controllers.size > 0) {
      if (optionsRef.current?.cancelPrevious) abortAll(controllers);
      else if (!optionsRef.current?.allowConcurrent) return null;
    }
    const seq = (seqRef.current += 1);
    const controller = new AbortController();
    controllers.add(controller);
    if (mountedRef.current) {
      setBusy(true);
      setError(null);
    }
    let externalSignal: AbortSignal | null | undefined;
    const forwardAbort = () => controller.abort(externalSignal?.reason);
    try {
      const { url, signal, ...requestInit } = buildRef.current(input);
      externalSignal = signal;
      if (externalSignal) {
        if (externalSignal.aborted) forwardAbort();
        else externalSignal.addEventListener("abort", forwardAbort, { once: true });
      }
      const result = await requestJson<TData>(url, { ...requestInit, signal: controller.signal });
      controllers.delete(controller);
      if (!mountedRef.current) return result;
      if (controllers.size === 0) setBusy(false);
      const aborted = !result.ok && result.aborted;
      if (!aborted && seqRef.current === seq) setError(result.ok ? null : result.error);
      if (!aborted) {
        if (result.ok) optionsRef.current?.onSuccess?.(result.data, input, result.status);
        else optionsRef.current?.onError?.(result, input);
        optionsRef.current?.onSettled?.(result, input);
      }
      return result;
    } catch (err: unknown) {
      controllers.delete(controller);
      if (mountedRef.current && controllers.size === 0) setBusy(false);
      throw err;
    } finally {
      externalSignal?.removeEventListener("abort", forwardAbort);
    }
  }, []);

  return { run, busy, error, reset, abort };
}
