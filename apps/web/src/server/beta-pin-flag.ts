const FORBIDDEN_PROD_COOKIE_SECRETS: ReadonlySet<string> = new Set([
  "reemplazar-con-secreto-aleatorio-de-32-caracteres-minimo",
  "reemplaza-con-32-caracteres-aleatorios-minimo",
  "dev-only-pitchlab-beta-cookie-secret-32chars",
  "local-9990-pitchlab-beta-cookie-secret-32chars!",
  "changeme-changeme-changeme-changeme-32",
]);

const BETTER_AUTH_COOKIE_HINT_RE = /(?:^|;\s*)(?:__Secure-|__Host-)?better-auth\./i;

export function isForbiddenProdCookieSecret(secret: string): boolean {
  return (
    FORBIDDEN_PROD_COOKIE_SECRETS.has(secret) ||
    /^(reemplaz|replace[-_]|changeme|example[-_]|dev-only-|local-9990-|e2e-test-)/i.test(secret)
  );
}

export function isBetaPinEnabled(): boolean {
  const accountsOn = Boolean(process.env.DATABASE_URL && process.env.BETTER_AUTH_SECRET);
  if (
    process.env.NODE_ENV === "production" &&
    accountsOn &&
    process.env.PITCHLAB_ALLOW_BETA_PIN_IN_PROD !== "1"
  ) {
    return false;
  }
  if (process.env.NODE_ENV === "production") {
    const code = (process.env.PITCHLAB_BETA_CODE ?? process.env.PREVIEW_ACCESS_CODE ?? "").trim();
    const secret = (
      process.env.PITCHLAB_COOKIE_SECRET ??
      process.env.BETA_COOKIE_SECRET ??
      ""
    ).trim();
    if (!code || secret.length < 32 || isForbiddenProdCookieSecret(secret)) {
      return false;
    }
  }
  return true;
}

export function hasBetterAuthSessionHint(requestHeaders: Headers): boolean {
  const cookieHeader = requestHeaders.get("cookie") ?? "";
  if (!cookieHeader) return false;
  return BETTER_AUTH_COOKIE_HINT_RE.test(cookieHeader);
}
