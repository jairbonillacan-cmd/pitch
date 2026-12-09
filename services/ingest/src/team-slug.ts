const NAME_STOPWORDS = new Set([
  "and",
  "de",
  "del",
  "der",
  "des",
  "du",
  "do",
  "da",
  "dos",
  "das",
  "van",
  "von",
  "fc",
  "afc",
  "cf",
  "sc",
  "ac",
  "as",
  "ssc",
  "ss",
  "us",
  "ud",
  "cd",
  "ca",
  "rc",
  "rcd",
  "sv",
  "vfl",
  "vfb",
  "tsg",
  "spvgg",
  "fsv",
  "sk",
  "fk",
  "calcio",
  "losc",
  "acf",
  "club",
  "futbol",
  "football",
]);
const NUMERIC_TOKEN = /^\d+$/;
export function slugifyTeamName(rawName: string): string {
  const tokens = rawName
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .split(/[^a-z0-9]+/)
    .filter((token) => token.length > 0);
  const kept = tokens.filter(
    (token) => !NAME_STOPWORDS.has(token) && !NUMERIC_TOKEN.test(token),
  );
  const effective = kept.length > 0 ? kept : tokens;
  const slug = effective.join("-");
  if (!slug) {
    throw new Error(`No se pudo derivar un slug de equipo a partir de '${rawName}'.`);
  }
  return slug;
}
export function teamCodeFromSlug(slug: string): string {
  const letters = slug.replace(/[^a-z0-9]/g, "");
  return (letters.slice(0, 3) || "TEA").toUpperCase();
}
