import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { computePersonInitials, pluralEs } from "@pitchlab/contracts/client";
import { resolveSessionIdentity } from "../src/platform/club/account/account-helpers";
import { BlockedUsersSection } from "../src/platform/club/account/BlockedUsersSection";

const LONE_SURROGATE_RE =
  /(?:^|[^\uD800-\uDBFF])[\uDC00-\uDFFF]|[\uD800-\uDBFF](?![\uDC00-\uDFFF])/;

describe("break-ui edge cases · iniciales, plurales y separadores", () => {
  it("computePersonInitials resuelve emojis, sufijos, CJK, acentos y respaldos sin surrogates rotos", () => {
    const cases: ReadonlyArray<readonly [string | null | undefined, string | null | undefined, string]> = [
      ["🦊 Fox", null, "FO"],
      ["👩🏽‍💻 Priya", null, "PR"],
      ["🦊 Sam Lee", null, "SL"],
      ["🦊🔥", "@fox", "🦊"],
      ["👩🏽‍💻", "@priya", "👩🏽‍💻"],
      ["Christopher Alexander Montgomery III", null, "CM"],
      ["Robert Downey Jr.", null, "RD"],
      ["María Elena Ruiz PhD", null, "MR"],
      ["Jr", null, "JR"],
      ["Aleksandra Wiśniewska-Kowalczyk", null, "AW"],
      ["María José de la Cruz y Fernández", null, "MF"],
      ["Ólafur Darri Ólafsson", null, "ÓÓ"],
      ["  Sam   Lee ", null, "SL"],
      ["王秀英", null, "王秀"],
      ["dana", null, "DA"],
      ["J", null, "J"],
      ["", "@carlos_mx", "CA"],
      ["   ", "x", "X"],
      ["---", "@ana", "AN"],
      ["", null, "PL"],
      [null, undefined, "PL"],
    ];

    for (const [name, handle, expected] of cases) {
      const actual = computePersonInitials(name, handle);
      expect(actual).toBe(expected);
      expect(LONE_SURROGATE_RE.test(actual)).toBe(false);
    }
  });

  it("resolveSessionIdentity mantiene paridad con computePersonInitials", () => {
    const emojiUser = resolveSessionIdentity("member", {
      displayName: "🦊 Fox",
      handle: "fox_mx",
    });
    expect(emojiUser.initials).toBe("FO");

    const suffixUser = resolveSessionIdentity("member", {
      displayName: "Christopher Alexander Montgomery III",
      handle: "cmontgomery",
    });
    expect(suffixUser.initials).toBe("CM");

    const handleOnly = resolveSessionIdentity("member", {
      displayName: "   ",
      handle: "@ana_mx",
    });
    expect(handleOnly.initials).toBe("AN");
  });

  it("pluralEs conjuga singular 1/-1 y plural 0/2/99999 en español", () => {
    expect(pluralEs(0, "partido", "partidos")).toBe("0 partidos");
    expect(pluralEs(1, "partido", "partidos")).toBe("1 partido");
    expect(pluralEs(-1, "partido", "partidos")).toBe("-1 partido");
    expect(pluralEs(2, "partido", "partidos")).toBe("2 partidos");
    expect(pluralEs(1, "selección", "selecciones")).toBe("1 selección");
    expect(pluralEs(3, "selección", "selecciones")).toBe("3 selecciones");
    expect(pluralEs(1, "día", "días")).toBe("1 día");
    expect(pluralEs(99999, "pick filtrado", "picks filtrados")).toBe("99999 picks filtrados");
  });

  it("BlockedUsersSection omite el separador · cuando blockedAt falta o es inválido", () => {
    const html = renderToStaticMarkup(
      <BlockedUsersSection
        enabled
        initialBlocked={[
          {
            userId: "u-valid",
            handle: "valido",
            displayName: "Usuario Válido",
            avatarUrl: null,
            blockedAt: "2026-12-10T18:00:00.000Z",
          },
          {
            userId: "u-bad-date",
            handle: "fechamala",
            displayName: "Fecha Inválida",
            avatarUrl: null,
            blockedAt: "invalid-date",
          },
          {
            userId: "u-empty",
            handle: "sinfecha",
            displayName: "Sin Fecha",
            avatarUrl: null,
            blockedAt: "",
          },
        ]}
      />,
    );

    expect(html).toContain("@valido · Desde ");
    expect(html).toContain("@fechamala</span>");
    expect(html).not.toContain("@fechamala ·");
    expect(html).toContain("@sinfecha</span>");
    expect(html).not.toContain("@sinfecha ·");
  });
});
