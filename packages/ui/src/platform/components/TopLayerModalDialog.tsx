"use client";

import React, { useRef } from "react";
import { useMediaQuery, useSafeEffect } from "../hooks";
import { useSheetSwipeDismiss } from "./use-sheet-swipe-dismiss";

let cachedDisplayTransitionSupport: boolean | undefined;

function canTransitionDialogDisplay(): boolean {
  if (cachedDisplayTransitionSupport !== undefined) return cachedDisplayTransitionSupport;
  if (
    typeof window === "undefined" ||
    typeof document === "undefined" ||
    !window.CSS?.supports?.("transition-behavior", "allow-discrete") ||
    !document.body
  ) {
    return false;
  }
  const probe = document.createElement("div");
  probe.style.cssText = "transition: display 1s allow-discrete !important; display: block;";
  document.body.appendChild(probe);
  window.getComputedStyle(probe).display;
  probe.style.display = "none";
  cachedDisplayTransitionSupport = window.getComputedStyle(probe).display === "block";
  probe.remove();
  return cachedDisplayTransitionSupport;
}

function supportsTopLayerExit(): boolean {
  if (typeof window === "undefined") return false;
  return Boolean(window.CSS?.supports?.("overlay", "auto")) && canTransitionDialogDisplay();
}

const DIALOG_DRAG_HEADER_SELECTOR =
  ".pl-sheet-drag-zone, .pl-prefs-modal-head, .pl-home-fmodal-head, .pl-com-sheet-head, .pl-native-modal-head, .pl-cmd-head, header";

const DIALOG_SCROLL_CONTAINER_SELECTORS = [
  ".pl-sheet-scroll",
  ".pl-prefs-modal-body",
  ".pl-more-sheet-inner",
  ".pl-home-fmodal-checklist",
  ".pl-home-fmodal-body",
  ".pl-com-picker-list",
  ".pl-cmd-list",
  ".pl-native-modal-body",
  ".pl-news-reader-body",
].join(", ");

function resolveSwipeTargetElement(target: EventTarget | null): Element | null {
  if (!target || typeof target !== "object") return null;
  if ("closest" in target && typeof (target as Element).closest === "function") {
    return target as Element;
  }
  if ("parentElement" in target) {
    return (target as Node).parentElement ?? null;
  }
  return null;
}

export function detectDialogScrollContainer(
  dialog: HTMLElement | null,
  target: EventTarget | null,
  explicitScrollRef?: React.RefObject<HTMLElement | null>,
): HTMLElement | null {
  if (!dialog) return explicitScrollRef?.current ?? null;
  if (explicitScrollRef?.current && explicitScrollRef.current.scrollTop > 0) {
    return explicitScrollRef.current;
  }
  const targetEl = resolveSwipeTargetElement(target);
  let cur: Element | null = targetEl;
  while (cur && cur !== dialog) {
    if (cur instanceof HTMLElement && cur.scrollTop > 0) {
      return cur;
    }
    cur = cur.parentElement;
  }
  if (explicitScrollRef?.current) {
    return explicitScrollRef.current;
  }
  if (targetEl) {
    const matchedAncestor = targetEl.closest(DIALOG_SCROLL_CONTAINER_SELECTORS);
    if (matchedAncestor instanceof HTMLElement && dialog.contains(matchedAncestor)) {
      return matchedAncestor;
    }
  }
  const detected = dialog.querySelector(DIALOG_SCROLL_CONTAINER_SELECTORS);
  if (detected instanceof HTMLElement) {
    return detected;
  }
  return dialog;
}

export function shouldAllowDialogSwipeStart(params: {
  dialog: HTMLElement | null;
  target: EventTarget | null;
  explicitScrollRef?: React.RefObject<HTMLElement | null>;
}): { allow: boolean; scrollElement: HTMLElement | null } {
  const { dialog, target, explicitScrollRef } = params;
  if (!dialog) return { allow: false, scrollElement: null };
  const targetEl = resolveSwipeTargetElement(target);
  if (targetEl && targetEl.closest(DIALOG_DRAG_HEADER_SELECTOR)) {
    return { allow: true, scrollElement: null };
  }
  const scrollElement = detectDialogScrollContainer(dialog, target, explicitScrollRef);
  if (dialog.scrollTop > 0) {
    return { allow: false, scrollElement: dialog };
  }
  if (scrollElement && scrollElement.scrollTop > 0) {
    return { allow: false, scrollElement };
  }
  return { allow: true, scrollElement };
}

