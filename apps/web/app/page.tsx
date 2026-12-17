import "./public-surfaces.css";
import "./landing.css";
import React from "react";
import type { Metadata } from "next";
import { LandingSurface } from "@pitchlab/ui/landing";
import { buildHomePageJsonLd, JsonLd } from "../src/server/json-ld";
import { getSiteUrl } from "../src/server/site-url";

export const revalidate = 300;

const TITLE = "PitchLab — Análisis deportivo con IA";
const DESCRIPTION =
  "Descubre quién es favorito y por qué antes de apostar. Consulta las estadísticas de cada equipo, los pronósticos de PitchLab y el análisis de Cortex IA.";

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: "/" },
  openGraph: {
    type: "website",
    locale: "es_MX",
    siteName: "PitchLab",
    url: "/",
    title: TITLE,
    description: DESCRIPTION,
  },
  twitter: {
    card: "summary_large_image",
    title: TITLE,
    description: DESCRIPTION,
  },
};

export default async function HomePage(): Promise<React.JSX.Element> {
  const { loadLandingViewProps } = await import("../src/server/public-site-data");
  const props = await loadLandingViewProps();
  return (
    <>
      <JsonLd data={buildHomePageJsonLd(getSiteUrl())} />
      <LandingSurface {...props} />
    </>
  );
}
