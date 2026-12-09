"use client";

import React, { useCallback, useMemo } from "react";
import { useRouter } from "next/navigation";
import { AuthRuntimeProvider } from "@pitchlab/ui/auth-runtime";
import { sanitizeInternalHref } from "@pitchlab/ui/navigation-helpers";

export function AuthNavBridge({
  accountsEnabled,
  children,
}: {
  accountsEnabled: boolean;
  children: React.ReactNode;
}): React.JSX.Element {
  const router = useRouter();

  const navigateTo = useCallback(
    (href: string) => {
      const safe = sanitizeInternalHref(href);
      if (!safe) return;
      router.push(safe);
    },
    [router],
  );

  const value = useMemo(
    () => ({
      accountsEnabled,
      navigateTo,
    }),
    [accountsEnabled, navigateTo],
  );

  return <AuthRuntimeProvider value={value}>{children}</AuthRuntimeProvider>;
}
