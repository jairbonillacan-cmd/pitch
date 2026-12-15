"use client";

import { registerLazyCssLoader } from "../../../../packages/ui/src/platform/lazy-css-registry";

let registered = false;

export function registerAllLazyCss(): void {
  if (typeof window === "undefined" || registered) return;
  registered = true;
  registerLazyCssLoader("home-detail", () => import("./css-chunks/home-detail"));
  registerLazyCssLoader("standings-brackets", () => import("./css-chunks/standings-brackets"));
  registerLazyCssLoader("atomic-table", () => import("./css-chunks/atomic-table"));
  registerLazyCssLoader("atomic-pitch", () => import("./css-chunks/atomic-pitch"));
  registerLazyCssLoader("atomic-livebar", () => import("./css-chunks/atomic-livebar"));
  registerLazyCssLoader("picks-secondary", () => import("./css-chunks/picks-secondary"));
  registerLazyCssLoader("cmd-palette", () => import("./css-chunks/cmd-palette"));
  registerLazyCssLoader("profile-menu", () => import("./css-chunks/profile-menu"));
  registerLazyCssLoader("notif-inbox", () => import("./css-chunks/notif-inbox"));
}
