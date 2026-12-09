export const MEMBERSHIP_SPEC = {
  name: "Pase PitchLab Ultra",
  monthlyMxn: 299,
  annualMxn: 2390,
  annualMonthlyEquivalentMxn: 199,
  annualSavingsPct: 33,
  trialMonth1Label: "7 días gratis sin tarjeta (Mes 1 de lanzamiento)",
  trialMonth2Label: "7 días gratis con verificación $0 MXN",
  referralTrialDays: 7,
  referralFriendFirstMonthMxn: 209,
  referralFriendBenefit: "7 días gratis + 30 % de descuento en su primer mes ($209 MXN)",
  referralBothRewardDays: 7,
  referralAmbassadorThreshold: 5,
  referralAmbassadorBonusDays: 30,
  cfdiNote: "IVA incluido · Factura CFDI 4.0 bajo solicitud por correo",
} as const;

export function referralEarnedDays(paidFriends: number): number {
  const count = Math.max(0, Math.floor(Number.isFinite(paidFriends) ? paidFriends : 0));
  const base = count * MEMBERSHIP_SPEC.referralBothRewardDays;
  const bonus =
    count >= MEMBERSHIP_SPEC.referralAmbassadorThreshold
      ? MEMBERSHIP_SPEC.referralAmbassadorBonusDays
      : 0;
  return base + bonus;
}

export function annualSavingsMxn(): number {
  return MEMBERSHIP_SPEC.monthlyMxn * 12 - MEMBERSHIP_SPEC.annualMxn;
}

export const ULTRA_LANDING_FEATURES = [
  "Lo más probable y el momio justo de cada partido, en todas las ligas",
  "Todos los mercados del partido: resultado, totales, ambos anotan y hándicap",
  "Armador de parlays de 2 a 6 selecciones, sin choques lógicos",
  "Comunidad de socios y récord verificado de tipsters",
] as const;
