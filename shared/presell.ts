import { z } from "zod";

const idSchema = z.string().min(1).max(80);
const shortText = z.string().max(240);
const longText = z.string().max(4000);
const hexColorSchema = z.string().regex(/^#[\da-f]{6}$/i, "Use uma cor hexadecimal #RRGGBB.");
const safeUrl = (value: string) => {
  if (!value) return true;
  try {
    const parsed = new URL(value);
    return ["https:", "http:", "mailto:", "tel:"].includes(parsed.protocol) && !parsed.username && !parsed.password;
  } catch {
    return false;
  }
};
const destinationSchema = z.string().max(2048).refine(safeUrl, "Use um destino HTTP, HTTPS, email ou telefone válido.");
const imageUrlSchema = z.string().max(2048).refine(value => {
  if (!value) return true;
  if (value.startsWith("/manus-storage/") || value.startsWith("/uploads/")) return !value.includes("..") && !value.includes("\\") && !value.startsWith("//");
  try {
    const url = new URL(value);
    return url.protocol === "https:" && !url.username && !url.password;
  } catch {
    return false;
  }
}, "A imagem deve usar uma URL HTTPS válida ou um endereço local (/uploads/).");

/** Validação de link público compartilhada entre client e server. Retorna a mensagem de erro ou null quando válido/vazio. */
/** Origens UTM reconhecidas. Qualquer outro valor vira "other". */
export const UTM_SOURCES = ["instagram", "tiktok", "whatsapp", "telegram", "youtube", "x", "facebook", "google", "other"] as const;
export type UtmSource = (typeof UTM_SOURCES)[number];

/** Normaliza uma origem UTM (query ou referrer) para a lista conhecida. */
export function normalizeUtmSource(value: string | null | undefined): UtmSource | null {
  if (!value) return null;
  const clean = value.trim().toLowerCase();
  if ((UTM_SOURCES as readonly string[]).includes(clean)) return clean as UtmSource;
  return "other";
}

/** Mapeia a origem de um referrer (ex.: https://instagram.com/...) para a origem UTM. */
export function sourceFromReferrer(referrer: string | null | undefined): UtmSource | null {
  if (!referrer) return null;
  try {
    const host = new URL(referrer).hostname.toLowerCase().replace(/^www\./, "");
    const map: Record<string, UtmSource> = {
      "instagram.com": "instagram", "tiktok.com": "tiktok", "wa.me": "whatsapp",
      "api.whatsapp.com": "whatsapp", "web.whatsapp.com": "whatsapp", "t.me": "telegram",
      "telegram.me": "telegram", "youtube.com": "youtube", "youtu.be": "youtube",
      "x.com": "x", "twitter.com": "x", "facebook.com": "facebook", "fb.com": "facebook",
      "google.com": "google", "google.com.br": "google",
    };
    if (map[host]) return map[host];
    if (host.endsWith(".instagram.com")) return "instagram";
    if (host.endsWith(".tiktok.com")) return "tiktok";
    if (host.endsWith(".google.com") || host.endsWith(".google.com.br")) return "google";
    return "other";
  } catch {
    return null;
  }
}

/**
 * Marca um link de saída com UTM da origem do visitante, sem quebrar a URL:
 * só http(s), sem credenciais, sem sobrescrever UTMs já existentes.
 * mailto:/tel: voltam intactos.
 */
export function withUtm(rawUrl: string, source: UtmSource | null | undefined): string {
  if (!source || !rawUrl) return rawUrl;
  try {
    const url = new URL(rawUrl);
    if (!["http:", "https:"].includes(url.protocol) || url.username || url.password) return rawUrl;
    if (!url.searchParams.has("utm_source")) url.searchParams.set("utm_source", source);
    if (!url.searchParams.has("utm_medium")) url.searchParams.set("utm_medium", "social");
    return url.toString();
  } catch {
    return rawUrl;
  }
}

/** Validação leve de WhatsApp: 8–15 dígitos (com ou sem +, espaços e traços). */
export function validateWhatsApp(value: string): string | null {
  const digits = value.replace(/[^\d]/g, "");
  if (!value.trim()) return "Informe seu WhatsApp.";
  if (digits.length < 8 || digits.length > 15) return "Informe um WhatsApp válido, com DDD.";
  return null;
}

export function validatePublicLink(value: string): string | null {
  if (!value.trim()) return null;
  try {
    const url = new URL(value.trim());
    if (!["http:", "https:", "mailto:", "tel:"].includes(url.protocol)) return "Use um link HTTP, HTTPS, email ou telefone.";
    if (url.username || url.password) return "Links não podem conter credenciais.";
    return null;
  } catch {
    return "Digite uma URL completa e válida.";
  }
}

export const textStyleSchema = z.object({
  color: hexColorSchema,
  inheritGlobalColor: z.boolean().default(false),
  fontFamily: z.enum(["DM Sans", "Manrope", "system-ui", "serif"]),
  inheritGlobalFont: z.boolean().default(false),
  fontSize: z.number().min(6).max(72),
  fontWeight: z.number().int().min(300).max(900),
  alignment: z.enum(["left", "center", "right"]),
  lineHeight: z.number().min(0.8).max(2.5),
  letterSpacing: z.number().min(-2).max(12),
  marginTop: z.number().min(0).max(120),
  marginBottom: z.number().min(0).max(120),
  preserveLineBreaks: z.boolean(),
  visible: z.boolean(),
});

const avatarSchema = z.object({
  url: imageUrlSchema,
  // Zoom 0.1–5: mesma faixa do MediaPicker, para o recorte nunca ser
  // rejeitado pela validação ao salvar (antes era 1–3 e o stage permitia 0.1–5).
  zoom: z.number().min(0.1).max(5),
  positionX: z.number().min(0).max(100),
  positionY: z.number().min(0).max(100),
  // Enquadramento do MediaPicker (rotação/espelho/ajuste). Antes esses
  // campos não existiam no avatar, então os controles do stage não tinham
  // onde persistir o valor.
  imageRotation: z.number().min(-180).max(180).default(0),
  imageFlipX: z.boolean().default(false),
  imageFlipY: z.boolean().default(false),
  imageFitMode: z.enum(["fill", "fit", "free"]).default("fill"),
  shape: z.enum(["circle", "rounded", "square"]),
  size: z.number().min(48).max(220),
  borderColor: hexColorSchema,
  borderWidth: z.number().min(0).max(12),
  glow: z.number().min(0).max(60),
  shadow: z.number().min(0).max(60),
});

const socialSchema = z.object({
  id: idSchema,
  network: z.enum(["instagram", "telegram", "whatsapp", "tiktok", "youtube", "x", "facebook", "website", "custom"]),
  label: shortText,
  url: destinationSchema,
  enabled: z.boolean(),
  color: hexColorSchema,
  size: z.number().min(18).max(64),
});

const buttonSchema = z.object({
  id: idSchema,
  internalName: shortText,
  title: shortText,
  description: shortText,
  url: destinationSchema,
  icon: z.enum(["none", "arrow", "link", "message", "phone", "mail", "calendar", "download", "sparkles"]),
  iconPosition: z.enum(["left", "right"]),
  enabled: z.boolean(),
  visible: z.boolean(),
  openInNewTab: z.boolean(),
  inheritGlobalBackground: z.boolean().default(false),
  style: z.object({
    backgroundType: z.enum(["solid", "gradient"]),
    backgroundColor: hexColorSchema,
    gradientStart: hexColorSchema,
    gradientEnd: hexColorSchema,
    textColor: hexColorSchema,
    width: z.enum(["full", "auto"]),
    height: z.number().min(32).max(96),
    fontSize: z.number().min(8).max(28),
    fontWeight: z.number().int().min(300).max(900),
    borderRadius: z.number().min(0).max(48),
    borderColor: hexColorSchema,
    borderWidth: z.number().min(0).max(8),
    shadow: z.number().min(0).max(40),
    glow: z.number().min(0).max(40),
    animation: z.enum(["none", "pulse", "float"]),
    marginTop: z.number().min(0).max(80),
    marginBottom: z.number().min(0).max(80),
  }),
});

const highlightSchema = z.object({
  id: idSchema,
  internalName: shortText,
  title: shortText,
  category: shortText,
  description: longText,
  imageUrl: imageUrlSchema,
  destination: destinationSchema,
  label: shortText,
  enabled: z.boolean(),
  visible: z.boolean(),
  imagePositionX: z.number().min(0).max(100),
  imagePositionY: z.number().min(0).max(100),
  imageZoom: z.number().min(0.1).max(5).default(1),
  imageRotation: z.number().min(-180).max(180).default(0),
  imageFlipX: z.boolean().default(false),
  imageFlipY: z.boolean().default(false),
  imageFitMode: z.enum(["fill", "fit", "free"]).default("fill"),
  customAspectRatio: z.number().min(0.25).max(4).default(1.5),
  inheritGlobalBorderColor: z.boolean().default(false),
  width: z.number().min(80).max(800),
  height: z.number().min(80).max(1000),
  aspectRatio: z.enum(["1:1", "4:5", "3:4", "9:16", "2:3", "4:3", "3:2", "16:9", "custom", "auto"]),
  shape: z.enum(["card", "wide", "square"]),
  borderColor: hexColorSchema,
  borderWidth: z.number().min(0).max(8),
  borderRadius: z.number().min(0).max(48),
  shadow: z.number().min(0).max(40),
  overlayColor: hexColorSchema,
  overlayOpacity: z.number().min(0).max(1),
  textAlignment: z.enum(["left", "center", "right"]),
  textPosition: z.enum(["top", "center", "bottom"]),
});

const textStylesSchema = z.object({
  name: textStyleSchema,
  handle: textStyleSchema,
  subtitle: textStyleSchema,
  description: textStyleSchema,
  status: textStyleSchema,
  helper: textStyleSchema,
  sectionTitle: textStyleSchema,
  buttonTitle: textStyleSchema,
  buttonDescription: textStyleSchema,
  highlightTitle: textStyleSchema,
  highlightCategory: textStyleSchema,
  highlightDescription: textStyleSchema,
  highlightLabel: textStyleSchema,
  footer: textStyleSchema,
});

const leadCaptureSchema = z.object({
  enabled: z.boolean().default(false),
  title: z.string().max(240).default("Quer receber novidades?"),
  subtitle: z.string().max(400).default("Deixe seu nome e WhatsApp — sem spam, só o essencial."),
  buttonLabel: z.string().max(80).default("Quero receber"),
  successMessage: z.string().max(240).default("Obrigado! Seu contato foi registrado."),
});

const abTestSchema = z.object({
  enabled: z.boolean().default(false),
  /** Título da variante B do botão principal (o 1º botão habilitado). */
  variantBTitle: z.string().max(240).default(""),
  variantBBackgroundColor: hexColorSchema.default("#6366F1"),
  variantBTextColor: hexColorSchema.default("#FFFFFF"),
});

const seoSchema = z.object({
  /** Vazios = fallback para o SEO gerado a partir do perfil. */
  title: z.string().max(160).default(""),
  description: z.string().max(300).default(""),
  imageUrl: imageUrlSchema.default(""),
});

export const presellConfigSchema = z.object({
  profile: z.object({
    name: shortText,
    handle: shortText,
    subtitle: shortText,
    description: longText,
    status: shortText,
    badge: shortText,
    helper: shortText,
    footer: shortText,
    avatar: avatarSchema,
    visibility: z.object({
      status: z.boolean(),
      avatar: z.boolean(),
      name: z.boolean(),
      handle: z.boolean(),
      subtitle: z.boolean(),
      description: z.boolean(),
      socials: z.boolean(),
      buttons: z.boolean(),
      helper: z.boolean(),
      highlights: z.boolean(),
      footer: z.boolean(),
      badge: z.boolean(),
    }),
  }),
  sectionTitles: z.object({ highlights: shortText }),
  leadCapture: leadCaptureSchema.default({ enabled: false, title: "Quer receber novidades?", subtitle: "Deixe seu nome e WhatsApp — sem spam, só o essencial.", buttonLabel: "Quero receber", successMessage: "Obrigado! Seu contato foi registrado." }),
  abTest: abTestSchema.default({ enabled: false, variantBTitle: "", variantBBackgroundColor: "#6366F1", variantBTextColor: "#FFFFFF" }),
  seo: seoSchema.default({ title: "", description: "", imageUrl: "" }),
  textStyles: textStylesSchema,
  socials: z.array(socialSchema).max(30),
  buttons: z.array(buttonSchema).max(50),
  highlights: z.array(highlightSchema).max(40),
  appearance: z.object({
    backgroundType: z.enum(["solid", "linear", "radial", "image"]),
    backgroundColor: hexColorSchema,
    gradientStart: hexColorSchema,
    gradientEnd: hexColorSchema,
    gradientDirection: z.number().min(0).max(360),
    backgroundImageUrl: imageUrlSchema,
    // Enquadramento da imagem de fundo, editado no MediaPicker. Posição e
    // ajuste são aplicados no CSS de fundo; rotação/espelho são persistidos
    // (e visíveis no stage do editor), mas o CSS `background-image` não
    // suporta rotação/espelho — ver PresellPageView.pageBackground.
    backgroundImagePositionX: z.number().min(0).max(100).default(50),
    backgroundImagePositionY: z.number().min(0).max(100).default(50),
    backgroundImageZoom: z.number().min(0.1).max(5).default(1),
    backgroundImageRotation: z.number().min(-180).max(180).default(0),
    backgroundImageFlipX: z.boolean().default(false),
    backgroundImageFlipY: z.boolean().default(false),
    backgroundImageFitMode: z.enum(["fill", "fit", "free"]).default("fill"),
    brightness: z.number().min(0).max(1),
    accent: hexColorSchema,
    accent2: hexColorSchema,
    textColor: hexColorSchema,
    buttonColor: hexColorSchema,
    borderColor: hexColorSchema,
    highlightColor: hexColorSchema,
    shadow: z.number().min(0).max(60),
    glow: z.number().min(0).max(60),
    opacity: z.number().min(0).max(1),
    transparency: z.number().min(0).max(1),
    blur: z.number().min(0).max(40),
    borderGlow: z.number().min(0).max(40),
    transitions: z.boolean(),
    fontFamily: z.enum(["DM Sans", "Manrope", "system-ui", "serif"]),
    fontSize: z.number().min(8).max(28),
    fontWeight: z.number().int().min(300).max(900),
    lineHeight: z.number().min(0.8).max(2.5),
    letterSpacing: z.number().min(-2).max(12),
    cardStyle: z.enum(["glass", "solid", "outline"]),
  }),
  layout: z.object({
    sectionOrder: z.array(z.enum(["status", "avatar", "name", "handle", "subtitle", "description", "socials", "buttons", "helper", "highlights", "footer"])).max(20),
    spacingVertical: z.number().min(0).max(96),
    spacingHorizontal: z.number().min(0).max(48),
    alignment: z.enum(["left", "center", "right"]),
    maxWidth: z.number().min(240).max(1200),
    margin: z.number().min(0).max(120),
    padding: z.number().min(0).max(96),
    buttonPosition: z.enum(["left", "center", "right"]),
    highlightColumns: z.number().int().min(1).max(4),
    highlightAspect: z.enum(["1:1", "4:5", "3:4", "9:16", "2:3", "4:3", "3:2", "16:9"]),
    sectionVisibility: z.object({
      status: z.boolean(),
      avatar: z.boolean(),
      name: z.boolean(),
      handle: z.boolean(),
      subtitle: z.boolean(),
      description: z.boolean(),
      socials: z.boolean(),
      buttons: z.boolean(),
      helper: z.boolean(),
      highlights: z.boolean(),
      footer: z.boolean(),
    }),
  }),
});

export type PresellConfig = z.infer<typeof presellConfigSchema>;
export type PresellButton = PresellConfig["buttons"][number];
export type PresellSocial = PresellConfig["socials"][number];
export type PresellHighlight = PresellConfig["highlights"][number];
export type TextStyle = z.infer<typeof textStyleSchema>;

/** Keep legacy/imported collections safe for React keys and id-based updates. */
export function normalizeCollectionIds(config: PresellConfig): PresellConfig {
  const normalize = <T extends { id: string }>(items: T[], prefix: string): T[] => {
    const seen = new Set<string>();
    return items.map((item, index) => {
      const base = item.id.trim().slice(0, 80) || `${prefix}-${index + 1}`;
      let id = base;
      let suffix = 2;
      while (seen.has(id)) {
        const tail = `-${suffix++}`;
        id = `${base.slice(0, 80 - tail.length)}${tail}`;
      }
      seen.add(id);
      return id === item.id ? item : { ...item, id };
    });
  };
  return {
    ...config,
    socials: normalize(config.socials, "social"),
    buttons: normalize(config.buttons, "button"),
    highlights: normalize(config.highlights, "highlight"),
  };
}

const makeTextStyle = (color: string, fontSize: number, fontWeight: number, marginTop = 0, marginBottom = 0): TextStyle => ({
  color,
  inheritGlobalColor: color.toLowerCase() === "#f8f3fb",
  fontFamily: "DM Sans",
  inheritGlobalFont: true,
  fontSize,
  fontWeight,
  alignment: "center",
  lineHeight: 1.5,
  letterSpacing: 0,
  marginTop,
  marginBottom,
  preserveLineBreaks: false,
  visible: true,
});

export function createDefaultPresellConfig(): PresellConfig {
  // Tema padrão para páginas NOVAS: preset "Midnight Blue" (Secret Ly, dark
  // premium #09090B/#121216/#18181D/#27272A/#6366F1), conforme TODO.md
  // (rebranding Secret Ly). Conflito registrado: plan.md pedia preservar a
  // base ameixa com acentos lilás/rosa; o TODO.md prevalece para novas
  // páginas. Páginas existentes NÃO são alteradas — este default só é usado
  // na criação (createDefaultPresellConfig) e na redefinição do rascunho.
  return {
    profile: {
      name: "",
      handle: "",
      subtitle: "",
      description: "",
      status: "",
      badge: "",
      helper: "",
      footer: "Feito com intenção",
      avatar: {
        url: "",
        zoom: 1,
        positionX: 50,
        positionY: 50,
        imageRotation: 0,
        imageFlipX: false,
        imageFlipY: false,
        imageFitMode: "fill",
        shape: "circle",
        size: 96,
        borderColor: "#d49cff",
        borderWidth: 2,
        glow: 16,
        shadow: 16,
      },
      visibility: {
        status: true,
        avatar: true,
        name: true,
        handle: true,
        subtitle: true,
        description: true,
        socials: true,
        buttons: true,
        helper: true,
        highlights: true,
        footer: true,
        badge: true,
      },
    },
    sectionTitles: { highlights: "EM DESTAQUE" },
    leadCapture: { enabled: false, title: "Quer receber novidades?", subtitle: "Deixe seu nome e WhatsApp — sem spam, só o essencial.", buttonLabel: "Quero receber", successMessage: "Obrigado! Seu contato foi registrado." },
    abTest: { enabled: false, variantBTitle: "", variantBBackgroundColor: "#6366F1", variantBTextColor: "#FFFFFF" },
    seo: { title: "", description: "", imageUrl: "" },
    textStyles: {
      name: makeTextStyle("#f8f3fb", 28, 750, 0, 0),
      handle: makeTextStyle("#c8adc9", 12, 500, 3, 0),
      subtitle: makeTextStyle("#eadff0", 14, 600, 7, 0),
      description: makeTextStyle("#d0c7d5", 13, 400, 10, 12),
      status: makeTextStyle("#d4cdda", 10, 500, 0, 0),
      helper: makeTextStyle("#b6aabe", 11, 400, 7, 0),
      sectionTitle: makeTextStyle("#d8c7e0", 10, 700, 19, 9),
      buttonTitle: makeTextStyle("#21132c", 13, 700),
      buttonDescription: makeTextStyle("#493c50", 10, 500, 2, 0),
      highlightTitle: makeTextStyle("#ffffff", 12, 650),
      highlightCategory: makeTextStyle("#e2c7ef", 8, 700),
      highlightDescription: makeTextStyle("#f6edf8", 10, 400, 4, 0),
      highlightLabel: makeTextStyle("#f8f3fb", 8, 700, 4, 0),
      footer: makeTextStyle("#9b91a1", 10, 400, 13, 2),
    },
    socials: [],
    buttons: [],
    highlights: [],
    appearance: {
      backgroundType: "radial",
      backgroundColor: "#09090B",
      gradientStart: "#09090B",
      gradientEnd: "#18181D",
      gradientDirection: 135,
      backgroundImageUrl: "",
      backgroundImagePositionX: 50,
      backgroundImagePositionY: 50,
      backgroundImageZoom: 1,
      backgroundImageRotation: 0,
      backgroundImageFlipX: false,
      backgroundImageFlipY: false,
      backgroundImageFitMode: "fill",
      brightness: 0.24,
      accent: "#6366F1",
      accent2: "#8B5CF6",
      textColor: "#FFFFFF",
      buttonColor: "#6366F1",
      borderColor: "#27272A",
      highlightColor: "#E4E4E7",
      shadow: 16,
      glow: 16,
      opacity: 1,
      transparency: 0.08,
      blur: 10,
      borderGlow: 0,
      transitions: true,
      fontFamily: "DM Sans",
      fontSize: 13,
      fontWeight: 400,
      lineHeight: 1.5,
      letterSpacing: 0,
      cardStyle: "glass",
    },
    layout: {
      sectionOrder: ["status", "avatar", "name", "handle", "subtitle", "description", "socials", "buttons", "helper", "highlights", "footer"],
      spacingVertical: 12,
      spacingHorizontal: 19,
      alignment: "center",
      maxWidth: 520,
      margin: 0,
      padding: 24,
      buttonPosition: "center",
      highlightColumns: 2,
      highlightAspect: "3:2",
      sectionVisibility: {
        status: true,
        avatar: true,
        name: true,
        handle: true,
        subtitle: true,
        description: true,
        socials: true,
        buttons: true,
        helper: true,
        highlights: true,
        footer: true,
      },
    },
  };
}

export type PresellTemplateId = "affiliate" | "infoproduct" | "profile";

export const PRESELL_TEMPLATES: Array<{ id: PresellTemplateId; title: string; description: string }> = [
  { id: "affiliate", title: "Afiliado", description: "Uma oferta em destaque, botão de compra e prova social." },
  { id: "infoproduct", title: "Infoproduto", description: "O que você vai aprender, bônus e chamada para acessar." },
  { id: "profile", title: "Perfil pessoal", description: "Suas redes, contato e projetos em destaque." },
];

function templateButton(id: string, internalName: string, title: string, description: string, url: string): PresellButton {
  return {
    id, internalName, title, description, url, icon: "arrow", iconPosition: "right",
    enabled: true, visible: true, openInNewTab: true, inheritGlobalBackground: false,
    style: {
      backgroundType: "gradient", backgroundColor: "#6366F1", gradientStart: "#6366F1", gradientEnd: "#8B5CF6",
      textColor: "#FFFFFF", width: "full", height: 52, fontSize: 14, fontWeight: 700,
      borderRadius: 12, borderColor: "#27272A", borderWidth: 1, shadow: 16, glow: 12,
      animation: "none", marginTop: 0, marginBottom: 0,
    },
  };
}

function templateSocial(id: string, network: PresellSocial["network"], label: string, url: string): PresellSocial {
  return { id, network, label, url, enabled: true, color: "#e8d8f2", size: 28 };
}

/**
 * Modelos prontos: partem do padrão Secret Ly e preenchem perfil, botões,
 * redes e destaques. Nunca alteram páginas existentes — só servem para
 * criar uma presell nova. Os links de exemplo apontam para example.com e
 * devem ser trocados pelo dono antes de publicar.
 */
export function createTemplateConfig(kind: PresellTemplateId): PresellConfig {
  const config = createDefaultPresellConfig();
  if (kind === "affiliate") {
    config.profile.name = "Minha indicação";
    config.profile.subtitle = "A oferta que eu uso e recomendo";
    config.profile.description = "Confira os detalhes e garanta a sua antes que a oferta termine.";
    config.profile.status = "Oferta por tempo limitado";
    config.buttons = [templateButton("template-cta", "Botão principal", "Quero aproveitar a oferta", "Acesso imediato · garantia", "https://example.com/oferta")];
    config.socials = [templateSocial("template-instagram", "instagram", "Instagram", "https://instagram.com")];
    config.leadCapture.enabled = true;
    config.leadCapture.title = "Quer o link com desconto?";
    config.leadCapture.subtitle = "Deixe seu WhatsApp que eu te envio a oferta.";
    return config;
  }
  if (kind === "infoproduct") {
    config.profile.name = "Meu curso";
    config.profile.subtitle = "Aprenda do zero ao resultado";
    config.profile.description = "Conteúdo direto ao ponto, sem enrolação — e com bônus exclusivos.";
    config.profile.status = "Inscrições abertas";
    config.buttons = [templateButton("template-cta", "Botão principal", "Quero acessar agora", "Acesso imediato · bônus inclusos", "https://example.com/curso")];
    config.highlights = [{
      id: "template-highlight-1", internalName: "O que você vai aprender", title: "O que você vai aprender",
      category: "Conteúdo", description: "Os módulos essenciais para sair do zero.", imageUrl: "", destination: "",
      label: "", enabled: true, visible: true, imagePositionX: 50, imagePositionY: 50, imageZoom: 1,
      imageRotation: 0, imageFlipX: false, imageFlipY: false, imageFitMode: "fill", customAspectRatio: 1.5,
      inheritGlobalBorderColor: false, width: 360, height: 240, aspectRatio: "3:2", shape: "card",
      borderColor: "#27272A", borderWidth: 1, borderRadius: 10, shadow: 16, overlayColor: "#100d16",
      overlayOpacity: 0.75, textAlignment: "left", textPosition: "bottom",
    }];
    config.leadCapture.enabled = true;
    return config;
  }
  config.profile.name = "Meu perfil";
  config.profile.subtitle = "Links, projetos e contato";
  config.profile.description = "Tudo o que eu faço, num só lugar.";
  config.buttons = [templateButton("template-cta", "Botão principal", "Fale comigo no WhatsApp", "", "https://wa.me/5500000000000")];
  config.socials = [
    templateSocial("template-instagram", "instagram", "Instagram", "https://instagram.com"),
    templateSocial("template-tiktok", "tiktok", "TikTok", "https://tiktok.com"),
    templateSocial("template-whatsapp", "whatsapp", "WhatsApp", "https://wa.me/5500000000000"),
  ];
  return config;
}

const knownNetworks = new Set(["instagram", "telegram", "whatsapp", "tiktok", "youtube", "x", "facebook", "website"]);
const safeLegacyImage = (value: unknown) => typeof value === "string" && !value.startsWith("data:") && imageUrlSchema.safeParse(value).success ? value : "";
const safeLegacyDestination = (value: unknown) => typeof value === "string" && destinationSchema.safeParse(value).success ? value : "";

/** Convert the former localStorage shape into the database schema without retaining Base64 blobs. */
export function migrateLegacyPresellConfig(input: unknown): PresellConfig {
  const raw = input && typeof input === "object" ? input as Record<string, unknown> : {};
  const defaults = createDefaultPresellConfig();
  const socials = Array.isArray(raw.socials) ? raw.socials.slice(0, 30).map((entry, index) => {
    const item = entry && typeof entry === "object" ? entry as Record<string, unknown> : {};
    const candidate = typeof item.id === "string" ? item.id.toLowerCase() : "custom";
    const network = knownNetworks.has(candidate) ? candidate as PresellSocial["network"] : "custom";
    return {
      id: typeof item.id === "string" && item.id ? item.id.slice(0, 80) : `social-${index + 1}`,
      network,
      label: typeof item.label === "string" ? item.label.slice(0, 240) : "Link",
      url: safeLegacyDestination(item.url),
      enabled: item.enabled !== false,
      color: "#e8d8f2",
      size: 28,
    };
  }) : [];
  const highlights = Array.isArray(raw.highlights) ? raw.highlights.slice(0, 40).map((entry, index) => {
    const item = entry && typeof entry === "object" ? entry as Record<string, unknown> : {};
    return {
      id: typeof item.id === "string" && item.id ? item.id.slice(0, 80) : `highlight-${index + 1}`,
      internalName: typeof item.title === "string" ? item.title.slice(0, 240) : `Destaque ${index + 1}`,
      title: typeof item.title === "string" ? item.title.slice(0, 240) : "",
      category: typeof item.category === "string" ? item.category.slice(0, 240) : "",
      description: "",
      imageUrl: safeLegacyImage(item.image),
      destination: "",
      label: "",
      enabled: item.enabled !== false,
      visible: true,
      imagePositionX: 50,
      imagePositionY: 50,
      imageZoom: typeof item.imageZoom === "number" ? item.imageZoom : 1,
      imageRotation: typeof item.imageRotation === "number" ? item.imageRotation : 0,
      imageFlipX: item.imageFlipX === true,
      imageFlipY: item.imageFlipY === true,
      imageFitMode: (item.imageFitMode === "fit" || item.imageFitMode === "free" ? item.imageFitMode : "fill") as "fill" | "fit" | "free",
      customAspectRatio: typeof item.customAspectRatio === "number" ? item.customAspectRatio : 1.5,
      inheritGlobalBorderColor: false,
      width: 360,
      height: 240,
      aspectRatio: "3:2" as const,
      shape: "card" as const,
      borderColor: "#59495f",
      borderWidth: 1,
      borderRadius: 10,
      shadow: 16,
      overlayColor: "#100d16",
      overlayOpacity: 0.75,
      textAlignment: "left" as const,
      textPosition: "bottom" as const,
    };
  }) : [];
  const buttons: PresellButton[] = [];
  for (const [key, titleKey, id] of [["ctaUrl", "ctaText", "primary"], ["secondaryUrl", "secondaryText", "secondary"]] as const) {
    if (typeof raw[titleKey] !== "string" && typeof raw[key] !== "string") continue;
    const url = safeLegacyDestination(raw[key]);
    buttons.push({
      id,
      internalName: id === "primary" ? "Botão principal" : "Botão secundário",
      title: typeof raw[titleKey] === "string" ? raw[titleKey].slice(0, 240) : "",
      description: "",
      url,
      icon: "arrow",
      iconPosition: "right",
      enabled: Boolean(url),
      visible: true,
      openInNewTab: true,
      inheritGlobalBackground: false,
      style: {
        backgroundType: id === "primary" ? "gradient" : "solid",
        backgroundColor: "#d49cff",
        gradientStart: "#d49cff",
        gradientEnd: "#ff7eb6",
        textColor: "#21132c",
        width: "full",
        height: 46,
        fontSize: 13,
        fontWeight: 700,
        borderRadius: 10,
        borderColor: "#59495f",
        borderWidth: 1,
        shadow: 16,
        glow: 12,
        animation: "none",
        marginTop: 0,
        marginBottom: 0,
      },
    });
  }

  const config: PresellConfig = {
    ...defaults,
    profile: {
      ...defaults.profile,
      name: typeof raw.name === "string" ? raw.name.slice(0, 240) : "",
      handle: typeof raw.handle === "string" ? raw.handle.slice(0, 240) : "",
      description: typeof raw.bio === "string" ? raw.bio.slice(0, 4000) : "",
      status: typeof raw.status === "string" ? raw.status.slice(0, 240) : "",
      badge: typeof raw.badge === "string" ? raw.badge.slice(0, 240) : "",
      helper: typeof raw.helper === "string" ? raw.helper.slice(0, 240) : "",
      avatar: { ...defaults.profile.avatar, url: safeLegacyImage(raw.avatar) },
    },
    socials,
    buttons,
    highlights,
    appearance: {
      ...defaults.appearance,
      accent: typeof raw.accent === "string" && hexColorSchema.safeParse(raw.accent).success ? raw.accent : defaults.appearance.accent,
      accent2: typeof raw.accent2 === "string" && hexColorSchema.safeParse(raw.accent2).success ? raw.accent2 : defaults.appearance.accent2,
      backgroundColor: typeof raw.background === "string" && hexColorSchema.safeParse(raw.background).success ? raw.background : defaults.appearance.backgroundColor,
      cardStyle: raw.cardStyle === "glass" || raw.cardStyle === "solid" || raw.cardStyle === "outline" ? raw.cardStyle : defaults.appearance.cardStyle,
    },
  };
  return normalizeCollectionIds(presellConfigSchema.parse(config));
}
