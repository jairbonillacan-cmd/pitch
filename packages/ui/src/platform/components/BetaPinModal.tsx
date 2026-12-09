"use client";

import React from "react";
import { useOverlayState, usePlatformActions } from "../platform-provider";
import { BetaPinModalBase } from "./BetaPinModalBase";

export function BetaPinModal(): React.JSX.Element | null {
  const { closeBetaPin, submitBetaPin } = usePlatformActions();
  const { betaPinOpen } = useOverlayState();

  return (
    <BetaPinModalBase
      open={betaPinOpen}
      onClose={closeBetaPin}
      onSubmitPin={submitBetaPin}
    />
  );
}
