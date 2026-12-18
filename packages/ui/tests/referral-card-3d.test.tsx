import fs from "node:fs";
import path from "node:path";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { LazyReferralCard3D } from "../src/platform/club/account/LazyReferralCard3D";
import { PanelErrorBoundary } from "../src/platform/components/PanelErrorBoundary";
import { ReferralCard3D } from "../src/platform/public/ReferralCard3D";
import {
  downloadReferralStoryPng,
  renderReferralStoryCanvas,
} from "../src/platform/public/referral-card-export";

const REPO_ROOT = path.resolve(import.meta.dirname, "../../..");

describe("ReferralCard3D (CSS 3D)", () => {
  it("renders SSR front and back markup without a WebGL canvas", () => {
    const frontHtml = renderToStaticMarkup(
      <ReferralCard3D
        code="ACCESO TOTAL"
        bottomLeftLabel="Pase Ultra"
        tierLabel="ULTRA"
        backSubtitle="Pase PitchLab Ultra · Sin niveles"
      />,
    );

    expect(frontHtml).toContain("pl-referral-card-canvas");
    expect(frontHtml).toContain("pl-ref-card-3d");
    expect(frontHtml).toContain('data-card-face="front"');
    expect(frontHtml).toContain('role="button"');
    expect(frontHtml).toContain('tabindex="0"');
    expect(frontHtml).toContain("ACCESO TOTAL");
    expect(frontHtml).toContain("Pase Ultra");
    expect(frontHtml).toContain("ULTRA");
    expect(frontHtml).toContain("pitchlab.mx");
    expect(frontHtml).toContain("Pase PitchLab Ultra · Sin niveles");
    expect(frontHtml).not.toContain("<canvas");
    expect(frontHtml).not.toContain("sofascore");
  });

  it("emits phrasing-only elements (zero button/div/p) when asDecorativeChild is true", () => {
    const html = renderToStaticMarkup(
      <ReferralCard3D
        code="JAIR-2611"
        bottomLeftLabel="@jair"
        asDecorativeChild
      />,
    );

    expect(html).toContain('aria-hidden="true"');
    expect(html).not.toMatch(/<(?:button|div|p)\b/i);
    expect(html).not.toContain("tabindex=");
    expect(html).not.toContain("role=");

    const lazyHtml = renderToStaticMarkup(
      <LazyReferralCard3D
        code="JAIR-2611"
        bottomLeftLabel="@jair"
        asDecorativeChild
      />,
    );
    expect(lazyHtml).toContain("pl-ref-card-3d");
    expect(lazyHtml).not.toMatch(/<(?:button|div|p)\b/i);
  });

  it("supports flipped, dark/light theme overrides, expired, and ULTRA suffix tiers", () => {
    const lightExpired = renderToStaticMarkup(
      <ReferralCard3D
        code="VENCIDO-2024"
        tierLabel="ULTRA · TIPSTER"
        bottomLeftLabel="@sofia_nfl"
        themeOverride="light"
        expired
        initialFlipped
      />,
    );

    expect(lightExpired).toContain('data-card-face="back"');
    expect(lightExpired).toContain('data-card-theme="light"');
    expect(lightExpired).toContain("is-flipped");
    expect(lightExpired).toContain("is-expired");
    expect(lightExpired).toContain("ULTRA");
    expect(lightExpired).toContain(" · TIPSTER");

    const darkHtml = renderToStaticMarkup(
      <ReferralCard3D code="DARK-1" themeOverride="dark" />,
    );
    expect(darkHtml).toContain('data-card-theme="dark"');
  });

  it("renders a non-button fallback inside PanelErrorBoundary when provided", () => {
    const boundary = new PanelErrorBoundary({
      fallback: <span data-custom-card-fb="">Fallback</span>,
      children: null,
    });
    boundary.state = { hasError: true, isChunkError: false, resetCount: 0 };
    const node = boundary.render();
    expect(React.isValidElement(node)).toBe(true);
    if (React.isValidElement(node)) {
      const html = renderToStaticMarkup(node);
      expect(html).toContain("data-custom-card-fb");
      expect(html).not.toMatch(/<(?:button|div)\b/i);
    }
  });

  it("exports 2D story PNG helpers from referral-card-export and platform index", () => {
    expect(typeof renderReferralStoryCanvas).toBe("function");
    expect(typeof downloadReferralStoryPng).toBe("function");
    const indexSrc = fs.readFileSync(
      path.join(REPO_ROOT, "packages/ui/src/platform/index.ts"),
      "utf8",
    );
    expect(indexSrc).toContain('export * from "./public/ReferralCard3D";');
    expect(indexSrc).toContain("renderReferralStoryCanvas");
    expect(indexSrc).toContain("downloadReferralStoryPng");
    expect(indexSrc).toContain("ReferralStoryCanvasOptions");
    expect(indexSrc).toContain('from "./public/referral-card-export"');
  });

  it("keeps WebGL raymarcher removed and CSS compositor-safe", () => {
    const cardSrc = fs.readFileSync(
      path.join(REPO_ROOT, "packages/ui/src/platform/public/ReferralCard3D.tsx"),
      "utf8",
    );
    const cssSrc = fs.readFileSync(
      path.join(REPO_ROOT, "apps/web/app/referral-card.css"),
      "utf8",
    );

    expect(cardSrc).not.toContain("webgl");
    expect(cardSrc).not.toContain("sdPitchLabIsotype");
    expect(cardSrc).not.toContain("stepSpring");
    expect(cardSrc).not.toContain("tryRenderFrontCardWebGL");
    expect(cssSrc).not.toContain("backdrop-filter");
    expect(cssSrc).not.toContain("mask-composite");
    expect(cssSrc).not.toContain("transition: all");
    expect(cssSrc).not.toMatch(/transition[^;]*box-shadow/i);
    expect(cssSrc.toLowerCase()).not.toContain("sofascore");
  });
});
