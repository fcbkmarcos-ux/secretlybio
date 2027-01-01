// Cálculos puros do enquadramento de imagem (MediaPicker).
// Posição salva é 0–100 (50 = centro); na tela mostramos -50…+50.

export type MediaTransform = {
  imagePositionX: number; imagePositionY: number; imageZoom: number;
  imageRotation: number; imageFlipX: boolean; imageFlipY: boolean;
  imageFitMode: "fill" | "fit" | "free";
};

export const clampMedia = (value: number, min: number, max: number) =>
  Math.min(max, Math.max(min, value));

export const roundStep = (value: number, step: number) => {
  const decimals = step >= 1 ? 0 : step >= 0.1 ? 1 : 2;
  return Number(value.toFixed(decimals));
};

/** Passo fino no clique; Shift = passo grande (10×). */
export const stepDelta = (step: number, direction: 1 | -1, shift: boolean) =>
  direction * step * (shift ? 10 : 1);

export const steppedValue = (value: number, step: number, direction: 1 | -1, shift: boolean, min: number, max: number) =>
  roundStep(clampMedia(value + stepDelta(step, direction, shift), min, max), step);

/** Setas do teclado: 0,1% por toque, Shift = 1%. Retorna patch de posição. */
export function arrowPatch(key: string, shift: boolean, x: number, y: number): Partial<MediaTransform> | null {
  const delta = shift ? 1 : 0.1;
  // Seta pra direita empurra a foto pra direita = posição X diminui no object-position.
  if (key === "ArrowRight") return { imagePositionX: roundStep(clampMedia(x - delta, 0, 100), 0.1) };
  if (key === "ArrowLeft") return { imagePositionX: roundStep(clampMedia(x + delta, 0, 100), 0.1) };
  if (key === "ArrowDown") return { imagePositionY: roundStep(clampMedia(y - delta, 0, 100), 0.1) };
  if (key === "ArrowUp") return { imagePositionY: roundStep(clampMedia(y + delta, 0, 100), 0.1) };
  return null;
}

/**
 * Zoom fino com a roda mantendo o ponto sob o cursor: ao aproximar,
 * a posição anda na direção do cursor proporcionalmente ao ganho de zoom.
 * cursorX/cursorY em 0–1 dentro do palco.
 */
export function wheelZoomPatch(zoom: number, x: number, y: number, cursorX: number, cursorY: number, zoomIn: boolean, shift: boolean): Partial<MediaTransform> {
  const factor = zoomIn ? (shift ? 1.1 : 1.02) : (shift ? 1 / 1.1 : 1 / 1.02);
  const nextZoom = roundStep(clampMedia(zoom * factor, 0.1, 5), 0.01);
  const gain = nextZoom / zoom - 1;
  return {
    imageZoom: nextZoom,
    imagePositionX: roundStep(clampMedia(x + (cursorX * 100 - x) * gain, 0, 100), 0.1),
    imagePositionY: roundStep(clampMedia(y + (cursorY * 100 - y) * gain, 0, 100), 0.1),
  };
}

export const ASPECT_PRESETS = [
  { id: "livre", label: "Livre", ratio: null },
  { id: "1:1", label: "1:1", ratio: 1 },
  { id: "3:4", label: "3:4", ratio: 3 / 4 },
  { id: "4:5", label: "4:5", ratio: 4 / 5 },
  { id: "9:16", label: "9:16", ratio: 9 / 16 },
  { id: "16:9", label: "16:9", ratio: 16 / 9 },
] as const;

export const POSITION_PRESETS = [
  { id: "topo", label: "Topo", imagePositionY: 0 },
  { id: "centro", label: "Centro", imagePositionY: 50 },
  { id: "base", label: "Base", imagePositionY: 100 },
] as const;

/**
 * Qualidade estimada: quantos pixels da foto original sobram para preencher
 * o alvo no zoom atual. >=100% = nítido; abaixo, começa a borrar.
 */
