"use client";

import React, { useState } from "react";
import { getAvatarPreset, parseAvatarPresetRef } from "@pitchlab/contracts/client";
import { ProgressiveImage } from "./ProgressiveImage";

export function Avatar({
  initials,
  gradVar,
  avatarUrl,
  size = 40,
  loading,
  fetchPriority,
  className,
}: {
  initials: string;
  gradVar: string;
  avatarUrl?: string | null;
  size?: number;
  loading?: "lazy" | "eager";
  fetchPriority?: "high" | "low" | "auto";
  className?: string;
}): React.JSX.Element {
  const [brokenUrl, setBrokenUrl] = useState<string | null>(null);
  const preset = parseAvatarPresetRef(avatarUrl);
  const showImage = Boolean(avatarUrl && !preset && brokenUrl !== avatarUrl);
  return (
    <span
      className={["pl-avatar", className].filter(Boolean).join(" ")}
      data-avatar-preset={preset ?? undefined}
      style={{
        width: size,
        height: size,
        background: preset ? getAvatarPreset(preset).background : gradVar,
        fontSize: Math.round(size * 0.34),
      }}
      aria-hidden="true"
    >
      {showImage ? (
        <ProgressiveImage
          src={avatarUrl!}
          alt=""
          width={size}
          height={size}
          loading={loading}
          fetchPriority={fetchPriority}
          decoding="async"
          className="pl-avatar-img"
          onError={() => setBrokenUrl(avatarUrl ?? null)}
        />
      ) : (
        initials
      )}
    </span>
  );
}
