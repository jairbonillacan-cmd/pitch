import type { InboxFilter, LiveAlertRow, ServerSocialNotification } from "./notifications";

export const NOTIFICATION_READ_KEY = "pl-notif-read-v1";
const READ_CAP = 300;
const EMPTY_SET: ReadonlySet<string> = new Set();
const EMPTY_ROWS: readonly ServerSocialNotification[] = [];

interface InboxStoreState {
  scope: string | null;
  generation: number;
  readIds: ReadonlySet<string> | null;
  rows: readonly ServerSocialNotification[];
  fetchPromise: Promise<void> | null;
  liveAlerts: readonly LiveAlertRow[] | null;
  liveAlertsPromise: Promise<void> | null;
}

const state: InboxStoreState = {
  scope: null,
  generation: 0,
  readIds: null,
  rows: EMPTY_ROWS,
  fetchPromise: null,
  liveAlerts: null,
  liveAlertsPromise: null,
};

const readListeners = new Set<() => void>();
const rowListeners = new Set<() => void>();
const liveAlertListeners = new Set<() => void>();

function emit(listeners: ReadonlySet<() => void>): void {
  for (const fn of listeners) fn();
}

export function getNotificationInboxScope(): string | null {
  return state.scope;
}

export function resetNotificationInboxStore(nextScope: string | null = null): void {
  state.scope = nextScope;
  state.generation += 1;
  state.readIds = null;
  state.rows = EMPTY_ROWS;
  state.fetchPromise = null;
  state.liveAlerts = null;
  state.liveAlertsPromise = null;
  emit(readListeners);
  emit(rowListeners);
  emit(liveAlertListeners);
}

export function setNotificationInboxScope(nextScope: string | null | undefined): void {
  const normalized = nextScope && nextScope.length > 0 ? nextScope : null;
  if (normalized === state.scope) return;
  resetNotificationInboxStore(normalized);
}

function parseStoredReadIds(raw: string | null, scope: string | null): Set<string> {
  if (!raw || scope === null) return new Set();
  const parsed: unknown = JSON.parse(raw);
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return new Set();
  const storedScope: unknown = Reflect.get(parsed, "scope");
  const ids: unknown = Reflect.get(parsed, "ids");
  if (storedScope !== scope || !Array.isArray(ids)) return new Set();
  return new Set(ids.filter((v): v is string => typeof v === "string"));
}

export function loadNotificationReadIds(): ReadonlySet<string> {
  if (state.readIds) return state.readIds;
  if (typeof window === "undefined") return EMPTY_SET;
  try {
    state.readIds = parseStoredReadIds(window.localStorage.getItem(NOTIFICATION_READ_KEY), state.scope);
  } catch (err) {
    void err;
    state.readIds = new Set();
  }
  return state.readIds;
}

function persistReadIds(next: ReadonlySet<string>): void {
  state.readIds = next;
  if (state.scope !== null) {
    try {
      window.localStorage.setItem(
        NOTIFICATION_READ_KEY,
        JSON.stringify({ scope: state.scope, ids: [...next].slice(-READ_CAP) }),
      );
    } catch (err) {
      void err;
    }
  }
  emit(readListeners);
}

export function markNotificationsRead(ids: readonly string[]): void {
  const next = new Set(loadNotificationReadIds());
  let changed = false;
  for (const id of ids) {
    if (!next.has(id)) {
      next.add(id);
      changed = true;
    }
  }
  if (changed) persistReadIds(next);
}

export function unmarkNotificationsRead(ids: readonly string[]): void {
  const next = new Set(loadNotificationReadIds());
  let changed = false;
  for (const id of ids) {
    if (next.delete(id)) changed = true;
  }
  if (changed) persistReadIds(next);
}

export function subscribeNotificationReadIds(fn: () => void): () => void {
  readListeners.add(fn);
  const onStorage = (e: StorageEvent): void => {
    if (e.key !== NOTIFICATION_READ_KEY) return;
    state.readIds = null;
    fn();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    readListeners.delete(fn);
    window.removeEventListener("storage", onStorage);
  };
}

export function getEmptyNotificationReadIds(): ReadonlySet<string> {
  return EMPTY_SET;
}

export function getInboxServerRows(): readonly ServerSocialNotification[] {
  return state.rows;
}

export function getEmptyInboxServerRows(): readonly ServerSocialNotification[] {
  return EMPTY_ROWS;
}

export function subscribeInboxServerRows(fn: () => void): () => void {
  rowListeners.add(fn);
  return () => {
    rowListeners.delete(fn);
  };
}

export function getInboxLiveAlerts(): readonly LiveAlertRow[] | null {
  return state.liveAlerts;
}

export function getEmptyInboxLiveAlerts(): readonly LiveAlertRow[] | null {
  return null;
}

