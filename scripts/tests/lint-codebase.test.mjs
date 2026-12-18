import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { test } from "node:test";
import { runLint, scanSource } from "../lint-codebase.mjs";

const REPO_ROOT = resolve(import.meta.dirname, "..", "..");
const LINT_SCRIPT = join(REPO_ROOT, "scripts", "lint-codebase.mjs");
const LINE_CMT = "/" + "/";
const BLOCK_OPEN = "/" + "*";
const BLOCK_CLOSE = "*" + "/";
const TRIPLE_SLASH = "/" + "/" + "/";
const DIAGNOSTIC_RE = /^\[([a-z0-9-]+)\] ([^:]+):(\d+) — (.+) \| (.+) \| USA EN SU LUGAR: (.+)$/;

function createTempWorkspace(files) {
  const rootDir = mkdtempSync(join(tmpdir(), "pitchlab-lint-test-"));
  for (const [relPath, content] of Object.entries(files)) {
    const full = join(rootDir, relPath);
    mkdirSync(dirname(full), { recursive: true });
    writeFileSync(full, content, "utf8");
  }
  return rootDir;
}

function writeWorkspaceFile(rootDir, relPath, content) {
  const full = join(rootDir, relPath);
  mkdirSync(dirname(full), { recursive: true });
  writeFileSync(full, content, "utf8");
}

function assertInstructiveDiagnostic(diagnostic, expectedRule, expectedFile, expectedLine) {
  const match = DIAGNOSTIC_RE.exec(diagnostic);
  assert.ok(match, `Formato instructivo inválido: ${diagnostic}`);
  assert.equal(match[1], expectedRule);
  assert.equal(match[2], expectedFile);
  if (expectedLine !== undefined) {
    assert.equal(match[3], String(expectedLine));
  }
  assert.ok(match[4].trim().length > 5, "La sección QUÉ debe ser descriptiva");
  assert.ok(match[5].trim().length > 5, "La sección POR QUÉ debe ser descriptiva");
  assert.ok(match[6].trim().length > 5, "La sección USA EN SU LUGAR debe indicar la primitiva");
}

function runCli(args) {
  try {
    const stdout = execFileSync(process.execPath, [LINT_SCRIPT, ...args], {
      cwd: REPO_ROOT,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    });
    return { status: 0, stdout, stderr: "" };
  } catch (err) {
    return {
      status: err.status ?? 1,
      stdout: String(err.stdout ?? ""),
      stderr: String(err.stderr ?? ""),
    };
  }
}

test("no-hex-outside-tokens falla con diagnóstico instructivo y respeta exclusiones", async () => {
  const rootDir = createTempWorkspace({
    "apps/web/app/panel.css": ".panel {\n  color: #ff00aa;\n}\n",
    "packages/tokens/src/palette.css": ":root {\n  --pl-accent: #ff00aa;\n}\n",
    "packages/emails/src/welcome.ts": 'export const html = "<span style=\\"color:#112233\\">ok</span>";\n',
    "packages/sports-assets/src/registry.generated.ts": 'export const color = "#abcdef";\n',
  });
  try {
    const result = await runLint({ rootDir });
    assert.equal(result.ok, false);
    assert.equal(result.errors.length, 1);
    assertInstructiveDiagnostic(result.errors[0], "no-hex-outside-tokens", "apps/web/app/panel.css", 2);
  } finally {
    rmSync(rootDir, { recursive: true, force: true });
  }
});

test("no-empty-catch falla en bloques vacíos e ignora strings y manejos reales", async () => {
  const rootDir = createTempWorkspace({
    "apps/web/src/broken.ts": [
      'export const doc = "no escribas catch {}";',
      "export function run(fn: () => void) {",
      "  try {",
      "    fn();",
      "  } catch (err) {",
      "  }",
      "}",
    ].join("\n"),
    "apps/web/src/clean.ts": [
      "export function runSafe(fn: () => void) {",
      "  try {",
      "    fn();",
      "  } catch (err) {",
      "    return String(err);",
      "  }",
      "  return null;",
      "}",
    ].join("\n"),
  });
  try {
    const result = await runLint({ rootDir });
    assert.equal(result.ok, false);
    assert.equal(result.errors.length, 1);
    assertInstructiveDiagnostic(result.errors[0], "no-empty-catch", "apps/web/src/broken.ts", 5);
  } finally {
    rmSync(rootDir, { recursive: true, force: true });
  }
});

test("no-cloud-sdk-lockin bloquea SDKs propietarios y permite avatar-storage.ts", async () => {
  const rootDir = createTempWorkspace({
    "apps/web/src/server/analytics.ts": 'import { track } from "@vercel/analytics";\nexport const fn = track;\n',
    "apps/web/src/server/db-bad.ts": 'import { neon } from "@neondatabase/serverless";\nexport const db = neon;\n',
    "apps/web/src/server/avatar-storage.ts": 'import { S3Client } from "@aws-sdk/client-s3";\nexport const client = S3Client;\n',
  });
  try {
    const result = await runLint({ rootDir });
    assert.equal(result.ok, false);
    assert.equal(result.errors.length, 2);
    assertInstructiveDiagnostic(result.errors[0], "no-cloud-sdk-lockin", "apps/web/src/server/analytics.ts", 1);
    assertInstructiveDiagnostic(result.errors[1], "no-cloud-sdk-lockin", "apps/web/src/server/db-bad.ts", 1);
  } finally {
    rmSync(rootDir, { recursive: true, force: true });
  }
});

test("no-web-barrels bloquea @pitchlab/ui y @pitchlab/ui/platform en apps/web/", async () => {
  const rootDir = createTempWorkspace({
    "apps/web/src/bad-root.tsx": 'import { Button } from "@pitchlab/ui";\nexport const B = Button;\n',
    "apps/web/src/bad-platform.tsx": 'import { usePlatformCore } from "@pitchlab/ui/platform";\nexport const h = usePlatformCore;\n',
    "apps/web/src/good-subpath.tsx": 'import { AtomicMatchHeaderBar } from "@pitchlab/ui/atomic";\nexport const H = AtomicMatchHeaderBar;\n',
  });
  try {
    const result = await runLint({ rootDir });
    assert.equal(result.ok, false);
    assert.equal(result.errors.length, 2);
    assertInstructiveDiagnostic(result.errors[0], "no-web-barrels", "apps/web/src/bad-platform.tsx", 1);
    assertInstructiveDiagnostic(result.errors[1], "no-web-barrels", "apps/web/src/bad-root.tsx", 1);
  } finally {
    rmSync(rootDir, { recursive: true, force: true });
  }
});

test("no-css-jank detecta backdrop-filter, transition-all y transition sobre box-shadow", async () => {
  const rootDir = createTempWorkspace({
    "apps/web/app/bad.css": [
      ".glass {",
      "  backdrop-filter: blur(8px);",
      "  transition: transform 150ms, box-shadow 200ms;",
      "}",
    ].join("\n"),
    "packages/ui/src/Button.tsx": 'export const Button = () => <button className="transition-all backdrop-blur-sm">OK</button>;\n',
    "apps/web/app/good.css": [
      ".surface {",
      "  box-shadow: var(--pl-card-shadow);",
      "  transition: transform 150ms, opacity 150ms;",
      "}",
    ].join("\n"),
    "packages/ui/src/Button.stories.tsx": 'export const Story = () => <div className="transition-all backdrop-blur-md" />;\n',
    "apps/web/app/legacy-d1-storybook.css": ".legacy { transition: box-shadow 150ms ease; }\n",
  });
  try {
    const result = await runLint({ rootDir });
    assert.equal(result.ok, false);
    assert.equal(result.errors.length, 4);
    assertInstructiveDiagnostic(result.errors[0], "no-css-jank", "apps/web/app/bad.css", 2);
    assertInstructiveDiagnostic(result.errors[1], "no-css-jank", "apps/web/app/bad.css", 3);
    assertInstructiveDiagnostic(result.errors[2], "no-css-jank", "packages/ui/src/Button.tsx", 1);
    assertInstructiveDiagnostic(result.errors[3], "no-css-jank", "packages/ui/src/Button.tsx", 1);
  } finally {
    rmSync(rootDir, { recursive: true, force: true });
  }
});

