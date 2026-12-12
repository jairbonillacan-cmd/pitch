import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import test from "node:test";

test("cada página y handler del App Router figura en el mapa publicado", () => {
  const root = fileURLToPath(new URL("../../apps/web/app/", import.meta.url));
  const map = readFileSync(new URL("../../docs/architecture/ROUTE_MAP.md", import.meta.url), "utf8");
  const paths = readdirSync(root, { recursive: true })
    .map((file) => file.replaceAll("\\", "/"))
    .filter((file) => /(^|\/)(page\.tsx|route\.ts)$/.test(file))
    .map((file) => "/" + file.split("/").slice(0, -1).filter((part) => !part.startsWith("(") && !part.startsWith("@")).join("/"));
  const missing = paths.filter((path) => !map.includes("`" + path + "`"));
  assert.deepEqual(missing, []);
  const count = paths.filter((path) => path.startsWith("/api/")).length;
  assert.ok(map.includes("`" + count + "` rutas"), "Actualizar el recuento de API en ROUTE_MAP");
});
