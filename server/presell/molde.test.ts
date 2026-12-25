import { describe, expect, it } from "vitest";
import { applyLinkBehavior, audienceVisible, blockToken, createDefaultPresellConfig, moveBlockToken, orderedBlockTokens, presellConfigSchema } from "../../shared/presell";

describe("molde exato", () => {
  it("página nova nasce Âmbar/vidro/sem sombra/selo âmbar", () => {
    const c = createDefaultPresellConfig();
    expect(c.appearance.backgroundColor).toBe("#171106");
    expect(c.appearance.buttonFill).toBe("glass");
    expect(c.appearance.buttonShadowLevel).toBe("none");
    expect(c.appearance.buttonCornerRadius).toBe(14);
    expect(c.appearance.verifiedColor).toBe("#F59E0B");
  });
  it("ordem única intercalada e compatível com página antiga", () => {
    const c = createDefaultPresellConfig();
    c.buttons = [{ id: "b1" } as never]; c.highlights = [{ id: "h1" } as never];
    c.blocks = [{ id: "k1" } as never];
    expect(orderedBlockTokens(c)).toEqual(["button:b1", "highlight:h1", "block:k1"]);
    c.blockOrder = ["block:k1", "button:b1", "highlight:h1", "button:sumiu"];
    expect(orderedBlockTokens(c)).toEqual(["block:k1", "button:b1", "highlight:h1"]);
    expect(moveBlockToken(c, 0, 2)).toEqual(["button:b1", "highlight:h1", "block:k1"]);
    expect(blockToken("button", "x")).toBe("button:x");
  });
  it("schema aceita config antiga sem blockOrder", () => {
    const raw = JSON.parse(JSON.stringify(createDefaultPresellConfig()));
    delete raw.blockOrder;
    expect(presellConfigSchema.parse(raw).blockOrder).toEqual([]);
  });
  it("switches de comportamento mudam o href de verdade", () => {
    expect(applyLinkBehavior("https://t.me/canal", { openInApp: true, forceBrowser: false })).toBe("tg://resolve?domain=canal");
    expect(applyLinkBehavior("tg://resolve?domain=canal", { openInApp: true, forceBrowser: true })).toBe("https://t.me/canal");
    expect(applyLinkBehavior("https://wa.me/5511999999999?text=oi", { openInApp: true, forceBrowser: false })).toContain("whatsapp://send?phone=5511999999999");
    expect(applyLinkBehavior("https://t.me/canal", { openInApp: false, forceBrowser: false })).toBe("https://t.me/canal");
  });
  it("audience botPassed só com filtro ou preview", () => {
    expect(audienceVisible("botPassed", true, false)).toBe(true);
    expect(audienceVisible("botPassed", false, false)).toBe(false);
    expect(audienceVisible("botPassed", false, true)).toBe(true);
    expect(audienceVisible("all", false, false)).toBe(true);
  });
});
