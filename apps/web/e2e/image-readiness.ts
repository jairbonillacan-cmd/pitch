import { expect } from "@playwright/test";

export async function inspectAfterImageLoad<T extends { brokenImages: readonly { readonly complete: boolean }[] }>(
  inspect: () => Promise<T>,
  label: string,
  timeout = 5_000,
): Promise<T> {
  let report = await inspect();
  if (report.brokenImages.some((image) => !image.complete)) {
    await expect.poll(async () => {
      report = await inspect();
      return report.brokenImages.filter((image) => !image.complete);
    }, { message: `Imágenes pendientes de carga o respaldo en ${label}`, timeout }).toEqual([]);
  }
  return report;
}
