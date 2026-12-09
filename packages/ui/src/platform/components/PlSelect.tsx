"use client";

import React, { useCallback, useId, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { LeagueId } from "@pitchlab/contracts/client";
import { LeagueBadge } from "../../sports-badges";
import { useSafeEffect } from "../hooks";
import { MaestroIcon } from "./MaestroIcon";

export interface PlSelectOption<T extends string = string> {
  value: T;
  label: string;
  description?: string;
  icon?: React.ReactNode;
  triggerLabel?: string;
  textValue?: string;
  disabled?: boolean;
}

export type PlSelectVariant = "glass" | "pill" | "field" | "auth";
export type PlSelectSize = "sm" | "md" | "lg";

export interface PlSelectProps<T extends string = string> {
  options: readonly PlSelectOption<T>[];
  value: T | "" | null | undefined;
  onChange: (value: T) => void;
  variant?: PlSelectVariant;
  size?: PlSelectSize;
  fullWidth?: boolean;
  label?: React.ReactNode;
  placeholder?: string;
  id?: string;
  ariaLabel?: string;
  ariaLabelledBy?: string;
  ariaDescribedBy?: string;
  name?: string;
  autoComplete?: string;
  isDisabled?: boolean;
  isInvalid?: boolean;
  defaultOpen?: boolean;
  className?: string;
  triggerClassName?: string;
  popoverClassName?: string;
  popoverWidth?: "min-trigger" | "trigger";
}

function joinClasses(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(" ");
}

interface PopoverCoords {
  readonly top: number;
  readonly left: number;
  readonly width: number;
  readonly placedAbove: boolean;
}

export function PlSelect<T extends string = string>({
  options,
  value,
  onChange,
  variant = "glass",
  size = variant === "pill" ? "sm" : variant === "auth" ? "lg" : "md",
  fullWidth = variant === "field" || variant === "auth",
  label,
  placeholder,
  id,
  ariaLabel,
  ariaLabelledBy,
  ariaDescribedBy,
  name,
  autoComplete,
  isDisabled = false,
  isInvalid = false,
  defaultOpen = false,
  className,
  triggerClassName,
  popoverClassName,
  popoverWidth = "min-trigger",
}: PlSelectProps<T>): React.JSX.Element {
  const autoId = useId();
  const triggerId = id ?? `${autoId}-trigger`;
  const labelId = label || ariaLabel ? `${autoId}-label` : undefined;
  const valueId = `${autoId}-value`;
  const listboxId = `${autoId}-listbox`;
  const rootRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const popoverRef = useRef<HTMLDivElement | null>(null);
  const [open, setOpen] = useState(Boolean(defaultOpen));
  const [coords, setCoords] = useState<PopoverCoords | null>(null);
  const [activeIndex, setActiveIndex] = useState<number>(-1);

  const optionByValue = useMemo(() => {
    const map = new Map<string, PlSelectOption<T>>();
    for (const opt of options) {
      map.set(opt.value, opt);
    }
    return map;
  }, [options]);

  const resolvedValue =
    value != null && value !== "" && optionByValue.has(value) ? value : null;
  const current = resolvedValue !== null ? optionByValue.get(resolvedValue) : undefined;
  const isPlaceholder = !current;

  const findNextEnabledIndex = useCallback(
    (start: number, delta: 1 | -1): number => {
      if (options.length === 0) return -1;
      for (let step = 0; step < options.length; step += 1) {
        const idx = (start + delta * step + options.length) % options.length;
        if (!options[idx]?.disabled) return idx;
      }
      return -1;
    },
    [options],
  );

  const measurePopover = useCallback(() => {
    const trigger = triggerRef.current;
    if (!trigger || typeof window === "undefined") return;
    const rect = trigger.getBoundingClientRect();
    const gap = 6;
    const estHeight = Math.min(320, Math.max(120, options.length * 40 + 16));
    const spaceBelow = window.innerHeight - rect.bottom - 12;
    const spaceAbove = rect.top - 12;
    const placedAbove = spaceBelow < Math.min(estHeight, 220) && spaceAbove > spaceBelow;
    const top = placedAbove
      ? Math.max(12, rect.top - gap - Math.min(estHeight, spaceAbove))
      : rect.bottom + gap;
    const maxRight = window.innerWidth - 12;
    const desiredWidth = Math.max(rect.width, 136);
    const left = Math.max(12, Math.min(rect.left, maxRight - Math.min(desiredWidth, window.innerWidth - 24)));
    setCoords({ top, left, width: rect.width, placedAbove });
  }, [options.length]);

  const openMenu = useCallback(() => {
    if (isDisabled) return;
    measurePopover();
    const selectedIdx = resolvedValue
      ? options.findIndex((opt) => opt.value === resolvedValue && !opt.disabled)
      : -1;
    setActiveIndex(selectedIdx >= 0 ? selectedIdx : findNextEnabledIndex(0, 1));
    setOpen(true);
  }, [findNextEnabledIndex, isDisabled, measurePopover, options, resolvedValue]);

  const closeMenu = useCallback((restoreFocus = false) => {
    setOpen(false);
    if (restoreFocus) {
      triggerRef.current?.focus();
    }
  }, []);

  const commitOption = useCallback(
    (opt: PlSelectOption<T>) => {
      if (opt.disabled) return;
      onChange(opt.value);
      closeMenu(true);
    },
    [closeMenu, onChange],
  );

  useSafeEffect(() => {
    if (!open || typeof window === "undefined") return;
    measurePopover();
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node | null;
      if (!target) return;
      if (rootRef.current?.contains(target)) return;
      if (popoverRef.current?.contains(target)) return;
      closeMenu(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        closeMenu(true);
      }
    };
    const onScrollOrResize = (event: Event) => {
      const target = event.target as Node | null;
      if (target && popoverRef.current?.contains(target)) return;
      measurePopover();
    };
    document.addEventListener("pointerdown", onPointerDown, true);
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("resize", onScrollOrResize);
    window.addEventListener("scroll", onScrollOrResize, true);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown, true);
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("resize", onScrollOrResize);
      window.removeEventListener("scroll", onScrollOrResize, true);
    };
  }, [closeMenu, measurePopover, open]);

  const handleTriggerKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>) => {
    if (isDisabled) return;
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      if (!open) {
        openMenu();
      } else {
        const delta: 1 | -1 = event.key === "ArrowDown" ? 1 : -1;
        setActiveIndex((prev) => findNextEnabledIndex(prev < 0 ? 0 : prev + delta, delta));
      }
      return;
    }
    if (event.key === "Home" && open) {
      event.preventDefault();
      setActiveIndex(findNextEnabledIndex(0, 1));
      return;
    }
    if (event.key === "End" && open) {
      event.preventDefault();
      setActiveIndex(findNextEnabledIndex(options.length - 1, -1));
      return;
    }
    if ((event.key === "Enter" || event.key === " ") && open && activeIndex >= 0) {
      const targetOpt = options[activeIndex];
      if (targetOpt && !targetOpt.disabled) {
        event.preventDefault();
        commitOption(targetOpt);
      }
      return;
    }
    if (event.key === "Tab" && open) {
      closeMenu(false);
    }
  };

  const resolvedLabelledBy = ariaLabelledBy ?? labelId;
  const triggerLabelledBy = resolvedLabelledBy ? `${resolvedLabelledBy} ${valueId}` : undefined;

  const popoverNode = open ? (
    <div
      ref={popoverRef}
      className={joinClasses("select__popover", "pl-select-popover", popoverClassName)}
      data-popover-width={popoverWidth}
      data-placement={coords?.placedAbove ? "top" : "bottom"}
      style={
        coords
          ? ({
              position: "fixed",
              top: coords.top,
              left: coords.left,
              zIndex: 90,
              "--trigger-width": `${Math.round(coords.width)}px`,
            } as React.CSSProperties)
          : undefined
      }
    >
      <div
        id={listboxId}
        role="listbox"
        aria-label={resolvedLabelledBy ? undefined : ariaLabel}
        aria-labelledby={resolvedLabelledBy}
        className="list-box pl-select-listbox"
      >
        {options.map((opt, idx) => {
          const isSelected = resolvedValue === opt.value;
          const isFocused = idx === activeIndex;
          return (
            <button
              key={opt.value}
              type="button"
              role="option"
              aria-selected={isSelected}
              aria-disabled={opt.disabled || undefined}
              disabled={opt.disabled}
              data-selected={isSelected ? "true" : undefined}
              data-focused={isFocused ? "true" : undefined}
              data-disabled={opt.disabled ? "true" : undefined}
              className="list-box-item pl-select-item"
              onMouseEnter={() => {
                if (!opt.disabled) setActiveIndex(idx);
              }}
              onClick={() => commitOption(opt)}
            >
              {opt.icon ? (
                <span className="pl-select-item-icon" aria-hidden="true">
                  {opt.icon}
                </span>
              ) : null}
              <span className="pl-select-item-copy">
                <span className="pl-select-item-label">{opt.label}</span>
                {opt.description ? (
                  <span className="pl-select-item-desc">{opt.description}</span>
                ) : null}
              </span>
              {isSelected ? (
                <span className="list-box-item__indicator pl-select-item-check" aria-hidden="true">
                  <svg viewBox="0 0 16 16" width="14" height="14" fill="none">
                    <path
                      d="M3.5 8.5 6.5 11.5 12.5 4.5"
                      stroke="currentColor"
                      strokeWidth="1.8"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                </span>
              ) : null}
            </button>
          );
        })}
      </div>
    </div>
  ) : null;

  return (
    <div
      ref={rootRef}
      className={joinClasses("pl-select", className)}
      data-pl-select=""
      data-variant={variant}
      data-size={size}
      data-full-width={fullWidth ? "true" : undefined}
      data-invalid={isInvalid ? "true" : undefined}
      data-disabled={isDisabled ? "true" : undefined}
    >
      {label ? (
        <label id={labelId} htmlFor={triggerId} className="pl-select-label">
          {label}
        </label>
      ) : ariaLabel ? (
        <span id={labelId} className="sr-only">
          {ariaLabel}
        </span>
      ) : null}
      <select
        aria-hidden="true"
        tabIndex={-1}
        name={name}
        autoComplete={autoComplete}
        disabled={isDisabled}
        value={resolvedValue ?? ""}
        onChange={(event) => {
          const next = event.currentTarget.value;
          if (optionByValue.has(next)) {
            onChange(next as T);
          }
        }}
        className="sr-only"
      >
        {placeholder ? <option value="">{placeholder}</option> : null}
        {options.map((opt) => (
          <option key={opt.value} value={opt.value} disabled={opt.disabled}>
            {opt.textValue ?? opt.label}
          </option>
        ))}
      </select>
      <button
        ref={triggerRef}
        id={triggerId}
        type="button"
        disabled={isDisabled}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listboxId : undefined}
        aria-labelledby={triggerLabelledBy}
        aria-describedby={ariaDescribedBy || undefined}
        aria-invalid={isInvalid || undefined}
        data-open={open ? "true" : undefined}
        data-disabled={isDisabled ? "true" : undefined}
        className={joinClasses("select__trigger", "pl-select-trigger", triggerClassName)}
        onClick={() => {
          if (open) {
            closeMenu(false);
          } else {
            openMenu();
          }
        }}
        onKeyDown={handleTriggerKeyDown}
      >
        <span
          id={valueId}
          className="select__value pl-select-value"
          data-placeholder={isPlaceholder ? "true" : undefined}
        >
          {isPlaceholder ? (
            <span className="pl-select-value-text">{placeholder ?? ""}</span>
          ) : (
            <span className="pl-select-value-row">
              {current.icon ? (
                <span className="pl-select-value-icon" aria-hidden="true">
                  {current.icon}
                </span>
              ) : null}
              <span className="pl-select-value-text">
                {current.triggerLabel ?? current.label}
              </span>
            </span>
          )}
        </span>
        <svg
          className="select__indicator pl-select-chevron"
          data-open={open ? "true" : undefined}
          viewBox="0 0 16 16"
          width="15"
          height="15"
          fill="none"
          aria-hidden="true"
        >
          <path
            d="M4 6l4 4 4-4"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </button>
      {popoverNode
        ? typeof document !== "undefined"
          ? createPortal(popoverNode, document.body)
          : popoverNode
        : null}
    </div>
  );
}

