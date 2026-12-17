import { describe, expect, it } from "vitest";
import { resolveDbPoolOptions } from "../src/client";

describe("resolveDbPoolOptions", () => {
  it("uses PgBouncer transaction-safe defaults when env is empty", () => {
    expect(resolveDbPoolOptions({})).toEqual({
      max: 5,
      prepare: false,
      idle_timeout: 20,
      connect_timeout: 10,
      max_lifetime: 1800,
    });
    expect(resolveDbPoolOptions({}, 10).max).toBe(10);
    expect(resolveDbPoolOptions({}, 999).max).toBe(50);
    expect(resolveDbPoolOptions({}, 0).max).toBe(5);
    expect(resolveDbPoolOptions({}, -3).max).toBe(5);
    expect(resolveDbPoolOptions({}, Number.NaN).max).toBe(5);
    expect(resolveDbPoolOptions({}, Number.POSITIVE_INFINITY).max).toBe(5);
    expect(resolveDbPoolOptions({}, 12.9).max).toBe(12);
  });

  it("handles PITCHLAB_DB_POOLER_MODE and PITCHLAB_DB_PREPARED_STATEMENTS precedence", () => {
    expect(resolveDbPoolOptions({ PITCHLAB_DB_POOLER_MODE: "transaction" }).prepare).toBe(false);
    expect(resolveDbPoolOptions({ PITCHLAB_DB_POOLER_MODE: "session" }).prepare).toBe(true);
    expect(resolveDbPoolOptions({ PITCHLAB_DB_POOLER_MODE: "direct" }).prepare).toBe(true);
    expect(resolveDbPoolOptions({ PITCHLAB_DB_POOLER_MODE: " SESSION " }).prepare).toBe(true);
    expect(resolveDbPoolOptions({ PITCHLAB_DB_POOLER_MODE: "unknown" }).prepare).toBe(false);

    expect(
      resolveDbPoolOptions({
        PITCHLAB_DB_POOLER_MODE: "session",
        PITCHLAB_DB_PREPARED_STATEMENTS: "0",
      }).prepare,
    ).toBe(false);
    expect(
      resolveDbPoolOptions({
        PITCHLAB_DB_POOLER_MODE: "direct",
        PITCHLAB_DB_PREPARED_STATEMENTS: " false ",
      }).prepare,
    ).toBe(false);
    expect(
      resolveDbPoolOptions({
        PITCHLAB_DB_POOLER_MODE: "transaction",
        PITCHLAB_DB_PREPARED_STATEMENTS: "1",
      }).prepare,
    ).toBe(true);
    expect(
      resolveDbPoolOptions({
        PITCHLAB_DB_PREPARED_STATEMENTS: "TRUE",
      }).prepare,
    ).toBe(true);
    expect(
      resolveDbPoolOptions({
        PITCHLAB_DB_POOLER_MODE: "session",
        PITCHLAB_DB_PREPARED_STATEMENTS: "invalid",
      }).prepare,
    ).toBe(true);
    expect(
      resolveDbPoolOptions({
        PITCHLAB_DB_POOLER_MODE: "transaction",
        PITCHLAB_DB_PREPARED_STATEMENTS: "invalid",
      }).prepare,
    ).toBe(false);
  });

  it("parses and clamps pool max and timeout values strictly", () => {
    expect(
      resolveDbPoolOptions({
        PITCHLAB_DB_POOL_MAX: " 24 ",
        PITCHLAB_DB_IDLE_TIMEOUT_SECONDS: "45",
        PITCHLAB_DB_CONNECT_TIMEOUT_SECONDS: "15",
        PITCHLAB_DB_MAX_LIFETIME_SECONDS: "3600",
      }),
    ).toEqual({
      max: 24,
      prepare: false,
      idle_timeout: 45,
      connect_timeout: 15,
      max_lifetime: 3600,
    });

    expect(
      resolveDbPoolOptions({
        PITCHLAB_DB_POOL_MAX: "1",
        PITCHLAB_DB_IDLE_TIMEOUT_SECONDS: "1",
        PITCHLAB_DB_CONNECT_TIMEOUT_SECONDS: "1",
        PITCHLAB_DB_MAX_LIFETIME_SECONDS: "1",
      }),
    ).toEqual({
      max: 1,
      prepare: false,
      idle_timeout: 1,
      connect_timeout: 1,
      max_lifetime: 1,
    });

    expect(
      resolveDbPoolOptions({
        PITCHLAB_DB_POOL_MAX: "999",
        PITCHLAB_DB_IDLE_TIMEOUT_SECONDS: "999",
        PITCHLAB_DB_CONNECT_TIMEOUT_SECONDS: "500",
        PITCHLAB_DB_MAX_LIFETIME_SECONDS: "200000",
      }),
    ).toEqual({
      max: 50,
      prepare: false,
      idle_timeout: 300,
      connect_timeout: 60,
      max_lifetime: 86400,
    });
  });

  it("falls back to defaults on zero, negative, fractional, empty, or non-numeric values", () => {
    for (const bad of ["", "   ", "0", "-5", "12.5", "10s", "NaN", "Infinity", "abc"]) {
      expect(
        resolveDbPoolOptions(
          {
            PITCHLAB_DB_POOL_MAX: bad,
            PITCHLAB_DB_IDLE_TIMEOUT_SECONDS: bad,
            PITCHLAB_DB_CONNECT_TIMEOUT_SECONDS: bad,
            PITCHLAB_DB_MAX_LIFETIME_SECONDS: bad,
          },
          10,
        ),
      ).toEqual({
        max: 10,
        prepare: false,
        idle_timeout: 20,
        connect_timeout: 10,
        max_lifetime: 1800,
      });
    }
  });
});
