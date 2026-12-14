export type LivePhase =
  | "scheduled"
  | "live"
  | "halftime"
  | "penalties"
  | "final"
  | "postponed"
  | "cancelled"
  | "unknown";

export function isLivePhaseActive(phase: LivePhase): boolean {
  return phase === "live" || phase === "halftime" || phase === "penalties";
}

export function formatLiveClock(clock: string): string {
  const value = clock.trim();
  return /^\d+(\+\d+)?$/.test(value) ? `${value}'` : value;
}

export function isLivePhaseTerminal(phase: LivePhase): boolean {
  return phase === "final" || phase === "postponed" || phase === "cancelled";
}

export const LIVE_PHASE_LABEL_ES: Record<LivePhase, string> = {
  scheduled: "Por jugar",
  live: "En vivo",
  halftime: "Medio tiempo",
  penalties: "Penales",
  final: "Final",
  postponed: "Pospuesto",
  cancelled: "Cancelado",
  unknown: "Sin resultado",
};
