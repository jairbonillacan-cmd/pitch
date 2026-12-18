"use client";

import React, { useCallback, useRef, useState } from "react";
import { useSafeEffect } from "../hooks";

export const PL_ISOTYPE_PATH =
  "M8 8H42L56 22V32L44 44H28L44 28V26L38 20H8ZM8 30H32L20 42V56H8Z";

export const PL_WORDMARK_GLYPHS: ReadonlyArray<{ readonly x: number; readonly d: string }> = [
  {
    x: 0,
    d: "M0 2H21Q33 2 33 15Q33 28 21 28H8V44H0ZM8 9V21H20Q25 21 25 15Q25 9 20 9Z",
  },
  { x: 37, d: "M0 13H8V44H0ZM0 2H8V9H0Z" },
  {
    x: 49,
    d: "M6 5H14V13H23V20H14V33Q14 37 18 37H23V44H17Q6 44 6 34V20H0V13H6Z",
  },
  {
    x: 75,
    d: "M17 12Q25 12 30 18L25 23Q22 19 17 19Q8 19 8 29Q8 38 17 38Q22 38 25 34L30 39Q25 45 17 45Q0 45 0 29Q0 12 17 12Z",
  },
  {
    x: 110,
    d: "M0 2H8V16Q12 12 18 12Q30 12 30 25V44H22V26Q22 19 16 19Q8 19 8 27V44H0Z",
  },
  { x: 147, d: "M0 2H8V36H29V44H0Z" },
  {
    x: 180,
    d: "M16 12Q30 12 30 24V44H23V40Q19 45 11 45Q0 45 0 35Q0 25 13 25H22V24Q22 19 16 19Q9 19 5 22L2 16Q8 12 16 12ZM15 31Q8 31 8 35Q8 39 13 39Q21 39 22 33V31Z",
  },
  {
    x: 216,
    d: "M0 2H8V16Q12 12 19 12Q33 12 33 29Q33 45 18 45Q12 45 8 41V44H0ZM16 19Q8 19 8 29Q8 38 16 38Q25 38 25 29Q25 19 16 19Z",
  },
];

const DRAG_SUPPRESS_PX = 6;
const DRAG_FLIP_DEG = 52;
const HOVER_TILT_Y_DEG = 10;
const HOVER_TILT_X_DEG = 7.5;
const DRAG_YAW_PER_PX = 0.45;
const DRAG_PITCH_PER_PX = 0.22;
const MAX_DRAG_PITCH_DEG = 22;

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function prefersReducedMotion(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return false;
  }
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

export interface ReferralCard3DProps {
  code: string;
  tierLabel?: string;
  bottomLeftLabel?: string;
  backSubtitle?: string;
  expired?: boolean;
  initialFlipped?: boolean;
  flipped?: boolean;
  onFlipChange?: (flipped: boolean) => void;
  asDecorativeChild?: boolean;
  autoRotate?: boolean;
  themeOverride?: "dark" | "light";
  className?: string;
  ariaLabel?: string;
}

interface PendingTilt {
  rx: number;
  ry: number;
  sx: number;
  sy: number;
}

