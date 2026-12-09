export type FormResult = "G" | "E" | "P";

export function parseForm(value: string): FormResult[] {
  const head = value.split("·")[0] ?? "";
  return (head.match(/[GEPWDL]/g) ?? []).map((c) =>
    c === "W" ? "G" : c === "D" ? "E" : c === "L" ? "P" : (c as FormResult),
  );
}