export interface PlLeagueSelectProps {
  leagues: ReadonlyArray<{ league: LeagueId; label: string; logoUrl?: string }>;
  value: string;
  onChange: (value: string) => void;
  allLabel: string;
  ariaLabel: string;
  variant?: PlSelectVariant;
  size?: PlSelectSize;
  defaultOpen?: boolean;
  className?: string;
}

export function PlLeagueSelect({
  leagues,
  value,
  onChange,
  allLabel,
  ariaLabel,
  variant = "glass",
  size = "sm",
  defaultOpen,
  className,
}: PlLeagueSelectProps): React.JSX.Element {
  const options = useMemo<PlSelectOption<string>[]>(
    () => [
      {
        value: "all",
        label: allLabel,
        icon: <MaestroIcon name="layers" size={14} />,
      },
      ...leagues.map((l) => ({
        value: l.league,
        label: l.label,
        icon: <LeagueBadge league={l.league} label={l.label} logoUrl={l.logoUrl} size={16} />,
      })),
    ],
    [allLabel, leagues],
  );
  return (
    <PlSelect
      options={options}
      value={value}
      onChange={onChange}
      variant={variant}
      size={size}
      defaultOpen={defaultOpen}
      ariaLabel={ariaLabel}
      className={className}
    />
  );
}
