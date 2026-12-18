import React from "react";
import { AVATAR_PRESETS, type AvatarPresetId } from "@pitchlab/contracts/client";

export interface AvatarPresetPickerProps {
  readonly name: string;
  readonly initials: string;
  readonly value: AvatarPresetId | null;
  readonly disabled?: boolean;
  readonly onSelect: (presetId: AvatarPresetId) => void;
}

export function AvatarPresetPicker({
  name,
  initials,
  value,
  disabled = false,
  onSelect,
}: AvatarPresetPickerProps): React.JSX.Element {
  return (
    <fieldset className="pl-profile-editor-presets" disabled={disabled}>
      <legend className="pl-profile-editor-presets-legend">Avatar editorial</legend>
      <div className="pl-profile-editor-presets-grid">
        {AVATAR_PRESETS.map((preset) => (
          <label
            key={preset.id}
            className="pl-profile-editor-preset"
            data-avatar-preset-option={preset.id}
            title={preset.label}
          >
            <input
              type="radio"
              name={name}
              value={preset.id}
              className="pl-visually-hidden"
              checked={value === preset.id}
              onChange={() => onSelect(preset.id)}
            />
            <span className="pl-profile-editor-preset-swatch" style={{ background: preset.background }} aria-hidden="true">
              {initials}
            </span>
            <span className="sr-only">{`Avatar ${preset.label}`}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