export function qualityEstimate(naturalWidth: number, naturalHeight: number, targetWidth: number, targetHeight: number, zoom: number): { percent: number; label: string } | null {
  if (!naturalWidth || !naturalHeight || !targetWidth || !targetHeight) return null;
  const coverScale = Math.max(targetWidth / naturalWidth, targetHeight / naturalHeight);
  const percent = Math.round(100 / (coverScale * Math.max(zoom, 0.1)));
  const label = percent >= 150 ? "excelente" : percent >= 100 ? "nítida" : percent >= 70 ? "boa" : percent >= 45 ? "suave" : "borrada";
  return { percent, label };
}

export const sameTransform = (a: MediaTransform, b: MediaTransform) =>
  a.imagePositionX === b.imagePositionX && a.imagePositionY === b.imagePositionY &&
  a.imageZoom === b.imageZoom && a.imageRotation === b.imageRotation &&
  a.imageFlipX === b.imageFlipX && a.imageFlipY === b.imageFlipY && a.imageFitMode === b.imageFitMode;

export const DEFAULT_TRANSFORM: MediaTransform = {
  imagePositionX: 50, imagePositionY: 50, imageZoom: 1, imageRotation: 0,
  imageFlipX: false, imageFlipY: false, imageFitMode: "fill",
};

/** Lê o enquadramento de um objeto do config pelo prefixo dos campos
 * (image, video, cover, backgroundVideo, iconImage, backgroundImage).
 * Campo ausente (config antigo) cai no padrão = comportamento atual. */
export function transformFrom(source: Record<string, unknown> | object, prefix: string): MediaTransform {
  const record = source as Record<string, unknown>;
  const num = (key: string, fallback: number) =>
    typeof record[key] === "number" && Number.isFinite(record[key]) ? record[key] as number : fallback;
  const fit = record[`${prefix}FitMode`];
  return {
    imagePositionX: num(`${prefix}PositionX`, 50),
    imagePositionY: num(`${prefix}PositionY`, 50),
    imageZoom: num(`${prefix}Zoom`, 1),
    imageRotation: num(`${prefix}Rotation`, 0),
    imageFlipX: record[`${prefix}FlipX`] === true,
    imageFlipY: record[`${prefix}FlipY`] === true,
    imageFitMode: fit === "fit" || fit === "free" ? fit : "fill",
  };
}

/** Converte um patch do editor (image*) para os campos do prefixo no config. */
export function transformPatch(prefix: string, patch: Partial<MediaTransform>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  if (patch.imagePositionX !== undefined) out[`${prefix}PositionX`] = patch.imagePositionX;
  if (patch.imagePositionY !== undefined) out[`${prefix}PositionY`] = patch.imagePositionY;
  if (patch.imageZoom !== undefined) out[`${prefix}Zoom`] = patch.imageZoom;
  if (patch.imageRotation !== undefined) out[`${prefix}Rotation`] = patch.imageRotation;
  if (patch.imageFlipX !== undefined) out[`${prefix}FlipX`] = patch.imageFlipX;
  if (patch.imageFlipY !== undefined) out[`${prefix}FlipY`] = patch.imageFlipY;
  if (patch.imageFitMode !== undefined) out[`${prefix}FitMode`] = patch.imageFitMode;
  return out;
}

/**
 * Estilo de exibição do enquadramento na página pública/prévia.
 * Zoom mínimo 1 no modo preencher: foto sempre cobre a área, sem expor
 * fundo vazio (lição do card do destaque). Posição via objectPosition.
 */
export function mediaTransformStyle(transform: MediaTransform, filter?: string): {
  objectFit: "cover" | "contain"; objectPosition: string; transform: string;
  transformOrigin: string; filter?: string;
} {
  const zoom = transform.imageFitMode === "fit" ? transform.imageZoom : Math.max(1, transform.imageZoom);
  return {
    objectFit: transform.imageFitMode === "fit" ? "contain" : "cover",
    objectPosition: `${transform.imagePositionX}% ${transform.imagePositionY}%`,
    transform: `scale(${zoom}) rotate(${transform.imageRotation}deg) scaleX(${transform.imageFlipX ? -1 : 1}) scaleY(${transform.imageFlipY ? -1 : 1})`,
    transformOrigin: `${transform.imagePositionX}% ${transform.imagePositionY}%`,
    ...(filter ? { filter } : {}),
  };
}
