"use client";

import React from "react";
import { LoginSurfaceV4, type LoginStep } from "./LoginSurfaceV4";
import { SignupSurfaceV4 } from "./SignupSurfaceV4";

export function AuthSurfaceV4({
  mode,
  nextPath = "/app",
  initialPromoCode = "",
  previewSlot = null,
  passwordSignInEnabled = false,
  loginStep,
}: {
  mode: "login" | "signup";
  nextPath?: string;
  initialPromoCode?: string;
  previewSlot?: React.ReactNode;
  passwordSignInEnabled?: boolean;
  loginStep?: LoginStep;
}): React.JSX.Element {
  if (mode === "login") {
    return (
      <LoginSurfaceV4
        nextPath={nextPath}
        initialPromoCode={initialPromoCode}
        previewSlot={previewSlot}
        passwordSignInEnabled={passwordSignInEnabled}
        initialStep={loginStep}
      />
    );
  }
  return (
    <SignupSurfaceV4
      initialPromoCode={initialPromoCode}
      nextPath={nextPath}
      previewSlot={previewSlot}
    />
  );
}
