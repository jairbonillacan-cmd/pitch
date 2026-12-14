import {
  OG_CARD_CONTENT_TYPE,
  OG_CARD_SIZE,
  renderEditorialOgCard,
} from "../src/server/og-card-kit";

export const runtime = "nodejs";
export const revalidate = 3600;
export const alt = "PitchLab — Probabilidad estimada y momio justo antes del partido";
export const size = OG_CARD_SIZE;
export const contentType = OG_CARD_CONTENT_TYPE;

export default function HomeOpenGraphImage() {
  return renderEditorialOgCard({
    eyebrow: "Probabilidad deportiva",
    badge: "7 DÍAS GRATIS",
    title: "Lo más probable de cada partido, con su momio justo.",
    subtitle:
      "Compara nuestra probabilidad con el momio de tu casa y lleva tu récord, registrado antes del partido.",
    stats: [
      { label: "Cobertura", value: "5 deportes", tone: "accent" },
      { label: "Ligas", value: "57 activas" },
      { label: "Historial", value: "Público", tone: "success" },
      { label: "Registro", value: "Antes del inicio" },
    ],
    footnote: "pitchlab.mx",
  });
}
