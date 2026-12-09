import "../club-home.css";
import React from "react";
import { HomeClubSkeleton } from "@pitchlab/ui/route-skeletons";

export default function Loading(): React.JSX.Element {
  return <HomeClubSkeleton />;
}
