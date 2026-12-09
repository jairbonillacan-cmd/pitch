"use client";

import React from "react";
import { useCountUpAnimation } from "../hooks/usePublicSurfaceEffects";

export function CountUpNumber({
  value,
  decimals = 1,
  durationMs = 650,
  changeDurationMs = 420,
  delayMs = 0,
  format,
}: {
  value: number;
  decimals?: number;
  durationMs?: number;
  changeDurationMs?: number;
  delayMs?: number;
  format?: (n: number) => string;
}): React.JSX.Element {
  const ref = useCountUpAnimation({
    value,
    decimals,
    durationMs,
    changeDurationMs,
    delayMs,
    format,
  });
  const finalText = format ? format(value) : value.toFixed(decimals);
  return (
    <>
      <span key={finalText} ref={ref} aria-hidden="true">
        {finalText}
      </span>
      <span className="sr-only">{finalText}</span>
    </>
  );
}
