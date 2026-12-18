import "../../atomic-core.css";
import "../../editorial-primitives.css";
import "../../momios-compare.css";
import React from "react";
import type { Metadata } from "next";
import { OddsCompareClubView } from "@pitchlab/ui/momios";

export const metadata: Metadata = {
  title: "Comparador de momios | PitchLab",
  description:
    "Compara los momios de varias casas con el momio justo de PitchLab, su movimiento reciente y el margen de cada casa.",
};

export default function ClubMomiosPage(): React.JSX.Element {
  return <OddsCompareClubView />;
}