export function TopLayerModalDialog({
  open,
  onClose,
  ariaLabel,
  ariaLabelledBy,
  variant = "modal",
  maxWidth = "32rem",
  dialogClassName,
  keepMounted = false,
  scrollContainerRef,
  children,
}: {
  open: boolean;
  onClose: () => void;
  ariaLabel?: string;
  ariaLabelledBy?: string;
  variant?: "modal" | "drawer";
  maxWidth?: string;
  dialogClassName?: string;
  keepMounted?: boolean;
  scrollContainerRef?: React.RefObject<HTMLElement | null>;
  children: React.ReactNode;
}): React.JSX.Element | null {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const resolvedScrollRef = useRef<HTMLElement | null>(null);
  const touchSwipeAllowedRef = useRef<boolean>(false);
  const pointerSwipeAllowedRef = useRef<boolean>(false);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const isMobileViewport = useMediaQuery("(max-width: 767px)", false);

  const restorePreviousFocus = () => {
    const target = previousFocusRef.current;
    previousFocusRef.current = null;
    if (!target || !target.isConnected) return;
    if (
      document.activeElement === document.body ||
      document.activeElement === null ||
      (dialogRef.current && dialogRef.current.contains(document.activeElement))
    ) {
      target.focus({ preventScroll: true });
    }
  };

  const sheetSwipe = useSheetSwipeDismiss({
    onDismiss: () => {
      onCloseRef.current();
    },
    disabled: !open || !isMobileViewport,
    scrollContainerRef: resolvedScrollRef,
  });

  useSafeEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    let cancelled = false;

    const closeWithExitFallback = async () => {
      if (!dialog.open) return;
      if (supportsTopLayerExit() || typeof dialog.getAnimations !== "function") {
        dialog.close();
        restorePreviousFocus();
        return;
      }
      dialog.setAttribute("data-closing", "");
      const animations = dialog.getAnimations({ subtree: true });
      if (animations.length > 0) {
        await Promise.race([
          Promise.allSettled(animations.map((a) => a.finished)),
          new Promise<void>((resolve) => setTimeout(resolve, 400)),
        ]);
      }
      if (cancelled || !dialog.hasAttribute("data-closing")) return;
      dialog.removeAttribute("data-closing");
      if (dialog.open) {
        dialog.close();
        restorePreviousFocus();
      }
    };

    if (!open) {
      if (dialog.open) {
        void closeWithExitFallback();
      }
      return () => {
        cancelled = true;
      };
    }

    if (
      typeof document !== "undefined" &&
      document.activeElement instanceof HTMLElement &&
      !dialog.contains(document.activeElement)
    ) {
      previousFocusRef.current = document.activeElement;
    }

    dialog.removeAttribute("data-closing");
    if (!dialog.open) {
      dialog.showModal();
    }

    const handleCancel = (event: Event) => {
      if (!keepMounted || supportsTopLayerExit()) return;
      event.preventDefault();
      onCloseRef.current();
    };

    const handleClose = () => {
      if (dialog.open) return;
      dialog.removeAttribute("data-closing");
      dialog.returnValue = "";
      restorePreviousFocus();
      onCloseRef.current();
    };
    dialog.addEventListener("cancel", handleCancel);
    dialog.addEventListener("close", handleClose);

    let cleanupLightDismiss: (() => void) | undefined;
    if (
      typeof HTMLDialogElement !== "undefined" &&
      !("closedBy" in HTMLDialogElement.prototype)
    ) {
      const isOutside = (e: PointerEvent) => {
        if (e.target !== dialog) return false;
        const r = dialog.getBoundingClientRect();
        return (
          e.clientX < r.left ||
          e.clientX > r.right ||
          e.clientY < r.top ||
          e.clientY > r.bottom
        );
      };
      let pressedOutside = false;
      const onPointerDown = (e: PointerEvent) => {
        pressedOutside = isOutside(e);
      };
      const onPointerUp = (e: PointerEvent) => {
        if (pressedOutside && isOutside(e)) {
          if (!keepMounted || supportsTopLayerExit()) {
            dialog.close();
          } else {
            onCloseRef.current();
          }
        }
      };
      dialog.addEventListener("pointerdown", onPointerDown);
      dialog.addEventListener("pointerup", onPointerUp);
      cleanupLightDismiss = () => {
        dialog.removeEventListener("pointerdown", onPointerDown);
        dialog.removeEventListener("pointerup", onPointerUp);
      };
    }

    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === "Escape" && dialog.open) {
        e.preventDefault();
        if (!keepMounted || supportsTopLayerExit()) {
          dialog.close();
        } else {
          onCloseRef.current();
        }
      }
    };
    window.addEventListener("keydown", handleEscape);

    return () => {
      cancelled = true;
      window.removeEventListener("keydown", handleEscape);
      dialog.removeEventListener("cancel", handleCancel);
      dialog.removeEventListener("close", handleClose);
      cleanupLightDismiss?.();
      if (!keepMounted && dialog.open) {
        dialog.close();
        restorePreviousFocus();
      }
    };
  }, [open, keepMounted]);

  if (!keepMounted && !open) return null;

  const baseClass = variant === "drawer" ? "pl-native-drawer" : "pl-native-dialog";
  const dialogStyle: React.CSSProperties = {
    ...(variant === "modal"
      ? ({ "--pl-dialog-max-w": maxWidth } as React.CSSProperties)
      : {}),
    ...(isMobileViewport ? sheetSwipe.sheetStyle : {}),
  };
  const swipeProps: React.HTMLAttributes<HTMLDialogElement> = isMobileViewport
    ? {
        onTouchStart: (event) => {
          const check = shouldAllowDialogSwipeStart({
            dialog: dialogRef.current,
            target: event.target,
            explicitScrollRef: scrollContainerRef,
          });
          touchSwipeAllowedRef.current = check.allow;
          resolvedScrollRef.current = check.scrollElement;
          if (check.allow) {
            sheetSwipe.handleProps.onTouchStart(event);
          }
        },
        onTouchMove: (event) => {
          if (!touchSwipeAllowedRef.current) return;
          sheetSwipe.handleProps.onTouchMove(event);
        },
        onTouchEnd: () => {
          const allowed = touchSwipeAllowedRef.current;
          touchSwipeAllowedRef.current = false;
          if (allowed) {
            sheetSwipe.handleProps.onTouchEnd();
          }
        },
        onTouchCancel: () => {
          const allowed = touchSwipeAllowedRef.current;
          touchSwipeAllowedRef.current = false;
          if (allowed) {
            sheetSwipe.handleProps.onTouchCancel();
          }
        },
        onPointerDown: (event) => {
          const check = shouldAllowDialogSwipeStart({
            dialog: dialogRef.current,
            target: event.target,
            explicitScrollRef: scrollContainerRef,
          });
          pointerSwipeAllowedRef.current = check.allow;
          resolvedScrollRef.current = check.scrollElement;
          if (check.allow) {
            sheetSwipe.handleProps.onPointerDown(event);
          }
        },
        onPointerMove: (event) => {
          if (!pointerSwipeAllowedRef.current) return;
          sheetSwipe.handleProps.onPointerMove(event);
        },
        onPointerUp: () => {
          const allowed = pointerSwipeAllowedRef.current;
          pointerSwipeAllowedRef.current = false;
          if (allowed) {
            sheetSwipe.handleProps.onPointerUp();
          }
        },
        onPointerCancel: () => {
          const allowed = pointerSwipeAllowedRef.current;
          pointerSwipeAllowedRef.current = false;
          if (allowed) {
            sheetSwipe.handleProps.onPointerCancel();
          }
        },
      }
    : {};

  return (
    <dialog
      ref={dialogRef}
      aria-label={ariaLabel}
      aria-labelledby={ariaLabelledBy}
      {...({ closedby: "any" } as React.DialogHTMLAttributes<HTMLDialogElement>)}
      className={dialogClassName ? `${baseClass} ${dialogClassName}` : baseClass}
      style={Object.keys(dialogStyle).length > 0 ? dialogStyle : undefined}
      {...swipeProps}
    >
      {children}
    </dialog>
  );
}