test("no-forbidden-ui-copy bloquea Confianza N y Datos completos/parciales fuera de tests y stories", async () => {
  const rootDir = createTempWorkspace({
    "packages/ui/src/Badge.tsx": 'export const a = "Confianza 8";\nexport const b = "Datos parciales";\n',
    "apps/web/app/card.tsx": 'export const c = "Datos completos";\n',
    "packages/ui/src/Badge.test.tsx": 'export const t = "Confianza 9 y Datos parciales";\n',
    "packages/ui/src/Badge.stories.tsx": 'export const s = "Datos completos";\n',
  });
  try {
    const result = await runLint({ rootDir });
    assert.equal(result.ok, false);
    assert.equal(result.errors.length, 3);
    assertInstructiveDiagnostic(result.errors[0], "no-forbidden-ui-copy", "apps/web/app/card.tsx", 1);
    assertInstructiveDiagnostic(result.errors[1], "no-forbidden-ui-copy", "packages/ui/src/Badge.tsx", 1);
    assertInstructiveDiagnostic(result.errors[2], "no-forbidden-ui-copy", "packages/ui/src/Badge.tsx", 2);
  } finally {
    rmSync(rootDir, { recursive: true, force: true });
  }
});

test("no-monolithic-use-platform bloquea usePlatform() fuera de platform-provider y stories", async () => {
  const rootDir = createTempWorkspace({
    "packages/ui/src/platform/club/BadClub.tsx": "export function BadClub() {\n  return usePlatform();\n}\n",
    "packages/ui/src/platform/platform-provider.tsx": "export function usePlatform() {\n  return {};\n}\n",
    "packages/ui/src/platform/club/GoodClub.tsx": "export function GoodClub() {\n  return usePlatformCore();\n}\n",
    "packages/ui/src/platform/club/Demo.stories.tsx": "export function Demo() {\n  return usePlatform();\n}\n",
  });
  try {
    const result = await runLint({ rootDir });
    assert.equal(result.ok, false);
    assert.equal(result.errors.length, 1);
    assertInstructiveDiagnostic(
      result.errors[0],
      "no-monolithic-use-platform",
      "packages/ui/src/platform/club/BadClub.tsx",
      2,
    );
  } finally {
    rmSync(rootDir, { recursive: true, force: true });
  }
});

test("no-prod-comments cuenta comentarios reales e ignora directivas, URLs, regex y apóstrofes JSX", async () => {
  const escapedRegex = ["/", "\\/", "\\*not-comment\\*", "\\/", "/g"].join("");
  const templateSample = `export const tpl = \`https://a.com/\${1} ${BLOCK_OPEN}no-cmt${BLOCK_CLOSE}\`;`;
  const sampleWithEdgeCases = [
    '"use client";',
    `${TRIPLE_SLASH} <reference types="next" />`,
    'export const url = "https://pitchlab.app/api";',
    `export const re = ${escapedRegex};`,
    templateSample,
    "export const Label = () => <span>90'</span>;",
    `${LINE_CMT} comentario en línea`,
    `${BLOCK_OPEN}`,
    " * bloque línea 1",
    ` ${BLOCK_CLOSE}`,
  ].join("\n");

  const scanned = scanSource(sampleWithEdgeCases, false);
  assert.deepEqual(scanned.commentLines, [7, 8, 9, 10]);

  const rootDir = createTempWorkspace({
    "apps/web/src/prod.ts": sampleWithEdgeCases,
    "apps/web/src/prod.test.ts": `${LINE_CMT} permitido en tests\nexport const ok = 1;\n`,
    "packages/ui/src/Card.stories.tsx": `${LINE_CMT} permitido en stories\nexport const s = 1;\n`,
    "packages/sports-assets/src/a.generated.ts": `${LINE_CMT} generado\nexport const g = 1;\n`,
  });
  try {
    const result = await runLint({ rootDir });
    assert.equal(result.ok, false);
    assert.equal(result.errors.length, 1);
    assertInstructiveDiagnostic(result.errors[0], "no-prod-comments", "apps/web/src/prod.ts", 7);
    assert.match(result.errors[0], /4 línea\(s\)/);
  } finally {
    rmSync(rootDir, { recursive: true, force: true });
  }
});

test("no-view-use-effect bloquea useEffect y useLayoutEffect en vistas y permite hooks auditados", async () => {
  const rootDir = createTempWorkspace({
    "packages/ui/src/platform/club/ClubView.tsx": "export function ClubView() {\n  useEffect(() => {}, []);\n  return null;\n}\n",
    "packages/ui/src/platform/public/PublicView.tsx": "export function PublicView() {\n  useLayoutEffect(() => {}, []);\n  return null;\n}\n",
    "apps/web/app/home/page.tsx": "export default function Page() {\n  React.useEffect(() => {}, []);\n  return null;\n}\n",
    "packages/ui/src/platform/hooks/use-sync.ts": "export function useSync() {\n  useEffect(() => {}, []);\n}\n",
    "packages/ui/src/platform/club/ClubView.stories.tsx": "export function Story() {\n  useEffect(() => {}, []);\n}\n",
  });
  try {
    const result = await runLint({ rootDir });
    assert.equal(result.ok, false);
    assert.equal(result.errors.length, 3);
    assertInstructiveDiagnostic(result.errors[0], "no-view-use-effect", "apps/web/app/home/page.tsx", 2);
    assertInstructiveDiagnostic(result.errors[1], "no-view-use-effect", "packages/ui/src/platform/club/ClubView.tsx", 2);
    assertInstructiveDiagnostic(result.errors[2], "no-view-use-effect", "packages/ui/src/platform/public/PublicView.tsx", 2);
  } finally {
    rmSync(rootDir, { recursive: true, force: true });
  }
});

test("no-unsafe-number-cast bloquea Number() y permite métodos estáticos y contratos", async () => {
  const rootDir = createTempWorkspace({
    "apps/web/src/calc.ts": "export const bad = (raw: unknown) => Number(raw);\n",
    "apps/web/src/safe.ts": "export const good = (v: unknown) => Number.isFinite(v);\n",
    "apps/web/src/calc.test.ts": "export const testVal = Number('42');\n",
  });
  try {
    const result = await runLint({ rootDir });
    assert.equal(result.ok, false);
    assert.equal(result.errors.length, 1);
    assertInstructiveDiagnostic(result.errors[0], "no-unsafe-number-cast", "apps/web/src/calc.ts", 1);
    assert.match(result.errors[0], /parseStrictFiniteNumber/);
  } finally {
    rmSync(rootDir, { recursive: true, force: true });
  }
});

test("require-api-wrapper exige wrapper canónico y respeta excepciones explícitas", async () => {
  const rootDir = createTempWorkspace({
    "apps/web/app/api/picks/route.ts": "export async function GET() {\n  return new Response('ok');\n}\n",
    "apps/web/app/api/health/route.ts": "export const GET = withPublicRead(async () => new Response('ok'));\n",
    "apps/web/app/api/auth/[...all]/route.ts": "export async function GET() {\n  return new Response('auth');\n}\n",
    "apps/web/app/api/webhooks/stripe/route.ts": "export async function POST() {\n  return new Response('stripe');\n}\n",
    "apps/web/app/api/beta/unlock/route.ts": "export async function POST() {\n  return new Response('unlock');\n}\n",
    "apps/web/app/api/beta/logout/route.ts": "export async function POST() {\n  return new Response('logout');\n}\n",
  });
  try {
    const result = await runLint({ rootDir });
    assert.equal(result.ok, false);
    assert.equal(result.errors.length, 1);
    assertInstructiveDiagnostic(result.errors[0], "require-api-wrapper", "apps/web/app/api/picks/route.ts", 1);
    assert.match(result.errors[0], /withPublicRead/);
  } finally {
    rmSync(rootDir, { recursive: true, force: true });
  }
});

