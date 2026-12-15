"use client";

import React from "react";
import { MAESTRO_INTERFACE_PACK_SLUGS } from "./MaestroPrimitives";
import {
  MARKET_CATEGORY_ICON_NAMES,
  MarketCategoryIcon,
  PackAssetImg,
  resolveMarketCategoryIconKey,
  type MarketCategoryIconName,
} from "./MarketCategoryIcon";
import { SPORT_EVENT_PACK_ASSETS } from "./SportEventIcons";

export {
  MARKET_CATEGORY_ICON_NAMES,
  MarketCategoryIcon,
  resolveMarketCategoryIconKey,
  type MarketCategoryIconName,
};

export type PlayerMetaIconName =
  | "birthday-cake"
  | "boot-foot"
  | "height-ruler"
  | "jersey"
  | "player-minutes"
  | "weight-scale";

export type MatchContextIconName =
  | "national-teams"
  | "pitch-field"
  | "weather-clear"
  | "weather-rain"
  | "weather-snow"
  | "weather-wind";

export const PLAYER_META_ICON_NAMES: readonly PlayerMetaIconName[] = Object.freeze([
  "birthday-cake",
  "boot-foot",
  "height-ruler",
  "jersey",
  "player-minutes",
  "weight-scale",
]);

export const MATCH_CONTEXT_ICON_NAMES: readonly MatchContextIconName[] = Object.freeze([
  "national-teams",
  "pitch-field",
  "weather-clear",
  "weather-rain",
  "weather-snow",
  "weather-wind",
]);

export function PlayerMetaIcon({
  name,
  size = 16,
  className,
  label,
}: {
  readonly name: PlayerMetaIconName;
  readonly size?: number;
  readonly className?: string;
  readonly label?: string;
}): React.JSX.Element {
  return (
    <PackAssetImg
      assetPath={`jugador/${name}`}
      size={size}
      variantClass="pl-pack-icon--player"
      className={className}
      label={label}
    />
  );
}

export function MatchContextIcon({
  name,
  size = 16,
  className,
  label,
}: {
  readonly name: MatchContextIconName;
  readonly size?: number;
  readonly className?: string;
  readonly label?: string;
}): React.JSX.Element {
  return (
    <PackAssetImg
      assetPath={`contexto/${name}`}
      size={size}
      variantClass="pl-pack-icon--context"
      className={className}
      label={label}
    />
  );
}

export const PACK_ICON_ASSET_MANIFEST: readonly string[] = Object.freeze([
  ...MATCH_CONTEXT_ICON_NAMES.map((slug) => `contexto/${slug}.webp`),
  ...SPORT_EVENT_PACK_ASSETS.map((slug) => `eventos/${slug}.webp`),
  ...MAESTRO_INTERFACE_PACK_SLUGS.map((slug) => `interfaz/${slug}.webp`),
  ...PLAYER_META_ICON_NAMES.map((slug) => `jugador/${slug}.webp`),
  ...MARKET_CATEGORY_ICON_NAMES.map((slug) => `mercados/${slug}.webp`),
]);
