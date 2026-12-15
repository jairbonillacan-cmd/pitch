import type {
  LandingFaqItem,
  PrecisionBucket,
  SpacetimeEngineSpec,
  SpacetimeVsTipsterRow,
} from "./types";

export const SPACETIME_METRICS_HEADLINE = {
  suiteName: "PitchLab Spacetime Suite v3.0",
  historicalMatches: "+100,000",
  holdoutTestMatches: "16,126",
  variablesPerMatch: "136",
  postMatchData: "Cero",
  telemetryPoints: "108,167",
  closingLineBeatPct: "+1.35 %",
  calibrationError: "< 2 pts",
  retrainSchedule: "Recalibración en laboratorio con validación fuera de muestra",
  activeLeaguesCount: 7,
  picksPerMatchRange: "3 a 5",
} as const;
export const SPACETIME_ENGINES: readonly SpacetimeEngineSpec[] = [
  {
    key: "tachyon",
    mono: "T",
    shortName: "Tachyon",
    name: "PitchLab Tachyon v3.0",
    version: "v3.0",
    pillar: "Data Science",
    domain: "Fútbol · 23 ligas de entrenamiento · 136 variables",
    roleLabel: "Fútbol · fuerza de cada equipo",
    colorVar: "var(--engine-tachyon)",
    readsText:
      "Fuerza estructural, xG real, presión táctica, altitud del estadio y bajas de la plantilla. No usa momios.",
    summary:
      "Motor deportivo puro: no usa momios. Combina fuerza estructural, xG real, presión táctica, altitud del estadio y disponibilidad de la plantilla.",
    inputsLabel:
      "Liga MX 2024–25: 54.7 % de acierto contra 53.7 % del mercado (676 partidos).",
    proofFigure: "54.7 %",
    proofTone: "ok",
    proofContext: "acierto en Liga MX · mercado 53.7 % · 676 partidos",
    retrainCadence: "Validado fuera de muestra en 16,126 partidos 2024–25.",
  },
  {
    key: "singularity",
    mono: "S",
    shortName: "Singularity",
    name: "PitchLab Singularity v3.0",
    version: "v3.0",
    pillar: "Machine Learning",
    domain: "Modelo + mercado · Detección de valor",
    roleLabel: "Modelo + mercado",
    colorVar: "var(--engine-singularity)",
    readsText:
      "Mezcla a Tachyon con el mercado sin el margen de la casa y corrige el sesgo del público en Liga MX.",
    summary:
      "Mezcla la probabilidad de Tachyon con el mercado sin margen de la casa y corrige el sesgo del público en Liga MX.",
    inputsLabel:
      "Pronosticó mejor que el momio de cierre en 16,126 partidos de 2024–25.",
    proofFigure: "16,126",
    proofTone: "neutral",
    proofContext: "partidos donde pronosticó mejor que el momio de cierre",
    retrainCadence: "Se recalcula con cada corte de momios.",
  },
  {
    key: "minkowski",
    mono: "M",
    shortName: "Minkowski",
    name: "PitchLab Minkowski v3.0",
    version: "v3.0",
    pillar: "Data Science",
    domain: "NFL · 29 variables + capa de contexto en vivo",
    roleLabel: "NFL · eficiencia y lesiones",
    colorVar: "var(--engine-minkowski)",
    readsText:
      "Eficiencia por jugada, lesiones de QB y titulares, disciplina, clima y altitud de cada juego.",
    summary:
      "Eficiencia por jugada, lesiones de QB y titulares, disciplina, clima y altitud del estadio para cada juego de NFL.",
    inputsLabel: "Prueba 2020–25: 65.8 % de acierto en 1,615 juegos.",
    proofFigure: "65.8 %",
    proofTone: "ok",
    proofContext: "acierto en 1,615 juegos · 2020–25",
    retrainCadence: "Contexto en vivo actualizado antes de cada semana.",
  },
  {
    key: "geodesic",
    mono: "G",
    shortName: "Geodesic",
    name: "PitchLab Geodesic v2.0",
    version: "v2.0",
    pillar: "Machine Learning",
    domain: "Momio justo, ventaja y confirmación de mercado",
    roleLabel: "Momio justo y ventaja",
    colorVar: "var(--engine-geodesic)",
    readsText:
      "Quita el margen de la casa, calcula la ventaja contra el momio real y solo la marca si el mercado no se mueve en contra.",
    summary:
      "Quita el margen de la casa, calcula la ventaja contra el momio real y solo marca valor si el mercado no se mueve en contra.",
    inputsLabel: "3,670 momios evaluados fuera de muestra.",
    proofFigure: "3,670",
    proofTone: "neutral",
    proofContext: "momios evaluados fuera de muestra",
    retrainCadence: "Se evalúa con cada momio publicado.",
  },
  {
    key: "cortex",
    mono: "C",
    shortName: "Cortex IA",
    name: "PitchLab Cortex IA",
    version: "v3.0",
    pillar: "Inteligencia Artificial",
    domain: "Resumen previo del partido",
    roleLabel: "Resumen en lenguaje claro",
    colorVar: "var(--engine-cortex)",
    readsText:
      "Explica lo que dicen los otros cuatro: probabilidad, factores con más peso, mercado y bajas reportadas.",
    summary:
      "Resume en lenguaje claro lo que dicen los motores: probabilidad, factores con más peso, mercado y bajas reportadas.",
    inputsLabel: "Solo usa números de los motores; si un dato falta, lo dice.",
    proofFigure: "0",
    proofTone: "neutral",
    proofContext: "datos inventados: si falta uno, lo avisa",
    retrainCadence: "Se genera con cada corte de datos.",
  },
] as const;
export const PRECISION_BUCKETS: readonly PrecisionBucket[] = [
  {
    id: "shield",
    shortLabel: "Muy probable",
    label: "Muy probable (≥ 65 %)",
    rangeLabel: "Dobles oportunidades y líneas base",
    promisedMeanP: 0.82,
    actualHitRate: null,
    auditedPicksCount: null,
    closingBeatRate: null,
  },
  {
    id: "core",
    shortLabel: "Probable",
    label: "Probable (55–64 %)",
    rangeLabel: "Picks principales de cada partido",
    promisedMeanP: 0.62,
    actualHitRate: null,
    auditedPicksCount: null,
    closingBeatRate: null,
  },
  {
    id: "balanced",
    shortLabel: "Parejo",
    label: "Escenario balanceado (45–54 %)",
    rangeLabel: "Totales, ambos anotan y líneas por equipo",
    promisedMeanP: 0.58,
    actualHitRate: null,
    auditedPicksCount: null,
    closingBeatRate: null,
  },
  {
    id: "value",
    shortLabel: "Momio alto",
    label: "Alto valor",
    rangeLabel: "Momios altos con ventaja contra la casa",
    promisedMeanP: 0.4,
    actualHitRate: null,
    auditedPicksCount: null,
    closingBeatRate: null,
  },
] as const;
import {
  MEMBERSHIP_SPEC,
  ULTRA_LANDING_FEATURES,
  annualSavingsMxn,
  referralEarnedDays,
} from "./membership-spec";