test("ratchet baseline, --files, --strict-files y --shrink-baseline funcionan extremo a extremo", async () => {
  const rootDir = createTempWorkspace({
    "apps/web/src/legacy.ts": [
      `${LINE_CMT} comentario legado 1`,
      `${LINE_CMT} comentario legado 2`,
      "export const a = Number('1');",
      "export const b = Number('2');",
    ].join("\n"),
    "apps/web/app/api/orders/route.ts": "export async function GET() {\n  return new Response('legacy');\n}\n",
  });
  const baselinePath = join(rootDir, "scripts", "lint-ratchet-baseline.json");

  try {
    mkdirSync(dirname(baselinePath), { recursive: true });

    const initRes = runCli(["--root", rootDir, "--init-baseline"]);
    assert.equal(initRes.status, 0, initRes.stderr);

    const baselineData = JSON.parse(readFileSync(baselinePath, "utf8"));
    assert.equal(baselineData.rules["no-prod-comments"]["apps/web/src/legacy.ts"], 2);
    assert.equal(baselineData.rules["no-unsafe-number-cast"]["apps/web/src/legacy.ts"], 2);
    assert.equal(baselineData.rules["require-api-wrapper"]["apps/web/app/api/orders/route.ts"], 1);

    const passRes = runCli(["--root", rootDir]);
    assert.equal(passRes.status, 0, passRes.stderr);

    const filesModeRes = runCli(["--root", rootDir, "--files", "apps/web/src/legacy.ts"]);
    assert.equal(filesModeRes.status, 1);
    assert.match(filesModeRes.stderr, /\[no-prod-comments\] apps\/web\/src\/legacy\.ts:1/);
    assert.doesNotMatch(filesModeRes.stderr, /\[no-unsafe-number-cast\]/);

    const strictModeRes = runCli(["--root", rootDir, "--strict-files", "apps/web/src/legacy.ts"]);
    assert.equal(strictModeRes.status, 1);
    assert.match(strictModeRes.stderr, /\[no-prod-comments\] apps\/web\/src\/legacy\.ts:1/);
    assert.match(strictModeRes.stderr, /\[no-unsafe-number-cast\] apps\/web\/src\/legacy\.ts:3/);

    writeWorkspaceFile(rootDir, "apps/web/src/brand-new.ts", "export const x = Number('9');\n");
    const newDebtRes = runCli(["--root", rootDir]);
    assert.equal(newDebtRes.status, 1);
    assert.match(newDebtRes.stderr, /\[no-unsafe-number-cast\] apps\/web\/src\/brand-new\.ts:1/);
    rmSync(join(rootDir, "apps/web/src/brand-new.ts"));

    writeWorkspaceFile(
      rootDir,
      "apps/web/src/legacy.ts",
      [
        `${LINE_CMT} comentario legado 1`,
        `${LINE_CMT} comentario legado 2`,
        `${LINE_CMT} comentario nuevo no permitido`,
        "export const a = Number('1');",
        "export const b = Number('2');",
      ].join("\n"),
    );
    const regressionShrinkRes = runCli(["--root", rootDir, "--shrink-baseline"]);
    assert.equal(regressionShrinkRes.status, 1);
    assert.match(regressionShrinkRes.stderr, /\[no-prod-comments\] apps\/web\/src\/legacy\.ts:1/);
    const afterRegressionBaseline = JSON.parse(readFileSync(baselinePath, "utf8"));
    assert.equal(afterRegressionBaseline.rules["no-prod-comments"]["apps/web/src/legacy.ts"], 2);

    writeWorkspaceFile(
      rootDir,
      "apps/web/src/legacy.ts",
      ["export const a = Number('1');", "export const b = 2;"].join("\n"),
    );
    writeWorkspaceFile(
      rootDir,
      "apps/web/app/api/orders/route.ts",
      "export const GET = withSessionRead(async () => new Response('ok'));\n",
    );
    const shrinkRes = runCli(["--root", rootDir, "--shrink-baseline"]);
    assert.equal(shrinkRes.status, 0, shrinkRes.stderr);
    const shrunkBaseline = JSON.parse(readFileSync(baselinePath, "utf8"));
    assert.equal(shrunkBaseline.rules["no-prod-comments"]["apps/web/src/legacy.ts"], undefined);
    assert.equal(shrunkBaseline.rules["no-unsafe-number-cast"]["apps/web/src/legacy.ts"], 1);
    assert.equal(shrunkBaseline.rules["require-api-wrapper"]["apps/web/app/api/orders/route.ts"], undefined);
  } finally {
    rmSync(rootDir, { recursive: true, force: true });
  }
});

test("no-unsafe-type-assertion bloquea as any y as unknown as en producción y respeta exclusiones", async () => {
  const rootDir = createTempWorkspace({
    "apps/web/src/bad-any.ts": "export const bad = (v: unknown) => v as any;\n",
    "packages/ui/src/bad-double.ts": "export const cast = (v: string) => v as unknown as number;\n",
    "apps/web/src/safe.ts": [
      'export const doc = "no uses as any ni as unknown as";',
      "export const isStr = (v: unknown): v is string => typeof v === 'string';",
    ].join("\n"),
    "apps/web/tests/allowed.test.ts": "export const t = ({} as any) as unknown as string;\n",
    "packages/ui/src/Demo.stories.tsx": "export const s = {} as unknown as Record<string, unknown>;\n",
    "packages/sports-assets/src/gen.generated.ts": "export const g = {} as any;\n",
  });
  try {
    const result = await runLint({ rootDir });
    assert.equal(result.ok, false);
    assert.equal(result.errors.length, 2);
    assertInstructiveDiagnostic(result.errors[0], "no-unsafe-type-assertion", "apps/web/src/bad-any.ts", 1);
    assert.match(
      result.errors[0],
      /narrowing real, type guard o parseStrictFiniteNumber \/ esquemas Zod de @pitchlab\/contracts/,
    );
    assertInstructiveDiagnostic(
      result.errors[1],
      "no-unsafe-type-assertion",
      "packages/ui/src/bad-double.ts",
      1,
    );
  } finally {
    rmSync(rootDir, { recursive: true, force: true });
  }
});

test("no-slop-wrapper-bloat bloquea @ts-ignore, @ts-nocheck, eslint-disable sin causa y TODO/FIXME", async () => {
  const rootDir = createTempWorkspace({
    "apps/web/src/slop.tsx": [
      `${LINE_CMT} @ts-ignore`,
      `${LINE_CMT} @ts-nocheck`,
      `${LINE_CMT} eslint-disable-next-line react-hooks/exhaustive-deps`,
      `${BLOCK_OPEN} eslint-disable ${BLOCK_CLOSE}`,
      `${LINE_CMT} eslint-disable-next-line no-console -- salida CLI documentada`,
      `${LINE_CMT} TODO: corregir después`,
      `${BLOCK_OPEN} FIXME temporal ${BLOCK_CLOSE}`,
      'export const copy = "VER TODO @ts-ignore FIXME";',
      "export const Heading = () => <span>VER TODO</span>;",
    ].join("\n"),
    "apps/web/src/clean.tsx": [
      'export const copy = "VER TODO";',
      "export const Heading = () => <span>VER TODO</span>;",
    ].join("\n"),
    "apps/web/tests/slop.test.ts": `${LINE_CMT} @ts-ignore TODO FIXME eslint-disable\nexport const ok = 1;\n`,
    "packages/ui/src/Slop.stories.tsx": `${LINE_CMT} TODO: story\nexport const ok = 1;\n`,
    "packages/sports-assets/src/slop.generated.ts": `${LINE_CMT} @ts-nocheck\nexport const g = 1;\n`,
  });
  try {
    const result = await runLint({ rootDir });
    assert.equal(result.ok, false);
    const slopErrors = result.errors.filter((e) => e.startsWith("[no-slop-wrapper-bloat]"));
    assert.equal(slopErrors.length, 1);
    assertInstructiveDiagnostic(slopErrors[0], "no-slop-wrapper-bloat", "apps/web/src/slop.tsx", 1);
    assert.match(slopErrors[0], /6 encontrado\(s\)/);
    assert.match(slopErrors[0], /líneas: 1, 2, 3, 4, 6, 7/);
  } finally {
    rmSync(rootDir, { recursive: true, force: true });
  }
});

