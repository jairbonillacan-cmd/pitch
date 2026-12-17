import React, { useState } from "react";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { avatarPresetRef, type AvatarPresetId } from "@pitchlab/contracts/client";
import { AvatarPresetPicker } from "./AvatarPresetPicker";
import { Avatar } from "./community-ui";

const meta = {
  title: "Platform v4 / Club / Perfil / Avatar editorial",
  parameters: { layout: "fullscreen" },
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

function PickerDemo({ disabled = false }: { readonly disabled?: boolean }): React.JSX.Element {
  const [value, setValue] = useState<AvatarPresetId | null>("pl-03");
  return (
    <div className="pl-stage" style={{ minHeight: "100vh", padding: 24, display: "grid", gap: 16, maxWidth: 420 }}>
      <div style={{ display: "flex", gap: 12, alignItems: "center" }}>
        <Avatar initials="AL" avatarUrl={value ? avatarPresetRef(value) : null} gradVar="var(--avatar-grad-3)" size={56} />
        <Avatar initials="AL" avatarUrl={value ? avatarPresetRef(value) : null} gradVar="var(--avatar-grad-3)" size={32} />
      </div>
      <AvatarPresetPicker name="demo-preset" initials="AL" value={value} disabled={disabled} onSelect={setValue} />
    </div>
  );
}

export const SelectorOscuro: Story = { globals: { theme: "dark" }, render: () => <PickerDemo /> };
export const SelectorClaro: Story = { globals: { theme: "light" }, render: () => <PickerDemo /> };
export const SelectorDeshabilitadoOscuro: Story = { globals: { theme: "dark" }, render: () => <PickerDemo disabled /> };
export const SelectorDeshabilitadoClaro: Story = { globals: { theme: "light" }, render: () => <PickerDemo disabled /> };
export const SelectorMovilOscuro: Story = {
  globals: { theme: "dark", viewport: { value: "mobile1", isRotated: false } },
  render: () => <PickerDemo />,
};
export const SelectorMovilClaro: Story = {
  globals: { theme: "light", viewport: { value: "mobile1", isRotated: false } },
  render: () => <PickerDemo />,
};
