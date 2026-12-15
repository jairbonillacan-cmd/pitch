export type LazyCssLoader = () => Promise<unknown>;

const loaders = new Map<string, LazyCssLoader>();
const requested = new Set<string>();
const pending = new Set<string>();

function invokeLoader(key: string, loader: LazyCssLoader): void {
  if (requested.has(key)) return;
  requested.add(key);
  pending.delete(key);
  void loader().catch(() => {
    requested.delete(key);
  });
}

export function registerLazyCssLoader(key: string, loader: LazyCssLoader): void {
  loaders.set(key, loader);
  if (typeof window !== "undefined" && pending.has(key)) {
    invokeLoader(key, loader);
  }
}

export function ensureLazyCss(key: string): void {
  if (typeof window === "undefined") return;
  if (requested.has(key)) return;
  const loader = loaders.get(key);
  if (!loader) {
    pending.add(key);
    return;
  }
  invokeLoader(key, loader);
}