test("ratchet baseline y --strict-files aplican 0 en nuevos/estrictos para reglas Unslop", async () => {
  const rootDir = createTempWorkspace({
    "apps/web/src/legacy-unslop.ts": [
      `${LINE_CMT} @ts-ignore`,
      `${LINE_CMT} TODO: limpiar deuda`,
      "export const a = ({} as any);",
      "export const b = ('x' as unknown as number);",
    ].join("\n"),
  });
  const baselinePath = join(rootDir, "scripts", "lint-ratchet-baseline.json");

  try {
    mkdirSync(dirname(baselinePath), { recursive: true });

    const initRes = runCli(["--root", rootDir, "--init-baseline"]);
    assert.equal(initRes.status, 0, initRes.stderr);

    const baselineData = JSON.parse(readFileSync(baselinePath, "utf8"));
    assert.equal(baselineData.rules["no-unsafe-type-assertion"]["apps/web/src/legacy-unslop.ts"], 2);
    assert.equal(baselineData.rules["no-slop-wrapper-bloat"]["apps/web/src/legacy-unslop.ts"], 2);

    const passRes = runCli(["--root", rootDir]);
    assert.equal(passRes.status, 0, passRes.stderr);

    const strictRes = runCli(["--root", rootDir, "--strict-files", "apps/web/src/legacy-unslop.ts"]);
    assert.equal(strictRes.status, 1);
    assert.match(strictRes.stderr, /\[no-unsafe-type-assertion\] apps\/web\/src\/legacy-unslop\.ts:3/);
    assert.match(strictRes.stderr, /\[no-slop-wrapper-bloat\] apps\/web\/src\/legacy-unslop\.ts:1/);

    writeWorkspaceFile(
      rootDir,
      "apps/web/src/brand-new-slop.ts",
      [`${LINE_CMT} FIXME: no permitido en archivo nuevo`, "export const z = ({} as any);"].join("\n"),
    );
    const newFileRes = runCli(["--root", rootDir]);
    assert.equal(newFileRes.status, 1);
    assert.match(newFileRes.stderr, /\[no-unsafe-type-assertion\] apps\/web\/src\/brand-new-slop\.ts:2/);
    assert.match(newFileRes.stderr, /\[no-slop-wrapper-bloat\] apps\/web\/src\/brand-new-slop\.ts:1/);
    rmSync(join(rootDir, "apps/web/src/brand-new-slop.ts"));

    writeWorkspaceFile(rootDir, "apps/web/src/legacy-unslop.ts", "export const clean = 1;\n");
    const shrinkRes = runCli(["--root", rootDir, "--shrink-baseline"]);
    assert.equal(shrinkRes.status, 0, shrinkRes.stderr);
    const shrunkBaseline = JSON.parse(readFileSync(baselinePath, "utf8"));
    assert.equal(shrunkBaseline.rules["no-unsafe-type-assertion"]["apps/web/src/legacy-unslop.ts"], undefined);
    assert.equal(shrunkBaseline.rules["no-slop-wrapper-bloat"]["apps/web/src/legacy-unslop.ts"], undefined);
  } finally {
    rmSync(rootDir, { recursive: true, force: true });
  }
});

test("no-forbidden-math-jargon bloquea jerga interna/académica en UI y excluye motores, tests, stories y comentarios", async () => {
  const rootDir = createTempWorkspace({
    "packages/ui/src/ParlayCard.tsx": [
      'export const title = "Armador Inteligente Geodesic";',
      "export const Note = () => <span>Acotado por Fréchet-Hoeffding</span>;",
    ].join("\n"),
    "apps/web/app/parlays/Panel.tsx": 'export const bound = "Frechet Hoeffding aplicado";\n',
    "packages/ui/src/platform/bet-math.ts": [
      `${LINE_CMT} cota matemática Fréchet-Hoeffding solo en comentario`,
      "export const sanitize = /\\b(?:fr[eé]chet[\\s-]+hoeffding|armador\\s+inteligente)\\b/i;",
    ].join("\n"),
    "apps/web/app/motores/page.tsx": [
      'export const docA = "Cota Fréchet-Hoeffding documentada en /motores";',
      'export const docB = "Histórico Armador Inteligente Geodesic";',
    ].join("\n"),
    "packages/ui/src/ParlayCard.test.tsx": 'export const t = "Fréchet-Hoeffding y Armador Inteligente Geodesic";\n',
    "packages/ui/src/ParlayCard.stories.tsx": 'export const s = "Armador Inteligente Geodesic";\n',
  });
  try {
    const result = await runLint({ rootDir });
    assert.equal(result.ok, false);
    const jargonErrors = result.errors.filter((e) => e.startsWith("[no-forbidden-math-jargon]"));
    assert.equal(jargonErrors.length, 3);
    assertInstructiveDiagnostic(
      jargonErrors[0],
      "no-forbidden-math-jargon",
      "apps/web/app/parlays/Panel.tsx",
      1,
    );
    assertInstructiveDiagnostic(
      jargonErrors[1],
      "no-forbidden-math-jargon",
      "packages/ui/src/ParlayCard.tsx",
      1,
    );
    assertInstructiveDiagnostic(
      jargonErrors[2],
      "no-forbidden-math-jargon",
      "packages/ui/src/ParlayCard.tsx",
      2,
    );
  } finally {
    rmSync(rootDir, { recursive: true, force: true });
  }
});

test("no-curved-accent-slop detecta border-left/border-inline-start con border-radius en celdas/filas conocidas y respeta ::before y ceros", async () => {
  const rootDir = createTempWorkspace({
    "apps/web/app/bad-curved.css": [
      "@layer components {",
      "  .pl-sb-rank-cell.is-zone-ucl {",
      "    border-left: 3px solid var(--pl-success);",
      "    border-radius: 6px;",
      "  }",
      "  .pl-lh-shell .pl-st-rank-cell {",
      "    border-inline-start: 3px solid var(--pl-brand);",
      "    border-start-start-radius: 8px;",
      "  }",
      "  .pl-st-zone-cell {",
      "    border-radius: var(--pl-radius-sm);",
      "    border-left-width: 3px;",
      "  }",
      "  .pl-astro-row {",
      "    &.is-live {",
      "      border-inline-start: 3px solid var(--pl-danger);",
      "      border-radius: 14px;",
      "    }",
      "  }",
      "}",
    ].join("\n"),
    "apps/web/app/good-straight.css": [
      "@layer components {",
      "  .pl-sb-rank-cell {",
      "    border-left: 3px solid var(--pl-success);",
      "    border-radius: 0;",
      "  }",
      '  .pl-sb-rank-cell[class*="is-zone-"]::before {',
      "    border-inline-start: 3px solid Highlight;",
      "    border-radius: 1.5px;",
      "  }",
      "  .pl-astro-row {",
      "    border: 1px solid var(--pl-border);",
      "    border-inline-start: 0;",
      "    border-radius: 16px;",
      "  }",
      "  .pl-astro-row-body {",
      "    border-left: 3px solid var(--pl-brand);",
      "    border-radius: 8px;",
      "  }",
      "  .pl-astro-row .pl-child {",
      "    border-left: 3px solid var(--pl-brand);",
      "    border-radius: 8px;",
      "  }",
      "}",
    ].join("\n"),
    "apps/web/app/legacy-d1-storybook.css": [
      ".pl-sb-rank-cell {",
      "  border-left: 3px solid var(--pl-success);",
      "  border-radius: 6px;",
      "}",
    ].join("\n"),
  });
  try {
    const result = await runLint({ rootDir });
    assert.equal(result.ok, false);
    assert.equal(result.errors.length, 4);
    assertInstructiveDiagnostic(result.errors[0], "no-curved-accent-slop", "apps/web/app/bad-curved.css", 2);
    assertInstructiveDiagnostic(result.errors[1], "no-curved-accent-slop", "apps/web/app/bad-curved.css", 6);
    assertInstructiveDiagnostic(result.errors[2], "no-curved-accent-slop", "apps/web/app/bad-curved.css", 10);
    assertInstructiveDiagnostic(result.errors[3], "no-curved-accent-slop", "apps/web/app/bad-curved.css", 15);
  } finally {
    rmSync(rootDir, { recursive: true, force: true });
  }
});

