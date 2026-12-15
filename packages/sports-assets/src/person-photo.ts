export const BZZOIRO_IMAGE_BASE_URL = "https://sports.bzzoiro.com/img";

export function resolvePersonPhotoUrl(photoKey?: string | null): string | null {
  const raw = photoKey?.trim();
  if (!raw) return null;
  const playerMatch = /^pl-p:(\d{1,12})$/.exec(raw);
  if (playerMatch) {
    return `${BZZOIRO_IMAGE_BASE_URL}/player/${playerMatch[1]}/`;
  }
  const managerMatch = /^pl-m:(\d{1,12})$/.exec(raw);
  if (managerMatch) {
    return `${BZZOIRO_IMAGE_BASE_URL}/manager/${managerMatch[1]}/`;
  }
  if (/^\/brand\/official\/coaches\/[a-z0-9-]+\/[a-z0-9-]+\.(webp|png|jpg)$/.test(raw)) {
    return raw;
  }
  try {
    const parsed = new URL(raw);
    if (
      parsed.protocol === "https:" &&
      parsed.hostname === "sports.bzzoiro.com" &&
      parsed.pathname.startsWith("/img/")
    ) {
      return raw;
    }
  } catch (err) {
    void err;
    return null;
  }
  return null;
}
