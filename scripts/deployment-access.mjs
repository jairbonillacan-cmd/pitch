export function deploymentOrigin(raw) {
  const url = URL.canParse(raw) ? new URL(raw) : null;
  if (!url || url.protocol !== "https:" || url.username || url.password ||
    url.pathname !== "/" || url.search || url.hash) {
    throw new Error("Se requiere un origen HTTPS sin ruta, parámetros ni credenciales.");
  }
  return url.origin;
}

export function parseExtraHeader(raw) {
  const separator = raw.indexOf(":");
  if (separator <= 0) return {};
  const name = raw.slice(0, separator).trim().toLowerCase();
  const value = raw.slice(separator + 1).trim();
  if (!/^x-[a-z0-9-]+$/.test(name) || /^x-(forwarded|real-ip|original|rewrite|http-method)/.test(name) ||
    !value || /[^\x20-\x7e]/.test(raw)) return {};
  return { [name]: value };
}

export function deploymentHeaders(base, env) {
  const raw = env.PITCHLAB_AUTOMATION_HEADER;
  const trusted = env.PITCHLAB_AUTOMATION_ORIGIN;
  if (!trusted || deploymentOrigin(base) !== deploymentOrigin(trusted)) return {};
  if (!raw) throw new Error("Falta el acceso al origen de automatización.");
  const headers = parseExtraHeader(raw);
  if (!Object.keys(headers).length) throw new Error("Cabecera de automatización inválida.");
  return headers;
}
