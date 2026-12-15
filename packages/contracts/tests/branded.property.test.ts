import fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  BLOCKED_BOOK_IDS,
  PERMITTED_MARKET_QUOTE_BOOK_IDS,
  isBlockedMarketQuoteBook,
  isPermittedMarketQuoteBook,
  parseStrictFiniteNumber,
} from "../src/index.js";

const CANONICAL_NUMBER_RE = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/;
const MEMO_BYPASS_PAD = " ".repeat(260);
const NUM_RUNS = 200;

const arbWhitespace = fc
  .array(fc.constantFrom(" ", "\t", "\n", "\r"), { minLength: 0, maxLength: 3 })
  .map((parts) => parts.join(""));

const arbBookFragment = fc.oneof(
  fc.string({ unit: "binary", maxLength: 12 }),
  fc.constantFrom(
    "",
    "\0",
    ":",
    "\0:",
    ":\0",
    "0",
    "1",
    "8",
    "9",
    "10",
    "1:a",
    " ",
    "x",
    "b",
    "pinnacle",
    "bet365",
    "codere",
    "smarkets",
    "caliente",
    "betfair",
    "sofascore",
    "bzzoiro",
    "mock",
    "demo",
    "acme",
  ),
);

const arbBookToken = fc
  .array(arbBookFragment, { minLength: 1, maxLength: 4 })
  .map((parts) => parts.join(""));

const arbBookPair = fc.tuple(
  fc.oneof(arbBookToken, fc.string({ unit: "binary", maxLength: 28 })),
  fc.oneof(arbBookToken, fc.string({ unit: "binary", maxLength: 28 })),
);

function uncachedBlocked(id: string, label: string): boolean {
  return isBlockedMarketQuoteBook(id, `${MEMO_BYPASS_PAD}${label}`);
}

function uncachedPermitted(id: string, label: string): boolean {
  return isPermittedMarketQuoteBook(id, `${MEMO_BYPASS_PAD}${label}`);
}

