import { describe, expect, it, vi } from "vitest";
import { createDefaultPresellConfig, presellConfigSchema, type PresellConfig } from "../../shared/presell";
import {
  applyTranslations, collectTranslatableTexts, detectPageLang,
  missingTranslations, normalizePageLang, textHash,
} from "../../shared/i18n";
import { fillTranslations, protectTokens, restoreTokens, translateText } from "./translate";

const ALL = ["pt-BR", "es", "en", "pt-PT", "fr", "de", "it"] as const;
const detect = (input: Partial<Parameters<typeof detectPageLang>[0]>) => detectPageLang({
  enabledLangs: [...ALL], defaultLang: "pt-BR", fallbackLang: "pt-BR", ...input,
});

function sampleConfig(): PresellConfig {
  const config = createDefaultPresellConfig();
  config.profile.name = "grupinho free";
  config.profile.subtitle = "Acesso grátis, entra no grupinho";
  config.buttons = [{
    ...config.buttons[0],
    id: "btn-1", internalName: "principal", title: "ENTRAR NO GRUPINHO FREE",
    description: "Clique e entre agora", url: "https://t.me/+JuTkmdU5kz83NTAx",
    destinationType: "link", telegramUsername: "", emailAddress: "", phoneNumber: "",
    copyText: "", robotUsername: "", whatsappNumber: "", whatsappMessage: "", checkoutUrl: "",
    visibleFrom: "any", audience: "all", showFrom: "", showUntil: "", icon: "arrow",
    iconMode: "library", iconNetwork: "telegram", iconUrl: "", layout: "line", imageUrl: "",
    imagePositionX: 50, imagePositionY: 50, imageZoom: 1, imageRotation: 0, imageFlipX: false,
    imageFlipY: false, imageFitMode: "fill", iconImagePositionX: 50, iconImagePositionY: 50,
    iconImageZoom: 1, iconImageRotation: 0, iconImageFlipX: false, iconImageFlipY: false,
    iconImageFitMode: "fill", iconPosition: "right", cardBlur: 0, enabled: true, visible: true,
    openInNewTab: true, inheritGlobalBackground: false, featured: false, autoClick: false, autoClickSeconds: 5,
    style: {
      backgroundType: "solid", backgroundColor: "#10B981", gradientStart: "#10B981", gradientEnd: "#10B981",
      textColor: "#FFFFFF", width: "full", height: 52, fontSize: 14, fontWeight: 800, borderRadius: 12,
      borderColor: "#10B981", borderWidth: 1, shadow: 16, glow: 12, animation: "none", marginTop: 0, marginBottom: 0,
    },
  } as PresellConfig["buttons"][number]];
  config.highlights = [{
    id: "hl-1", internalName: "previas", title: "Destaques", category: "", description: "veja tudo aqui",
    imageUrl: "", destination: "https://t.me/+JuTkmdU5kz83NTAx", label: "", enabled: true, visible: true,
    imagePositionX: 50, imagePositionY: 50, imageZoom: 1, imageRotation: 0, imageFlipX: false,
    imageFlipY: false, imageFitMode: "fill", customAspectRatio: 1.5, inheritGlobalBorderColor: false,
    width: 360, height: 480, aspectRatio: "3:4", shape: "card", borderColor: "#27272A", borderWidth: 1,
    borderRadius: 16, shadow: 16, overlayColor: "#000000", overlayOpacity: 0.75, textAlignment: "left",
    textPosition: "bottom", blurred: true, lockText: "Conteúdo bloqueado", autoPlay: true, gallery: [],
    galleryTransforms: [], videoUrl: "", videoPositionX: 50, videoPositionY: 50, videoZoom: 1,
    videoRotation: 0, videoFlipX: false, videoFlipY: false, videoFitMode: "fill", cardHeight: 480,
    blurIntensity: 85, autoPlayInterval: 5, telegramRedirectEnabled: true, telegramOpenInNewTab: true,
  }];
  return presellConfigSchema.parse(config);
}

describe("detecção de idioma", () => {
  it("brasileiro vê pt-BR, colombiano espanhol, americano inglês", () => {
    expect(detect({ acceptLanguage: "pt-BR,pt;q=0.9" })).toBe("pt-BR");
    expect(detect({ acceptLanguage: "es-CO,es;q=0.9,en;q=0.5" })).toBe("es");
    expect(detect({ acceptLanguage: "es-MX,es;q=0.9" })).toBe("es");
    expect(detect({ acceptLanguage: "en-US,en;q=0.9" })).toBe("en");
    expect(detect({ acceptLanguage: "pt-PT,pt;q=0.9" })).toBe("pt-PT");
  });
  it("escolha manual vence o navegador; país é só alternativa", () => {
    expect(detect({ manual: "en", acceptLanguage: "es-CO" })).toBe("en");
    expect(detect({ acceptLanguage: "ja-JP", country: "CO" })).toBe("es");
    expect(detect({ acceptLanguage: "ja-JP", country: "JP" })).toBe("pt-BR");
    expect(normalizePageLang("fr-FR")).toBe("fr");
  });
  it("idioma desativado cai para o alternativo", () => {
    expect(detectPageLang({
      acceptLanguage: "de-DE", enabledLangs: ["pt-BR", "es"],
      defaultLang: "pt-BR", fallbackLang: "es",
    })).toBe("es");
  });
});

