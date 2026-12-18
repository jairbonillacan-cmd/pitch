export function pluralEs(count: number, singular: string, plural: string): string {
  return `${count} ${Math.abs(count) === 1 ? singular : plural}`;
}
export function formatPct(p: number): string {
  return (
    (p * 100).toLocaleString("es-MX", {
      minimumFractionDigits: 1,
      maximumFractionDigits: 1,
    }) + " %"
  );
}
export function formatFairOdds(p: number): string {
  if (!Number.isFinite(p) || p <= 0) return "—";
  return (1 / p).toLocaleString("es-MX", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}
const CUT_MONTH_BY_NUM: Readonly<Record<string, string>> = {
  "1": "ene",
  "2": "feb",
  "3": "mar",
  "4": "abr",
  "5": "may",
  "6": "jun",
  "7": "jul",
  "8": "ago",
  "9": "sep",
  "10": "oct",
  "11": "nov",
  "12": "dic",
};
const CUT_PARTS_FMT = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/Mexico_City",
  year: "numeric",
  month: "numeric",
  day: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});
export function formatDayKey(isoOrDate: string): string {
  const normalized = isoOrDate.length === 10 ? `${isoOrDate}T12:00:00Z` : isoOrDate;
  return new Date(normalized).toLocaleDateString("es-MX", {
    weekday: "long",
    day: "numeric",
    month: "long",
    timeZone: "America/Mexico_City",
  });
}
export function formatHour(iso: string): string {
  const d = new Date(iso);
  return d.toLocaleTimeString("es-MX", {
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
    timeZone: "America/Mexico_City",
  });
}
export function formatCutTimestamp(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  let day = "";
  let monthNum = "";
  let year = "";
  let hh = "00";
  let mm = "00";
  for (const part of CUT_PARTS_FMT.formatToParts(d)) {
    if (part.type === "day") day = part.value;
    else if (part.type === "month") monthNum = part.value.replace(/^0+/, "");
    else if (part.type === "year") year = part.value;
    else if (part.type === "hour") hh = part.value === "24" ? "00" : part.value.padStart(2, "0");
    else if (part.type === "minute") mm = part.value.padStart(2, "0");
  }
  const month = CUT_MONTH_BY_NUM[monthNum] ?? "nov";
  return `${day} ${month} ${year}, ${hh}:${mm}`;
}
