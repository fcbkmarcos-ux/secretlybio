import { describe, expect, it, vi } from "vitest";
import { createDefaultPresellConfig, isImageDataUrl, presellConfigSchema } from "@shared/presell";
import { dataUrlByteSize, fitDimensions, uploadImageWithFallback } from "./image-fallback";

const tinyPng = "data:image/png;base64,iVBORw0KGgo=";

describe("fallback de imagem sem armazenamento", () => {
  it("fitDimensions reduz mantendo proporção e não amplia", () => {
    expect(fitDimensions(4000, 3000, 1600)).toEqual({ width: 1600, height: 1200 });
    expect(fitDimensions(800, 600, 1600)).toEqual({ width: 800, height: 600 });
  });

  it("dataUrlByteSize estima bytes binários", () => {
    expect(dataUrlByteSize(tinyPng)).toBe(8);
  });

  it("upload normal que funciona não usa fallback", async () => {
    const result = await uploadImageWithFallback(new File(["x"], "a.jpg"), async () => "https://res.cloudinary.com/x/a.jpg");
    expect(result).toEqual({ url: "https://res.cloudinary.com/x/a.jpg", fallback: false });
  });

  it("upload recusado e compressão impossível gera erro claro", async () => {
    // Ambiente de teste não tem createImageBitmap/canvas: compressão falha
    // e o erro final explica, sem fingir que salvou.
    vi.stubGlobal("createImageBitmap", vi.fn().mockRejectedValue(new Error("sem bitmap")));
    await expect(uploadImageWithFallback(new File(["x"], "a.jpg"), async () => { throw new Error("action is disabled"); }))
      .rejects.toThrow(/Não deu para enviar nem salvar na página: action is disabled/);
    vi.unstubAllGlobals();
  });

  it("schema aceita data URL de imagem no avatar e no destaque, rejeita data não-imagem e gigante", () => {
    const config = createDefaultPresellConfig();
    config.profile.avatar.url = tinyPng;
    if (config.highlights[0]) config.highlights[0].imageUrl = tinyPng;
    expect(() => presellConfigSchema.parse(config)).not.toThrow();

    const bad = createDefaultPresellConfig();
    bad.profile.avatar.url = "data:text/html;base64,PHNjcmlwdD4=";
    expect(() => presellConfigSchema.parse(bad)).toThrow();

    expect(isImageDataUrl(`data:image/jpeg;base64,${"A".repeat(1_000_001)}`)).toBe(false);
    expect(isImageDataUrl(tinyPng)).toBe(true);
  });
});
