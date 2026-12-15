"use client";

import React from "react";
import { buildPackIconSources, usePackIconBase } from "../../pack-icon-theme";
import { BadgeInfoTrigger } from "./BadgeInfoTrigger";

export function VerifiedSeal({
  size = 20,
  decorative = false,
  className,
}: {
  size?: number;
  decorative?: boolean;
  className?: string;
}): React.JSX.Element {
  const iconBase = usePackIconBase();
  if (!decorative) {
    return (
      <BadgeInfoTrigger
        badgeId="tipster-verificado"
        family="origin"
        label="Tipster verificado"
        criterion="Tipster oficial de PitchLab con récord sellado antes del partido."
        size={size}
        className={className}
        iconClassName="pl-seal"
      />
    );
  }
  const sources = buildPackIconSources(iconBase, "insignias/tipster-verificado");
  return (
    <img
      src={sources.src}
      srcSet={sources.srcSet}
      className={["pl-seal", "pl-maestro-icon", "pl-pack-icon", "inline-block", "shrink-0", className].filter(Boolean).join(" ")}
      width={size}
      height={size}
      alt=""
      aria-hidden="true"
      loading="lazy"
      decoding="async"
      draggable={false}
    />
  );
}

export function TipsterVerifiedBadge({ className }: { className?: string }): React.JSX.Element {
  return (
    <BadgeInfoTrigger
      badgeId="tipster-verificado"
      family="origin"
      label="Tipster verificado"
      criterion="Tipster oficial de PitchLab con récord sellado antes del partido."
      size={20}
      className={["pl-vbadge", className].filter(Boolean).join(" ")}
      iconClassName="pl-vbadge-seal"
    />
  );
}
