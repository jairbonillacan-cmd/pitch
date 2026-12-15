import type { BadgeFamily } from "../badges";

const VALID_BADGE_SLUGS = new Set([
  "ojo-fino",
  "contra-el-cierre",
  "especialista",
  "racha-5",
  "bitacora-al-dia",
  "voz-util",
  "lectura-del-partido",
  "embajador",
  "fundador-beta",
  "tipster-verificado",
  "socio-30-dias",
  "socio-90-dias",
  "socio-1-ano",
  "top-10-semanal",
  "top-10-mensual",
]);

export function resolveBadgeIconSlug(
  badgeId: string | undefined,
  family: BadgeFamily | string,
): string {
  if (badgeId) {
    if (badgeId.startsWith("especialista")) return "especialista";
    if (VALID_BADGE_SLUGS.has(badgeId)) return badgeId;
  }
  switch (family) {
    case "precision":
      return "ojo-fino";
    case "constancy":
      return "bitacora-al-dia";
    case "community":
      return "voz-util";
    case "origin":
      return "fundador-beta";
    case "seniority":
      return "socio-30-dias";
    default:
      return "top-10-mensual";
  }
}
