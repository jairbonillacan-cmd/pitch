import type { PauseChoice } from "../club/account/account-helpers";

export const PAUSE_DURATIONS_MS: Readonly<Record<Exclude<PauseChoice, null>, number>> = {
  "24h": 24 * 60 * 60 * 1000,
  "7d": 7 * 24 * 60 * 60 * 1000,
  "30d": 30 * 24 * 60 * 60 * 1000,
};

export const PAUSE_OPTIONS: ReadonlyArray<{
  readonly value: Exclude<PauseChoice, null>;
  readonly label: string;
  readonly detail: string;
}> = [
  { value: "24h", label: "24 horas", detail: "Pausa breve" },
  { value: "7d", label: "7 días", detail: "Una semana" },
  { value: "30d", label: "30 días", detail: "Un mes completo" },
];

export const SHORT_DATE_TIME_MX = new Intl.DateTimeFormat("es-MX", {
  day: "numeric",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
  timeZone: "America/Mexico_City",
});

export function formatUntilMx(iso: string | null): string | null {
  if (!iso) return null;
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return null;
  return SHORT_DATE_TIME_MX.format(new Date(ms));
}

export function pauseChoiceLabel(choice: PauseChoice): string {
  if (choice === "24h") return "24 horas";
  if (choice === "7d") return "7 días";
  if (choice === "30d") return "30 días";
  return "Sin pausa";
}