describe("coleta e aplicação", () => {
  it("coleta só texto visível, nunca link do Telegram", () => {
    const texts = collectTranslatableTexts(sampleConfig());
    const joined = texts.map(t => t.text).join(" | ");
    expect(joined).toContain("ENTRAR NO GRUPINHO FREE");
    expect(joined).toContain("Conteúdo bloqueado");
    expect(joined).not.toContain("t.me");
  });
  it("sem tradução pronta mostra o padrão, sem espaço vazio", () => {
    const config = sampleConfig();
    const applied = applyTranslations(config, "es");
    expect(applied.buttons[0].title).toBe("ENTRAR NO GRUPINHO FREE");
    expect(applied.buttons[0].url).toBe("https://t.me/+JuTkmdU5kz83NTAx");
  });
  it("tradução aplicada preserva links, destino e mídia", () => {
    const config = sampleConfig();
    config.i18n.translations.es = {
      [textHash("ENTRAR NO GRUPINHO FREE")]: { text: "ÚNETE AL GRUPO GRATIS" },
      [textHash("Conteúdo bloqueado")]: { text: "Contenido bloqueado" },
    };
    const applied = applyTranslations(config, "es");
    expect(applied.buttons[0].title).toBe("ÚNETE AL GRUPO GRATIS");
    expect(applied.highlights[0].lockText).toBe("Contenido bloqueado");
    expect(applied.buttons[0].url).toBe(config.buttons[0].url);
    expect(applied.highlights[0].destination).toBe(config.highlights[0].destination);
    expect(applied.highlights[0].imageUrl).toBe(config.highlights[0].imageUrl);
  });
  it("config antigo sem i18n abre igual, com defaults", () => {
    const old = JSON.parse(JSON.stringify(sampleConfig())) as Record<string, unknown>;
    delete old.i18n;
    const parsed = presellConfigSchema.parse(old);
    expect(parsed.i18n.enabled).toBe(true);
    expect(parsed.i18n.defaultLang).toBe("pt-BR");
    expect(parsed.i18n.translations).toEqual({});
  });
});

describe("geração com cache por hash", () => {
  const fakeFetch = (map: Record<string, string>) => vi.fn(async (url: string) => {
    const q = decodeURIComponent(new URL(url).searchParams.get("q") ?? "");
    const translated = map[q] ?? `«${q}»`;
    return {
      ok: true,
      json: async () => url.includes("googleapis")
        ? [[[translated, q, null, null, 3]], null, "pt"]
        : { responseStatus: 200, responseData: { translatedText: translated } },
    } as Response;
  });

  it("traduz faltantes, persiste no cache e não retraduz o que já tem", async () => {
    const config = sampleConfig();
    const fetchFn = fakeFetch({ "ENTRAR NO GRUPINHO FREE": "ÚNETE AL GRUPO GRATIS" });
    const first = await fillTranslations(config, ["es"], { fetchFn: fetchFn as never });
    expect(first.translated).toBeGreaterThan(0);
    expect(first.config.i18n.translations.es?.[textHash("ENTRAR NO GRUPINHO FREE")]?.text)
      .toBe("ÚNETE AL GRUPO GRATIS");
    expect(missingTranslations(first.config, "es")).toHaveLength(0);
    const calls = fetchFn.mock.calls.length;
    const second = await fillTranslations(first.config, ["es"], { fetchFn: fetchFn as never });
    expect(second.translated).toBe(0);
    expect(fetchFn.mock.calls.length).toBe(calls);
  });

  it("copy alterada atualiza só ela; manual nunca é sobrescrita", async () => {
    const config = sampleConfig();
    config.i18n.translations.es = {
      [textHash("ENTRAR NO GRUPINHO FREE")]: { text: "MANUAL DO DEX", manual: true },
    };
    const fetchFn = fakeFetch({});
    const filled = await fillTranslations(config, ["es"], { fetchFn: fetchFn as never });
    expect(filled.config.i18n.translations.es?.[textHash("ENTRAR NO GRUPINHO FREE")]?.text).toBe("MANUAL DO DEX");
    const changed = { ...filled.config, profile: { ...filled.config.profile, subtitle: "Texto novo da bio" } };
    const missing = missingTranslations(changed, "es");
    expect(missing.map(m => m.text)).toEqual(["Texto novo da bio"]);
  });

  it("serviço fora do ar: falha contada, página segue no padrão", async () => {
    const config = sampleConfig();
    const fetchFn = vi.fn(async () => { throw new Error("down"); });
    const filled = await fillTranslations(config, ["en"], { fetchFn: fetchFn as never, budgetMs: 5000 });
    expect(filled.translated).toBe(0);
    expect(filled.failed).toBeGreaterThan(0);
    expect(applyTranslations(filled.config, "en").buttons[0].title).toBe("ENTRAR NO GRUPINHO FREE");
  });

  it("protege URL, @usuário e hashtag dentro da copy", async () => {
    const { text, tokens } = protectTokens("Entra em https://t.me/+abc e segue @flagras00 #free agora");
    expect(text).not.toContain("t.me");
    expect(restoreTokens(text, tokens)).toBe("Entra em https://t.me/+abc e segue @flagras00 #free agora");
    const fetchFn = fakeFetch({});
    const result = await translateText("Veja https://t.me/+abc aqui", "pt-BR", "es", { fetchFn: fetchFn as never });
    expect(result).toContain("https://t.me/+abc");
  });
});