test("no-raw-server-console bloquea console.(log|info|warn|error) en apps/web/src/server/ excepto safe-logger.ts", async () => {
  const rootDir = createTempWorkspace({
    "apps/web/src/server/alerts.ts": [
      'export function run(err: unknown) {',
      '  console.log("debug");',
      '  console.info("info");',
      '  console.warn("warn", err);',
      '  return Promise.reject(err).catch(console.error);',
      "}",
    ].join("\n"),
    "apps/web/src/server/billing/checkout.ts": 'export const logCheckout = () => console.error("fail");\n',
    "apps/web/src/server/safe-logger.ts": [
      "export function emit(payload: string) {",
      "  console.error(payload);",
      "  console.warn(payload);",
      "  console.info(payload);",
      "}",
    ].join("\n"),
    "apps/web/src/server/clean.ts": [
      'export const doc = "console.error(no-ejecutable)";',
      "export const custom = (obj: { console: { warn: (v: string) => void } }) => obj.console.warn('ok');",
    ].join("\n"),
    "apps/web/src/server/alerts.test.ts": 'export const t = () => console.error("test");\n',
    "apps/web/src/client/debug.ts": 'export const c = () => console.warn("client");\n',
  });
  try {
    const result = await runLint({ rootDir });
    assert.equal(result.ok, false);
    assert.equal(result.errors.length, 5);
    assertInstructiveDiagnostic(result.errors[0], "no-raw-server-console", "apps/web/src/server/alerts.ts", 2);
    assertInstructiveDiagnostic(result.errors[1], "no-raw-server-console", "apps/web/src/server/alerts.ts", 3);
    assertInstructiveDiagnostic(result.errors[2], "no-raw-server-console", "apps/web/src/server/alerts.ts", 4);
    assertInstructiveDiagnostic(result.errors[3], "no-raw-server-console", "apps/web/src/server/alerts.ts", 5);
    assertInstructiveDiagnostic(
      result.errors[4],
      "no-raw-server-console",
      "apps/web/src/server/billing/checkout.ts",
      1,
    );
    assert.match(result.errors[0], /logSecurityEvent/);
  } finally {
    rmSync(rootDir, { recursive: true, force: true });
  }
});

test("las 6 reglas estructurales Constraint-First están bloqueadas en 0 en scripts/lint-ratchet-baseline.json", () => {
  const baselinePath = join(REPO_ROOT, "scripts", "lint-ratchet-baseline.json");
  const baseline = JSON.parse(readFileSync(baselinePath, "utf8"));
  assert.ok(baseline && typeof baseline.rules === "object" && baseline.rules !== null);

  const lockedZeroRules = [
    "no-monolithic-use-platform",
    "require-api-wrapper",
    "no-slop-wrapper-bloat",
    "no-view-use-effect",
    "no-unsafe-type-assertion",
    "no-unsafe-number-cast",
  ];

  for (const rule of lockedZeroRules) {
    const ruleMap = baseline.rules[rule];
    assert.ok(
      ruleMap && typeof ruleMap === "object" && !Array.isArray(ruleMap),
      `La regla estructural ${rule} debe existir como objeto en scripts/lint-ratchet-baseline.json`,
    );
    const entries = Object.entries(ruleMap);
    const totalDebt = entries.reduce(
      (acc, [, count]) => acc + (typeof count === "number" && Number.isFinite(count) ? count : 0),
      0,
    );
    assert.equal(
      entries.length,
      0,
      `La regla estructural ${rule} está bloqueada en 0 archivos de deuda; encontradas ${entries.length} entrada(s): ${entries.map(([file, count]) => `${file}=${count}`).join(", ")}`,
    );
    assert.equal(
      totalDebt,
      0,
      `La regla estructural ${rule} está bloqueada en 0 entradas de deuda; suma actual: ${totalDebt}`,
    );
  }
});

test("no-forbidden-math-jargon bloquea Beta(2,2), no-milky-light-dialog-backdrop y no-duplicate-sanitize-internal-href", async () => {
  const rootDir = createTempWorkspace({
    "packages/ui/src/PropsCard.tsx": 'export const badge = "Beta(2,2)";\n',
    "apps/web/app/bad-backdrop.css": [
      "dialog::backdrop {",
      "  background: color-mix(in oklab, var(--pl-bg) 72%, transparent);",
      "}",
    ].join("\n"),
    "apps/web/app/good-backdrop.css": [
      "dialog::backdrop {",
      "  background: var(--pl-modal-backdrop);",
      "}",
    ].join("\n"),
    "packages/ui/src/platform/atomic/BadLink.tsx": [
      "function sanitizeInternalHref(raw: string) {",
      '  return raw.startsWith("/") ? raw : null;',
      "}",
      "export const href = sanitizeInternalHref('/app');",
    ].join("\n"),
    "packages/ui/src/platform/navigation-helpers.ts": [
      "export function sanitizeInternalHref(raw: string) {",
      '  return raw.startsWith("/") ? raw : null;',
      "}",
    ].join("\n"),
  });
  try {
    const result = await runLint({ rootDir });
    assert.equal(result.ok, false);
    const betaErrors = result.errors.filter((e) => e.startsWith("[no-forbidden-math-jargon]"));
    const backdropErrors = result.errors.filter((e) => e.startsWith("[no-milky-light-dialog-backdrop]"));
    const sanitizeErrors = result.errors.filter((e) => e.startsWith("[no-duplicate-sanitize-internal-href]"));
    assert.equal(betaErrors.length, 1);
    assert.equal(backdropErrors.length, 1);
    assert.equal(sanitizeErrors.length, 1);
    assertInstructiveDiagnostic(betaErrors[0], "no-forbidden-math-jargon", "packages/ui/src/PropsCard.tsx", 1);
    assertInstructiveDiagnostic(
      backdropErrors[0],
      "no-milky-light-dialog-backdrop",
      "apps/web/app/bad-backdrop.css",
      1,
    );
    assertInstructiveDiagnostic(
      sanitizeErrors[0],
      "no-duplicate-sanitize-internal-href",
      "packages/ui/src/platform/atomic/BadLink.tsx",
      1,
    );
  } finally {
    rmSync(rootDir, { recursive: true, force: true });
  }
});

test("no-masked-ring-border-slop bloquea mask-composite exclude/xor en pseudo-elementos de borde", async () => {
  const rootDir = createTempWorkspace({
    "apps/web/app/bad-ring.css": [
      ".card-ring { position: relative; }",
      ".card-ring::before {",
      '  content: "";',
      "  position: absolute;",
      "  inset: 0;",
      "  -webkit-mask-composite: xor;",
      "  mask-composite: exclude;",
      "}",
    ].join("\n"),
    "apps/web/app/good-ring.css": [
      ".card-ring { border: 1px solid var(--pl-card-border); border-radius: 16px; }",
      ".hero-glow { mask-composite: intersect; }",
    ].join("\n"),
  });
  try {
    const result = await runLint({ rootDir });
    assert.equal(result.ok, false);
    const ringErrors = result.errors.filter((e) => e.startsWith("[no-masked-ring-border-slop]"));
    assert.equal(ringErrors.length, 1);
    assertInstructiveDiagnostic(
      ringErrors[0],
      "no-masked-ring-border-slop",
      "apps/web/app/bad-ring.css",
      2,
    );
  } finally {
    rmSync(rootDir, { recursive: true, force: true });
  }
});

