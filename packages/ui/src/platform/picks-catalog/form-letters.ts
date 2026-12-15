export function parseFormLetters(raw: string | undefined): Array<"G" | "E" | "P"> {
  if (!raw) return [];
  const head = raw.split("·")[0] ?? raw;
  return head
    .toUpperCase()
    .replace(/[^GEPWLD]/g, "")
    .split("")
    .slice(0, 5)
    .map((ch) => (ch === "W" || ch === "G" ? "G" : ch === "D" || ch === "E" ? "E" : "P"));
}