export function subscribeInboxLiveAlerts(fn: () => void): () => void {
  liveAlertListeners.add(fn);
  return () => {
    liveAlertListeners.delete(fn);
  };
}

export function refreshInboxLiveAlerts(fetcher: typeof fetch = fetch): Promise<void> | null {
  if (typeof window === "undefined" || state.scope === null) return null;
  if (state.liveAlertsPromise) return state.liveAlertsPromise;
  const generation = state.generation;
  const promise = (async () => {
    try {
      const res = await fetcher("/api/live/alerts", {
        credentials: "same-origin",
        signal: typeof AbortSignal !== "undefined" && "timeout" in AbortSignal ? AbortSignal.timeout(8_000) : undefined,
      });
      if (!res.ok || generation !== state.generation) return;
      const data: unknown = await res.json().catch(() => null);
      if (generation !== state.generation || !data || typeof data !== "object") return;
      const alerts: unknown = Reflect.get(data, "alerts");
      if (Array.isArray(alerts)) {
        state.liveAlerts = alerts as LiveAlertRow[];
        emit(liveAlertListeners);
      }
    } catch (err) {
      void err;
    }
  })().finally(() => {
    if (state.liveAlertsPromise === promise) state.liveAlertsPromise = null;
  });
  state.liveAlertsPromise = promise;
  return promise;
}

function setRows(next: readonly ServerSocialNotification[]): void {
  state.rows = next;
  emit(rowListeners);
}

export interface InboxPage {
  readonly notifications: readonly ServerSocialNotification[];
  readonly nextCursor: string | null;
}

export function buildInboxUrl(filter: InboxFilter, before: string | null, limit = 40): string {
  const params = new URLSearchParams();
  params.set("limit", String(Math.min(Math.max(1, Math.trunc(limit)), 40)));
  if (filter !== "all") params.set("filter", filter);
  if (before) params.set("before", before);
  return `/api/me/notifications?${params.toString()}`;
}

export async function fetchInboxPage(
  filter: InboxFilter,
  before: string | null,
  fetcher: typeof fetch = fetch,
): Promise<InboxPage | null> {
  try {
    const res = await fetcher(buildInboxUrl(filter, before), { credentials: "same-origin" });
    if (!res.ok) return null;
    const data: unknown = await res.json().catch(() => null);
    if (!data || typeof data !== "object") return null;
    const rows: unknown = Reflect.get(data, "notifications");
    const cursor: unknown = Reflect.get(data, "nextCursor");
    if (!Array.isArray(rows)) return null;
    return {
      notifications: rows as ServerSocialNotification[],
      nextCursor: typeof cursor === "string" ? cursor : null,
    };
  } catch (err) {
    void err;
    return null;
  }
}

export function refreshInboxServerRows(fetcher: typeof fetch = fetch): Promise<void> | null {
  if (typeof window === "undefined" || state.scope === null) return null;
  if (state.fetchPromise) return state.fetchPromise;
  const generation = state.generation;
  const promise = (async () => {
    const page = await fetchInboxPage("all", null, fetcher);
    if (generation !== state.generation) return;
    if (page) setRows(page.notifications);
  })().finally(() => {
    if (state.fetchPromise === promise) state.fetchPromise = null;
  });
  state.fetchPromise = promise;
  return promise;
}

export interface MarkInboxServerReadOptions {
  readonly force?: boolean;
  readonly fetcher?: typeof fetch;
}

export function markInboxServerRead(
  ids?: readonly string[],
  options: MarkInboxServerReadOptions = {},
): Promise<void> | null {
  if (state.scope === null) return null;
  const fetcher = options.fetcher ?? fetch;
  const targetSet = ids ? new Set(ids) : null;
  const unreadIds = state.rows
    .filter((row) => row.readAt === null && (!targetSet || targetSet.has(row.id)))
    .map((row) => row.id);
  const requestIds = ids ? (options.force ? [...ids] : unreadIds) : undefined;
  if (unreadIds.length === 0 && !options.force) return null;
  if (requestIds && requestIds.length === 0) return null;
  const nowIso = new Date().toISOString();
  if (unreadIds.length > 0) {
    const unreadSet = new Set(unreadIds);
    setRows(state.rows.map((row) => (unreadSet.has(row.id) ? { ...row, readAt: nowIso } : row)));
  }
  return postNotificationsRead(requestIds, fetcher);
}

export async function postNotificationsRead(
  ids?: readonly string[],
  fetcher: typeof fetch = fetch,
): Promise<void> {
  if (ids && ids.length === 0) return;
  try {
    await fetcher("/api/me/notifications/read", {
      method: "POST",
      credentials: "same-origin",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(ids ? { ids: ids.slice(0, 100) } : {}),
    });
  } catch (err) {
    void err;
  }
}
