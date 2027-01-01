/**
 * Fallback de imagem sem armazenamento: quando o upload (Cloudinary) é
 * recusado — ex.: conta em revisão — a imagem é comprimida no navegador e
 * salva como data URL dentro do próprio config da presell, para o dex não
 * ficar sem foto. Quando o armazenamento voltar, o caminho normal continua
 * sendo tentado primeiro.
 */

/** Teto do arquivo comprimido (bytes binários, antes do base64). */
export const MAX_FALLBACK_IMAGE_BYTES = 750_000;

export function fitDimensions(width: number, height: number, maxDimension: number): { width: number; height: number } {
  const scale = Math.min(1, maxDimension / Math.max(width, height));
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

/** Bytes binários aproximados de uma data URL base64. */
export function dataUrlByteSize(dataUrl: string): number {
  const base64 = dataUrl.slice(dataUrl.indexOf(",") + 1);
  const padding = base64.endsWith("==") ? 2 : base64.endsWith("=") ? 1 : 0;
  return Math.floor((base64.length * 3) / 4) - padding;
}

export type ImageUploadResult = { url: string; fallback: boolean };

/**
 * Tenta o upload normal; se ele falhar, comprime e devolve data URL.
 * Lança erro claro se nem o fallback couber no limite.
 */
export async function uploadImageWithFallback(
  file: File,
  upload: () => Promise<string>,
  maxDimension = 1600,
): Promise<ImageUploadResult> {
  try {
    return { url: await upload(), fallback: false };
  } catch (uploadError) {
    const dataUrl = await compressImageToDataUrl(file, maxDimension).catch(() => null);
    if (!dataUrl) {
      const reason = uploadError instanceof Error ? uploadError.message : "o armazenamento recusou o envio";
      throw new Error(`Não deu para enviar nem salvar na página: ${reason}. Tente uma foto menor (JPG) ou de novo em instantes.`);
    }
    return { url: dataUrl, fallback: true };
  }
}

/** Redimensiona/comprime até caber em MAX_FALLBACK_IMAGE_BYTES; null se não couber. */
export async function compressImageToDataUrl(file: File, maxDimension = 1600): Promise<string | null> {
  const bitmap = await createImageBitmap(file);
  try {
    let dimension = maxDimension;
    for (let attempt = 0; attempt < 6; attempt++) {
      const { width, height } = fitDimensions(bitmap.width, bitmap.height, dimension);
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const context = canvas.getContext("2d");
      if (!context) return null;
      context.drawImage(bitmap, 0, 0, width, height);
      for (const quality of [0.85, 0.7, 0.55, 0.4]) {
        const dataUrl = canvas.toDataURL("image/webp", quality);
        // Navegador sem WebP no canvas devolve PNG (maior); tenta JPEG também.
        const candidate = dataUrl.startsWith("data:image/webp") ? dataUrl : canvas.toDataURL("image/jpeg", quality);
        if (dataUrlByteSize(candidate) <= MAX_FALLBACK_IMAGE_BYTES) return candidate;
      }
      dimension = Math.round(dimension * 0.7);
    }
    return null;
  } finally {
    bitmap.close();
  }
}

export const FALLBACK_SAVED_MESSAGE = "Armazenamento recusou o envio; foto salva na própria página.";