export function ReferralCard3D({
  code,
  tierLabel = "ULTRA",
  bottomLeftLabel = "Pase Ultra",
  backSubtitle = "Pase PitchLab Ultra · Invitación personal",
  expired = false,
  initialFlipped = false,
  flipped,
  onFlipChange,
  asDecorativeChild = false,
  autoRotate = true,
  themeOverride,
  className,
  ariaLabel,
}: ReferralCard3DProps): React.JSX.Element {
  void autoRotate;
  const cardRef = useRef<HTMLSpanElement | null>(null);
  const rectRef = useRef<DOMRect | null>(null);
  const rafIdRef = useRef<number>(0);
  const pendingTiltRef = useRef<PendingTilt | null>(null);
  const draggingRef = useRef<boolean>(false);
  const downPosRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const dragDeltaDegRef = useRef<number>(0);
  const maxTravelRef = useRef<number>(0);
  const suppressNextClickRef = useRef<boolean>(false);
  const onFlipChangeRef = useRef(onFlipChange);
  onFlipChangeRef.current = onFlipChange;

  const [internalFlipped, setInternalFlipped] = useState<boolean>(flipped ?? initialFlipped);
  const effectiveFlipped = flipped ?? internalFlipped;
  const effectiveFlippedRef = useRef(effectiveFlipped);
  effectiveFlippedRef.current = effectiveFlipped;

  useSafeEffect(() => {
    if (typeof flipped === "boolean") {
      setInternalFlipped(flipped);
    }
  }, [flipped]);

  useSafeEffect(() => {
    return () => {
      if (rafIdRef.current && typeof window !== "undefined") {
        window.cancelAnimationFrame(rafIdRef.current);
        rafIdRef.current = 0;
      }
    };
  }, []);

  const scheduleTilt = useCallback((next: PendingTilt): void => {
    pendingTiltRef.current = next;
    if (rafIdRef.current || typeof window === "undefined") return;
    rafIdRef.current = window.requestAnimationFrame(() => {
      rafIdRef.current = 0;
      const card = cardRef.current;
      const tilt = pendingTiltRef.current;
      pendingTiltRef.current = null;
      if (!card || !tilt) return;
      card.style.setProperty("--pl-card-rx", `${tilt.rx.toFixed(2)}deg`);
      card.style.setProperty("--pl-card-ry", `${tilt.ry.toFixed(2)}deg`);
      card.style.setProperty("--pl-card-sx", `${tilt.sx.toFixed(2)}%`);
      card.style.setProperty("--pl-card-sy", `${tilt.sy.toFixed(2)}%`);
    });
  }, []);

  const clearTilt = useCallback((): void => {
    if (rafIdRef.current && typeof window !== "undefined") {
      window.cancelAnimationFrame(rafIdRef.current);
      rafIdRef.current = 0;
    }
    pendingTiltRef.current = null;
    const card = cardRef.current;
    if (!card) return;
    card.removeAttribute("data-dragging");
    card.style.removeProperty("--pl-card-rx");
    card.style.removeProperty("--pl-card-ry");
    card.style.removeProperty("--pl-card-sx");
    card.style.removeProperty("--pl-card-sy");
  }, []);

  const toggleFlip = useCallback((): void => {
    const next = !effectiveFlippedRef.current;
    setInternalFlipped(next);
    onFlipChangeRef.current?.(next);
  }, []);

  const handlePointerEnter = useCallback((event: React.PointerEvent<HTMLSpanElement>): void => {
    if (event.pointerType !== "mouse") return;
    rectRef.current = event.currentTarget.getBoundingClientRect();
  }, []);

  const handlePointerDown = useCallback((event: React.PointerEvent<HTMLSpanElement>): void => {
    suppressNextClickRef.current = false;
    if (event.pointerType === "mouse" && event.button !== 0) return;
    if (prefersReducedMotion()) return;
    rectRef.current = event.currentTarget.getBoundingClientRect();
    draggingRef.current = true;
    downPosRef.current = { x: event.clientX, y: event.clientY };
    dragDeltaDegRef.current = 0;
    maxTravelRef.current = 0;
    cardRef.current?.setAttribute("data-dragging", "true");
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch (err) {
      void err;
    }
  }, []);

  const handlePointerMove = useCallback(
    (event: React.PointerEvent<HTMLSpanElement>): void => {
      if (prefersReducedMotion()) return;
      if (!draggingRef.current && event.pointerType !== "mouse") return;
      const rect = rectRef.current ?? event.currentTarget.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      rectRef.current = rect;

      const nx = clamp(((event.clientX - rect.left) / rect.width) * 2 - 1, -1, 1);
      const ny = clamp(((event.clientY - rect.top) / rect.height) * 2 - 1, -1, 1);

      if (draggingRef.current) {
        const dx = event.clientX - downPosRef.current.x;
        const dy = event.clientY - downPosRef.current.y;
        const travel = Math.hypot(dx, dy);
        if (travel > maxTravelRef.current) {
          maxTravelRef.current = travel;
        }
        const ry = clamp(dx * DRAG_YAW_PER_PX, -165, 165);
        const rx = clamp(-dy * DRAG_PITCH_PER_PX, -MAX_DRAG_PITCH_DEG, MAX_DRAG_PITCH_DEG);
        dragDeltaDegRef.current = ry;
        scheduleTilt({ rx, ry, sx: nx * 24, sy: ny * 18 });
        return;
      }

      scheduleTilt({
        rx: -ny * HOVER_TILT_X_DEG,
        ry: nx * HOVER_TILT_Y_DEG,
        sx: nx * 22,
        sy: ny * 16,
      });
    },
    [scheduleTilt],
  );

  const finishPointer = useCallback(
    (event: React.PointerEvent<HTMLSpanElement>, clearRect: boolean): void => {
      const wasDragging = draggingRef.current;
      draggingRef.current = false;
      if (clearRect) {
        rectRef.current = null;
      }
      if (wasDragging) {
        try {
          if (event.currentTarget.hasPointerCapture(event.pointerId)) {
            event.currentTarget.releasePointerCapture(event.pointerId);
          }
        } catch (err) {
          void err;
        }
        if (maxTravelRef.current > DRAG_SUPPRESS_PX) {
          suppressNextClickRef.current = true;
          if (Math.abs(dragDeltaDegRef.current) >= DRAG_FLIP_DEG) {
            toggleFlip();
          }
        }
        dragDeltaDegRef.current = 0;
        clearTilt();
      } else if (clearRect) {
        clearTilt();
      }
    },
    [clearTilt, toggleFlip],
  );

  const handleClick = useCallback(
    (event: React.MouseEvent<HTMLSpanElement>): void => {
      if (suppressNextClickRef.current) {
        suppressNextClickRef.current = false;
        event.stopPropagation();
        event.preventDefault();
        return;
      }
      if (!asDecorativeChild) {
        toggleFlip();
      }
    },
    [asDecorativeChild, toggleFlip],
  );

  const handleKeyDown = useCallback(
    (event: React.KeyboardEvent<HTMLSpanElement>): void => {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        toggleFlip();
      }
    },
    [toggleFlip],
  );

  const isUltraTier = /^ULTRA/.test(tierLabel);
  const ultraSuffix = isUltraTier ? tierLabel.slice(5) : "";
  const isLongCode = code.length > 18;
  const stageClass = `pl-referral-card-canvas ${className ?? ""}`.trim();
  const cardClass = `pl-ref-card-3d${effectiveFlipped ? " is-flipped" : ""}${expired ? " is-expired" : ""}`;
  const computedAriaLabel =
    ariaLabel ?? `Pase PitchLab Ultra · Código de invitación ${code}`;

  const content = (
    <>
      <span className="pl-ref-card-3d-shadow" aria-hidden="true" />
      <span ref={cardRef} className={cardClass}>
        <span className="pl-ref-card-3d-face pl-ref-card-3d-face--front" aria-hidden={effectiveFlipped}>
          <span className="pl-ref-card-3d-row">
            <svg
              className="pl-ref-card-3d-wordmark"
              viewBox="0 0 331 64"
              fill="none"
              aria-hidden="true"
            >
              <path d={PL_ISOTYPE_PATH} fill="currentColor" />
              <g transform="translate(74 8)" fill="currentColor" fillRule="evenodd">
                {PL_WORDMARK_GLYPHS.map((glyph) => (
                  <path key={glyph.x} transform={`translate(${glyph.x} 0)`} d={glyph.d} />
                ))}
              </g>
            </svg>
            <span className="pl-ref-card-3d-tier">
              {isUltraTier ? (
                <>
                  <span
                    className={`pl-referral-ultra-word pl-ref-card-3d-ultra${expired ? " is-muted" : ""}`}
                  >
                    ULTRA
                  </span>
                  {ultraSuffix ? (
                    <span className="pl-ref-card-3d-tier-rest">{ultraSuffix}</span>
                  ) : null}
                </>
              ) : (
                <span className="pl-ref-card-3d-tier-rest">{tierLabel}</span>
              )}
            </span>
          </span>

          <span className="pl-ref-card-3d-emblem" aria-hidden="true">
            <svg viewBox="0 0 64 64" fill="none">
              <path
                d={PL_ISOTYPE_PATH}
                fill="rgb(13 15 21 / 0.88)"
                stroke="rgb(255 255 255 / 0.2)"
                strokeWidth="1.25"
                strokeLinejoin="round"
              />
            </svg>
          </span>

          <span className="pl-ref-card-3d-row pl-ref-card-3d-row--bottom num">
            <span className="pl-ref-card-3d-holder">{bottomLeftLabel}</span>
            <span className={`pl-ref-card-3d-code${isLongCode ? " is-long" : ""}`}>{code}</span>
          </span>
        </span>

        <span className="pl-ref-card-3d-face pl-ref-card-3d-face--back" aria-hidden={!effectiveFlipped}>
          <span className="pl-ref-card-3d-magstripe" aria-hidden="true" />
          <span className="pl-ref-card-3d-back-copy">
            <span className="pl-ref-card-3d-back-sub">{backSubtitle}</span>
            <span className={`pl-ref-card-3d-back-code num${isLongCode ? " is-long" : ""}`}>
              {code}
            </span>
          </span>
          <span className="pl-ref-card-3d-row pl-ref-card-3d-row--bottom">
            <span className="pl-ref-card-3d-domain">pitchlab.mx</span>
            <svg
              className="pl-ref-card-3d-back-mark"
              viewBox="0 0 64 64"
              fill="none"
              aria-hidden="true"
            >
              <path d={PL_ISOTYPE_PATH} fill="currentColor" />
            </svg>
          </span>
        </span>
      </span>
    </>
  );

  if (asDecorativeChild) {
    return (
      <span
        className={stageClass}
        aria-hidden="true"
        data-card-face={effectiveFlipped ? "back" : "front"}
        data-card-theme={themeOverride}
        onPointerEnter={handlePointerEnter}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={(e) => finishPointer(e, false)}
        onPointerCancel={(e) => finishPointer(e, true)}
        onPointerLeave={(e) => finishPointer(e, true)}
        onClick={handleClick}
      >
        {content}
      </span>
    );
  }

  return (
    <span
      className={stageClass}
      role="button"
      tabIndex={0}
      aria-pressed={effectiveFlipped}
      aria-label={computedAriaLabel}
      data-card-face={effectiveFlipped ? "back" : "front"}
      data-card-theme={themeOverride}
      onPointerEnter={handlePointerEnter}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={(e) => finishPointer(e, false)}
      onPointerCancel={(e) => finishPointer(e, true)}
      onPointerLeave={(e) => finishPointer(e, true)}
      onClick={handleClick}
      onKeyDown={handleKeyDown}
    >
      {content}
    </span>
  );
}
