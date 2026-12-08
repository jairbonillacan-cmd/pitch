export const AVATAR_PRESET_IDS = [
  "pl-01",
  "pl-02",
  "pl-03",
  "pl-04",
  "pl-05",
  "pl-06",
  "pl-07",
  "pl-08",
  "pl-09",
  "pl-10",
  "pl-11",
  "pl-12",
] as const;

export type AvatarPresetId = (typeof AVATAR_PRESET_IDS)[number];

export const AVATAR_PRESET_REF_PREFIX = "preset:";

export interface AvatarPresetDefinition {
  readonly id: AvatarPresetId;
  readonly label: string;
  readonly background: string;
}

export const AVATAR_PRESETS: readonly AvatarPresetDefinition[] = [
  { id: "pl-01", label: "Cancha", background: "linear-gradient(135deg, var(--pl-brand) 0%, var(--pl-success) 100%)" },
  { id: "pl-02", label: "Nocturno", background: "linear-gradient(135deg, var(--pl-orb-violet) 0%, var(--pl-brand-solid) 100%)" },
  { id: "pl-03", label: "Atardecer", background: "linear-gradient(135deg, var(--pl-orb-amber) 0%, var(--pl-orb-rose) 100%)" },
  { id: "pl-04", label: "Marea", background: "linear-gradient(135deg, var(--pl-orb-sky) 0%, var(--pl-info) 100%)" },
  { id: "pl-05", label: "Esmeralda", background: "linear-gradient(135deg, var(--pl-orb-emerald) 0%, var(--pl-success) 100%)" },
  { id: "pl-06", label: "Clásico", background: "linear-gradient(135deg, var(--pl-danger) 0%, var(--pl-orb-pink) 100%)" },
  { id: "pl-07", label: "Oro", background: "linear-gradient(135deg, var(--pl-warning) 0%, var(--pl-orb-amber) 100%)" },
  { id: "pl-08", label: "Aurora", background: "linear-gradient(135deg, var(--pl-aura-1) 0%, var(--pl-aura-2) 100%)" },
  { id: "pl-09", label: "Grafito", background: "linear-gradient(135deg, var(--pl-surface-active) 0%, var(--pl-text-muted) 100%)" },
  { id: "pl-10", label: "Eléctrico", background: "linear-gradient(135deg, var(--pl-accent) 0%, var(--pl-orb-violet) 100%)" },
  { id: "pl-11", label: "Local", background: "linear-gradient(135deg, var(--pl-aura-default-home) 0%, var(--pl-brand) 100%)" },
  { id: "pl-12", label: "Visita", background: "linear-gradient(135deg, var(--pl-aura-default-away) 0%, var(--pl-orb-sky) 100%)" },
];

export function isAvatarPresetId(value: unknown): value is AvatarPresetId {
  return typeof value === "string" && (AVATAR_PRESET_IDS as readonly string[]).includes(value);
}

export function avatarPresetRef(id: AvatarPresetId): string {
  return `${AVATAR_PRESET_REF_PREFIX}${id}`;
}

export function parseAvatarPresetRef(value: string | null | undefined): AvatarPresetId | null {
  if (typeof value !== "string" || !value.startsWith(AVATAR_PRESET_REF_PREFIX)) return null;
  const id = value.slice(AVATAR_PRESET_REF_PREFIX.length);
  return isAvatarPresetId(id) ? id : null;
}

export function isAvatarPresetRef(value: string | null | undefined): boolean {
  return parseAvatarPresetRef(value) !== null;
}

export function getAvatarPreset(id: AvatarPresetId): AvatarPresetDefinition {
  return AVATAR_PRESETS.find((preset) => preset.id === id) ?? AVATAR_PRESETS[0]!;
}
