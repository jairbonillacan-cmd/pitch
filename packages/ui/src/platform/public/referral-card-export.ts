"use client";

import { MEMBERSHIP_SPEC } from "../membership-spec";
import { PL_ISOTYPE_PATH, PL_WORDMARK_GLYPHS } from "./ReferralCard3D";

export interface ReferralStoryCanvasOptions {
  readonly code: string;
  readonly bottomLeftLabel: string;
  readonly tierLabel?: string;
}

function drawPitchLabHorizontal(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  scale: number,
  fillStyle: string,
): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);
  ctx.fillStyle = fillStyle;
  ctx.fill(new Path2D(PL_ISOTYPE_PATH));
  ctx.translate(74, 8);
  for (const glyph of PL_WORDMARK_GLYPHS) {
    ctx.save();
    ctx.translate(glyph.x, 0);
    ctx.fill(new Path2D(glyph.d), "evenodd");
    ctx.restore();
  }
  ctx.restore();
}

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

export function renderReferralStoryCanvas(
  opts: ReferralStoryCanvasOptions,
): HTMLCanvasElement {
  const width = 1080;
  const height = 1350;
  const tierLabel = opts.tierLabel ?? "ULTRA";
  const normalizedCode = opts.code.trim().toUpperCase();
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return canvas;

  const sysFont =
    'InterVariable, Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
  const monoFont = "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace";

  ctx.fillStyle = "rgb(7, 6, 11)";
  ctx.fillRect(0, 0, width, height);

  const g1 = ctx.createRadialGradient(260, 220, 20, 260, 220, 620);
  g1.addColorStop(0, "rgba(124, 92, 246, 0.34)");
  g1.addColorStop(1, "rgba(124, 92, 246, 0)");
  ctx.fillStyle = g1;
  ctx.fillRect(0, 0, width, height);

  const g2 = ctx.createRadialGradient(880, 560, 20, 880, 560, 560);
  g2.addColorStop(0, "rgba(190, 50, 90, 0.22)");
  g2.addColorStop(1, "rgba(190, 50, 90, 0)");
  ctx.fillStyle = g2;
  ctx.fillRect(0, 0, width, height);

  drawPitchLabHorizontal(ctx, 84, 88, 0.92, "rgb(255, 255, 255)");

  ctx.fillStyle = "rgb(196, 181, 253)";
  ctx.font = `700 26px ${sysFont}`;
  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";
  ctx.fillText(`${opts.bottomLeftLabel} te invita a PitchLab`, 84, 214);

  const cx = 100;
  const cy = 320;
  const cw = 880;
  const ch = 555;
  drawRoundedRectPath(ctx, cx, cy, cw, ch, 38);
  const plateGrad = ctx.createLinearGradient(cx, cy, cx + cw, cy + ch);
  plateGrad.addColorStop(0, "rgb(48, 52, 62)");
  plateGrad.addColorStop(0.5, "rgb(28, 31, 39)");
  plateGrad.addColorStop(1, "rgb(18, 20, 27)");
  ctx.fillStyle = plateGrad;
  ctx.fill();

  const rimGrad = ctx.createLinearGradient(cx, cy, cx + cw, cy + ch);
  rimGrad.addColorStop(0, "rgba(180, 154, 255, 0.85)");
  rimGrad.addColorStop(0.5, "rgba(113, 201, 241, 0.55)");
  rimGrad.addColorStop(1, "rgba(255, 155, 170, 0.7)");
  ctx.lineWidth = 3;
  ctx.strokeStyle = rimGrad;
  ctx.stroke();

  drawPitchLabHorizontal(ctx, cx + 48, cy + 44, 0.86, "rgb(243, 245, 253)");

  ctx.fillStyle = "rgb(196, 181, 253)";
  ctx.font = `800 26px ${sysFont}`;
  ctx.textAlign = "right";
  ctx.textBaseline = "middle";
  ctx.fillText(tierLabel, cx + cw - 48, cy + 68);

  ctx.save();
  ctx.translate(cx + cw / 2 - 84, cy + ch / 2 - 84);
  ctx.scale(2.6, 2.6);
  ctx.fillStyle = "rgba(180, 154, 255, 0.16)";
  ctx.fill(new Path2D(PL_ISOTYPE_PATH));
  ctx.restore();

  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = "rgb(243, 245, 253)";
  ctx.font = `600 30px ${sysFont}`;
  ctx.fillText(opts.bottomLeftLabel, cx + 48, cy + ch - 48);

  ctx.textAlign = "right";
  ctx.font = `700 28px ${monoFont}`;
  ctx.fillText(normalizedCode, cx + cw - 48, cy + ch - 48);

  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = "rgb(255, 255, 255)";
  ctx.font = `800 46px ${sysFont}`;
  ctx.fillText(
    `${MEMBERSHIP_SPEC.referralTrialDays} días sin costo · $${MEMBERSHIP_SPEC.referralFriendFirstMonthMxn} MXN tu 1.er mes`,
    84,
    1020,
  );

  ctx.fillStyle = "rgb(212, 212, 220)";
  ctx.font = `500 28px ${sysFont}`;
  ctx.fillText(
    `Cuando pagas tu primer mes, los dos reciben +${MEMBERSHIP_SPEC.referralBothRewardDays} días.`,
    84,
    1080,
  );

  drawRoundedRectPath(ctx, 84, 1146, width - 168, 96, 24);
  ctx.fillStyle = "rgba(255, 255, 255, 0.08)";
  ctx.fill();
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = "rgba(255, 255, 255, 0.18)";
  ctx.stroke();

  ctx.fillStyle = "rgb(255, 255, 255)";
  ctx.font = `700 32px ${monoFont}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(`pitchlab.mx/i/${normalizedCode}`, width / 2, 1194);

  return canvas;
}

export async function downloadReferralStoryPng(
  opts: ReferralStoryCanvasOptions,
): Promise<{ width: number; height: number; filename: string }> {
  const normalizedCode = opts.code.trim().toUpperCase();
  const filename = `pitchlab-invitacion-${normalizedCode.toLowerCase()}.png`;
  const canvas = renderReferralStoryCanvas({ ...opts, code: normalizedCode });
  const blob = await new Promise<Blob | null>((resolve) => {
    if (typeof canvas.toBlob === "function") {
      canvas.toBlob((b) => resolve(b), "image/png");
    } else {
      resolve(null);
    }
  });

  const href = blob ? URL.createObjectURL(blob) : canvas.toDataURL("image/png");
  const anchor = document.createElement("a");
  anchor.href = href;
  anchor.download = filename;
  anchor.rel = "noopener";
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  if (blob) {
    window.setTimeout(() => URL.revokeObjectURL(href), 2000);
  }
  return { width: canvas.width, height: canvas.height, filename };
}