export {
  MEMBERSHIP_SPEC,
  ULTRA_LANDING_FEATURES,
  annualSavingsMxn,
  referralEarnedDays,
};

export const SPACETIME_VS_TIPSTER_ROWS: readonly SpacetimeVsTipsterRow[] = [
  {
    criterion: "De dónde sale el pick",
    pitchlab: "5 motores probados fuera de muestra",
    tipster: "Opinión o corazonada",
  },
  {
    criterion: "Picks por partido",
    pitchlab: "Hasta 5, con su probabilidad y momio justo",
    tipster: "Uno, sin probabilidad",
  },
  {
    criterion: "Historial",
    pitchlab: "Fijo desde antes del partido, con aciertos y fallos",
    tipster: "Difícil de verificar",
  },
  {
    criterion: "Parlays",
    pitchlab: "Sin selecciones que se contradigan",
    tipster: "Combinadas a mano",
  },
  {
    criterion: "Precio",
    pitchlab: `$${MEMBERSHIP_SPEC.monthlyMxn} al mes, todo incluido`,
    tipster: "Por pick o grupo VIP",
  },
] as const;
export const CORTEX_SAMPLE_QUOTE =
  "«Monterrey llega con mejor ataque (1.7 goles por partido) y Querétaro sin su central titular. Por eso el modelo inclina el partido hacia Monterrey o empate.»";

export const LANDING_FAQS: readonly LandingFaqItem[] = [
  {
    question: "¿PitchLab me dice a qué apostar?",
    answer:
      "No. Te muestra lo más probable según los datos y su momio justo. La decisión y el monto son tuyos.",
    defaultOpen: true,
  },
  {
    question: "¿PitchLab acepta apuestas?",
    answer: "No. No somos casa de apuestas ni recibimos depósitos.",
  },
  {
    question: "¿Qué pasa al terminar los 7 días?",
    answer:
      "No se te hace ningún cargo automático sin tarjeta. Conservas el acceso a tu cuenta y tu bitácora, y puedes activar el Pase PitchLab Ultra cuando quieras.",
  },
  {
    question: "¿Puedo facturar?",
    answer:
      "Sí. El precio incluye IVA y puedes solicitar tu CFDI por correo a soporte@pitchlab.mx con tus datos fiscales.",
  },
] as const;
export { TIPSTER_CREATORS } from "./tipster-creators";
export { INITIAL_SOCIAL_POSTS } from "./social-seed";
