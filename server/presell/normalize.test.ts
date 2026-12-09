import { describe, expect, it } from "vitest";
import { createDefaultPresellConfig, normalizeCollectionIds } from "../../shared/presell";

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
