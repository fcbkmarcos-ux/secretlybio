import { describe, expect, it } from "vitest";
import { createDefaultPresellConfig, normalizeCollectionIds, presellConfigSchema, createTemplateConfig } from "../../shared/presell";

describe("normalizeCollectionIds", () => {
  it("keeps collection IDs unique without changing item order", () => {
    const config = createDefaultPresellConfig();
    config.highlights = [
      { ...config.highlights[0], id: "same" },
      { ...config.highlights[0], id: "same", internalName: "Segundo" },
      { ...config.highlights[0], id: "", internalName: "Terceiro" },
    ];
    const normalized = normalizeCollectionIds(config);
    expect(normalized.highlights.map(item => item.internalName)).toEqual([undefined, "Segundo", "Terceiro"]);
    expect(new Set(normalized.highlights.map(item => item.id)).size).toBe(3);
    expect(normalized.highlights[0].id).toBe("same");
    expect(normalized.highlights[1].id).toBe("same-2");
    expect(normalized.highlights[2].id).toBe("highlight-3");
  });
});

describe("enquadramento em todo o painel (migração segura)", () => {
  it("config antigo sem campos de enquadramento abre com padrão atual", () => {
    const config = createTemplateConfig("infoproduct") as unknown as Record<string, any>;
    // Simula config salvo antes dos campos novos: remove todos eles.
    const strip = (obj: Record<string, any>, prefixes: string[]) => {
      for (const key of Object.keys(obj))
        if (prefixes.some(prefix => key.startsWith(prefix) && /Position|Zoom|Rotation|Flip|FitMode/.test(key))) delete obj[key];
    };
    
    strip(config.buttons[0], ["image", "iconImage"]);
    
    strip(config.highlights[0], ["video"]);
    delete config.highlights[0].galleryTransforms;
    strip(config.appearance, ["cover", "backgroundVideo"]);
    strip(config.seo, ["image"]);
    const parsed = presellConfigSchema.parse(config);
    expect(parsed.buttons[0].imageZoom).toBe(1);
    expect(parsed.buttons[0].iconImagePositionX).toBe(50);
    expect(parsed.highlights[0].videoZoom).toBe(1);
    expect(parsed.highlights[0].galleryTransforms).toEqual([]);
    expect(parsed.appearance.coverFitMode).toBe("fill");
    expect(parsed.appearance.backgroundVideoRotation).toBe(0);
    expect(parsed.seo.imagePositionY).toBe(50);
  });
});
