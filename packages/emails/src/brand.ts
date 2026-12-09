import { STAGE_DARK_TOKENS as T } from "@pitchlab/tokens";

export const COLORS = {
  page: T["--pl-stage-bg"],
  card: T["--pl-stage-subtle"],
  well: T["--pl-surface"],
  border: T["--pl-border"],
  borderStrong: T["--pl-border-strong"],
  rule: T["--pl-row-rule"],
  text: T["--pl-text"],
  textSecondary: T["--pl-text-secondary"],
  textMuted: T["--pl-text-muted"],
  brand: T["--pl-brand"],
  accent: T["--pl-accent"],
  success: T["--pl-success"],
  warning: T["--pl-warning"],
  danger: T["--pl-danger"],
  info: T["--pl-info"],
  glow: T["--pl-glow"],
  buttonBg: T["--pl-btn-primary-bg"],
  buttonFg: T["--pl-btn-primary-fg"],
} as const;
export const FONT_STACK =
  "Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif";

export function siteUrl(): string {
  return (process.env.BETTER_AUTH_URL ?? "https://pitchlab.mx").replace(/\/$/, "");
}
export function supportEmail(): string {
  return process.env.PITCHLAB_SUPPORT_EMAIL ?? "soporte@pitchlab.mx";
}

export function noreplySender(): string {
  return process.env.EMAIL_NOREPLY_FROM?.trim() || "PitchLab <noreply@pitchlab.mx>";
}
export function logoUrl(): string {
  if (process.env.EMAIL_LOGO_URL) return process.env.EMAIL_LOGO_URL;
  return `${siteUrl()}/brand/email/pitchlab-horizontal.png`;
}
export function fontUrl(): string {
  return `${siteUrl()}/fonts/InterVariable-latin.woff2`;
}
export const LEGAL_LINE =
  "Información para decidir, no una garantía. PitchLab no acepta apuestas. Solo mayores de 18.";
