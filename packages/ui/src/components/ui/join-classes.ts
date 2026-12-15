export function joinClasses(...parts: ReadonlyArray<string | false | null | undefined>): string {
  let out = "";
  for (let i = 0; i < parts.length; i += 1) {
    const part = parts[i];
    if (!part) continue;
    const trimmed = part.trim();
    if (!trimmed) continue;
    out = out ? `${out} ${trimmed}` : trimmed;
  }
  return out;
}
