import { describe, expect, it } from "vitest";
import { ALL_COUNTRIES, DARK_PALETTES, LIGHT_PALETTES, MODELS, NAME_FONTS, TEXT_FONTS } from "../shared/appearance-data";
import { buttonDestination, createDefaultPresellConfig, presellConfigSchema, type PresellButton } from "../shared/presell";

function button(patch: Partial<PresellButton>): PresellButton {
  const base = createDefaultPresellConfig();
  return {
    id: "b1", internalName: "Teste", title: "Teste", description: "", url: "https://example.com",
    destinationType: "link", telegramUsername: "", emailAddress: "", phoneNumber: "", copyText: "",
    robotUsername: "", whatsappNumber: "", whatsappMessage: "", checkoutUrl: "",
    visibleFrom: "any", showFrom: "", showUntil: "", icon: "arrow", iconMode: "library",
    iconNetwork: "telegram", iconUrl: "", layout: "line", imageUrl: "", iconPosition: "left", cardBlur: 0,
    enabled: true, visible: true, openInNewTab: true, inheritGlobalBackground: false,
    featured: false, autoClick: false, autoClickSeconds: 5,
    style: {
      backgroundType: "solid", backgroundColor: base.appearance.buttonColor,
      gradientStart: base.appearance.accent, gradientEnd: base.appearance.accent2,
      textColor: "#ffffff", width: "full", height: 52, fontSize: 14, fontWeight: 700,
      borderRadius: 14, borderColor: base.appearance.borderColor, borderWidth: 1,
      shadow: 10, glow: 0, animation: "none", marginTop: 0, marginBottom: 0,
    },
    ...patch,
  };
}

describe("listas exatas do visual aprovado", () => {
  it("48 modelos na ordem capturada", () => {
    expect(MODELS).toHaveLength(48);
    expect(MODELS[0][0]).toBe("Padaria");
    expect(MODELS[47][0]).toBe("Horta");
    expect(MODELS.map(m => m[0]).slice(0, 5)).toEqual(["Padaria", "Palco", "Pôr do sol", "Brechó", "Maré"]);
  });
  it("paletas Escuras 17 e Claras 14 com nomes exatos", () => {
    expect(DARK_PALETTES.map(p => p[1])).toEqual(["Preto", "Preto total", "Cinza", "Meia-noite", "Violeta", "Vinho", "Rosa", "Oceano", "Esmeralda", "Âmbar", "Preto e branco", "Grafite", "Floresta", "Cereja", "Ouro", "Petróleo", "Anil"]);
    expect(LIGHT_PALETTES.map(p => p[1])).toEqual(["Branco", "Branco total", "Areia", "Neve", "Céu", "Blush", "Menta", "Sol", "Lilás", "Pêssego", "Nuvem", "Limão", "Coral", "Água"]);
  });
  it("fontes 24 no nome e 17 no texto", () => {
    expect(NAME_FONTS).toHaveLength(24);
    expect(TEXT_FONTS).toHaveLength(17);
    expect(NAME_FONTS[23]).toBe("Permanent Marker");
    expect(TEXT_FONTS[16]).toBe("Fraunces");
  });
  it("paises completos com atalhos por regiao na referencia", () => {
    expect(ALL_COUNTRIES.length).toBeGreaterThan(240);
    expect(ALL_COUNTRIES).toContain("Brasil");
  });
});

describe("destinos presell sem bot/pagamento", () => {
  it("telegram, email, telefone e copiar", () => {
    expect(buttonDestination(button({ destinationType: "telegram", telegramUsername: "@secreto_free" }))).toBe("https://t.me/secreto_free");
    expect(buttonDestination(button({ destinationType: "email", emailAddress: "a@b.com" }))).toBe("mailto:a@b.com");
    expect(buttonDestination(button({ destinationType: "phone", phoneNumber: "+55 11 99999-9999" }))).toBe("tel:+5511999999999");
    expect(buttonDestination(button({ destinationType: "copy", copyText: "CUPOM" }))).toBe("#copiar");
  });
  it("legado robo/checkout nao quebra e vira link salvo", () => {
    expect(buttonDestination(button({ destinationType: "robot", robotUsername: "@Acesso_topicos_bot" }))).toBe("https://t.me/Acesso_topicos_bot");
    expect(buttonDestination(button({ destinationType: "checkout", checkoutUrl: "https://example.com/pagar" }))).toBe("https://example.com/pagar");
  });
  it("config antiga sem campos novos continua valida", () => {
    const config = createDefaultPresellConfig() as unknown as Record<string, unknown>;
    const seo = { ...(config.seo as Record<string, unknown>) };
    delete seo.tiktokPixelId;
    const parsed = presellConfigSchema.parse({ ...config, seo });
    expect(parsed.seo.tiktokPixelId).toBe("");
  });
});
