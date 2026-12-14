const PUBLIC_ENGINE_NAMES: ReadonlyArray<readonly [RegExp, string]> = [
  [/tachyon/i, "Tachyon"],
  [/singularity/i, "Singularity"],
  [/minkowski/i, "Minkowski"],
  [/geodesic/i, "Geodesic"],
  [/cortex/i, "Cortex IA"],
  [/\bnba\b/i, "Motor NBA"],
  [/\bnhl\b/i, "Motor NHL"],
  [/\bmlb\b/i, "Motor MLB"],
];

export const DEFAULT_PUBLIC_ENGINE_LABEL = "Modelo PitchLab";

export function publicEngineLabel(raw: string | null | undefined): string {
  const value = raw ?? "";
  for (const [pattern, label] of PUBLIC_ENGINE_NAMES) {
    if (pattern.test(value)) return label;
  }
  return DEFAULT_PUBLIC_ENGINE_LABEL;
}
