"use client";

import React from "react";

export interface SwitchProps {
  readonly isSelected?: boolean;
  readonly defaultSelected?: boolean;
  readonly isDisabled?: boolean;
  readonly onChange?: (isSelected: boolean) => void;
  readonly className?: string;
  readonly name?: string;
  readonly value?: string;
  readonly id?: string;
  readonly "aria-label"?: string;
  readonly "aria-labelledby"?: string;
  readonly "aria-describedby"?: string;
  readonly children?: React.ReactNode;
}

export interface SwitchSlotProps {
  readonly className?: string;
  readonly children?: React.ReactNode;
}

function SwitchControl({ className, children }: SwitchSlotProps): React.JSX.Element {
  return (
    <span
      data-slot="switch-control"
      className={className ? `switch__control ${className}` : "switch__control"}
      aria-hidden="true"
    >
      {children}
    </span>
  );
}

function SwitchThumb({ className, children }: SwitchSlotProps): React.JSX.Element {
  return (
    <span
      data-slot="switch-thumb"
      className={className ? `switch__thumb ${className}` : "switch__thumb"}
    >
      {children}
    </span>
  );
}

function SwitchContent({ className, children }: SwitchSlotProps): React.JSX.Element {
  return (
    <span
      data-slot="switch-content"
      className={className ? `switch__content ${className}` : "switch__content"}
    >
      {children}
    </span>
  );
}

function SwitchRoot({
  isSelected,
  defaultSelected,
  isDisabled = false,
  onChange,
  className,
  name,
  value,
  id,
  "aria-label": ariaLabel,
  "aria-labelledby": ariaLabelledBy,
  "aria-describedby": ariaDescribedBy,
  children,
}: SwitchProps): React.JSX.Element {
  const [uncontrolled, setUncontrolled] = React.useState(Boolean(defaultSelected));
  const checked = isSelected !== undefined ? isSelected : uncontrolled;
  const nativeSwitchAttr = { switch: "" } as React.InputHTMLAttributes<HTMLInputElement>;

  return (
    <label
      data-slot="switch"
      data-selected={checked ? "true" : undefined}
      data-disabled={isDisabled ? "true" : undefined}
      className={className ? `switch ${className}` : "switch"}
    >
      <input
        id={id}
        type="checkbox"
        role="switch"
        {...nativeSwitchAttr}
        name={name}
        value={value}
        checked={checked}
        disabled={isDisabled}
        aria-label={ariaLabel}
        aria-labelledby={ariaLabelledBy}
        aria-describedby={ariaDescribedBy}
        className="sr-only"
        onChange={(event) => {
          const next = event.currentTarget.checked;
          if (isSelected === undefined) {
            setUncontrolled(next);
          }
          onChange?.(next);
        }}
      />
      {children}
    </label>
  );
}

export const Switch = Object.assign(SwitchRoot, {
  Control: SwitchControl,
  Thumb: SwitchThumb,
  Content: SwitchContent,
});
