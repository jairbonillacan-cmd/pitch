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
  { id: "pl-01", label: "Cancha", background: "var(--pl-avatar-preset-01)" },
  { id: "pl-02", label: "Nocturno", background: "var(--pl-avatar-preset-02)" },
  { id: "pl-03", label: "Atardecer", background: "var(--pl-avatar-preset-03)" },
  { id: "pl-04", label: "Marea", background: "var(--pl-avatar-preset-04)" },
  { id: "pl-05", label: "Esmeralda", background: "var(--pl-avatar-preset-05)" },
  { id: "pl-06", label: "Clásico", background: "var(--pl-avatar-preset-06)" },
  { id: "pl-07", label: "Oro", background: "var(--pl-avatar-preset-07)" },
  { id: "pl-08", label: "Aurora", background: "var(--pl-avatar-preset-08)" },
  { id: "pl-09", label: "Grafito", background: "var(--pl-avatar-preset-09)" },
  { id: "pl-10", label: "Eléctrico", background: "var(--pl-avatar-preset-10)" },
  { id: "pl-11", label: "Local", background: "var(--pl-avatar-preset-11)" },
  { id: "pl-12", label: "Visita", background: "var(--pl-avatar-preset-12)" },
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
