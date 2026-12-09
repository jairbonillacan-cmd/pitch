"use client";

import React, { useLayoutEffect, useRef } from "react";
import { Theme } from "@astryxdesign/core/theme";
import { neutralTheme } from "@astryxdesign/theme-neutral/built";

export function AstryxScope({ children }: { children: React.ReactNode }) {
  const initialTheme = useRef<string | null>(null);
  if (initialTheme.current === null && typeof document !== "undefined") {
    initialTheme.current = document.documentElement.getAttribute("data-theme") ?? "dark";
  }
  useLayoutEffect(() => {
    const html = document.documentElement;
    let last = html.getAttribute("data-theme") ?? initialTheme.current ?? "dark";
    const restore = () => {
      const current = html.getAttribute("data-theme");
      if (current) last = current;
      else html.setAttribute("data-theme", last);
    };
    const observer = new MutationObserver(restore);
    observer.observe(html, { attributes: true, attributeFilter: ["data-theme"] });
    queueMicrotask(restore);
    return () => {
      observer.disconnect();
      queueMicrotask(() => {
        if (!html.hasAttribute("data-theme")) html.setAttribute("data-theme", last);
      });
    };
  }, []);
  return (
    <Theme theme={neutralTheme} mode="system">
      {children}
    </Theme>
  );
}