test("no-layer-violation bloquea imports ascendentes, public <-> club y laterales club/* y respeta import type y misma feature", async () => {
  const rootDir = createTempWorkspace({
    "packages/contracts/src/ok.ts": "export const VERSION = 1;\nexport type Id = string;\n",
    "packages/contracts/src/bad.ts": 'import { Button } from "@pitchlab/ui/primitives";\nexport const b = Button;\n',
    "packages/ui/src/platform/lazy-css-registry.ts": "export const registerCss = () => {};\n",
    "packages/ui/src/platform/atomic/Chip.tsx": [
      'import type { SharedType } from "../shared-helper";',
      'import { type SharedOther as Alias } from "../shared-helper";',
      'import { registerCss } from "../lazy-css-registry";',
      'import { VERSION, type Id } from "@pitchlab/contracts";',
      'export const fake = "import { bad } from \\"../shared-helper\\"";',
      "export const Chip = () => ({ registerCss, VERSION, t: null as SharedType | Alias | Id | null });",
    ].join("\n"),
    "packages/ui/src/platform/atomic/BadChip.tsx": [
      'import { sharedFn } from "../shared-helper";',
      'import { type SharedType, sharedOther } from "../shared-helper";',
      'import { Avatar } from "../club/team/PersonAvatar";',
      "export const BadChip = () => [sharedFn, sharedOther, Avatar];",
    ].join("\n"),
    "packages/ui/src/platform/shared-helper.ts": [
      "export type SharedType = string;",
      "export type SharedOther = number;",
      "export const sharedFn = () => 1;",
      "export const sharedOther = 2;",
      "export const type = 3;",
    ].join("\n"),
    "packages/ui/src/platform/components/BadShared.tsx": [
      'import { HomeView } from "../club/home/HomeView";',
      'export const lazyAvatar = () => import("../club/team/PersonAvatar");',
      "export const BadShared = () => HomeView;",
    ].join("\n"),
    "packages/ui/src/platform/components/TypeValueImport.tsx": [
      'import { type as localVal } from "../shared-helper";',
      'export { type HomeType } from "../club/home/HomeView";',
      'export type { HomeType as HomeAlias } from "../club/home/HomeView";',
      "export const x = localVal;",
    ].join("\n"),
    "packages/ui/src/platform/live/live-store.ts": "export const liveState = {};\n",
    "packages/ui/src/platform/club/team/PersonAvatar.tsx": "export const Avatar = () => null;\n",
    "packages/ui/src/platform/club/match/MatchTabs.tsx": "export const MatchTabs = () => null;\n",
    "packages/ui/src/platform/club/CoreMatchViews.tsx": [
      'import { MatchTabs } from "./match/MatchTabs";',
      'import { liveState } from "../live/live-store";',
      'import { sharedFn } from "../shared-helper";',
      "export function CoreMatchViews() { return { MatchTabs, liveState, sharedFn }; }",
      "export { MatchTabs };",
    ].join("\n"),
    "packages/ui/src/platform/club/home/HomeView.tsx": [
      "export type HomeType = string;",
      'import { MatchTabs } from "../match/MatchTabs";',
      'import type { PubType } from "../../public/Landing";',
      "export const HomeView = (p: PubType | null) => ({ MatchTabs, p });",
    ].join("\n"),
    "packages/ui/src/platform/club/ClubCross.tsx": [
      'import { Landing } from "../public/Landing";',
      "export const ClubCross = () => Landing;",
    ].join("\n"),
    "packages/ui/src/platform/public/Landing.tsx": [
      "export type PubType = number;",
      'import { Avatar } from "../club/team/PersonAvatar";',
      "export const Landing = () => Avatar;",
    ].join("\n"),
    "packages/ui/src/platform/club/home/ReexportBug.tsx": [
      "export function alpha() { return 1; }",
      'export { MatchTabs } from "../match/MatchTabs";',
    ].join("\n"),
    "packages/ui/src/platform/club/home/HomeView.stories.tsx":
      'import { MatchTabs } from "../match/MatchTabs";\nexport const S = MatchTabs;\n',
    "packages/ui/src/index.ts": 'export * from "./platform/index";\n',
    "packages/ui/src/platform/index.ts": 'export * from "./club/CoreMatchViews";\n',
    "apps/web/src/page-helper.ts": 'export const routeVal = 1;\n',
    "packages/ui/src/platform/club/BadRouteImport.tsx":
      'import { routeVal } from "../../../../../apps/web/src/page-helper";\nexport const r = routeVal;\n',
  });
  try {
    const result = await runLint({ rootDir });
    assert.equal(result.ok, false);
    const layerErrors = result.errors.filter((e) => e.startsWith("[no-layer-violation]"));
    assert.equal(layerErrors.length, 8, layerErrors.join("\n"));
    assertInstructiveDiagnostic(layerErrors[0], "no-layer-violation", "packages/contracts/src/bad.ts", 1);
    assertInstructiveDiagnostic(layerErrors[1], "no-layer-violation", "packages/ui/src/platform/atomic/BadChip.tsx", 1);
    assert.match(layerErrors[1], /3 encontrado\(s\)/);
    assertInstructiveDiagnostic(layerErrors[2], "no-layer-violation", "packages/ui/src/platform/club/BadRouteImport.tsx", 1);
    assertInstructiveDiagnostic(layerErrors[3], "no-layer-violation", "packages/ui/src/platform/club/ClubCross.tsx", 1);
    assertInstructiveDiagnostic(layerErrors[4], "no-layer-violation", "packages/ui/src/platform/club/home/HomeView.tsx", 2);
    assert.match(layerErrors[4], /1 encontrado\(s\)/);
    assertInstructiveDiagnostic(layerErrors[5], "no-layer-violation", "packages/ui/src/platform/club/home/ReexportBug.tsx", 2);
    assert.match(layerErrors[5], /1 encontrado\(s\)/);
    assertInstructiveDiagnostic(layerErrors[6], "no-layer-violation", "packages/ui/src/platform/components/BadShared.tsx", 1);
    assert.match(layerErrors[6], /2 encontrado\(s\)/);
    assertInstructiveDiagnostic(layerErrors[7], "no-layer-violation", "packages/ui/src/platform/public/Landing.tsx", 2);

    const strictSingle = await runLint({
      rootDir,
      strictFiles: ["packages/ui/src/platform/atomic/BadChip.tsx"],
    });
    assert.equal(strictSingle.ok, false);
    assert.equal(strictSingle.errors.filter((e) => e.startsWith("[no-layer-violation]")).length, 1);

    const strictClean = await runLint({
      rootDir,
      strictFiles: ["packages/ui/src/platform/club/CoreMatchViews.tsx"],
    });
    assert.equal(strictClean.ok, true, strictClean.errors.join("\n"));
  } finally {
    rmSync(rootDir, { recursive: true, force: true });
  }
});

test("no-import-cycle detecta ciclos de valor con Tarjan SCC, ignora import type y soporta ratchet y --shrink-baseline", async () => {
  const rootDir = createTempWorkspace({
    "apps/web/src/server/a.ts": 'import { b } from "./b";\nexport const a = () => b;\n',
    "apps/web/src/server/b.ts": 'import { c } from "./c";\nexport const b = () => c;\n',
    "apps/web/src/server/c.ts": 'import { a } from "./a";\nexport const c = () => a;\n',
    "apps/web/src/server/t1.ts": 'import type { T2 } from "./t2";\nexport type T1 = T2 | null;\nexport const v1 = 1;\n',
    "apps/web/src/server/t2.ts": 'import { v1, type T1 } from "./t1";\nexport type T2 = { prev: T1 | null; v: number };\nexport const v2 = v1;\n',
  });
  const baselinePath = join(rootDir, "scripts", "lint-ratchet-baseline.json");
  try {
    mkdirSync(dirname(baselinePath), { recursive: true });
    const initialFail = await runLint({ rootDir });
    assert.equal(initialFail.ok, false);
    const cycleErrors = initialFail.errors.filter((e) => e.startsWith("[no-import-cycle]"));
    assert.equal(cycleErrors.length, 1, cycleErrors.join("\n"));
    assertInstructiveDiagnostic(cycleErrors[0], "no-import-cycle", "apps/web/src/server/a.ts", 1);

    const targeted = await runLint({ rootDir, strictFiles: ["apps/web/src/server/a.ts"] });
    assert.equal(targeted.ok, true, targeted.errors.join("\n"));

    const initRes = runCli(["--root", rootDir, "--init-baseline"]);
    assert.equal(initRes.status, 0, initRes.stderr);
    const cycleKey = "apps/web/src/server/a.ts <-> apps/web/src/server/b.ts <-> apps/web/src/server/c.ts";
    const bl = JSON.parse(readFileSync(baselinePath, "utf8"));
    assert.deepEqual(bl.rules["no-import-cycle"], { [cycleKey]: 1 });

    assert.equal(runCli(["--root", rootDir]).status, 0);

    writeWorkspaceFile(rootDir, "apps/web/src/server/d.ts", 'import { a } from "./a";\nexport const d = () => a;\n');
    writeWorkspaceFile(rootDir, "apps/web/src/server/c.ts", 'import { d } from "./d";\nexport const c = () => d;\n');
    const grownRes = runCli(["--root", rootDir]);
    assert.equal(grownRes.status, 1);
    assert.match(grownRes.stderr, /\[no-import-cycle\] apps\/web\/src\/server\/a\.ts:1/);

    rmSync(join(rootDir, "apps/web/src/server/d.ts"));
    writeWorkspaceFile(rootDir, "apps/web/src/server/c.ts", 'export const c = () => 3;\n');
    const shrinkRes = runCli(["--root", rootDir, "--shrink-baseline"]);
    assert.equal(shrinkRes.status, 0, shrinkRes.stderr);
    const shrunk = JSON.parse(readFileSync(baselinePath, "utf8"));
    assert.deepEqual(shrunk.rules["no-import-cycle"], {});
  } finally {
    rmSync(rootDir, { recursive: true, force: true });
  }
});

