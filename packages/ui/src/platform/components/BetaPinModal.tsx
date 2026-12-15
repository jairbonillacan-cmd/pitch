"use client";

import React from "react";
import { useModalOverlayState, usePlatformActions } from "../platform-contexts";
import { BetaPinModalBase } from "./BetaPinModalBase";

export function BetaPinModal(): React.JSX.Element | null {
  const { closeBetaPin, submitBetaPin } = usePlatformActions();
  const { betaPinOpen } = useModalOverlayState();

  return (
    <BetaPinModalBase
      open={betaPinOpen}
      onClose={closeBetaPin}
      onSubmitPin={submitBetaPin}
    />
  );
}
