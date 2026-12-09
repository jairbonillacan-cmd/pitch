"use client";

import React, {
  Suspense,
  createContext,
  lazy,
  useCallback,
  useContext,
  useState,
} from "react";
import type { BetaPinSubmitResult } from "./components/BetaPinModalBase";
import { sanitizeInternalHref } from "./navigation-helpers";

export interface AuthRuntimeContextValue {
  readonly accountsEnabled: boolean;
  readonly navigateTo?: (href: string) => void;
  readonly submitBetaPin?: (
    code: string,
    nextOverride?: string,
  ) => Promise<BetaPinSubmitResult>;
}

const AuthRuntimeContext = createContext<AuthRuntimeContextValue | null>(null);

const LazyBetaPinModalBase = lazy(() =>
  import("./components/BetaPinModalBase").then((m) => ({
    default: m.BetaPinModalBase,
  })),
);

export function AuthRuntimeProvider({
  value,
  children,
}: {
  value: AuthRuntimeContextValue;
  children: React.ReactNode;
}): React.JSX.Element {
  return (
    <AuthRuntimeContext.Provider value={value}>
      {children}
    </AuthRuntimeContext.Provider>
  );
}

export function useOptionalAuthRuntime(): AuthRuntimeContextValue | null {
  return useContext(AuthRuntimeContext);
}

export function useAuthSurfaceRuntime(accountsEnabledProp?: boolean): {
  readonly accountsEnabled: boolean;
  readonly navigateTo: (href: string) => void;
  readonly openBetaPin: (targetPath?: string) => void;
  readonly betaPinOpen: boolean;
  readonly closeBetaPin: () => void;
  readonly handleSubmitBetaPin: (code: string) => Promise<BetaPinSubmitResult>;
} {
  const ctx = useOptionalAuthRuntime();
  const [betaPinTarget, setBetaPinTarget] = useState<string | null>(null);

  const accountsEnabled = accountsEnabledProp ?? ctx?.accountsEnabled ?? false;

  const navigateTo = useCallback(
    (href: string) => {
      if (ctx?.navigateTo) {
        ctx.navigateTo(href);
        return;
      }
      const safe = sanitizeInternalHref(href);
      if (safe && typeof window !== "undefined") {
        window.location.assign(safe);
      }
    },
    [ctx],
  );

  const openBetaPin = useCallback((targetPath?: string) => {
    setBetaPinTarget(sanitizeInternalHref(targetPath) ?? "/app");
  }, []);

  const closeBetaPin = useCallback(() => {
    setBetaPinTarget(null);
  }, []);

  const handleSubmitBetaPin = useCallback(
    async (code: string): Promise<BetaPinSubmitResult> => {
      const targetNext = betaPinTarget ?? "/app";
      if (ctx?.submitBetaPin) {
        const res = await ctx.submitBetaPin(code, targetNext);
        if (res.ok) setBetaPinTarget(null);
        return res;
      }
      try {
        const res = await fetch("/api/beta/unlock", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ code, next: targetNext }),
        });
        const data = (await res.json()) as {
          ok?: boolean;
          error?: string;
          redirectTo?: string;
        };
        if (res.ok && data.ok) {
          const safeDest = sanitizeInternalHref(data.redirectTo) ?? targetNext;
          setBetaPinTarget(null);
          if (typeof window !== "undefined") {
            window.location.assign(safeDest);
          }
          return { ok: true };
        }
        return {
          ok: false,
          error:
            data.error ??
            (res.status === 429
              ? "Demasiados intentos. Espera unos minutos."
              : "Código incorrecto. Intenta de nuevo."),
        };
      } catch (err) {
        void err;
        return {
          ok: false,
          error: "Sin conexión para verificar el PIN. Intenta otra vez.",
        };
      }
    },
    [betaPinTarget, ctx],
  );

  return {
    accountsEnabled,
    navigateTo,
    openBetaPin,
    betaPinOpen: betaPinTarget !== null,
    closeBetaPin,
    handleSubmitBetaPin,
  };
}

export function StandaloneBetaPinSlot({
  open,
  onClose,
  onSubmitPin,
}: {
  open: boolean;
  onClose: () => void;
  onSubmitPin: (code: string) => Promise<BetaPinSubmitResult>;
}): React.JSX.Element | null {
  if (!open) return null;
  return (
    <Suspense fallback={null}>
      <LazyBetaPinModalBase
        open={open}
        onClose={onClose}
        onSubmitPin={onSubmitPin}
      />
    </Suspense>
  );
}