test("no-sofascore-symbol-in-public bloquea símbolos Sofascore* solo en public/**/*.tsx", async () => {
  const rootDir = createTempWorkspace({
    "packages/ui/src/platform/public/BadPublic.tsx": [
      'import { SofascoreCard } from "../../components/ui/primitives";',
      "export const BadPublic = () => <SofascoreCard />;",
    ].join("\n"),
    "packages/ui/src/platform/public/GoodPublic.tsx": [
      'import { EditorialCard } from "../../components/ui/primitives";',
      "export const GoodPublic = () => <EditorialCard />;",
    ].join("\n"),
    "packages/ui/src/platform/public/Demo.stories.tsx":
      'import { SofascoreKpiStrip } from "../../components/ui/primitives";\nexport const S = SofascoreKpiStrip;\n',
    "packages/ui/src/platform/club/ClubView.tsx":
      'import { SofascoreCard } from "../../components/ui/primitives";\nexport const C = SofascoreCard;\n',
  });
  try {
    const result = await runLint({ rootDir });
    const sofaErrors = result.errors.filter((e) => e.startsWith("[no-sofascore-symbol-in-public]"));
    assert.equal(sofaErrors.length, 1, sofaErrors.join("\n"));
    assertInstructiveDiagnostic(
      sofaErrors[0],
      "no-sofascore-symbol-in-public",
      "packages/ui/src/platform/public/BadPublic.tsx",
      1,
    );
    assert.match(sofaErrors[0], /2 encontrado\(s\)/);
  } finally {
    rmSync(rootDir, { recursive: true, force: true });
  }
});

test("no-window-in-usestate-init bloquea window/localStorage/sessionStorage en inicializadores useState", async () => {
  const rootDir = createTempWorkspace({
    "packages/ui/src/platform/club/BadHydration.tsx": [
      "export function BadHydration() {",
      '  const a = useState(() => (typeof window === "undefined" ? null : "x"));',
      '  const b = useState<() => string>(() => localStorage.getItem("k") ?? "");',
      '  const c = React.useState(sessionStorage.getItem("s"));',
      '  const d = useState(() => window.localStorage.getItem("w"));',
      "  return [a, b, c, d];",
      "}",
    ].join("\n"),
    "packages/ui/src/platform/club/GoodHydration.tsx": [
      "export function GoodHydration(initial: string | null) {",
      "  const a = useState<string | null>(initial);",
      '  const b = useState("localStorage");',
      "  return [a, b];",
      "}",
    ].join("\n"),
    "packages/ui/src/platform/club/Hydration.test.tsx":
      'export const t = () => useState(() => localStorage.getItem("k"));\n',
  });
  try {
    const result = await runLint({ rootDir });
    const hits = result.errors.filter((e) => e.startsWith("[no-window-in-usestate-init]"));
    assert.equal(hits.length, 1, hits.join("\n"));
    assertInstructiveDiagnostic(
      hits[0],
      "no-window-in-usestate-init",
      "packages/ui/src/platform/club/BadHydration.tsx",
      2,
    );
    assert.match(hits[0], /4 encontrado\(s\)/);
  } finally {
    rmSync(rootDir, { recursive: true, force: true });
  }
});

test("no-unpinned-intl-datetime exige timeZone y rechaza hour12: false permitiendo resolvedOptions y variables", async () => {
  const rootDir = createTempWorkspace({
    "packages/ui/src/platform/bad-intl.ts": [
      'export const a = new Intl.DateTimeFormat("es-MX");',
      'export const b = (d: Date) => d.toLocaleDateString("es-MX");',
      'export const c = (d: Date) => d.toLocaleTimeString("es-MX", undefined);',
      'export const e = new Intl.DateTimeFormat("es-MX", { day: "numeric" });',
      'export const f = new Intl.DateTimeFormat("es-MX", { timeZoneName: "short" });',
      'export const g = new Intl.DateTimeFormat("es-MX", { timeZone: "UTC", hour12: false });',
      'export const h = (d: Date) => d.toLocaleDateString("es-MX", { day: "numeric" } as const);',
    ].join("\n"),
    "packages/ui/src/platform/good-intl.ts": [
      'export const a = new Intl.DateTimeFormat("es-MX", { timeZone: "America/Mexico_City", hourCycle: "h23" });',
      'export const b = (timeZone: string) => new Intl.DateTimeFormat("es-MX", { day: "numeric", timeZone });',
      "export const c = () => Intl.DateTimeFormat().resolvedOptions().timeZone;",
      'export const e = (d: Date, opts: Intl.DateTimeFormatOptions) => d.toLocaleDateString("es-MX", opts);',
      'export const f = (d: Date) => d.toLocaleDateString("es-MX", { day: "numeric", timeZone: "UTC" } as const);',
    ].join("\n"),
    "packages/ui/src/platform/intl.stories.ts":
      'export const s = new Intl.DateTimeFormat("es-MX", { hour12: false });\n',
  });
  try {
    const result = await runLint({ rootDir });
    const hits = result.errors.filter((e) => e.startsWith("[no-unpinned-intl-datetime]"));
    assert.equal(hits.length, 1, hits.join("\n"));
    assertInstructiveDiagnostic(hits[0], "no-unpinned-intl-datetime", "packages/ui/src/platform/bad-intl.ts", 1);
    assert.match(hits[0], /7 encontrado\(s\)/);
  } finally {
    rmSync(rootDir, { recursive: true, force: true });
  }
});

test("baseline real mantiene las 3 reglas promovidas en 0, 1 ciclo congelado y 754 comentarios heredados", () => {
  const baselinePath = join(REPO_ROOT, "scripts", "lint-ratchet-baseline.json");
  const baseline = JSON.parse(readFileSync(baselinePath, "utf8"));
  for (const rule of [
    "no-sofascore-symbol-in-public",
    "no-window-in-usestate-init",
    "no-unpinned-intl-datetime",
  ]) {
    assert.deepEqual(baseline.rules[rule], {}, `${rule} debe permanecer en 0 global`);
  }
  assert.deepEqual(baseline.rules["no-import-cycle"], {
    "apps/web/src/server/auth.ts <-> apps/web/src/server/request-security.ts <-> apps/web/src/server/session-user.ts": 1,
  });
  const commentEntries = Object.values(baseline.rules["no-prod-comments"]);
  assert.equal(commentEntries.length, 10);
  assert.equal(
    commentEntries.reduce((acc, n) => acc + n, 0),
    754,
  );
  const layerEntries = Object.entries(baseline.rules["no-layer-violation"]);
  assert.ok(layerEntries.length > 0);
  for (const [, count] of layerEntries) {
    assert.ok(typeof count === "number" && Number.isInteger(count) && count > 0);
  }
});

