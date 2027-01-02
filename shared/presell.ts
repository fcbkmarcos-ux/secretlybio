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
/** Teto da data URL de fallback (imagem comprimida salva na própria página
 * quando o armazenamento recusa o upload). ~750 KB binários viram ~1M de
 * caracteres em base64; o teto aqui é o tamanho da string. */
export const MAX_IMAGE_DATA_URL_LENGTH = 1_000_000;
const imageDataUrlPattern = /^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$/;
export const isImageDataUrl = (value: string) => value.length <= MAX_IMAGE_DATA_URL_LENGTH && imageDataUrlPattern.test(value);
const imageUrlSchema = z.string().max(MAX_IMAGE_DATA_URL_LENGTH).refine(value => {
  if (!value) return true;
  if (value.startsWith("data:")) return isImageDataUrl(value);
  if (value.length > 2048) return false;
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

/** Link válido do Telegram: t.me/... ou telegram.me/... (convite +hash, @usuário ou joinchat). Aceita sem https://. */
export function normalizeTelegramUrl(value: string): string | null {
  const raw = value.trim();
  if (!raw) return null;
  const candidate = /^(?:www\.)?(?:t\.me|telegram\.me)\//i.test(raw) ? `https://${raw}` : raw;
  try {
    const url = new URL(candidate);
    if (!["http:", "https:"].includes(url.protocol) || url.username || url.password) return null;
    const host = url.hostname.toLowerCase().replace(/^www\./, "");
    if (host !== "t.me" && host !== "telegram.me") return null;
    const path = url.pathname.replace(/^\/+/, "");
    if (!path) return null;
    return `https://t.me/${path}${url.search}`;
  } catch {
    return null;
  }
}
export const isTelegramUrl = (value: string) => normalizeTelegramUrl(value) !== null;
/** Mensagem de validação do campo "Link do Telegram" do destaque. */
export function validateTelegramLink(value: string): string | null {
  if (!value.trim()) return "Cole o link de convite do grupo (ex.: https://t.me/+...).";
  return isTelegramUrl(value) ? null : "Isso não parece um link do Telegram. Use um endereço t.me/... ou telegram.me/...";
}
/**
 * Destino do clique no destaque inteiro. Um lugar só grava: `destination`
 * é o Link do Telegram. Config antigo (sem o interruptor) com link do
 * Telegram já redireciona; desligado ou link inválido não redireciona.
 */
export function highlightTelegramHref(item: { destination: string; telegramRedirectEnabled?: boolean }): string | null {
  if (item.telegramRedirectEnabled === false) return null;
  return normalizeTelegramUrl(item.destination);
}

export const textStyleSchema = z.object({
  color: hexColorSchema,
  inheritGlobalColor: z.boolean().default(false),
  fontFamily: z.enum(["Do sistema", "Inter", "DM Sans", "Poppins", "Montserrat", "Roboto", "Space Grotesk", "Sora", "Outfit", "Manrope", "Syne", "Oswald", "Bebas Neue", "Anton", "Archivo Black", "Space Mono", "DM Mono", "Playfair", "Playfair Display", "Lora", "Fraunces", "Instrument Serif", "Caveat", "Pacifico", "Permanent Marker", "Manrope", "system-ui", "serif", "Open Sans", "Lato", "Merriweather", "Raleway", "Nunito", "Work Sans", "Archivo", "Plus Jakarta Sans", "Libre Baskerville", "Dancing Script"]),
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
  shape: z.enum(["circle", "rounded", "square", "oval", "arch", "ring", "portrait"]),
  size: z.number().min(48).max(220),
  // Borrar a foto de perfil + opacidade (pedido do dex, 2027-01-01).
  // Defaults seguros: config antigo abre igual (sem borrão, opacidade cheia).
  blurred: z.boolean().default(false),
  blurIntensity: z.number().min(0).max(100).default(70),
  opacity: z.number().min(0).max(100).default(100),
  borderColor: hexColorSchema,
  borderWidth: z.number().min(0).max(12),
  glow: z.number().min(0).max(60),
  shadow: z.number().min(0).max(60),
});

// Enquadramento editável (mesmo sistema em todo o painel): campos com
// default seguro — config antigo abre igual, padrão = comportamento atual.
const mediaTransformSchema = z.object({
  imagePositionX: z.number().min(0).max(100).default(50),
  imagePositionY: z.number().min(0).max(100).default(50),
  imageZoom: z.number().min(0.1).max(5).default(1),
  imageRotation: z.number().min(-180).max(180).default(0),
  imageFlipX: z.boolean().default(false),
  imageFlipY: z.boolean().default(false),
  imageFitMode: z.enum(["fill", "fit", "free"]).default("fill"),
});
export type MediaTransformConfig = z.infer<typeof mediaTransformSchema>;

export type TransformDefaults<P extends string> =
  Record<`${P}PositionX` | `${P}PositionY` | `${P}Zoom` | `${P}Rotation`, number> &
  Record<`${P}FlipX` | `${P}FlipY`, boolean> &
  Record<`${P}FitMode`, "fill">;
/** Valores padrão do enquadramento para construtores de objeto completo. */
export function transformDefaults<P extends string>(prefix: P): TransformDefaults<P> {
  return {
    [`${prefix}PositionX`]: 50, [`${prefix}PositionY`]: 50, [`${prefix}Zoom`]: 1,
    [`${prefix}Rotation`]: 0, [`${prefix}FlipX`]: false, [`${prefix}FlipY`]: false,
    [`${prefix}FitMode`]: "fill",
  } as TransformDefaults<P>;
}
export const defaultMediaTransform: MediaTransformConfig = {
  imagePositionX: 50, imagePositionY: 50, imageZoom: 1, imageRotation: 0,
  imageFlipX: false, imageFlipY: false, imageFitMode: "fill",
};

const socialSchema = z.object({
  id: idSchema,
  network: z.enum(["kwai", "instagram", "telegram", "whatsapp", "tiktok", "youtube", "x", "facebook", "spotify", "twitch", "pinterest", "linkedin", "snapchat", "threads", "discord", "onlyfans", "privacy", "email", "website", "custom"]),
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
  destinationType: z.enum(["link", "whatsapp", "telegram", "email", "phone", "copy", "robot", "checkout"]).default("link"),
  telegramUsername: z.string().max(80).default(""),
  emailAddress: z.string().max(160).default(""),
  phoneNumber: z.string().max(32).default(""),
  copyText: z.string().max(500).default(""),
  robotUsername: z.string().max(80).default(""),
  whatsappNumber: z.string().max(32).default(""),
  whatsappMessage: z.string().max(500).default(""),
  checkoutUrl: destinationSchema.default(""),
  visibleFrom: z.enum(["any", "instagram", "tiktok", "google", "whatsapp", "telegram", "direct"]).default("any"),
  // "Mostrar só para..." do editor: todo mundo ou só quem passou no filtro de robô.
  audience: z.enum(["all", "botPassed"]).default("all"),
  showFrom: z.string().max(40).default(""),
  showUntil: z.string().max(40).default(""),
  icon: z.enum(["none", "arrow", "link", "message", "phone", "mail", "calendar", "download", "sparkles"]),
  iconMode: z.enum(["none", "library", "url"]).default("library"),
  iconNetwork: z.enum(["facebook", "instagram", "kwai", "pinterest", "snapchat", "spotify", "telegram", "tiktok", "whatsapp", "x", "youtube"]).default("telegram"),
  iconUrl: imageUrlSchema.default(""),
  layout: z.enum(["line", "card", "half"]).default("line"),
  cardBlur: z.number().min(0).max(100).default(0),
  imageUrl: imageUrlSchema.default(""),
  imagePositionX: z.number().min(0).max(100).default(50),
  imagePositionY: z.number().min(0).max(100).default(50),
  imageZoom: z.number().min(0.1).max(5).default(1),
  imageRotation: z.number().min(-180).max(180).default(0),
  imageFlipX: z.boolean().default(false),
  imageFlipY: z.boolean().default(false),
  imageFitMode: z.enum(["fill", "fit", "free"]).default("fill"),
  iconImagePositionX: z.number().min(0).max(100).default(50),
  iconImagePositionY: z.number().min(0).max(100).default(50),
  iconImageZoom: z.number().min(0.1).max(5).default(1),
  iconImageRotation: z.number().min(-180).max(180).default(0),
  iconImageFlipX: z.boolean().default(false),
  iconImageFlipY: z.boolean().default(false),
  iconImageFitMode: z.enum(["fill", "fit", "free"]).default("fill"),
  iconPosition: z.enum(["left", "right"]),
  enabled: z.boolean(),
  visible: z.boolean(),
  openInNewTab: z.boolean(),
  inheritGlobalBackground: z.boolean().default(false),
  featured: z.boolean().default(false),
  autoClick: z.boolean().default(false),
  autoClickSeconds: z.number().int().min(1).max(60).default(5),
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
    animation: z.enum(["none", "pulse", "heartbeat", "jump", "shake", "bounce", "glowPulse", "shine", "float", "glow"]).default("none"),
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
  blurred: z.boolean().default(false),
  lockText: shortText.default("Conteúdo bloqueado"),
  autoPlay: z.boolean().default(true),
  gallery: z.array(imageUrlSchema).max(20).default([]),
  // Enquadramento por foto do carrossel, paralelo a `gallery` (mesmo índice).
  galleryTransforms: z.array(mediaTransformSchema).max(20).default([]),
  videoUrl: z.string().max(2048).default(""),
  videoPositionX: z.number().min(0).max(100).default(50),
  videoPositionY: z.number().min(0).max(100).default(50),
  videoZoom: z.number().min(0.1).max(5).default(1),
  videoRotation: z.number().min(-180).max(180).default(0),
  videoFlipX: z.boolean().default(false),
  videoFlipY: z.boolean().default(false),
  videoFitMode: z.enum(["fill", "fit", "free"]).default("fill"),
  cardHeight: z.number().min(160).max(900).default(480),
  blurIntensity: z.number().min(0).max(100).default(70),
  autoPlayInterval: z.number().min(2).max(15).default(5),
  // Redirecionamento direto pro Telegram: `destination` é o Link do
  // Telegram. Opcional pra config antigo abrir igual (undefined = ligado
  // quando o destino já é link do Telegram).
  telegramRedirectEnabled: z.boolean().optional(),
  telegramOpenInNewTab: z.boolean().default(true),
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

const pageLangSchema = z.enum(["pt-BR", "es", "en", "pt-PT", "fr", "de", "it"]);
/**
 * Multilíngue: conteúdo original no config (idioma principal) e cache de
 * traduções por idioma/hash do texto. Default seguro: config antigo abre
 * igual, com o sistema ligado e sem nenhuma tradução gerada ainda (a
 * página mostra o idioma padrão até gerar).
 */
const i18nSchema = z.object({
  enabled: z.boolean().default(true),
  defaultLang: pageLangSchema.default("pt-BR"),
  fallbackLang: pageLangSchema.default("pt-BR"),
  showSelector: z.boolean().default(true),
  enabledLangs: z.array(pageLangSchema).max(7).default(["pt-BR", "es", "en", "pt-PT", "fr", "de", "it"]),
  translations: z.partialRecord(pageLangSchema, z.record(
    z.string().regex(/^[a-f0-9]{8}$/),
    z.object({ text: z.string().max(4000), manual: z.boolean().optional() }),
  )).default({}),
}).default({
  enabled: true, defaultLang: "pt-BR", fallbackLang: "pt-BR", showSelector: true,
  enabledLangs: ["pt-BR", "es", "en", "pt-PT", "fr", "de", "it"], translations: {},
});
export type PresellI18n = z.infer<typeof i18nSchema>;
export const defaultI18n = (): PresellI18n => ({
  enabled: true, defaultLang: "pt-BR", fallbackLang: "pt-BR", showSelector: true,
  enabledLangs: ["pt-BR", "es", "en", "pt-PT", "fr", "de", "it"], translations: {},
});

const abTestSchema = z.object({
  enabled: z.boolean().default(false),
  /** Título da variante B do botão principal (o 1º botão habilitado). */
  variantBTitle: z.string().max(240).default(""),
  variantBBackgroundColor: hexColorSchema.default("#6366F1"),
  variantBTextColor: hexColorSchema.default("#FFFFFF"),
});

const seoSchema = z.object({
  title: z.string().max(160).default(""),
  description: z.string().max(300).default(""),
  imageUrl: imageUrlSchema.default(""),
  imagePositionX: z.number().min(0).max(100).default(50),
  imagePositionY: z.number().min(0).max(100).default(50),
  imageZoom: z.number().min(0.1).max(5).default(1),
  imageRotation: z.number().min(-180).max(180).default(0),
  imageFlipX: z.boolean().default(false),
  imageFlipY: z.boolean().default(false),
  imageFitMode: z.enum(["fill", "fit", "free"]).default("fill"),
  noindex: z.boolean().default(false),
  gaId: z.string().max(40).regex(/^(G-[A-Z0-9]+)?$/i).default(""),
  metaPixelId: z.string().max(40).regex(/^\d*$/).default(""),
  faviconUrl: imageUrlSchema.default(""),
  pixelId: z.string().max(80).default(""),
  tiktokPixelId: z.string().max(80).regex(/^[A-Za-z0-9]*$/).default(""),
});
const blockItemSchema = z.object({
  id: idSchema, name: shortText.default(""), text: longText.default(""),
  imageUrl: imageUrlSchema.default(""), 
  imagePositionX: z.number().min(0).max(100).default(50),
  imagePositionY: z.number().min(0).max(100).default(50),
  imageZoom: z.number().min(0.1).max(5).default(1),
  imageRotation: z.number().min(-180).max(180).default(0),
  imageFlipX: z.boolean().default(false),
  imageFlipY: z.boolean().default(false),
  imageFitMode: z.enum(["fill", "fit", "free"]).default("fill"),
  destination: destinationSchema.default(""),
  badge: shortText.default(""), rating: z.number().int().min(0).max(5).default(5),
  question: shortText.default(""), answer: longText.default(""),
});
const blockSchema = z.object({
  id: idSchema,
  type: z.enum(["previews", "text", "presence", "countdown", "coupon", "testimonials", "faq", "separator", "spacer"]),
  enabled: z.boolean().default(true), visible: z.boolean().default(true),
  title: shortText.default(""), subtitle: shortText.default(""), text: longText.default(""),
  imageUrl: imageUrlSchema.default(""), 
  imagePositionX: z.number().min(0).max(100).default(50),
  imagePositionY: z.number().min(0).max(100).default(50),
  imageZoom: z.number().min(0.1).max(5).default(1),
  imageRotation: z.number().min(-180).max(180).default(0),
  imageFlipX: z.boolean().default(false),
  imageFlipY: z.boolean().default(false),
  imageFitMode: z.enum(["fill", "fit", "free"]).default("fill"),
  destination: destinationSchema.default(""),
  buttonLabel: shortText.default(""), code: z.string().max(80).default(""),
  layout: z.enum(["grid", "carousel", "grid3", "mosaic", "stacked"]).default("grid"),
  alignment: z.enum(["left", "center", "right"]).default("center"),
  size: z.enum(["small", "medium", "large"]).default("medium"),
  countdownMode: z.enum(["date", "visit", "daily"]).default("visit"),
  countdownMinutes: z.number().int().min(1).max(10080).default(15),
  countdownEndAt: z.string().max(40).default(""), expiredText: shortText.default(""),
  items: z.array(blockItemSchema).max(40).default([]),
});
const protectionSchema = z.object({
  ageGate: z.boolean().default(false),
  passwordHash: z.string().max(128).regex(/^([a-f0-9]{64})?$/).default(""),
  botFilter: z.enum(["off", "light", "normal", "strict"]).default("off"),
  allowedCountries: z.string().max(1200).default(""),
  blockedCountries: z.string().max(1200).default(""),
  countryFilterEnabled: z.boolean().default(false),
  countryMode: z.enum(["allow", "block"]).default("allow"),
  checkBrowserLanguage: z.boolean().default(false),
  blockDestination: z.enum(["block-page", "not-found", "redirect"]).default("block-page"),
  blockRedirectUrl: z.string().max(2048).default(""),
  botDestination: z.enum(["not-found", "block-page", "redirect"]).default("not-found"),
  botRedirectUrl: z.string().max(2048).default(""),
  scheduleEnabled: z.boolean().default(false),
  scheduleDays: z.string().max(40).default("0,1,2,3,4,5,6"),
  scheduleStart: z.string().max(5).default("00:00"), scheduleEnd: z.string().max(5).default("23:59"),
  expiresAt: z.string().max(40).default(""), copyProtection: z.boolean().default(false),
});
export type PresellBlock = z.infer<typeof blockSchema>;
export function buttonDestination(item: PresellConfig["buttons"][number]): string {
  // Escopo presell: Link, WhatsApp, Telegram, E-mail, Telefone, Copiar texto.
  // Legado "robot"/"checkout" de dados antigos nao quebra: robo vira link
  // t.me e checkout vira o link salvo, sem processar pagamento aqui.
  if (item.destinationType === "telegram" || item.destinationType === "robot") {
    const raw = item.destinationType === "telegram" ? item.telegramUsername : item.robotUsername;
    const user = raw.trim().replace(/^@/, "").replace(/^https?:\/\/(t\.me|telegram\.me)\//i, "").split(/[/?#]/)[0];
    return /^[A-Za-z0-9_]{3,64}$/.test(user) ? `https://t.me/${user}` : item.url;
  }
  if (item.destinationType === "whatsapp") {
    const digits = item.whatsappNumber.replace(/\D/g, "");
    return digits.length >= 8 ? `https://wa.me/${digits}${item.whatsappMessage.trim() ? `?text=${encodeURIComponent(item.whatsappMessage.trim())}` : ""}` : item.url;
  }
  if (item.destinationType === "email") {
    const email = item.emailAddress.trim();
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? `mailto:${email}` : item.url;
  }
  if (item.destinationType === "phone") {
    const digits = item.phoneNumber.replace(/[^\d+]/g, "");
    return digits.replace(/\D/g, "").length >= 8 ? `tel:${digits}` : item.url;
  }
  if (item.destinationType === "copy") return item.copyText.trim() ? "#copiar" : item.url;
  if (item.destinationType === "checkout") return item.checkoutUrl || item.url;
  return item.url;
}

export const presellConfigSchema = z.object({
  profile: z.object({
    name: shortText,
    handle: shortText,
    subtitle: shortText,
    description: longText,
    status: shortText,
    badge: shortText,
    showVerified: z.boolean().default(false),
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
      blocks: z.boolean().default(true),
      footer: z.boolean(),
      badge: z.boolean(),
    }),
  }),
  sectionTitles: z.object({ highlights: shortText }),
  leadCapture: leadCaptureSchema.default({ enabled: false, title: "Quer receber novidades?", subtitle: "Deixe seu nome e WhatsApp — sem spam, só o essencial.", buttonLabel: "Quero receber", successMessage: "Obrigado! Seu contato foi registrado." }),
  i18n: i18nSchema,
  abTest: abTestSchema.default({ enabled: false, variantBTitle: "", variantBBackgroundColor: "#6366F1", variantBTextColor: "#FFFFFF" }),
  seo: seoSchema.default({ title: "", description: "", imageUrl: "", ...transformDefaults("image"), noindex: false, gaId: "", metaPixelId: "", faviconUrl: "", pixelId: "", tiktokPixelId: "" }),
  blocks: z.array(blockSchema).max(30).default([]),
  // Ordem única intercalada (molde): tokens "button:<id>", "highlight:<id>",
  // "block:<id>". Aditivo: página antiga sem ordem deriva botões→destaques→blocos.
  blockOrder: z.array(z.string().max(100)).max(120).default([]),
  // Switches do topo da aba Blocos (ZIP aprovado). Aditivo com default:
  // páginas antigas ganham os valores na leitura pelo schema.
  linkBehavior: z.object({
    openInApp: z.boolean().default(true),
    forceBrowser: z.boolean().default(false),
  }).default({ openInApp: true, forceBrowser: false }),
  protection: protectionSchema.default({ ageGate: false, passwordHash: "", botFilter: "off", allowedCountries: "", blockedCountries: "", countryFilterEnabled: false, countryMode: "allow", checkBrowserLanguage: false, blockDestination: "block-page", blockRedirectUrl: "", botDestination: "not-found", botRedirectUrl: "", scheduleEnabled: false, scheduleDays: "0,1,2,3,4,5,6", scheduleStart: "00:00", scheduleEnd: "23:59", expiresAt: "", copyProtection: false }),
  textStyles: textStylesSchema,
  socials: z.array(socialSchema).max(30),
  buttons: z.array(buttonSchema).max(50),
  highlights: z.array(highlightSchema).max(40),
  appearance: z.object({
    backgroundType: z.enum(["solid", "linear", "radial", "image", "video"]),
    modelName: z.string().max(80).default(""),
    backgroundVideoUrl: destinationSchema.default(""),
    backgroundVideoPositionX: z.number().min(0).max(100).default(50),
    backgroundVideoPositionY: z.number().min(0).max(100).default(50),
    backgroundVideoZoom: z.number().min(0.1).max(5).default(1),
    backgroundVideoRotation: z.number().min(-180).max(180).default(0),
    backgroundVideoFlipX: z.boolean().default(false),
    backgroundVideoFlipY: z.boolean().default(false),
    backgroundVideoFitMode: z.enum(["fill", "fit", "free"]).default("fill"),
    buttonShape: z.enum(["pill", "rounded", "square", "outline", "glass", "shadow"]).default("rounded"),
    buttonFill: z.enum(["solid", "outline", "glass"]).default("solid"),
    buttonBorderStyle: z.enum(["smooth", "torn", "wave"]).default("smooth"),
    buttonShadowLevel: z.enum(["none", "soft", "hard"]).default("soft"),
    buttonCornerRadius: z.union([z.literal(0), z.literal(6), z.literal(14), z.literal(22), z.literal(999)]).default(14),
    headerLayout: z.enum(["classic", "cover", "card", "compact", "classic-minimal", "inline-minimal", "cover-minimal", "band", "portrait", "name-on-photo", "name-above"]).default("classic-minimal"),
    coverUrl: imageUrlSchema.default(""),
    coverPositionX: z.number().min(0).max(100).default(50),
    coverPositionY: z.number().min(0).max(100).default(50),
    coverZoom: z.number().min(0.1).max(5).default(1),
    coverRotation: z.number().min(-180).max(180).default(0),
    coverFlipX: z.boolean().default(false),
    coverFlipY: z.boolean().default(false),
    coverFitMode: z.enum(["fill", "fit", "free"]).default("fill"),
    secondaryTextColor: hexColorSchema.default("#A1A1AA"),
    buttonTextColor: hexColorSchema.default("#FFFFFF"),
    nameFontFamily: z.enum(["Do sistema", "Inter", "DM Sans", "Poppins", "Montserrat", "Roboto", "Space Grotesk", "Sora", "Outfit", "Manrope", "Syne", "Oswald", "Bebas Neue", "Anton", "Archivo Black", "Space Mono", "DM Mono", "Playfair", "Playfair Display", "Lora", "Fraunces", "Instrument Serif", "Caveat", "Pacifico", "Permanent Marker", "Manrope", "system-ui", "serif", "Open Sans", "Lato", "Merriweather", "Raleway", "Nunito", "Work Sans", "Archivo", "Plus Jakarta Sans", "Libre Baskerville", "Dancing Script"]).default("Manrope"),
    nameFontSize: z.enum(["small", "medium", "large"]).default("medium"),
    nameBold: z.boolean().default(true),
    textFontSize: z.enum(["small", "medium", "large"]).default("medium"),
    buttonSize: z.enum(["small", "medium", "large"]).default("medium"),
    buttonTextAlign: z.enum(["auto", "left", "center", "right"]).default("auto"),
    buttonWidth: z.enum(["full", "auto"]).default("full"),
    blockSpacing: z.enum(["compact", "normal", "wide"]).default("normal"),
    blockEntry: z.enum(["none", "rise", "fade", "stagger", "down", "left", "right", "pop", "grow"]).default("rise"),
    buttonShadow: z.boolean().default(true),
    buttonArrow: z.boolean().default(true),
    buttonShadowColor: hexColorSchema.default("#000000"),
    buttonUppercase: z.boolean().default(false),
    buttonShine: z.boolean().default(false),
    nameUppercase: z.boolean().default(false),
    verifiedColor: hexColorSchema.default("#1D9BF0"),
    backgroundBlur: z.number().min(0).max(40).default(0),
    backgroundDarken: z.number().min(0).max(100).default(45),
    showMachBoxSeal: z.boolean().default(true),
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
    fontFamily: z.enum(["Do sistema", "Inter", "DM Sans", "Poppins", "Montserrat", "Roboto", "Space Grotesk", "Sora", "Outfit", "Manrope", "Syne", "Oswald", "Bebas Neue", "Anton", "Archivo Black", "Space Mono", "DM Mono", "Playfair", "Playfair Display", "Lora", "Fraunces", "Instrument Serif", "Caveat", "Pacifico", "Permanent Marker", "Manrope", "system-ui", "serif", "Open Sans", "Lato", "Merriweather", "Raleway", "Nunito", "Work Sans", "Archivo", "Plus Jakarta Sans", "Libre Baskerville", "Dancing Script"]),
    fontSize: z.number().min(8).max(28),
    fontWeight: z.number().int().min(300).max(900),
    lineHeight: z.number().min(0.8).max(2.5),
    letterSpacing: z.number().min(-2).max(12),
    cardStyle: z.enum(["glass", "solid", "outline"]),
  }),
  layout: z.object({
    sectionOrder: z.array(z.enum(["status", "avatar", "name", "handle", "subtitle", "description", "socials", "buttons", "helper", "highlights", "blocks", "footer"])).max(20),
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
      blocks: z.boolean().default(true),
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
    blocks: normalize(config.blocks ?? [], "block"),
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


export type BlockOrderToken = string;
export const blockToken = (kind: "button" | "highlight" | "block", id: string) => `${kind}:${id}`;
/** Ordem única intercalada; sem ordem salva, deriva a ordem antiga. */
export function orderedBlockTokens(config: PresellConfig): BlockOrderToken[] {
  const valid = new Set([
    ...config.buttons.map(b => blockToken("button", b.id)),
    ...config.highlights.map(h => blockToken("highlight", h.id)),
    ...(config.blocks ?? []).map(b => blockToken("block", b.id)),
  ]);
  const saved = (config.blockOrder ?? []).filter(t => valid.has(t));
  const missing = [...valid].filter(t => !saved.includes(t));
  return [...saved, ...missing];
}
export function moveBlockToken(config: PresellConfig, from: number, to: number): string[] {
  const order = orderedBlockTokens(config);
  if (from < 0 || to < 0 || from >= order.length || to >= order.length) return order;
  const [item] = order.splice(from, 1); order.splice(to, 0, item); return order;
}
/** Comportamento real dos switches na pública. forceBrowser vence: link web
 *  https (navegador). openInApp: esquema do app p/ Telegram/WhatsApp/Instagram.
 *  Sem nenhum: href original. */
export function applyLinkBehavior(href: string, behavior?: { openInApp: boolean; forceBrowser: boolean }): string {
  if (!href) return href;
  const b = behavior ?? { openInApp: true, forceBrowser: false };
  try {
    const u = new URL(href);
    if (b.forceBrowser) {
      if (u.protocol === "tg:") { const d = u.searchParams.get("domain"); return d ? `https://t.me/${d}` : href; }
      if (u.protocol === "whatsapp:") { const ph = u.searchParams.get("phone"); return ph ? `https://wa.me/${ph}` : href; }
      return href;
    }
    if (!b.openInApp) return href;
    if (u.hostname === "t.me" || u.hostname === "telegram.me") {
      const name = u.pathname.replace(/^\//, "").split("/")[0];
      if (name && !name.startsWith("+")) return `tg://resolve?domain=${encodeURIComponent(name)}`;
    }
    if (u.hostname === "wa.me") { const ph = u.pathname.replace(/\D/g, ""); if (ph) return `whatsapp://send?phone=${ph}${u.searchParams.get("text") ? `&text=${encodeURIComponent(u.searchParams.get("text")!)}` : ""}`; }
    if (u.hostname.endsWith("instagram.com")) { const name = u.pathname.replace(/^\//, "").split("/")[0]; if (name) return `instagram://user?username=${encodeURIComponent(name)}`; }
  } catch { return href; }
  return href;
}
/** audience botPassed: só mostra se filtro ligado e visitante passou (pública
 *  renderizada = passou; preview mostra com selo). Sem filtro, esconde. */
export function audienceVisible(audience: string | undefined, botFilterOn: boolean, isPreview: boolean): boolean {
  if (audience !== "botPassed") return true;
  return isPreview || botFilterOn;
}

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
      showVerified: false,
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
        blurred: false,
        blurIntensity: 70,
        opacity: 100,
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
        blocks: true,
        footer: true,
        badge: true,
      },
    },
    sectionTitles: { highlights: "EM DESTAQUE" },
    leadCapture: { enabled: false, title: "Quer receber novidades?", subtitle: "Deixe seu nome e WhatsApp — sem spam, só o essencial.", buttonLabel: "Quero receber", successMessage: "Obrigado! Seu contato foi registrado." },
    i18n: defaultI18n(),
    abTest: { enabled: false, variantBTitle: "", variantBBackgroundColor: "#6366F1", variantBTextColor: "#FFFFFF" },
    seo: { title: "", description: "", imageUrl: "", ...transformDefaults("image"), noindex: false, gaId: "", metaPixelId: "", faviconUrl: "", pixelId: "", tiktokPixelId: "" },
    blocks: [],
    blockOrder: [],
    linkBehavior: { openInApp: true, forceBrowser: false },
    protection: { ageGate: false, passwordHash: "", botFilter: "off", allowedCountries: "", blockedCountries: "", countryFilterEnabled: false, countryMode: "allow", checkBrowserLanguage: false, blockDestination: "block-page", blockRedirectUrl: "", botDestination: "not-found", botRedirectUrl: "", scheduleEnabled: false, scheduleDays: "0,1,2,3,4,5,6", scheduleStart: "00:00", scheduleEnd: "23:59", expiresAt: "", copyProtection: false },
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
      backgroundType: "solid",
      modelName: "",
      backgroundVideoUrl: "", ...transformDefaults("backgroundVideo"),
      buttonShape: "rounded", buttonFill: "glass", buttonBorderStyle: "smooth", buttonShadowLevel: "none", buttonCornerRadius: 14,
      headerLayout: "classic-minimal", coverUrl: "", ...transformDefaults("cover"), secondaryTextColor: "#C9B48A", buttonTextColor: "#FFFBEB",
      nameFontFamily: "Manrope", nameFontSize: "medium", nameBold: true, textFontSize: "medium",
      buttonSize: "medium", buttonTextAlign: "auto", buttonWidth: "full", blockSpacing: "normal",
      blockEntry: "rise", buttonShadow: true, buttonArrow: true, buttonShadowColor: "#000000", buttonUppercase: false, buttonShine: false, nameUppercase: false, verifiedColor: "#F59E0B", backgroundBlur: 0, backgroundDarken: 45, showMachBoxSeal: true,
      backgroundColor: "#171106",
      gradientStart: "#171106",
      gradientEnd: "#231A02",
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
      accent: "#F59E0B",
      accent2: "#D97706",
      textColor: "#FFFBEB",
      buttonColor: "#F59E0B",
      borderColor: "#786020",
      highlightColor: "#F59E0B",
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
      sectionOrder: ["status", "avatar", "name", "handle", "subtitle", "description", "socials", "buttons", "helper", "highlights", "blocks", "footer"],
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
        blocks: true,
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
    id, internalName, title, description, url, destinationType: "link", telegramUsername: "", emailAddress: "", phoneNumber: "", copyText: "", robotUsername: "", whatsappNumber: "", whatsappMessage: "", checkoutUrl: "", visibleFrom: "any", audience: "all", showFrom: "", showUntil: "", icon: "arrow", iconMode: "library", iconNetwork: "telegram", iconUrl: "", layout: "line", imageUrl: "", ...transformDefaults("image"), ...transformDefaults("iconImage"), iconPosition: "right", cardBlur: 0,
    enabled: true, visible: true, openInNewTab: true, inheritGlobalBackground: false, featured: false, autoClick: false, autoClickSeconds: 5,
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
      overlayOpacity: 0.75, textAlignment: "left", textPosition: "bottom", blurred: false, lockText: "Conteúdo bloqueado", autoPlay: true, gallery: [], galleryTransforms: [], videoUrl: "", ...transformDefaults("video"), cardHeight: 480, blurIntensity: 70, autoPlayInterval: 5, telegramRedirectEnabled: true, telegramOpenInNewTab: true,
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

const knownNetworks = new Set(["instagram", "telegram", "whatsapp", "tiktok", "youtube", "x", "facebook", "spotify", "twitch", "pinterest", "linkedin", "snapchat", "threads", "discord", "onlyfans", "privacy", "email", "website"]);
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
      textPosition: "bottom" as const, blurred: item.blurred === true, lockText: "Conteúdo bloqueado", autoPlay: true, gallery: [], galleryTransforms: [], videoUrl: "", ...transformDefaults("video"), cardHeight: 480, blurIntensity: 70, autoPlayInterval: 5, telegramRedirectEnabled: true, telegramOpenInNewTab: true,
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
      url, destinationType: "link", telegramUsername: "", emailAddress: "", phoneNumber: "", copyText: "", robotUsername: "", whatsappNumber: "", whatsappMessage: "", checkoutUrl: "", visibleFrom: "any", audience: "all", showFrom: "", showUntil: "",
      icon: "arrow", iconMode: "library", iconNetwork: "telegram", iconUrl: "", layout: "line", imageUrl: "", ...transformDefaults("image"), ...transformDefaults("iconImage"),
      iconPosition: "right", cardBlur: 0,
      enabled: Boolean(url),
      visible: true,
      openInNewTab: true,
      inheritGlobalBackground: false, featured: false, autoClick: false, autoClickSeconds: 5,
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
