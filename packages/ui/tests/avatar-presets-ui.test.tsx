import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { AVATAR_PRESETS, avatarPresetRef, parseAvatarPresetRef } from "@pitchlab/contracts";
import { Avatar } from "../src/platform/club/community-ui";
import { AvatarPresetPicker } from "../src/platform/club/AvatarPresetPicker";

describe("avatares editoriales · UI", () => {
  it("el catálogo usa solo tokens --pl-* y nunca hex ni URLs externas", () => {
    expect(AVATAR_PRESETS.length).toBeGreaterThanOrEqual(8);
    expect(AVATAR_PRESETS.length).toBeLessThanOrEqual(12);
    for (const preset of AVATAR_PRESETS) {
      expect(preset.background).not.toMatch(/#[0-9a-f]{3,8}\b|url\(|https?:/i);
      const vars = preset.background.match(/var\(([^)]+)\)/g) ?? [];
      expect(vars.length).toBeGreaterThan(0);
      for (const v of vars) expect(v).toMatch(/^var\(--pl-[a-z0-9-]+\)$/);
    }
    expect(parseAvatarPresetRef("preset:pl-13")).toBeNull();
    expect(parseAvatarPresetRef("preset:pl-01")).toBe("pl-01");
  });

  it("Avatar pinta el preset con iniciales y sin <img>", () => {
    const html = renderToStaticMarkup(<Avatar initials="AL" avatarUrl={avatarPresetRef("pl-03")} gradVar="var(--avatar-grad-3)" size={40} />);
    expect(html).toContain('data-avatar-preset="pl-03"');
    expect(html).toContain("AL");
    expect(html).not.toContain("<img");
    expect(html).not.toContain("preset:pl-03");
  });

  it("el selector ofrece los presets como radios accesibles con objetivos táctiles", () => {
    const html = renderToStaticMarkup(
      <AvatarPresetPicker name="preset" initials="AL" value="pl-05" onSelect={() => undefined} />,
    );
    expect(html).toContain("Avatar editorial");
    expect((html.match(/type="radio"/g) ?? []).length).toBe(AVATAR_PRESETS.length);
    expect(html).toMatch(/<input[^>]*checked=""[^>]*value="pl-05"|<input[^>]*value="pl-05"[^>]*checked=""/);
    expect(html).toContain("Avatar Esmeralda");
    expect(html).not.toMatch(/#[0-9a-f]{6}/i);
    const disabled = renderToStaticMarkup(<AvatarPresetPicker name="preset" initials="AL" value={null} disabled onSelect={() => undefined} />);
    expect(disabled).toContain("disabled");
  });
});
