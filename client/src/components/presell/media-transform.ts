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
