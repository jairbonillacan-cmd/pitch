import "../public-surfaces.css";
import "../community-v2.css";
import React from "react";
import type { Metadata } from "next";
import { PublicSiteShell } from "@pitchlab/ui/public-shell";
import { hasPublicSessionCookie } from "../../src/server/public-session";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Preferencias de avisos y baja · PitchLab",
  description:
    "Elige qué avisos por correo recibes de PitchLab o pide que dejemos de enviarte novedades.",
  robots: { index: false, follow: false },
};

export default async function UnsubscribePreferencesPage(): Promise<React.JSX.Element> {
  const hasSession = await hasPublicSessionCookie();

  return (
    <PublicSiteShell hasSession={hasSession}>
      <section className="pl-lp-section">
        <div
          className="pl-lp-wrap"
          style={{
            maxWidth: 680,
            marginInline: "auto",
            display: "flex",
            flexDirection: "column",
            gap: 20,
          }}
        >
          <div className="pl-lp-card glass-lens glass-ring" style={{ padding: "32px 28px" }}>
            <p className="pl-lp-eyebrow">Preferencias de correo y privacidad</p>
            <h1 className="pl-lp-h2" style={{ marginTop: 8 }}>
              Administra tus avisos de PitchLab
            </h1>
            <p
              style={{
                marginTop: 14,
                fontSize: 15,
                lineHeight: 1.6,
                color: "var(--pl-text-secondary)",
              }}
            >
              En las preferencias de tu cuenta puedes activar o apagar cada tipo de aviso. Tu pase y
              tu bitácora no cambian:
            </p>
            <ul
              style={{
                marginTop: 12,
                paddingLeft: 20,
                fontSize: 14,
                lineHeight: 1.65,
                color: "var(--pl-text-secondary)",
                display: "grid",
                gap: 6,
              }}
            >
              <li>
                <strong>Avisos:</strong> alertas de valor, recordatorio 30 minutos antes del
                partido, resultado de tus picks y aviso antes de la renovación.
              </li>
              <li>
                <strong>Descansos:</strong> puedes pausar Comunidad o tomar un descanso de 24 horas,
                7 días o 30 días.
              </li>
              <li>
                <strong>Novedades y derechos ARCO:</strong> para dejar de recibir novedades, apagar
                la analítica anónima o ejercer tus derechos ARCO, escríbenos desde el correo de tu
                cuenta a{" "}
                <a href="mailto:soporte@pitchlab.mx">soporte@pitchlab.mx</a>.
              </li>
            </ul>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 12, marginTop: 22 }}>
              <a href="/app/account?tab=prefs" className="pl-prof-btn pl-prof-btn--primary">
                Ir a mis preferencias de avisos
              </a>
              <a
                href="mailto:soporte@pitchlab.mx?subject=Baja%20de%20avisos%20por%20correo"
                className="pl-prof-btn pl-prof-btn--ghost"
              >
                Solicitar baja por soporte
              </a>
            </div>
            <p className="pl-lp-fine" style={{ marginTop: 18, color: "var(--pl-text-muted)" }}>
              Los correos necesarios (enlaces de acceso desde <code>acceso@pitchlab.mx</code>,
              cupones y comprobantes desde <code>noreply@pitchlab.mx</code>, y respuestas de
              seguridad o ARCO) solo llegan cuando tú haces esa operación. Más detalles en el{" "}
              <a href="/legal/privacidad">Aviso de privacidad</a>.
            </p>
          </div>
        </div>
      </section>
    </PublicSiteShell>
  );
}