describe("@pitchlab/contracts · fast-check properties", () => {
  describe("parseStrictFiniteNumber", () => {
    it("accepts every finite number and normalizes -0 to +0", () => {
      fc.assert(
        fc.property(fc.double({ noNaN: true, noDefaultInfinity: true }), (value) => {
          const parsed = parseStrictFiniteNumber(value);
          expect(parsed).not.toBeNull();
          if (value === 0) {
            expect(Object.is(parsed, 0)).toBe(true);
            return;
          }
          expect(parsed).toBe(value);
        }),
        { numRuns: NUM_RUNS },
      );
    });

    it("round-trips canonical finite numeric strings with optional whitespace and normalizes signed zeros", () => {
      fc.assert(
        fc.property(
          fc.double({ noNaN: true, noDefaultInfinity: true }),
          arbWhitespace,
          arbWhitespace,
          (value, lead, trail) => {
            const raw = `${lead}${String(value)}${trail}`;
            const parsed = parseStrictFiniteNumber(raw);
            if (value === 0) {
              expect(Object.is(parsed, 0)).toBe(true);
              return;
            }
            expect(parsed).toBe(value);
          },
        ),
        { numRuns: NUM_RUNS },
      );

      for (const zeroText of ["-0", "+0", "-0.0", " -0e10 ", "-.0", "-0."]) {
        expect(Object.is(parseStrictFiniteNumber(zeroText), 0)).toBe(true);
      }
      expect(Object.is(parseStrictFiniteNumber(-0), 0)).toBe(true);
    });

    it("rejects non-finite numbers, booleans, nullish values, objects, arrays, symbols, bigints, whitespace, and malformed strings", () => {
      const nonNumeric: readonly unknown[] = [
        Number.NaN,
        Number.POSITIVE_INFINITY,
        Number.NEGATIVE_INFINITY,
        null,
        undefined,
        true,
        false,
        Symbol("n"),
        BigInt(0),
        BigInt(42),
        {},
        [],
        [1],
        { valueOf: () => 1 },
        { toString: () => "1" },
        new Date(0),
        /1/,
        "",
        "   ",
        "\t\r\n",
        "NaN",
        "Infinity",
        "-Infinity",
        "1e309",
        "-1e309",
        "0x10",
        "0b10",
        "0o10",
        "1_000",
        "1,000",
        "12px",
        ".",
        "+",
        "-",
        "1e",
        "1e+",
        "1 2",
      ];
      for (const sample of nonNumeric) {
        expect(parseStrictFiniteNumber(sample)).toBeNull();
      }

      fc.assert(
        fc.property(
          fc.oneof(
            fc.boolean(),
            fc.constant(null),
            fc.constant(undefined),
            fc.bigInt(),
            fc.array(fc.anything(), { maxLength: 4 }),
            fc.dictionary(fc.string({ maxLength: 6 }), fc.anything(), { maxKeys: 4 }),
          ),
          (raw) => {
            expect(parseStrictFiniteNumber(raw)).toBeNull();
          },
        ),
        { numRuns: NUM_RUNS },
      );
    });

    it("is total on arbitrary UTF-16 strings and accepts solely finite canonical decimals", () => {
      fc.assert(
        fc.property(
          fc.oneof(fc.string({ unit: "binary", maxLength: 32 }), arbWhitespace),
          (raw) => {
            const parsed = parseStrictFiniteNumber(raw);
            const trimmed = raw.trim();
            if (parsed !== null) {
              expect(Number.isFinite(parsed)).toBe(true);
              expect(Object.is(parsed, -0)).toBe(false);
              expect(CANONICAL_NUMBER_RE.test(trimmed)).toBe(true);
              expect(parsed === 0 ? 0 : parsed).toBe(
                Number.parseFloat(trimmed) === 0 ? 0 : Number.parseFloat(trimmed),
              );
              return;
            }
            if (CANONICAL_NUMBER_RE.test(trimmed)) {
              expect(Number.isFinite(Number.parseFloat(trimmed))).toBe(false);
            }
          },
        ),
        { numRuns: NUM_RUNS },
      );
    });
  });

  describe("isBlockedMarketQuoteBook & isPermittedMarketQuoteBook cache non-interference", () => {
    it("enforces isPermitted => !isBlocked and matches uncached evaluation across UTF-16 pairs and null/colon permutations", () => {
      fc.assert(
        fc.property(
          fc.tuple(arbBookToken, arbBookToken, arbBookToken),
          arbBookPair,
          fc.integer({ min: 0, max: 3 }),
          ([a, b, c], randomPair, orderSeed) => {
            const candidates: readonly (readonly [string, string])[] = [
              [`${a}\0${b}`, c],
              [a, `${b}\0${c}`],
              [`${a.length}:${a}`, b],
              [a, `${b}:${c}`],
              randomPair,
            ];
            const ordered = candidates.map(
              (_, idx) => candidates[(idx + orderSeed) % candidates.length]!,
            );

            for (const [id, label] of ordered) {
              const expectedBlocked = uncachedBlocked(id, label);
              const expectedPermitted = uncachedPermitted(id, label);
              const actualBlocked = isBlockedMarketQuoteBook(id, label);
              const actualPermitted = isPermittedMarketQuoteBook(id, label);
              expect(actualBlocked).toBe(expectedBlocked);
              expect(actualPermitted).toBe(expectedPermitted);
              if (actualPermitted) {
                expect(actualBlocked).toBe(false);
              }
            }

            for (const [id, label] of [...ordered].reverse()) {
              expect(isBlockedMarketQuoteBook(id, label)).toBe(uncachedBlocked(id, label));
              expect(isPermittedMarketQuoteBook(id, label)).toBe(uncachedPermitted(id, label));
            }
          },
        ),
        { numRuns: NUM_RUNS },
      );
    });

    it("never permits blocked book IDs or null-byte control-char labels after poisoning with clean or split-boundary pairs", () => {
      const permittedList = Array.from(PERMITTED_MARKET_QUOTE_BOOK_IDS);
      const blockedList = Array.from(BLOCKED_BOOK_IDS);
      fc.assert(
        fc.property(
          fc.constantFrom(...permittedList),
          fc.constantFrom(...blockedList),
          fc.string({ unit: "binary-ascii", maxLength: 8 }),
          (permittedId, blockedId, suffix) => {
            expect(isPermittedMarketQuoteBook(permittedId, "")).toBe(true);
            expect(isBlockedMarketQuoteBook(permittedId, "")).toBe(false);

            expect(isPermittedMarketQuoteBook(`${permittedId}\0`, "ok")).toBe(true);
            expect(isPermittedMarketQuoteBook(permittedId, `\0${suffix}`)).toBe(false);
            expect(isBlockedMarketQuoteBook(permittedId, `\0${suffix}`)).toBe(true);

            expect(isPermittedMarketQuoteBook(blockedId, "ok")).toBe(false);
            expect(isBlockedMarketQuoteBook(blockedId, "ok")).toBe(true);
            expect(isPermittedMarketQuoteBook(permittedId, blockedId)).toBe(false);
            expect(isBlockedMarketQuoteBook(permittedId, blockedId)).toBe(true);
          },
        ),
        { numRuns: NUM_RUNS },
      );
    });
  });
});