test("no-forbidden-math-jargon cubre los 12 términos de ADR-064 en JSX, atributos visibles, servidor y correos sin falsos positivos internos", async () => {
  const rootDir = createTempWorkspace({
    "packages/ui/src/VoiceBad.tsx": [
      "export const BadJsx = () => (",
      '  <section title="Error ECE y Brier" aria-label={`Cálculo Poisson ${1}`}>',
      "    <span>Motor Spacetime</span>",
      "    <p>log-loss, Elo, Monte Carlo, Dixon-Coles, pick seguro</p>",
      "  </section>",
      ");",
      'export const betaLabel = "Beta(a, b)";',
    ].join("\n"),
    "apps/web/src/server/voice-copy.ts": [
      'export const serverReason = "Estimado con Poisson y Dixon-Coles";',
    ].join("\n"),
    "packages/emails/src/voice-mail.tsx": [
      "export const Mail = () => <p>Pick seguro de Spacetime</p>;",
    ].join("\n"),
    "packages/ui/src/VoiceSafe.tsx": [
      "import {",
      "  SPACETIME_ENGINES,",
      '} from "./spacetime-catalog";',
      'type Origin = "Spacetime Suite" | "spacetime-v5.1";',
      'const item = { id: "ece", key: "brier", engineName: "PitchLab Spacetime v6.0", origin: "Spacetime Suite" as Origin };',
      "let resolvedEngineName = item.engineName;",
      'resolvedEngineName = "Spacetime Props v6.0";',
      `${LINE_CMT} Spacetime ECE Brier log-loss Elo Monte Carlo Poisson Dixon-Coles pick seguro`,
      "export const sanitize = /\\b(?:spacetime|ece|brier|poisson|dixon-coles)\\b/i;",
      "export const Safe = ({ onOriginChange }: { onOriginChange: (o: Origin) => void }) => (",
      '  <div className="pl-scr-spacetime-line" data-odds-spacetime-anchored="v5.1">',
      '    <DataTable<Row> title="Resumen">',
      "      Modelo ofrece varias veces cielo y elogio sin jerga.",
      "    </DataTable>",
      '    <button aria-pressed={item.origin === "Spacetime Suite"} onClick={() => onOriginChange("Spacetime Suite")}>',
      "      {resolvedEngineName ? SPACETIME_ENGINES.length : 0}",
      "    </button>",
      "  </div>",
      ");",
    ].join("\n"),
    "apps/web/src/server/voice-safe.ts": [
      'import { join } from "node:path";',
      'export const dir = join("packages", "spacetime", "data");',
      'export const err = () => new Error(`Unable to locate @pitchlab/spacetime/data (${dir})`);',
    ].join("\n"),
  });
  try {
    const result = await runLint({ rootDir });
    assert.equal(result.ok, false);
    const hits = result.errors.filter((e) => e.startsWith("[no-forbidden-math-jargon]"));
    assert.equal(hits.length, 14, hits.join("\n"));
    assert.ok(
      hits.some((e) => e.includes("packages/ui/src/VoiceBad.tsx:3") && e.includes("(Spacetime)") && e.includes("publicEngineLabel") && e.includes("ADR-064")),
      hits.join("\n"),
    );
    assert.ok(
      hits.some((e) => e.includes("apps/web/src/server/voice-copy.ts:1") && e.includes("(Poisson)")),
      hits.join("\n"),
    );
    assert.ok(
      hits.some((e) => e.includes("apps/web/src/server/voice-copy.ts:1") && e.includes("(Dixon-Coles)")),
      hits.join("\n"),
    );
    assert.ok(
      hits.some((e) => e.includes("packages/emails/src/voice-mail.tsx:1") && e.includes("(Pick seguro)")),
      hits.join("\n"),
    );
    assert.ok(
      hits.every((e) => !e.includes("VoiceSafe.tsx") && !e.includes("voice-safe.ts")),
      hits.join("\n"),
    );
  } finally {
    rmSync(rootDir, { recursive: true, force: true });
  }
});

test("no-css-jank bloquea curvas cubic-bezier con rebote, ease-in y cubic-bezier literales en apps/web/app/*.css (ADR-065)", async () => {
  const rootDir = createTempWorkspace({
    "apps/web/app/bad-motion.css": [
      ".bouncy { animation: pop 220ms cubic-bezier(0.34, 1.56, 0.64, 1); }",
      ".literal { transition: transform 180ms cubic-bezier(0.22, 1, 0.36, 1); }",
      ".sluggish { transition: opacity 180ms ease-in; }",
      ".sluggish-fn { animation-timing-function: ease-in; }",
    ].join("\n"),
    "packages/ui/src/BounceWidget.ts": [
      'export const bad = "transform 220ms cubic-bezier(0.34, 1.56, 0.64, 1)";',
      'export const negBounce = "transform 220ms cubic-bezier(0.3, -0.2, 0.5, 1)";',
    ].join("\n"),
    "apps/web/app/good-motion.css": [
      ".ok {",
      "  transition: transform 180ms var(--ease-out), opacity 160ms ease-in-out;",
      "  animation-timing-function: var(--ease-drawer);",
      "}",
      ".ease-in-class { color: var(--pl-text); }",
    ].join("\n"),
    "packages/ui/src/BounceWidget.stories.tsx":
      'export const Story = () => <div style={{ transition: "transform 200ms cubic-bezier(0.34, 1.56, 0.64, 1)" }} />;\n',
    "apps/web/app/legacy-d1-storybook.css":
      ".legacy { transition: transform 180ms cubic-bezier(0.34, 1.56, 0.64, 1); animation-timing-function: ease-in; }\n",
  });
  try {
    const result = await runLint({ rootDir });
    assert.equal(result.ok, false);
    const hits = result.errors.filter((e) => e.startsWith("[no-css-jank]"));
    assert.equal(hits.length, 6, hits.join("\n"));
    assertInstructiveDiagnostic(hits[0], "no-css-jank", "apps/web/app/bad-motion.css", 1);
    assert.ok(hits[0].includes("rebote") && hits[0].includes("ADR-065"), hits[0]);
    assertInstructiveDiagnostic(hits[1], "no-css-jank", "apps/web/app/bad-motion.css", 2);
    assert.ok(hits[1].includes("literal") && hits[1].includes("ADR-065"), hits[1]);
    assertInstructiveDiagnostic(hits[2], "no-css-jank", "apps/web/app/bad-motion.css", 3);
    assert.ok(hits[2].includes("ease-in") && hits[2].includes("ADR-065"), hits[2]);
    assertInstructiveDiagnostic(hits[3], "no-css-jank", "apps/web/app/bad-motion.css", 4);
    assert.ok(hits[3].includes("ease-in") && hits[3].includes("ADR-065"), hits[3]);
    assertInstructiveDiagnostic(hits[4], "no-css-jank", "packages/ui/src/BounceWidget.ts", 1);
    assertInstructiveDiagnostic(hits[5], "no-css-jank", "packages/ui/src/BounceWidget.ts", 2);
    assert.ok(
      hits.every((e) => !e.includes("good-motion.css") && !e.includes("BounceWidget.stories.tsx") && !e.includes("legacy-d1-storybook.css")),
      hits.join("\n"),
    );
  } finally {
    rmSync(rootDir, { recursive: true, force: true });
  }
});

test("el propio scripts/lint-codebase.mjs pasa en modo --strict-files con cero deuda y los tests tienen cero comentarios", () => {
  const selfCheck = runCli(["--strict-files", "scripts/lint-codebase.mjs"]);
  assert.equal(selfCheck.status, 0, selfCheck.stderr);
  assert.match(selfCheck.stdout, /OK \[lint-codebase\]/);

  const testSource = readFileSync(join(REPO_ROOT, "scripts", "tests", "lint-codebase.test.mjs"), "utf8");
  assert.deepEqual(scanSource(testSource, false).commentLines, []);
});
