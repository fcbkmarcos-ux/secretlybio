import { describe, expect, it } from "vitest";
import { arrowPatch, qualityEstimate, sameTransform, steppedValue, wheelZoomPatch, type MediaTransform } from "./media-transform";

describe("passos finos com Shift", () => {
  it("zoom anda 0,01 no clique e 0,10 com Shift", () => {
    expect(steppedValue(1, 0.01, 1, false, 0.1, 5)).toBe(1.01);
    expect(steppedValue(1, 0.01, 1, true, 0.1, 5)).toBe(1.1);
    expect(steppedValue(1, 0.01, -1, false, 0.1, 5)).toBe(0.99);
  });
  it("posição anda 0,1% e rotação 0,1° (1 com Shift), respeitando limites", () => {
    expect(steppedValue(-5, 0.1, 1, false, -50, 50)).toBe(-4.9);
    expect(steppedValue(0, 0.1, 1, true, -180, 180)).toBe(1);
    expect(steppedValue(50, 0.1, 1, true, -50, 50)).toBe(50);
    expect(steppedValue(0.1, 0.01, -1, true, 0.1, 5)).toBe(0.1);
  });
});

describe("setas do teclado", () => {
  it("move 0,1% por toque e 1% com Shift, na direção visual da foto", () => {
    expect(arrowPatch("ArrowRight", false, 50, 50)).toEqual({ imagePositionX: 49.9 });
    expect(arrowPatch("ArrowLeft", true, 50, 50)).toEqual({ imagePositionX: 51 });
    expect(arrowPatch("ArrowDown", false, 50, 50)).toEqual({ imagePositionY: 49.9 });
    expect(arrowPatch("ArrowUp", true, 50, 50)).toEqual({ imagePositionY: 51 });
    expect(arrowPatch("a", false, 50, 50)).toBeNull();
  });
  it("não passa de 0–100", () => {
    expect(arrowPatch("ArrowRight", true, 0.5, 50)).toEqual({ imagePositionX: 0 });
  });
});

describe("zoom com roda no ponto do cursor", () => {
  it("aproxima fino (2%) e anda a posição rumo ao cursor", () => {
    const patch = wheelZoomPatch(1, 50, 50, 1, 0, true, false);
    expect(patch.imageZoom).toBe(1.02);
    expect(patch.imagePositionX).toBeGreaterThan(50);
    expect(patch.imagePositionY).toBeLessThan(50);
  });
  it("cursor no centro não desloca; Shift acelera", () => {
    expect(wheelZoomPatch(1, 50, 50, 0.5, 0.5, true, false)).toEqual({ imageZoom: 1.02, imagePositionX: 50, imagePositionY: 50 });
    expect(wheelZoomPatch(1, 50, 50, 0.5, 0.5, true, true).imageZoom).toBe(1.1);
    expect(wheelZoomPatch(1, 50, 50, 0.5, 0.5, false, false).imageZoom).toBe(0.98);
  });
  it("respeita o teto de zoom", () => {
    expect(wheelZoomPatch(5, 50, 50, 0.5, 0.5, true, true).imageZoom).toBe(5);
  });
});

describe("qualidade estimada", () => {
  it("foto grande no alvo = excelente; zoom alto derruba", () => {
    expect(qualityEstimate(1200, 800, 360, 480, 1)?.label).toBe("excelente");
    const zoomed = qualityEstimate(1200, 800, 360, 480, 3);
    expect(zoomed!.percent).toBeLessThan(100);
  });
  it("sem tamanho natural não estima", () => {
    expect(qualityEstimate(0, 0, 360, 480, 1)).toBeNull();
  });
});

describe("sameTransform", () => {
  const base: MediaTransform = { imagePositionX: 50, imagePositionY: 50, imageZoom: 1, imageRotation: 0, imageFlipX: false, imageFlipY: false, imageFitMode: "fill" };
  it("detecta igualdade e diferença", () => {
    expect(sameTransform(base, { ...base })).toBe(true);
    expect(sameTransform(base, { ...base, imageZoom: 1.01 })).toBe(false);
  });
});

import { DEFAULT_TRANSFORM, mediaTransformStyle, transformFrom, transformPatch } from "./media-transform";

describe("enquadramento em todo o painel", () => {
  it("config antigo sem campos cai no padrão (comportamento atual)", () => {
    expect(transformFrom({}, "video")).toEqual(DEFAULT_TRANSFORM);
    expect(transformFrom({ coverZoom: "x", coverFlipX: 1 }, "cover")).toEqual(DEFAULT_TRANSFORM);
  });
  it("lê e grava pelo prefixo de cada área", () => {
    const source = { backgroundVideoPositionX: 20, backgroundVideoZoom: 2, backgroundVideoFlipY: true, backgroundVideoFitMode: "fit" };
    const transform = transformFrom(source, "backgroundVideo");
    expect(transform.imagePositionX).toBe(20);
    expect(transform.imageZoom).toBe(2);
    expect(transform.imageFlipY).toBe(true);
    expect(transform.imageFitMode).toBe("fit");
    expect(transformPatch("backgroundVideo", { imageZoom: 3, imageRotation: 45 }))
      .toEqual({ backgroundVideoZoom: 3, backgroundVideoRotation: 45 });
    expect(transformPatch("iconImage", { imagePositionY: 10 })).toEqual({ iconImagePositionY: 10 });
  });
  it("estilo público nunca expõe fundo vazio no preencher", () => {
    const style = mediaTransformStyle({ ...DEFAULT_TRANSFORM, imageZoom: 0.5, imagePositionX: 20 });
    expect(style.transform).toContain("scale(1)");
    expect(style.objectPosition).toBe("20% 50%");
    const fit = mediaTransformStyle({ ...DEFAULT_TRANSFORM, imageZoom: 0.5, imageFitMode: "fit" }, "blur(4px)");
    expect(fit.objectFit).toBe("contain");
    expect(fit.transform).toContain("scale(0.5)");
    expect(fit.filter).toBe("blur(4px)");
  });
});
