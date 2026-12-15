import fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  MAX_PARLAY_LEGS,
  clamp,
  clampProb,
  createLengthPrefixedCacheKey,
  decimalToAmerican,
  decimalToAmericanSafe,
  normalizeZero,
  round1,
  round2,
  round4,
  roundToHalf,
} from "../src/client.js";

const NUM_RUNS = 200;

const arbKeyPart = fc.oneof(
  fc.string({ unit: "binary", maxLength: 16 }),
  fc.constantFrom("", "\0", ":", "|", "0:", "1:|", "0:|0:", "a|1:b", "a:b", "12:34", "\0:|:"),
);

const arbKeyTuple = fc.array(arbKeyPart, { minLength: 0, maxLength: 6 });

describe("math-pure", () => {
  it("exports canonical MAX_PARLAY_LEGS", () => {
    expect(MAX_PARLAY_LEGS).toBe(6);
  });

  it("rounds decimals matching standard half-up Math.round scaling", () => {
    expect(round1(1.24)).toBe(1.2);
    expect(round1(1.25)).toBe(1.3);
    expect(round2(3.14159)).toBe(3.14);
    expect(round2(3.145)).toBe(3.15);
    expect(round4(0.123456)).toBe(0.1235);
    expect(round4(0.12344)).toBe(0.1234);
    fc.assert(
      fc.property(fc.double({ min: -1e6, max: 1e6, noNaN: true, noDefaultInfinity: true }), (v) => {
        expect(round1(v)).toBe(Math.round(v * 10) / 10);
        expect(round2(v)).toBe(Math.round(v * 100) / 100);
        expect(round4(v)).toBe(Math.round(v * 10_000) / 10_000);
      }),
      { numRuns: NUM_RUNS },
    );
  });

  it("clamps numeric ranges and probabilities with default and explicit bounds", () => {
    expect(clamp(-5, 0, 10)).toBe(0);
    expect(clamp(5, 0, 10)).toBe(5);
    expect(clamp(25, 0, 10)).toBe(10);
    expect(clamp(Number.POSITIVE_INFINITY, 0, 10)).toBe(10);
    expect(clamp(Number.NEGATIVE_INFINITY, 0, 10)).toBe(0);
    expect(Number.isNaN(clamp(Number.NaN, 0, 10))).toBe(true);

    expect(clampProb(0)).toBe(1e-4);
    expect(clampProb(1)).toBe(1 - 1e-4);
    expect(clampProb(0.42)).toBe(0.42);
    expect(clampProb(Number.NaN)).toBe(0.5);
    expect(clampProb(Number.POSITIVE_INFINITY)).toBe(0.5);
    expect(clampProb(Number.NEGATIVE_INFINITY)).toBe(0.5);
    expect(clampProb(0.001, 0.01)).toBe(0.01);
    expect(clampProb(0.999, 0.01)).toBe(0.99);
    expect(clampProb(0.001, 0.015, 0.985)).toBe(0.015);
    expect(clampProb(0.999, 0.001, 0.999)).toBe(0.999);

    fc.assert(
      fc.property(
        fc.double({ noDefaultInfinity: false, noNaN: false }),
        fc.double({ min: 1e-6, max: 0.49, noNaN: true, noDefaultInfinity: true }),
        (p, eps) => {
          const out = clampProb(p, eps);
          expect(Number.isFinite(out)).toBe(true);
          expect(out).toBeGreaterThanOrEqual(eps);
          expect(out).toBeLessThanOrEqual(1 - eps);
        },
      ),
      { numRuns: NUM_RUNS },
    );
  });

  it("normalizes negative zero and rounds to nearest half-integer line", () => {
    expect(Object.is(normalizeZero(-0), 0)).toBe(true);
    expect(Object.is(normalizeZero(0), 0)).toBe(true);
    expect(normalizeZero(-3.5)).toBe(-3.5);
    expect(Number.isNaN(normalizeZero(Number.NaN))).toBe(true);

    expect(roundToHalf(2.4)).toBe(2.5);
    expect(roundToHalf(2.6)).toBe(2.5);
    expect(roundToHalf(0.1)).toBe(0.5);
    expect(roundToHalf(-0.1)).toBe(-0.5);
    fc.assert(
      fc.property(fc.double({ min: -1e5, max: 1e5, noNaN: true, noDefaultInfinity: true }), (v) => {
        const out = roundToHalf(v);
        expect(out).toBe(Math.round(v - 0.5) + 0.5);
        expect(Number.isInteger(out - 0.5)).toBe(true);
      }),
      { numRuns: NUM_RUNS },
    );
  });

  it("converts decimal odds safely, matches decimalToAmerican, and stays monotonic", () => {
    expect(decimalToAmericanSafe(2.0)).toBe(100);
    expect(decimalToAmericanSafe(1.5)).toBe(-200);
    expect(decimalToAmericanSafe(2.5)).toBe(150);
    expect(decimalToAmericanSafe(1)).toBeNull();
    expect(decimalToAmericanSafe(0.5)).toBeNull();
    expect(decimalToAmericanSafe(0)).toBeNull();
    expect(decimalToAmericanSafe(-2)).toBeNull();
    expect(decimalToAmericanSafe(Number.NaN)).toBeNull();
    expect(decimalToAmericanSafe(Number.POSITIVE_INFINITY)).toBeNull();
    expect(decimalToAmericanSafe(Number.NEGATIVE_INFINITY)).toBeNull();
    expect(decimalToAmericanSafe(Number.MAX_VALUE)).toBeNull();

    fc.assert(
      fc.property(
        fc.double({ min: 1.01, max: 1000, minExcluded: true, noNaN: true, noDefaultInfinity: true }),
        fc.double({ min: 1.01, max: 1000, minExcluded: true, noNaN: true, noDefaultInfinity: true }),
        (a, b) => {
          const lo = Math.min(a, b);
          const hi = Math.max(a, b);
          const amLo = decimalToAmericanSafe(lo);
          const amHi = decimalToAmericanSafe(hi);
          expect(amLo).toBe(decimalToAmerican(lo));
          expect(amHi).toBe(decimalToAmerican(hi));
          expect(amLo).not.toBeNull();
          expect(amHi).not.toBeNull();
          expect(amLo!).toBeLessThanOrEqual(amHi!);
        },
      ),
      { numRuns: NUM_RUNS },
    );
  });

  it("builds injective length-prefixed cache keys for arbitrary UTF-16 tuples", () => {
    const distinctKeys = new Set([
      createLengthPrefixedCacheKey(),
      createLengthPrefixedCacheKey(""),
      createLengthPrefixedCacheKey("", ""),
      createLengthPrefixedCacheKey("0:"),
      createLengthPrefixedCacheKey("a|1:b"),
      createLengthPrefixedCacheKey("a", "b"),
      createLengthPrefixedCacheKey("a:b", "c"),
      createLengthPrefixedCacheKey("a", "b:c"),
      createLengthPrefixedCacheKey("\0", ":"),
      createLengthPrefixedCacheKey("\0:"),
    ]);
    expect(distinctKeys.size).toBe(10);

    fc.assert(
      fc.property(arbKeyTuple, arbKeyTuple, (a, b) => {
        const keyA = createLengthPrefixedCacheKey(...a);
        const keyB = createLengthPrefixedCacheKey(...b);
        if (keyA === keyB) {
          expect(a).toEqual(b);
        }
      }),
      { numRuns: NUM_RUNS * 2 },
    );
  });
});
