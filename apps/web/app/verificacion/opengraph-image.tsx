import {
  OG_CARD_CONTENT_TYPE,
  OG_CARD_SIZE,
  renderEditorialOgCard,
} from "../../src/server/og-card-kit";

export const runtime = "nodejs";
export const revalidate = 3600;
export const alt = "Verificador de recibos de PitchLab";
export const size = OG_CARD_SIZE;
export const contentType = OG_CARD_CONTENT_TYPE;

export default function VerificacionOpenGraphImage() {
  return renderEditorialOgCard({
    eyebrow: "Verificación",
    badge: "SHA-256",
    title: "Comprueba que un recibo no se modificó.",
    subtitle:
      "Calcula su huella en tu dispositivo y confirma que la selección no cambió después del inicio.",
    stats: [
      { label: "Dónde corre", value: "En tu dispositivo", tone: "success" },
      { label: "Huella", value: "SHA-256", tone: "accent" },
      { label: "Datos enviados", value: "Ninguno" },
    ],
    footnote: "pitchlab.mx/verificacion",
  });
}
