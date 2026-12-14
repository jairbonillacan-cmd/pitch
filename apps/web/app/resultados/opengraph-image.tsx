import {
  OG_CARD_CONTENT_TYPE,
  OG_CARD_SIZE,
  renderEditorialOgCard,
} from "../../src/server/og-card-kit";

export const runtime = "nodejs";
export const revalidate = 3600;
export const alt = "Resultados publicados en PitchLab";
export const size = OG_CARD_SIZE;
export const contentType = OG_CARD_CONTENT_TYPE;

export default function ResultadosOpenGraphImage() {
  return renderEditorialOgCard({
    eyebrow: "Resultados",
    badge: "HISTORIAL ÍNTEGRO",
    title: "Resultados publicados antes del partido, aciertos y fallos incluidos.",
    subtitle:
      "Cada pick se registra antes del inicio y se califica con el marcador final. Nada se edita después.",
    stats: [
      { label: "Publicación", value: "Antes del inicio", tone: "accent" },
      { label: "Integridad", value: "Sin editar", tone: "success" },
      { label: "Calificación", value: "Marcador oficial" },
    ],
    footnote: "pitchlab.mx/resultados",
  });
}
