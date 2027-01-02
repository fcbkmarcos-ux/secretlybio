import {
  ArrowUpRight, CalendarDays, Download, Globe2, Link2, Mail, MessageCircle, Phone, Share2, Sparkles,
} from "lucide-react";
import { SiFacebook, SiInstagram, SiPinterest, SiSnapchat, SiSpotify, SiTelegram, SiTiktok, SiWhatsapp, SiX, SiYoutube } from "react-icons/si";
import type { IconType } from "react-icons";
import React, { createContext, useContext, type CSSProperties, type ReactNode } from "react";
import { SYSTEM_STRINGS, type PageLang } from "@shared/i18n";

/** Idioma do visitante: textos fixos do sistema saem do dicionário. */
const PageLangContext = createContext<PageLang>("pt-BR");
const useSystemStrings = () => SYSTEM_STRINGS[useContext(PageLangContext)];
import type { PresellBlock, PresellConfig, PresellSocial, TextStyle } from "@shared/presell";
import { applyLinkBehavior, audienceVisible, buttonDestination, highlightTelegramHref, orderedBlockTokens, validateWhatsApp, withUtm, type PresellHighlight, type UtmSource } from "@shared/presell";
import { useEffect, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { DEFAULT_TRANSFORM, mediaTransformStyle, transformFrom, type MediaTransform } from "./media-transform";

type SocialBrand = PresellSocial["network"];
const socialBrands: Partial<Record<SocialBrand, IconType>> = {
  instagram: SiInstagram, telegram: SiTelegram, whatsapp: SiWhatsapp, tiktok: SiTiktok,
  youtube: SiYoutube, x: SiX, facebook: SiFacebook,
};

const buttonNetworkIcons = { facebook: SiFacebook, instagram: SiInstagram, kwai: Sparkles, pinterest: SiPinterest, snapchat: SiSnapchat, spotify: SiSpotify, telegram: SiTelegram, tiktok: SiTiktok, whatsapp: SiWhatsapp, x: SiX, youtube: SiYoutube };
const buttonNetworkColors = { facebook: "#1877f2", instagram: "#e4405f", kwai: "#ff6a00", pinterest: "#e60023", snapchat: "#e8d800", spotify: "#1db954", telegram: "#229ed9", tiktok: "#111111", whatsapp: "#25d366", x: "#111111", youtube: "#ff0000" };
const actionIcons = {
  none: null, arrow: ArrowUpRight, link: Link2, message: MessageCircle, phone: Phone,
  mail: Mail, calendar: CalendarDays, download: Download, sparkles: Sparkles,
};

/**
 * Layout compacto (pedido do dex, 2027-01-01): página simples com só o
 * botão principal + o módulo de destaque abaixo dele (sem outros blocos)
 * renderiza elegante e compacta — destaque ~30% menor, sem concorrer com
 * o botão e sem exigir rolagem no celular. Escopado nessa composição pra
 * não surpreender páginas com mais elementos; o config salvo não muda
 * (a altura configurada continua no editor, a renderização aplica o fator
 * igual na prévia e na pública).
 */
export const HIGHLIGHT_COMPACT_FACTOR = 0.7;

export function isCompactPresellLayout(config: PresellConfig): boolean {
  const visibleButtons = config.buttons.filter(item => item.enabled && item.visible && item.title.trim());
  const visibleHighlights = config.highlights.filter(item => item.enabled && item.visible);
  const visibleBlocks = (config.blocks ?? []).filter(item => item.enabled && item.visible);
  return visibleButtons.length === 1 && visibleHighlights.length === 1 && visibleBlocks.length === 0;
}

/** Altura renderizada do card do destaque no layout compacto: 70% da
 * configurada, com teto responsivo pra caber na tela do celular. */
export function compactHighlightHeight(cardHeight: number | undefined): { height: string; maxHeight: string } {
  const configured = Math.min(900, Math.max(160, cardHeight ?? 480));
  return { height: `${Math.round(configured * HIGHLIGHT_COMPACT_FACTOR)}px`, maxHeight: "52dvh" };
}

/** Marca um link de saída com a UTM da origem do visitante. */
function taggedHref(raw: string, utmSource?: UtmSource | null): string | undefined {
  const safe = safeHref(raw);
  if (!safe) return undefined;
  return withUtm(safe, utmSource);
}

function behavedHref(raw: string, utmSource: UtmSource | null | undefined, config: PresellConfig): string | undefined {
  const tagged = taggedHref(raw, utmSource);
  return tagged ? applyLinkBehavior(tagged, config.linkBehavior) : undefined;
}
const GOOGLE_FONTS: Record<string, string> = {
  Inter: "Inter:wght@400;600;700;800", "DM Sans": "DM+Sans:wght@400;600;700", Poppins: "Poppins:wght@400;600;700;800",
  Montserrat: "Montserrat:wght@400;600;700;800", Roboto: "Roboto:wght@400;500;700", "Space Grotesk": "Space+Grotesk:wght@400;600;700",
  Sora: "Sora:wght@400;600;700;800", Outfit: "Outfit:wght@400;600;700;800", Manrope: "Manrope:wght@400;600;700;800",
  Syne: "Syne:wght@600;700;800", Oswald: "Oswald:wght@500;600;700", "Bebas Neue": "Bebas+Neue", Anton: "Anton",
  "Archivo Black": "Archivo+Black", "Space Mono": "Space+Mono:wght@400;700", "DM Mono": "DM+Mono:wght@400;500",
  Playfair: "Playfair+Display:wght@500;700;800", "Playfair Display": "Playfair+Display:wght@500;700;800",
  Lora: "Lora:wght@400;600;700", Fraunces: "Fraunces:wght@500;700;900", "Instrument Serif": "Instrument+Serif",
  Caveat: "Caveat:wght@600;700", Pacifico: "Pacifico", "Permanent Marker": "Permanent+Marker",
};
export function fontFamilyCss(font: string): string {
  if (font === "Do sistema" || font === "system-ui") return "system-ui, sans-serif";
  if (font === "serif") return "Georgia, serif";
  if (font === "Playfair") return "'Playfair Display', Georgia, serif";
  return `'${font}', sans-serif`;
}
function useGoogleFonts(fonts: string[]) {
  const key = [...new Set(fonts)].sort().join("|");
  useEffect(() => {
    const families = key.split("|").map(f => GOOGLE_FONTS[f]).filter(Boolean);
    if (!families.length) return;
    const id = "linkmach-google-fonts";
    let link = document.getElementById(id) as HTMLLinkElement | null;
    if (!link) { link = document.createElement("link"); link.id = id; link.rel = "stylesheet"; document.head.appendChild(link); }
    link.href = `https://fonts.googleapis.com/css2?${families.map(f => `family=${f}`).join("&")}&display=swap`;
  }, [key]);
}
function safeHref(raw: string): string | undefined {
  if (!raw) return undefined;
  try {
    const url = new URL(raw);
    return ["https:", "http:", "mailto:", "tel:"].includes(url.protocol) && !url.username && !url.password ? raw : undefined;
  } catch {
    return undefined;
  }
}

function cssUrl(raw: string): string {
  if (/^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(raw)) return `url(${JSON.stringify(raw)})`;
  if ((raw.startsWith("/manus-storage/") || raw.startsWith("/uploads/")) && !raw.includes("..") && !raw.includes("\\")) return `url(${JSON.stringify(raw)})`;
  const safe = safeHref(raw);
  if (!safe || !/^https?:/i.test(safe)) return "none";
  return `url(${JSON.stringify(new URL(safe).href)})`;
}

/** Luminância relativa (WCAG) de uma cor #rrggbb; NaN se não for hex. */
export function hexLuminance(hex: string): number {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return Number.NaN;
  const [r, g, b] = [0, 2, 4].map(i => parseInt(m[1].slice(i, i + 2), 16) / 255)
    .map(v => v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
/** Cor de texto legível sobre um fundo: preto ou branco, o de maior contraste. */
export function readableOn(background: string): string {
  const lum = hexLuminance(background);
  if (Number.isNaN(lum)) return "#fff";
  const contrastWhite = 1.05 / (lum + 0.05);
  const contrastBlack = (lum + 0.05) / 0.05;
  return contrastBlack > contrastWhite ? "#111111" : "#ffffff";
}
/**
 * Transform da foto do destaque: a foto sempre preenche o card.
 * Zoom menor que 1 e translate de posição encolhiam/deslocavam a foto e
 * expunham o fundo do card (verde sólido) — a posição já é aplicada via
 * objectPosition, então aqui só entra zoom >= 1, rotação e espelho.
 */
export function highlightImageTransform(item: { imageZoom: number; imageRotation: number; imageFlipX: boolean; imageFlipY: boolean }): string {
  return `scale(${Math.max(1, item.imageZoom)}) rotate(${item.imageRotation}deg) scaleX(${item.imageFlipX ? -1 : 1}) scaleY(${item.imageFlipY ? -1 : 1})`;
}

function textStyle(style: TextStyle): CSSProperties {
  return {
    color: style.inheritGlobalColor ? "var(--pv-global-text-color)" : style.color,
    fontFamily: style.inheritGlobalFont ? "var(--pv-global-font-family)" : fontFamilyCss(style.fontFamily),
    fontSize: `${style.fontSize}px`,
    fontWeight: style.fontWeight,
    textAlign: style.alignment,
    lineHeight: style.lineHeight,
    letterSpacing: `${style.letterSpacing}px`,
    marginTop: `${style.marginTop}px`,
    marginBottom: `${style.marginBottom}px`,
    whiteSpace: style.preserveLineBreaks ? "pre-wrap" : "normal",
    display: style.visible ? undefined : "none",
  };
}

function pageBackground(config: PresellConfig): CSSProperties {
  const appearance = config.appearance;
  const direction = `${appearance.gradientDirection}deg`;
  const pageShadows = [
    appearance.shadow > 0 ? `0 ${appearance.shadow / 3}px ${appearance.shadow}px #0008` : "",
    appearance.borderGlow > 0 ? `0 0 ${appearance.borderGlow}px ${appearance.borderColor}66` : "",
  ].filter(Boolean).join(", ") || "none";
  let base: string = appearance.backgroundColor;
  if (appearance.backgroundType === "linear") base = `linear-gradient(${direction}, ${appearance.gradientStart}, ${appearance.gradientEnd})`;
  // Radial: o centro é fixo em 50% 50%. Antes `gradientDirection` (graus,
  // 0–360) era usado como porcentagem de posição, deslocando o gradiente
  // para fora da página (ex.: 135%). O ângulo só vale para o linear.
  // A ordem das cores também foi corrigida para coincidir com o linear
  // (início → fim), em vez de invertida.
  if (appearance.backgroundType === "radial") base = `radial-gradient(ellipse at 50% 50%, ${appearance.gradientStart}, ${appearance.gradientEnd} 75%)`;
  if (appearance.backgroundType === "image") {
    const image = cssUrl(appearance.backgroundImageUrl);
    // "Escurecimento" (brightness): aumentar o slider deve escurecer.
    // Antes a opacidade era `1 - brightness * opacity`, ou seja, aumentar
    // o slider clareava a imagem — o inverso do rótulo.
    if (image !== "none") { const darken = Math.max(appearance.backgroundDarken / 100, appearance.brightness * appearance.opacity); base = `linear-gradient(rgba(0,0,0,${darken}), rgba(0,0,0,${darken})), ${image}`; }
  }
  const radialAccent = `radial-gradient(ellipse at 50% 12%, ${appearance.accent}${Math.round(appearance.brightness * appearance.opacity * 55).toString(16).padStart(2, "0")}, transparent 43%)`;
  const radialSecondary = `radial-gradient(ellipse at 100% 50%, ${appearance.accent2}${Math.round(appearance.brightness * appearance.opacity * 38).toString(16).padStart(2, "0")}, transparent 43%)`;
  // Enquadramento da imagem de fundo (editado no MediaPicker): posição e
  // ajuste são aplicados aqui. Rotação/espelho são persistidos, mas o CSS
  // `background-image` não suporta rotação/espelho — por isso o zoom só
  // afeta o modo "free" (em cover/contain o navegador define o tamanho).
  const backgroundFit = appearance.backgroundImageFitMode === "fit" ? "contain" : appearance.backgroundImageFitMode === "free" ? `${Math.round(appearance.backgroundImageZoom * 100)}% auto` : "cover";
  return {
    backgroundColor: appearance.backgroundColor,
    backgroundImage: `${radialAccent}, ${radialSecondary}, ${base}`,
    backgroundSize: appearance.backgroundType === "image" ? `auto, auto, ${backgroundFit}` : "auto, auto, cover",
    backgroundPosition: appearance.backgroundType === "image" ? `center top, center top, ${appearance.backgroundImagePositionX}% ${appearance.backgroundImagePositionY}%` : "center top",
    color: appearance.textColor,
    border: `1px solid ${appearance.borderColor}`,
    boxShadow: pageShadows,
    fontFamily: fontFamilyCss(appearance.fontFamily),
    fontSize: `${appearance.fontSize}px`,
    fontWeight: appearance.fontWeight,
    lineHeight: appearance.lineHeight,
    letterSpacing: `${appearance.letterSpacing}px`,
    "--accent": appearance.accent,
    "--accent2": appearance.accent2,
    "--page": appearance.backgroundColor,
    "--pv-global-text-color": appearance.textColor,
    "--pv-global-font-family": fontFamilyCss(appearance.fontFamily),
    "--pv-highlight-color": appearance.highlightColor,
    "--pv-opacity": appearance.opacity,
    "--pv-transparency": appearance.transparency,
    "--pv-blur": `${appearance.blur}px`, "--pv-bg-blur": `${appearance.backgroundBlur}px`, "--pv-bg-darken": appearance.backgroundDarken / 100, "--pv-verified": appearance.verifiedColor,
    "--pv-glow": `${appearance.glow}px`,
    "--pv-border-glow": `${appearance.borderGlow}px`,
    "--pv-shadow": `${appearance.shadow}px`,
    "--pv-border-color": appearance.borderColor,
  } as CSSProperties;
}

/** Marca de clique-para-editar: só existe na prévia do editor. */
const editAttr = (preview: boolean | undefined, target: string) =>
  preview ? { "data-edit-target": target, title: "Clique para editar" } : {};

function isSectionVisible(config: PresellConfig, key: keyof PresellConfig["layout"]["sectionVisibility"]): boolean {
  return config.layout.sectionVisibility[key];
}

function SocialLogo({ network, size }: { network: SocialBrand; size: number }) {
  const Brand = socialBrands[network];
  if (Brand) return <Brand size={size} aria-hidden="true" focusable="false" />;
  if (network === "website") return <Globe2 size={size} aria-hidden="true" />;
  return <Link2 size={size} aria-hidden="true" />;
}

function ButtonContent({ config, item, textColorOverride, preview }: { config: PresellConfig; item: PresellConfig["buttons"][number]; textColorOverride?: string; preview?: boolean }) {
  const Icon = actionIcons[item.icon];
  const NetworkIcon = buttonNetworkIcons[item.iconNetwork];
  const titleStyle: TextStyle = {
    ...config.textStyles.buttonTitle,
    color: textColorOverride ?? (item.inheritGlobalBackground ? config.appearance.buttonTextColor : item.style.textColor),
    fontSize: item.style.fontSize,
    fontWeight: item.style.fontWeight,
  };
  return <>
    {item.iconMode === "library" && <span className="pv-network-icon" style={{ background: buttonNetworkColors[item.iconNetwork] }}><NetworkIcon size={19} color="#fff" aria-hidden="true" /></span>}
    {item.iconMode === "url" && item.iconUrl && <img className="pv-custom-icon" src={item.iconUrl} alt="" loading="lazy" style={mediaTransformStyle(transformFrom(item, "iconImage"))} />}
    {item.iconMode !== "none" && item.iconMode !== "library" && item.iconMode !== "url" && item.icon !== "none" && item.iconPosition === "left" && Icon && <Icon className="pv-action-icon" size={17} aria-hidden="true" />}
    <span className="pv-button-copy">
      <strong style={textStyle(titleStyle)} {...editAttr(preview, "field:Texto do botão")}>{item.title}</strong>
      {item.description && <small {...editAttr(preview, "field:Texto de apoio (opcional)")} style={{ ...textStyle(config.textStyles.buttonDescription), color: "inherit", opacity: 0.82 }}>{item.description}</small>}
    </span>
    {config.appearance.buttonArrow && <ArrowUpRight className="pv-action-icon" size={17} aria-hidden="true" />}
  </>;
}

function Avatar({ config, preview }: { config: PresellConfig; preview?: boolean }) {
  const avatar = config.profile.avatar;
  const [failedUrl, setFailedUrl] = useState("");
  const radius = avatar.shape === "circle" || avatar.shape === "oval" || avatar.shape === "ring" ? "50%"
    : avatar.shape === "arch" ? "999px 999px 18px 18px"
    : avatar.shape === "portrait" ? "22px" : avatar.shape === "rounded" ? "22%" : "10px";
  const frameWidth = avatar.shape === "oval" ? Math.round(avatar.size * 0.78) : avatar.shape === "portrait" ? Math.round(avatar.size * 0.82) : avatar.size;
  const frameHeight = avatar.shape === "portrait" ? Math.round(avatar.size * 1.28) : avatar.size;
  const frameStyle: CSSProperties = {
    width: `${frameWidth}px`, height: `${frameHeight}px`, borderRadius: radius,
    border: `${avatar.shape === "ring" ? Math.max(4, avatar.borderWidth) : avatar.borderWidth}px solid ${avatar.borderColor}`,
    outline: avatar.shape === "ring" ? `3px solid ${config.appearance.accent}` : undefined, outlineOffset: avatar.shape === "ring" ? "4px" : undefined,
    boxShadow: `0 0 0 ${Math.max(0, avatar.glow / 4)}px ${avatar.borderColor}22, 0 0 0 ${avatar.glow / 2}px ${avatar.borderColor}22, 0 0 ${avatar.glow}px ${avatar.borderColor}55, 0 ${avatar.shadow / 2}px ${avatar.shadow * 2}px #0008`,
  };
  // Borrar a foto de perfil + opacidade: mesmo padrão do destaque
  // (intensidade 0–100% → blur até 20px). Com borrão, a foto amplia um
  // pouco para a borda transparente do blur não aparecer dentro da moldura.
  const avatarBlurred = avatar.blurred === true;
  const avatarOpacity = Math.min(100, Math.max(0, avatar.opacity ?? 100)) / 100;
  const hasAvatarImage = Boolean(avatar.url && failedUrl !== avatar.url);
  const imageStyle: CSSProperties = {
    objectPosition: `${avatar.positionX}% ${avatar.positionY}%`,
    objectFit: avatar.imageFitMode === "fit" ? "contain" : "cover",
    transform: `translate(${(avatar.positionX - 50) / 2}%, ${(avatar.positionY - 50) / 2}%) scale(${avatar.zoom * (avatarBlurred ? 1.15 : 1)}) rotate(${avatar.imageRotation}deg) scaleX(${avatar.imageFlipX ? -1 : 1}) scaleY(${avatar.imageFlipY ? -1 : 1})`,
    transformOrigin: `${avatar.positionX}% ${avatar.positionY}%`,
    filter: avatarBlurred ? `blur(${((avatar.blurIntensity ?? 70) / 100) * 20}px)` : undefined,
    opacity: avatarOpacity,
  };
  const nameIsPublic = config.layout.sectionVisibility.name && config.profile.visibility.name && config.textStyles.name.visible;
  const publicName = nameIsPublic ? config.profile.name.trim() : "";
  const initials = (publicName || config.profile.name.trim()).split(/\s+/).slice(0, 2).map(part => part[0]?.toUpperCase()).join("") || "✦";
  const alignSelf = config.layout.alignment === "left" ? "flex-start" : config.layout.alignment === "right" ? "flex-end" : "center";
  return <div className={`pv-avatar-area pv-avatar-shape-${avatar.shape}`} style={{ alignSelf }} {...editAttr(preview, "profile:avatar")}>
    <div className="pv-avatar-frame" style={frameStyle}>
      <span className="pv-avatar-fallback" style={hasAvatarImage ? { visibility: "hidden" } : undefined} aria-hidden={hasAvatarImage} aria-label={hasAvatarImage ? undefined : "Foto de perfil ainda não definida"}>{initials}</span>
      {hasAvatarImage && <img className="pv-avatar-image" src={avatar.url} onError={() => setFailedUrl(avatar.url)} alt={publicName ? `Foto de ${publicName}` : "Foto de perfil"} style={imageStyle} width={avatar.size} height={avatar.size} />}
    </div>
  </div>;
}

function ProfileStatus({ config }: { config: PresellConfig }) {
  if (!config.profile.status.trim() || !config.textStyles.status.visible) return null;
  return <div className="public-top" style={textStyle(config.textStyles.status)}><span className="live-dot" aria-hidden="true" />{config.profile.status}</div>;
}

function PublicSocials({ config, utmSource, preview }: { config: PresellConfig; utmSource?: UtmSource | null; preview?: boolean }) {
  const items = config.socials.filter(item => item.enabled && item.url && safeHref(item.url));
  if (items.length === 0) return null;
  return <nav className="social-row" aria-label="Redes sociais" {...editAttr(preview, "profile:socials")}>{items.map(item => <a
    key={item.id} href={taggedHref(item.url, utmSource)} target="_blank" rel="noopener noreferrer"
    aria-label={item.label || item.network} title={item.label || item.network}
    data-analytics-event="social_click" data-analytics-id={item.id}
    style={{ color: item.color, width: `${item.size + 10}px`, height: `${item.size + 10}px`, borderColor: `${item.color}55`, boxShadow: `0 2px var(--pv-shadow, 16px) #0008, 0 0 var(--pv-border-glow, 0px) ${item.color}55` }}
  ><SocialLogo network={item.network} size={item.size} /></a>)}</nav>;
}

function AutoClickBadge({ seconds, href, preview }: { seconds: number; href?: string; preview?: boolean }) {
  const [left, setLeft] = useState(seconds);
  useEffect(() => {
    if (preview || !href) return;
    setLeft(seconds);
    const tick = setInterval(() => setLeft(v => v - 1), 1000);
    const go = setTimeout(() => { window.location.href = href; }, seconds * 1000);
    return () => { clearInterval(tick); clearTimeout(go); };
  }, [seconds, href, preview]);
  return <span className="pv-auto-click" aria-label={`Abre automaticamente em ${Math.max(left,0)} segundos`}>{Math.max(left, 0)}s</span>;
}
function PublicButtons({ config, utmSource, abVariant, preview, onlyId }: { config: PresellConfig; utmSource?: UtmSource | null; abVariant?: "a" | "b"; preview?: boolean; onlyId?: string }) {
  const sys = useSystemStrings();
  const now = Date.now();
  const items = config.buttons.filter(item => (!onlyId || item.id === onlyId) && audienceVisible(item.audience, config.protection.botFilter !== "off", Boolean(preview)) && item.enabled && item.visible && item.title.trim() && (item.destinationType === "copy" ? item.copyText.trim().length > 0 : safeHref(buttonDestination(item)))
    && (item.visibleFrom === "any" || (item.visibleFrom === "direct" ? !utmSource : utmSource === item.visibleFrom))
    && (!item.showFrom || now >= new Date(item.showFrom).getTime())
    && (!item.showUntil || now <= new Date(item.showUntil).getTime()));
  if (!items.length) return null;
  // Teste A/B: só o botão principal (o 1º) tem variante B. Sem login, sem
  // etapas: a variante é sorteada no servidor a cada carregamento.
  const ab = config.abTest;
  const abActive = ab.enabled && abVariant === "b" && ab.variantBTitle.trim().length > 0;
  const justify = config.layout.buttonPosition === "left" ? "flex-start" : config.layout.buttonPosition === "right" ? "flex-end" : "center";
  return <section className="pv-buttons-section" aria-label="Links">
    {config.textStyles.sectionTitle.visible && <h2 className="section-heading" style={textStyle(config.textStyles.sectionTitle)}><span>LINKS</span><i /></h2>}
    <div className="pv-buttons" style={{ justifyContent: justify }}>
    {items.map((item, index) => {
      const isMain = index === 0 && abActive;
      const displayItem = isMain ? { ...item, title: ab.variantBTitle } : item;
      const style = item.style;
      const background = isMain
        ? ab.variantBBackgroundColor
        : item.featured ? (style.backgroundType === "gradient" ? `linear-gradient(110deg, ${style.gradientStart}, ${style.gradientEnd})` : style.backgroundColor) : item.inheritGlobalBackground ? config.appearance.buttonColor : style.backgroundType === "gradient" ? `linear-gradient(110deg, ${style.gradientStart}, ${style.gradientEnd})` : style.backgroundColor;
      const baseTextColor = isMain ? ab.variantBTextColor : item.featured || !item.inheritGlobalBackground ? style.textColor : config.appearance.buttonTextColor;
      // Em destaque sobre degradê/cor clara, texto branco some: se o
      // contraste do texto salvo com o fundo for baixo, usa preto/branco
      // legível (só na exibição; a cor salva não muda).
      const bgForContrast = style.backgroundType === "gradient"
        ? (hexLuminance(style.gradientStart) > hexLuminance(style.gradientEnd) ? style.gradientStart : style.gradientEnd)
        : style.backgroundColor;
      const textLum = hexLuminance(baseTextColor);
      const bgLum = hexLuminance(bgForContrast);
      const contrast = Number.isNaN(textLum) || Number.isNaN(bgLum) ? 21
        : (Math.max(textLum, bgLum) + 0.05) / (Math.min(textLum, bgLum) + 0.05);
      const textColor = item.featured && contrast < 3 ? readableOn(bgForContrast) : baseTextColor;
      const shape = config.appearance.buttonShape;
      // Compatibilidade: páginas antigas só tinham buttonShape/buttonShadow.
      const fill = shape === "outline" || shape === "glass" ? shape : config.appearance.buttonFill;
      const shadowLevel = shape === "shadow" ? "hard" : !config.appearance.buttonShadow ? "none" : config.appearance.buttonShadowLevel;
      const cornerRadius = shape === "pill" && config.appearance.buttonCornerRadius === 14 ? 999
        : shape === "square" && config.appearance.buttonCornerRadius === 14 ? 0
        : config.appearance.buttonCornerRadius;
      const borderStyle = config.appearance.buttonBorderStyle;
      const textAlign = config.appearance.buttonTextAlign === "auto"
        ? ((item.iconMode === "library" || (item.iconMode === "url" && item.iconUrl) || (item.icon !== "none" && item.iconPosition === "left")) ? "left" : "center")
        : config.appearance.buttonTextAlign;
      const sizeScale = config.appearance.buttonSize === "small" ? 0.85 : config.appearance.buttonSize === "large" ? 1.2 : 1;
      const buttonStyle: CSSProperties = {
        width: item.layout === "half" ? "calc(50% - 6px)" : config.appearance.buttonWidth === "auto" || style.width === "auto" ? "auto" : "100%",
        minHeight: `${Math.round(style.height * sizeScale)}px`, textAlign,
        marginTop: `${style.marginTop}px`, marginBottom: `${style.marginBottom}px`,
        borderRadius: `${cornerRadius}px`, border: `${Math.max(style.borderWidth, fill === "outline" ? 1.5 : 0)}px solid ${style.borderColor}`,
        background: fill === "outline" ? "transparent" : fill === "glass" ? `${!item.inheritGlobalBackground || item.featured ? (style.backgroundType === "gradient" ? style.gradientStart : style.backgroundColor) : config.appearance.buttonColor}33` : background,
        color: style.textColor, fontSize: `${Math.round(style.fontSize * sizeScale)}px`, fontWeight: style.fontWeight,
        backdropFilter: fill === "glass" ? "blur(10px) saturate(1.4)" : undefined,
        clipPath: borderStyle === "torn"
          ? "polygon(0 8%,4% 2%,11% 7%,19% 1%,28% 6%,37% 2%,46% 7%,55% 1%,64% 6%,73% 2%,82% 7%,91% 2%,100% 8%,99% 92%,92% 98%,83% 93%,74% 99%,65% 94%,56% 98%,47% 93%,38% 99%,29% 94%,20% 98%,11% 93%,3% 98%,0 92%)"
          : borderStyle === "wave"
            ? "polygon(0 10%,8% 3%,18% 9%,30% 3%,42% 9%,54% 3%,66% 9%,78% 3%,90% 9%,100% 4%,100% 90%,90% 97%,78% 91%,66% 97%,54% 91%,42% 97%,30% 91%,18% 97%,8% 91%,0 96%)"
            : undefined,
        filter: shadowLevel === "hard" ? `drop-shadow(0 10px 14px ${config.appearance.buttonShadowColor}bb)` : shadowLevel === "soft" ? `drop-shadow(0 5px 10px ${config.appearance.buttonShadowColor}66)` : undefined,
        textTransform: config.appearance.buttonUppercase ? "uppercase" : undefined,
        boxShadow: shadowLevel === "none" ? "none" : shadowLevel === "hard"
          ? `0 14px 34px ${config.appearance.buttonShadowColor}cc, 0 0 ${style.glow}px ${style.gradientStart}88`
          : `0 ${Math.max(1, style.shadow / 3)}px ${style.shadow}px #0007, 0 0 var(--pv-border-glow, 0px) ${style.borderColor}55, 0 0 ${style.glow}px ${style.gradientStart}55`,
      };
      return <a
        className={`public-cta pv-button ${item.featured ? "pv-button-featured" : ""} pv-button-layout-${item.layout} pv-button-fill-${fill} pv-button-border-${borderStyle} pv-button-text-${textAlign} ${style.animation !== "none" ? `pv-animation-${style.animation}` : ""} pv-icon-left ${config.appearance.buttonShine ? "pv-button-shine" : ""}`}
        key={item.id} href={item.destinationType === "copy" ? undefined : behavedHref(buttonDestination(item), utmSource, config)} target={item.destinationType !== "copy" && item.openInNewTab ? "_blank" : undefined} onClick={item.destinationType === "copy" ? event => { event.preventDefault(); void navigator.clipboard?.writeText(item.copyText); toast.success(sys.copied); } : undefined}
        rel={item.openInNewTab ? "noopener noreferrer" : undefined} style={{ ...buttonStyle, color: textColor }}
        data-analytics-event="button_click" data-analytics-id={item.id}
        aria-label={[displayItem.title, item.description].filter(Boolean).join(". ")}
      >{item.layout === "card" && (item.imageUrl
        ? <img className="pv-button-card-photo" src={item.imageUrl} alt="" loading="lazy" style={mediaTransformStyle(transformFrom(item, "image"), (item.cardBlur ?? 0) > 0 ? `blur(${((item.cardBlur ?? 0) / 100) * 20}px)` : undefined)} />
        : <span className="pv-button-card-photo pv-button-card-empty" aria-hidden="true">{preview ? "Envie uma foto para o card" : ""}</span>)}<span className="pv-button-row"><ButtonContent config={config} item={displayItem} textColorOverride={textColor} preview={preview} /></span>{item.featured && <span className="pv-featured-badge">{sys.featured}</span>}{item.autoClick && <AutoClickBadge seconds={item.autoClickSeconds} href={behavedHref(buttonDestination(item), utmSource, config)} preview={preview} />}</a>;
    })}
    </div>
  </section>;
}

/**
 * Tela cheia do destaque: abre na hora porque a imagem já foi
 * pré-carregada na página (loading="eager" + fetchPriority="high").
 * O clique no destaque não sai mais direto para o Instagram — a imagem
 * abre instantaneamente aqui, e o botão "Ver reel" leva para o reel.
 * Fecha com o X, clicando fora da imagem ou com a tecla Escape.
 */
function HighlightLightbox({ item, utmSource, onClose }: { item: PresellConfig["highlights"][number]; utmSource?: UtmSource | null; onClose: () => void }) {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") onClose(); };
    document.addEventListener("keydown", onKey);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = previousOverflow;
    };
  }, [onClose]);
  const reelHref = taggedHref(item.destination, utmSource);
  return <div className="pv-lightbox" role="dialog" aria-modal="true" aria-label={[item.title, item.category].filter(Boolean).join(" — ") || "Imagem do destaque"} onClick={onClose}>
    <button type="button" className="pv-lightbox-close" onClick={onClose} aria-label="Fechar">✕</button>
    <div className="pv-lightbox-media" onClick={event => event.stopPropagation()}>
      {item.imageUrl && <img src={item.imageUrl} alt={item.title ? `${item.title}${item.category ? ` — ${item.category}` : ""}` : item.category || "Imagem do destaque"} />}
      <div className="pv-lightbox-caption">
        {item.category && <small>{item.category}</small>}
        {item.title && <strong>{item.title}</strong>}
        {item.description && <span>{item.description}</span>}
        {reelHref && <a className="pv-lightbox-reel" href={reelHref} target="_blank" rel="noopener noreferrer">Ver reel no Instagram</a>}
      </div>
    </div>
  </div>;
}

function PublicHighlights({ config, utmSource, onlyId, preview }: { config: PresellConfig; utmSource?: UtmSource | null; onlyId?: string; preview?: boolean }) {
  const items = config.highlights.filter(item => (!onlyId || item.id === onlyId) && item.enabled && item.visible);
  // Destaque aberto em tela cheia. Começa fechado; o clique abre na hora
  // porque a capa já está em cache (pré-carregada junto com a página).
  const [openId, setOpenId] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  useEffect(() => { const t = setInterval(() => setTick(v => v + 1), 1000); return () => clearInterval(t); }, []);
  const cycleEntry = (item: PresellConfig["highlights"][number]): { src: string; transform: MediaTransform } => {
    const entries = [
      ...(item.imageUrl ? [{ src: item.imageUrl, transform: transformFrom(item, "image") }] : []),
      ...item.gallery.filter(Boolean).map((src, index) => ({
        src,
        transform: item.galleryTransforms?.[index] ?? DEFAULT_TRANSFORM,
      })),
    ];
    return entries.length
      ? entries[item.autoPlay ? Math.floor(tick / (item.autoPlayInterval ?? 5)) % entries.length : 0]
      : { src: "", transform: DEFAULT_TRANSFORM };
  };
  const openItem = openId ? items.find(item => item.id === openId) : undefined;
  // Destaque inteiro clicável: com redirecionamento do Telegram ligado e
  // link válido, qualquer parte (imagem, título, texto) vai direto ao
  // grupo, sem página intermediária. Config antigo ofuscado com outro
  // destino mantém o clique direto de antes; desligado/inválido abre a
  // imagem (sem ofuscar) em vez de quebrar.
  // A página pública é HTML renderizado no servidor, sem hidratação do
  // React: um <button onClick> fica morto lá (foi o bug da grupinho
  // free — foco/borda, mas nada navega). Com destino, o destaque sai
  // como <a href> de verdade; na prévia do editor o clique normal é
  // interceptado para editar e o Ctrl+clique testa o link.
  const highlightLinkHref = (item: PresellHighlight): string | null => {
    const telegramHref = highlightTelegramHref(item);
    if (telegramHref) return taggedHref(telegramHref, utmSource) ?? telegramHref;
    if (item.telegramRedirectEnabled === undefined && item.blurred) return taggedHref(item.destination, utmSource) ?? null;
    return null;
  };
  const highlightClick = (item: PresellHighlight) => {
    if (!item.blurred) setOpenId(item.id);
  };
  if (!items.length) return null;
  const aspect = config.layout.highlightAspect.replace(":", " / ");
  // Card principal (toque Stan): o 1º destaque vira o card grande do topo,
  // com selo DESTAQUE e "Ver agora". Sem campo novo e sem duplicar: ele sai
  // da grade e os demais destaques seguem em cards (toque Beacons).
  const [hero, ...rest] = items;
  const heroEntry = cycleEntry(hero);
  const heroImg = hero.videoUrl
    ? <video src={hero.videoUrl} autoPlay muted loop playsInline preload="metadata" style={{ position: "absolute", inset: 0, width: "100%", height: "100%", ...mediaTransformStyle(transformFrom(hero, "video"), hero.blurred ? `blur(${((hero.blurIntensity ?? 70) / 100) * 20}px) brightness(.75)` : undefined) }} />
    : hero.imageUrl && <img src={heroEntry.src} alt={hero.title ? `${hero.title}${hero.category ? ` — ${hero.category}` : ""}` : hero.category || "Imagem do destaque"} loading="eager" fetchPriority="high" style={mediaTransformStyle(heroEntry.transform, hero.blurred ? `blur(${((hero.blurIntensity ?? 70) / 100) * 20}px) brightness(.75)` : undefined)} />;
  // Destaque ofuscado = igual ao print da Orion: título normal em cima,
  // foto desfocada, cadeado + texto no centro, legenda embaixo dentro do
  // card. Sem botão "Ver agora", sem play, sem selo.
  const heroLockedTitle = hero.title || config.sectionTitles.highlights;
  // Formato do destaque vale também no card principal: Largo = 16/9,
  // Quadrado = 1/1 (a altura salva não domina mais); Cartão = altura salva.
  const compact = isCompactPresellLayout(config);
  const heroMediaStyle: CSSProperties = hero.shape === "wide"
    ? { aspectRatio: "16 / 9", height: "auto" }
    : hero.shape === "square"
      ? { aspectRatio: "1 / 1", height: "auto" }
      : compact ? compactHighlightHeight(hero.cardHeight) : { height: hero.cardHeight ?? 480 };
  // Formato com proporção fixa não encolhe pela altura: no layout compacto
  // o card fica mais estreito e centralizado, proporcional ao botão.
  const heroButtonStyle: CSSProperties | undefined = compact && hero.shape !== "card"
    ? { width: "84%", marginInline: "auto" }
    : undefined;
  const heroContents = hero.blurred ? (
    <span className="pv-hero-media pv-hero-media-locked" style={heroMediaStyle}>
      {heroImg}
      {hero.overlayOpacity > 0 && <span className="pv-lock-shade" aria-hidden="true" style={{ background: `linear-gradient(to top, ${hero.overlayColor}${Math.round(hero.overlayOpacity * 255).toString(16).padStart(2, "0")}, transparent 60%)` }} />}
      {heroLockedTitle && <span className="pv-lock-title" {...editAttr(preview, "field:Título público")}>{heroLockedTitle}</span>}
      <span className="pv-lock-center" {...editAttr(preview, "field:Texto do cadeado")}><span aria-hidden="true">🔒</span>{hero.lockText && <small>{hero.lockText}</small>}</span>
      {(hero.description || hero.label) && <span className="pv-lock-caption" {...editAttr(preview, "field:Descrição")}>{hero.description || hero.label}</span>}
    </span>
  ) : (
    // Sem ofuscar: mesma estrutura do card com cadeado — foto preenchendo
    // o card inteiro, sombra embaixo e título/legenda dentro do card,
    // legíveis. Sem fundo verde vazio, sem selo cortado, sem título fora.
    <span className="pv-hero-media pv-hero-media-open" style={heroMediaStyle}>
      {heroImg}
      <span className="pv-lock-shade" aria-hidden="true" style={{ background: "linear-gradient(to top, rgba(0,0,0,.78) 0%, rgba(0,0,0,.35) 45%, transparent 75%)" }} />
      <span className="pv-hero-badge">DESTAQUE</span>
      <span className="pv-hero-open-copy">
        {hero.category && <small {...editAttr(preview, "field:Categoria")}>{hero.category}</small>}
        {hero.title && <strong {...editAttr(preview, "field:Título público")}>{hero.title}</strong>}
        {(hero.description || hero.label) && <span {...editAttr(preview, "field:Descrição")}>{hero.description || hero.label}</span>}
        <span className="pv-hero-open-cta">Ver agora →</span>
      </span>
    </span>
  );
  return <section className={`pv-highlights-section${compact ? " pv-highlights-compact" : ""}`} aria-label={config.sectionTitles.highlights || "Destaques"}>
    {(() => {
      const heroHref = highlightLinkHref(hero);
      const heroClass = `${hero.blurred ? "pv-hero pv-hero-locked" : "pv-hero"}${compact ? " pv-hero-compact" : ""}`;
      const heroLabel = [hero.title, hero.category, hero.description].filter(Boolean).join(". ") || "Abrir destaque principal";
      return heroHref
        ? <a style={heroButtonStyle} className={heroClass} key={hero.id} href={heroHref} target={(hero.telegramOpenInNewTab ?? true) ? "_blank" : undefined} rel="noopener noreferrer" data-analytics-event="highlight_click" data-analytics-id={hero.id} data-destination={heroHref} aria-label={heroLabel}>{heroContents}</a>
        : <button type="button" style={heroButtonStyle} className={heroClass} key={hero.id} onClick={() => highlightClick(hero)} data-analytics-event="highlight_click" data-analytics-id={hero.id} data-destination={taggedHref(hero.destination, utmSource) ?? ""} aria-label={heroLabel}>{heroContents}</button>;
    })()}
    {rest.length > 0 && <>
    {config.textStyles.sectionTitle.visible && <h2 className="section-heading" style={textStyle(config.textStyles.sectionTitle)}><span>{config.sectionTitles.highlights || "EM DESTAQUE"}</span><i /></h2>}
    <div className={`highlight-grid pv-highlight-grid pv-highlight-cols-${config.layout.highlightColumns}`} style={{ gridTemplateColumns: `repeat(${config.layout.highlightColumns}, minmax(0, 1fr))`, gap: `${config.layout.spacingHorizontal}px` }}>
      {rest.map(item => {
        const style: CSSProperties = {
          aspectRatio: item.shape === "square" ? "1 / 1" : item.shape === "wide" ? "16 / 9" : item.aspectRatio === "auto" ? aspect : item.aspectRatio === "custom" ? String(item.customAspectRatio) : item.aspectRatio.replace(":", " / "),
          width: "100%", maxWidth: `${item.width}px`, height: item.shape === "card" ? `${item.cardHeight ?? 480}px` : undefined,
          border: `${item.borderWidth}px solid ${item.inheritGlobalBorderColor ? config.appearance.highlightColor : item.borderColor}`, borderRadius: `${item.borderRadius}px`,
          boxShadow: `0 ${item.shadow / 3}px ${item.shadow}px #0007, 0 0 var(--pv-border-glow, 0px) ${item.borderColor}55`,
          "--pv-overlay": item.overlayColor, "--pv-overlay-opacity": item.overlayOpacity,
          "--pv-text-align": item.textAlignment,
          "--pv-text-position": item.textPosition === "top" ? "flex-start" : item.textPosition === "center" ? "center" : "flex-end",
          "--pv-text-block-align": item.textAlignment === "left" ? "flex-start" : item.textAlignment === "right" ? "flex-end" : "center",
        } as CSSProperties;
        const contents = <>
          {item.videoUrl
            ? <video src={item.videoUrl} autoPlay muted loop playsInline preload="metadata" style={{ position: "absolute", inset: 0, width: "100%", height: "100%", ...mediaTransformStyle(transformFrom(item, "video"), item.blurred ? `blur(${((item.blurIntensity ?? 70) / 100) * 20}px) brightness(.75)` : undefined) }} />
            : item.imageUrl && <img src={cycleEntry(item).src} alt={item.title ? `${item.title}${item.category ? ` — ${item.category}` : ""}` : item.category || "Imagem do destaque"} loading="eager" fetchPriority="high" width={item.width} height={item.height} style={mediaTransformStyle(cycleEntry(item).transform, item.blurred ? `blur(${((item.blurIntensity ?? 70) / 100) * 20}px) brightness(.75)` : undefined)} />}
          {item.blurred ? <>
            {item.overlayOpacity > 0 && <span className="pv-lock-shade" aria-hidden="true" style={{ background: `linear-gradient(to top, ${item.overlayColor}${Math.round(item.overlayOpacity * 255).toString(16).padStart(2, "0")}, transparent 60%)` }} />}
            {(item.title || config.sectionTitles.highlights) && <span className="pv-lock-title" {...editAttr(preview, "field:Título público")}>{item.title || config.sectionTitles.highlights}</span>}
            <span className="pv-lock-center" {...editAttr(preview, "field:Texto do cadeado")}><span aria-hidden="true">🔒</span>{item.lockText && <small>{item.lockText}</small>}</span>
            {(item.description || item.label) && <span className="pv-lock-caption" {...editAttr(preview, "field:Descrição")}>{item.description || item.label}</span>}
          </> : <div className="highlight-overlay" style={{ textAlign: item.textAlignment }}>
            {item.category && <small style={textStyle(config.textStyles.highlightCategory)} {...editAttr(preview, "field:Categoria")}>{item.category}</small>}
            {item.title && <strong style={textStyle(config.textStyles.highlightTitle)} {...editAttr(preview, "field:Título público")}>{item.title}</strong>}
            {item.description && <span style={textStyle(config.textStyles.highlightDescription)} {...editAttr(preview, "field:Descrição")}>{item.description}</span>}
            {item.label && <small className="pv-highlight-label" style={textStyle(config.textStyles.highlightLabel)} {...editAttr(preview, "field:Texto de identificação")}>{item.label}</small>}
          </div>}
        </>;
        const itemHref = highlightLinkHref(item);
        const itemClass = `highlight pv-highlight pv-highlight--${item.shape}`;
        const itemLabel = [item.title, item.category, item.description].filter(Boolean).join(". ") || "Abrir destaque";
        return itemHref
          ? <a className={itemClass} key={item.id} href={itemHref} target={(item.telegramOpenInNewTab ?? true) ? "_blank" : undefined} rel="noopener noreferrer" style={style} data-analytics-event="highlight_click" data-analytics-id={item.id} data-destination={itemHref} aria-label={itemLabel}>{contents}</a>
          : <button type="button" className={itemClass} key={item.id} onClick={() => highlightClick(item)} style={style} data-analytics-event="highlight_click" data-analytics-id={item.id} data-destination={taggedHref(item.destination, utmSource) ?? ""} aria-label={itemLabel}>{contents}</button>;
      })}
    </div></>}
    {openItem && <HighlightLightbox item={openItem} utmSource={utmSource} onClose={() => setOpenId(null)} />}
  </section>;
}


/**
 * Formulário de captura de lead — sem login, sem etapas extras.
 * Abre direto na página pública; o visitante digita nome + WhatsApp e
 * envia. Com JS, o envio é via fetch e a confirmação aparece na hora;
 * sem JS, o formulário faz POST normal e o servidor redireciona de
 * volta para a página com ?lead=ok, onde a confirmação é exibida.
 */
function LeadForm({ config, slug, leadSubmitted, leadError, preview = false }: { config: PresellConfig; slug?: string; leadSubmitted?: boolean; leadError?: boolean; preview?: boolean }) {
  const sys = useSystemStrings();
  const capture = config.leadCapture;
  const [name, setName] = useState("");
  const [whatsapp, setWhatsapp] = useState("");
  const [sent, setSent] = useState(leadSubmitted ?? false);
  const [error, setError] = useState<string | null>(leadError ? "Não foi possível registrar agora. Tente novamente." : null);
  const [notice, setNotice] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  if (!capture.enabled) return null;
  if (sent) return <section className="pv-lead-form" aria-live="polite"><p className="pv-lead-success">{capture.successMessage}</p></section>;
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const whatsappError = validateWhatsApp(whatsapp);
    if (!name.trim()) { setError("Informe seu nome."); return; }
    if (whatsappError) { setError(whatsappError); return; }
    // Na prévia do editor o formulário aparece igual ao publicado, mas o
    // envio é interceptado: nenhum lead é criado e nada vai para o servidor.
    if (preview) {
      const message = "Isto é só uma prévia — o envio só funciona na página publicada.";
      setError(null);
      setNotice(message);
      toast.info(message);
      return;
    }
    if (!slug) { setError("Não foi possível registrar agora."); return; }
    setSending(true);
    setError(null);
    try {
      const response = await fetch("/api/leads/submit", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ slug, name: name.trim(), whatsapp: whatsapp.trim() }),
      });
      const result = (await response.json()) as { ok?: boolean; error?: string };
      if (result.ok) setSent(true);
      else setError(result.error ?? "Não foi possível registrar agora.");
    } catch {
      setError("Não foi possível registrar agora. Verifique a conexão e tente novamente.");
    } finally {
      setSending(false);
    }
  };
  return <section className="pv-lead-form" aria-label={capture.title}>
    <h2>{capture.title}</h2>
    {capture.subtitle && <p>{capture.subtitle}</p>}
    <form {...(preview ? {} : { action: "/api/leads/submit", method: "post" })} onSubmit={(event) => void submit(event)}>
      {!preview && <><input type="hidden" name="slug" value={slug ?? ""} />
      <input type="hidden" name="backTo" value={slug ? `/p/${slug}` : ""} /></>}
      <label><span>{sys.leadName}</span><input name="name" value={name} onChange={event => setName(event.target.value)} maxLength={160} autoComplete="name" placeholder={sys.leadNamePlaceholder} /></label>
      <label><span>WhatsApp</span><input name="whatsapp" value={whatsapp} onChange={event => setWhatsapp(event.target.value)} maxLength={32} autoComplete="tel" inputMode="tel" placeholder="(11) 99999-9999" /></label>
      {notice && <p role="status" className="pv-lead-notice">{notice}</p>}
      {error && <p role="alert" className="pv-lead-error">{error}</p>}
      <button type="submit" disabled={sending}>{sending ? sys.leadSending : capture.buttonLabel}</button>
    </form>
  </section>;
}


function Countdown({ block }: { block: PresellBlock }) {
  const [left, setLeft] = useState<number | null>(null);
  useEffect(() => {
    const target = () => {
      if (block.countdownMode === "date") return new Date(block.countdownEndAt).getTime();
      if (block.countdownMode === "daily") { const d = new Date(); d.setHours(23, 59, 59, 999); return d.getTime(); }
      return Date.now() + block.countdownMinutes * 60000;
    };
    const end = target();
    const tick = () => setLeft(Math.max(0, end - Date.now()));
    tick(); const timer = setInterval(tick, 1000); return () => clearInterval(timer);
  }, [block.countdownMode, block.countdownMinutes, block.countdownEndAt]);
  if (left === null) return <div className="pv-countdown" data-countdown-mode={block.countdownMode} data-countdown-minutes={block.countdownMinutes} data-countdown-end={block.countdownEndAt}>--:--</div>;
  if (left <= 0 && block.expiredText) return <p className="pv-block-expired">{block.expiredText}</p>;
  const total = Math.floor(left / 1000);
  const parts = [Math.floor(total / 86400), Math.floor(total % 86400 / 3600), Math.floor(total % 3600 / 60), total % 60];
  return <div className="pv-countdown" data-countdown-mode={block.countdownMode} data-countdown-minutes={block.countdownMinutes} data-countdown-end={block.countdownEndAt} aria-live="off">
    {parts.map((part, i) => <span key={i}><strong>{String(part).padStart(2, "0")}</strong><small>{["dias", "horas", "min", "seg"][i]}</small></span>)}
  </div>;
}

function PublicBlocks({ config, utmSource, onlyId, preview }: { config: PresellConfig; utmSource?: UtmSource | null; onlyId?: string; preview?: boolean }) {
  const blocks = (config.blocks ?? []).filter(b => (!onlyId || b.id === onlyId) && b.enabled && b.visible);
  if (!blocks.length) return null;
  return <section className="pv-blocks" aria-label="Blocos">{blocks.map(block => {
    const cta = block.buttonLabel.trim() && safeHref(block.destination)
      ? <a className="pv-block-cta" href={behavedHref(block.destination, utmSource, config)} target="_blank" rel="noopener noreferrer" data-analytics-event="button_click" data-analytics-id={block.id} {...editAttr(preview, "field:Texto do botão")}>{block.buttonLabel}</a> : null;
    const head = <>{block.title && <h2 {...editAttr(preview, "field:Título")}>{block.title}</h2>}{block.subtitle && <p {...editAttr(preview, "field:Subtítulo/texto de apoio")}>{block.subtitle}</p>}</>;
    switch (block.type) {
      case "separator": return <hr key={block.id} className="pv-block-separator" />;
      case "spacer": return <div key={block.id} className={`pv-block-spacer pv-spacer-${block.size}`} aria-hidden="true" />;
      case "text": return <div key={block.id} className={`pv-block pv-block-text pv-size-${block.size}`} style={{ textAlign: block.alignment }}>{head}{block.text && <p {...editAttr(preview, "field:Texto")}>{block.text}</p>}{cta}</div>;
      case "presence": return <div key={block.id} className="pv-block pv-presence">
        {block.imageUrl && <img src={block.imageUrl} alt="" width={48} height={48} style={mediaTransformStyle(transformFrom(block, "image"))} />}
        <div><strong {...editAttr(preview, "field:Título")}><span className="pv-online-dot" aria-hidden="true" />{block.title || "Online agora"}</strong>
        {(block.subtitle || block.text) && <p {...editAttr(preview, "field:Texto")}>{block.subtitle || block.text}</p>}</div></div>;
      case "countdown": return <div key={block.id} className="pv-block">{head}<Countdown block={block} />{cta}</div>;
      case "coupon": return <div key={block.id} className="pv-block pv-coupon">{head}
        {block.code && <button type="button" className="pv-coupon-code" {...editAttr(preview, "field:Código do cupom")} data-copy-code={block.code} onClick={() => { void navigator.clipboard?.writeText(block.code); toast.success("Cupom copiado."); }}>{block.code}<small>toque para copiar</small></button>}{cta}</div>;
      case "previews": return <div key={block.id} className="pv-block">{head}
        <div className={`pv-previews pv-previews-${block.layout}`}>{block.items.filter(i => i.imageUrl).map(item => {
          const inner = <>{item.badge && <span className="pv-preview-badge" {...editAttr(preview, "field:Selo (ex.: NOVO)")}>{item.badge}</span>}<img src={item.imageUrl} alt={item.text || "Prévia"} loading="lazy" style={mediaTransformStyle(transformFrom(item, "image"))} />{item.text && <span {...editAttr(preview, "field:Legenda")}>{item.text}</span>}</>;
          return safeHref(item.destination)
            ? <a key={item.id} href={taggedHref(item.destination, utmSource)} target="_blank" rel="noopener noreferrer">{inner}</a>
            : <div key={item.id}>{inner}</div>;
        })}</div>{cta}</div>;
      case "testimonials": return <div key={block.id} className="pv-block">{head}
        {block.items.map(item => <blockquote key={item.id} className="pv-testimonial">
          {item.imageUrl && <img src={item.imageUrl} alt="" width={40} height={40} style={mediaTransformStyle(transformFrom(item, "image"))} />}
          <div>{item.rating > 0 && <span aria-label={`${item.rating} de 5 estrelas`}>{"★".repeat(item.rating)}{"☆".repeat(5 - item.rating)}</span>}
          <p {...editAttr(preview, "field:Depoimento")}>{item.text}</p>{item.name && <footer {...editAttr(preview, "field:Nome")}>{item.name}</footer>}</div></blockquote>)}</div>;
      case "faq": return <div key={block.id} className="pv-block">{head}
        {block.items.filter(i => i.question).map(item => <details key={item.id} className="pv-faq"><summary {...editAttr(preview, "field:Pergunta")}>{item.question}</summary><p {...editAttr(preview, "field:Resposta")}>{item.answer}</p></details>)}</div>;
    }
  })}</section>;
}

function UnifiedBlocks({ config, opts }: { config: PresellConfig; opts?: { utmSource?: UtmSource | null; abVariant?: "a" | "b"; preview?: boolean; selectedToken?: string | null } }) {
  if (!config.blockOrder?.length && !opts?.preview) return <PublicButtons config={config} utmSource={opts?.utmSource} abVariant={opts?.abVariant} preview={opts?.preview} />;
  return <>{orderedBlockTokens(config).map(token => {
    const [kind, ...rest] = token.split(":"); const itemId = rest.join(":");
    const inner = kind === "button"
      ? <PublicButtons config={config} utmSource={opts?.utmSource} abVariant={opts?.abVariant} preview={opts?.preview} onlyId={itemId} />
      : kind === "highlight"
        ? (config.profile.visibility.highlights ? <PublicHighlights config={config} utmSource={opts?.utmSource} onlyId={itemId} preview={opts?.preview} /> : null)
        : (config.profile.visibility.blocks ? <PublicBlocks config={config} utmSource={opts?.utmSource} onlyId={itemId} preview={opts?.preview} /> : null);
    if (!opts?.preview) return <div key={token} style={{ display: "contents" }}>{inner}</div>;
    // Na prévia do editor, cada bloco é clicável para selecionar no A/B.
    // Item oculto/desativado não some deixando só o contorno: vira um
    // aviso clicável que leva direto às opções dele.
    const item = kind === "button" ? config.buttons.find(b => b.id === itemId)
      : kind === "highlight" ? config.highlights.find(h => h.id === itemId)
      : (config.blocks ?? []).find(b => b.id === itemId);
    const hidden = !item || !item.enabled || !item.visible;
    const label = kind === "button" ? "Botão" : kind === "highlight" ? "Destaque" : "Bloco";
    return <div key={token} data-block-token={token} title="Clique para editar este bloco"
      className={`pv-select-wrap${opts.selectedToken === token ? " pv-select-selected" : ""}`}>
      {hidden
        ? <span className="pv-hidden-placeholder">{label} oculto na página — clique para editar e mostrar</span>
        : inner}
    </div>;
  })}</>;
}
function renderSection(id: PresellConfig["layout"]["sectionOrder"][number], config: PresellConfig, opts?: { utmSource?: UtmSource | null; abVariant?: "a" | "b"; slug?: string; leadSubmitted?: boolean; leadError?: boolean; preview?: boolean; selectedToken?: string | null }): ReactNode {
  const profile = config.profile;
  const independentBadge = id === "status" && profile.visibility.badge && Boolean(profile.badge.trim());
  if (!isSectionVisible(config, id) && id !== "name" && !independentBadge) return null;
  switch (id) {
    case "status": {
      const showStatus = isSectionVisible(config, "status") && profile.visibility.status && profile.status.trim() && config.textStyles.status.visible;
      const showBadge = profile.visibility.badge && profile.badge.trim();
      if (!showStatus && !showBadge) return null;
      const justifyContent = config.layout.alignment === "left" ? "flex-start" : config.layout.alignment === "right" ? "flex-end" : "center";
      return <div key={id} className="pv-profile-status" style={{ justifyContent }}>
        {showStatus && <span {...editAttr(opts?.preview, "profile:status")}><ProfileStatus config={config} /></span>}
        {showBadge && <span className="pv-badge pv-status-badge" aria-label="Selo do perfil" {...editAttr(opts?.preview, "profile:badge")}>{profile.badge}</span>}
      </div>;
    }
    case "avatar": return profile.visibility.avatar ? <Avatar key={id} config={config} preview={opts?.preview} /> : null;
    case "name": {
      if (!isSectionVisible(config, "name")) return null;
      const hasPublicName = profile.visibility.name && config.textStyles.name.visible && profile.name.trim();
      const headingStyle = { ...textStyle({ ...config.textStyles.name, visible: true }),
        fontFamily: fontFamilyCss(config.appearance.nameFontFamily),
        fontSize: `${config.appearance.nameFontSize === "small" ? 22 : config.appearance.nameFontSize === "large" ? 36 : 28}px`,
        fontWeight: config.appearance.nameBold ? 800 : 500, textTransform: config.appearance.nameUppercase ? "uppercase" as const : undefined };
      return <h1 key={id} className={hasPublicName ? "" : "pv-empty-heading"} style={headingStyle} {...editAttr(opts?.preview, "profile:name")}>{hasPublicName ? profile.name.trim() : "Página de apresentação"}{hasPublicName && profile.showVerified && <span className="pv-verified" aria-label="Verificado" {...editAttr(opts?.preview, "profile:verified")} style={{ background: config.appearance.verifiedColor, color: readableOn(config.appearance.verifiedColor) }}>✓</span>}</h1>;
    }
    case "handle": return profile.visibility.handle && profile.handle.trim() ? <div key={id} className="handle" style={textStyle(config.textStyles.handle)} {...editAttr(opts?.preview, "profile:handle")}>{profile.handle}</div> : null;
    case "subtitle": return profile.visibility.subtitle && profile.subtitle.trim() ? <p key={id} className="pv-subtitle" style={textStyle(config.textStyles.subtitle)} {...editAttr(opts?.preview, "profile:subtitle")}>{profile.subtitle}</p> : null;
    // Bio como digitada (Orion): Enter vira quebra de linha na prévia e na
    // pública, sempre — sem depender do interruptor antigo preserveLineBreaks.
    case "description": return profile.visibility.description && profile.description.trim() ? <p key={id} className="bio" style={{ ...textStyle(config.textStyles.description), whiteSpace: "pre-line" }} {...editAttr(opts?.preview, "profile:bio")}>{profile.description}</p> : null;
    case "socials": return profile.visibility.socials ? <PublicSocials key={id} config={config} utmSource={opts?.utmSource} preview={opts?.preview} /> : null;
    case "buttons": return profile.visibility.buttons ? <UnifiedBlocks key={id} config={config} opts={opts} /> : null;
    case "helper": return profile.visibility.helper && profile.helper.trim() ? <p key={id} className="helper" style={textStyle(config.textStyles.helper)} {...editAttr(opts?.preview, "profile:helper")}>{profile.helper}</p> : null;
    case "highlights": return config.blockOrder?.length || opts?.preview ? null : profile.visibility.highlights ? <PublicHighlights key={id} config={config} utmSource={opts?.utmSource} preview={opts?.preview} /> : null;
    case "blocks": return config.blockOrder?.length || opts?.preview ? null : profile.visibility.blocks ? <PublicBlocks key={id} config={config} utmSource={opts?.utmSource} preview={opts?.preview} /> : null;
    case "footer": {
      const footerText = profile.footer.trim();
      const isDefault = !footerText || footerText === "Feito com intenção" || /feito com LinkMach|LinkMach · MachBox/i.test(footerText);
      return profile.visibility.footer && !isDefault ? <footer key={id} className="public-footer" style={textStyle(config.textStyles.footer)} {...editAttr(opts?.preview, "profile:footer")}>{footerText.split("✦").map((part, i) => <span key={`${i}-${part}`}>{i > 0 && <b aria-hidden="true">✦</b>}{part}</span>)}</footer> : null;
    }
  }
}

/** WhatsApp configurado na presell (rede social ou botão wa.me), se houver. */
function whatsappTarget(config: PresellConfig): { href: string; id: string; event: string } | null {
  const social = config.socials.find(item => item.enabled && item.network === "whatsapp" && safeHref(item.url));
  if (social) return { href: social.url, id: social.id, event: "social_click" };
  const button = config.buttons.find(item => item.enabled && item.visible && /wa\.me|api\.whatsapp\.com|whatsapp\.com\/send/i.test(buttonDestination(item)) && safeHref(buttonDestination(item)));
  if (button) return { href: buttonDestination(button), id: button.id, event: "button_click" };
  return null;
}


const FOOTER_TEXTS: Record<string, { title: string; body: string }> = {
  privacidade: { title: "Privacidade", body: "Se esta página tiver formulário, ele guarda só o seu nome, o seu WhatsApp e a data do envio, para o dono da página entrar em contato. Não guardamos seu IP, localização, aparelho, foto, e-mail ou CPF. A página pode contar visualizações e cliques de forma agregada e, se o dono configurou, enviar eventos aos pixels dele (Meta, Google ou TikTok)." },
  termos: { title: "Termos", body: "Esta página reúne links escolhidos pelo dono dela. Ao clicar, você sai daqui para sites de terceiros, que têm suas próprias regras. Não envie dados de outras pessoas no formulário e não use a página para conteúdo ilegal ou enganoso." },
  denunciar: { title: "Denunciar", body: "Se esta página está usando sua imagem, sua marca ou um conteúdo ilegal ou enganoso, denuncie pelo e-mail abaixo informando o endereço desta página e o motivo. Ainda não há um endereço de denúncias configurado nesta página: preencha o destinatário no seu aplicativo de e-mail." },
};

function PublicFooter({ slug }: { slug?: string }) {
  const [open, setOpen] = useState<keyof typeof FOOTER_TEXTS | null>(null);
  const current = open ? FOOTER_TEXTS[open] : null;
  return <footer className="paridade-rodape-publico">
    <span>Criado com LinkMach</span>
    <nav aria-label="Informações da página">
      {(Object.keys(FOOTER_TEXTS) as Array<keyof typeof FOOTER_TEXTS>).map(key =>
        <button key={key} type="button" onClick={() => setOpen(key)}>{FOOTER_TEXTS[key].title}</button>)}
    </nav>
    {current && <div className="paridade-modal-fundo" role="presentation" onClick={() => setOpen(null)}>
      <section className="paridade-modal" role="dialog" aria-modal="true" aria-label={current.title} onClick={event => event.stopPropagation()}>
        <h2>{current.title}</h2>
        <p>{current.body}</p>
        {open === "denunciar" && <a className="paridade-modal-acao" href={`mailto:?subject=${encodeURIComponent(`Denúncia de página${slug ? ` /p/${slug}` : ""}`)}`}>Denunciar por e-mail</a>}
        <button type="button" className="paridade-modal-fechar" onClick={() => setOpen(null)}>Entendi</button>
      </section>
    </div>}
  </footer>;
}

function ShareSheet({ slug, name }: { slug?: string; name: string }) {
  const [open, setOpen] = useState(false);
  const url = slug
    ? (typeof window !== "undefined" ? `${window.location.origin}/p/${slug}` : `/p/${slug}`)
    : (typeof window !== "undefined" ? window.location.href : "");
  const text = encodeURIComponent(name || "Minha página");
  const encoded = encodeURIComponent(url);
  const links: Array<[string, string]> = [
    ["WhatsApp", `https://wa.me/?text=${text}%20${encoded}`],
    ["Telegram", `https://t.me/share/url?url=${encoded}&text=${text}`],
    ["X", `https://twitter.com/intent/tweet?url=${encoded}&text=${text}`],
    ["Facebook", `https://www.facebook.com/sharer/sharer.php?u=${encoded}`],
  ];
  return <div className="pv-share paridade-compartilhar">
    <button type="button" className="pv-share-fab paridade-compartilhar-botao" aria-label="Compartilhar página" aria-expanded={open} onClick={() => setOpen(true)}><Share2 size={18} aria-hidden="true" /></button>
    {open && <div className="paridade-modal-fundo" role="presentation" onClick={() => setOpen(false)}>
      <section className="paridade-modal paridade-modal-compartilhar" role="dialog" aria-modal="true" aria-label="Compartilhar" onClick={event => event.stopPropagation()}>
        <h2>Compartilhar</h2>
        {name && <p>{name}</p>}
        {links.map(([label, href]) => <a key={label} className="paridade-modal-acao" href={href} target="_blank" rel="noopener noreferrer">{label}</a>)}
        <button type="button" className="paridade-modal-acao" onClick={() => { void navigator.clipboard?.writeText(url); toast.success("Link copiado."); setOpen(false); }}>🔗 Copiar link</button>
        <button type="button" className="paridade-modal-fechar" onClick={() => setOpen(false)}>Fechar</button>
      </section>
    </div>}
  </div>;
}

export function PresellPageView({ config, standalone = false, displayWidth, utmSource, abVariant, slug, leadSubmitted, leadError, preview = false, selectedToken, lang }: { config: PresellConfig; standalone?: boolean; displayWidth?: number; utmSource?: UtmSource | null; abVariant?: "a" | "b"; slug?: string; leadSubmitted?: boolean; leadError?: boolean; preview?: boolean; selectedToken?: string | null; lang?: PageLang }) {
  const sys = SYSTEM_STRINGS[lang ?? config.i18n?.defaultLang ?? "pt-BR"];
  useGoogleFonts([config.appearance.nameFontFamily, config.appearance.fontFamily]);
  // PONTO DE INTEGRAÇÃO (frente A): a ordem das seções vem de
  // config.layout.sectionOrder. Hoje botões, destaques e blocos renderizam
  // agrupados por tipo (PublicButtons/PublicHighlights/PublicBlocks); se a
  // frente A definir a ordem intercalada item a item e/ou switches com
  // efeito na pública, é aqui — trocando orderedSections por uma lista
  // única de itens — que ela entra, sem mexer no shell/fundo/compartilhar.
  const order = config.layout.sectionOrder.includes("blocks") ? config.layout.sectionOrder
    : [...config.layout.sectionOrder.filter(id => id !== "footer"), "blocks" as const, ...(config.layout.sectionOrder.includes("footer") ? ["footer" as const] : [])];
  const orderedSections = order.map(id => renderSection(id, config, { utmSource, abVariant, slug, leadSubmitted, leadError, preview, selectedToken }));
  const whatsapp = whatsappTarget(config);
  // Página pública de verdade (não a prévia do editor): o fundo da página
  // preenche a tela toda nos dois temas do painel — sem laterais brancas
  // no escuro — e o conteúdo fica na coluna de 480px do molde.
  const isPublicPage = standalone && !preview;
  const background = pageBackground(config);
  const shellStyle: CSSProperties | undefined = isPublicPage ? {
    backgroundColor: background.backgroundColor,
    backgroundImage: background.backgroundImage,
    backgroundSize: background.backgroundSize,
    backgroundPosition: background.backgroundPosition,
  } : undefined;
  const style: CSSProperties = {
    ...background,
    maxWidth: isPublicPage ? "480px" : standalone ? `${displayWidth ?? config.layout.maxWidth}px` : undefined,
    padding: isPublicPage ? 0 : `${config.layout.padding}px ${config.layout.spacingHorizontal}px`,
    margin: isPublicPage ? "0 auto" : standalone ? `${config.layout.margin}px auto` : undefined,
    ...(isPublicPage ? { border: "none", boxShadow: "none", minHeight: "100dvh" } : {}),
    textAlign: config.layout.alignment,
    gap: `${config.layout.spacingVertical}px`,
  };
  return <PageLangContext.Provider value={lang ?? config.i18n?.defaultLang ?? "pt-BR"}><div className={standalone ? `public-page-host${isPublicPage ? " paridade-publica-shell" : ""}` : undefined} style={shellStyle}>
    <main className={`public-page ${isCompactPresellLayout(config) ? "pv-layout-compact" : ""} ${standalone && whatsapp ? "pv-has-whatsapp" : ""} pv-card-${config.appearance.cardStyle} pv-header-${config.appearance.headerLayout} pv-entry-${config.appearance.blockEntry} pv-spacing-${config.appearance.blockSpacing} pv-text-${config.appearance.textFontSize} ${standalone ? "public-page--standalone" : ""} ${config.appearance.transitions ? "" : "pv-transitions-off"}`} style={style} {...editAttr(preview, "appearance")}>
      {config.appearance.backgroundType === "image" && config.appearance.backgroundImageUrl && <div className="pv-bg-image" aria-hidden="true"><img src={config.appearance.backgroundImageUrl} alt="" style={mediaTransformStyle(transformFrom(config.appearance, "backgroundImage"), `blur(${config.appearance.backgroundBlur}px) brightness(${1 - Math.max(config.appearance.backgroundDarken / 100, config.appearance.brightness * config.appearance.opacity)})`)} /></div>}
      {(config.appearance.headerLayout === "cover" || config.appearance.headerLayout === "cover-minimal" || config.appearance.headerLayout === "band") && config.appearance.coverUrl && <div className="pv-cover" aria-hidden="true"><img src={config.appearance.coverUrl} alt="" style={mediaTransformStyle(transformFrom(config.appearance, "cover"))} /></div>}
      {config.appearance.backgroundType === "video" && safeHref(config.appearance.backgroundVideoUrl) && <video className="pv-bg-video" style={mediaTransformStyle(transformFrom(config.appearance, "backgroundVideo"), `blur(${config.appearance.backgroundBlur}px) brightness(${1 - config.appearance.backgroundDarken / 100})`)} src={config.appearance.backgroundVideoUrl} autoPlay muted loop playsInline aria-hidden="true" />}
      <div className="pv-ambient pv-ambient-one" aria-hidden="true" />
      <div className="pv-ambient pv-ambient-two" aria-hidden="true" />
      <div className="pv-content" style={{ width: "100%", maxWidth: "100%", display: "flex", flexDirection: "column", alignItems: config.layout.alignment === "left" ? "flex-start" : config.layout.alignment === "right" ? "flex-end" : "center", gap: `${config.layout.spacingVertical}px` }}>
        {orderedSections}
        {standalone && (slug || preview) && <LeadForm config={config} slug={slug} leadSubmitted={leadSubmitted} leadError={leadError} preview={preview} />}
        <PublicFooter slug={slug} />
        {standalone && config.protection.ageGate && !preview && <div className="pv-age-gate" data-age-gate role="dialog" aria-modal="true" aria-label={sys.ageTitle}>
          <div><span className="pv-age-badge">+18</span><h2>{sys.ageTitle}</h2>
          <p>{sys.ageText}</p>
          <button type="button" data-age-confirm>{sys.ageButton}</button></div></div>}
      </div>
      {(standalone || preview) && <ShareSheet slug={slug} name={config.profile.name} />}
      {standalone && whatsapp && <a className="pv-whatsapp-fixed" href={taggedHref(whatsapp.href, utmSource)} target="_blank" rel="noopener noreferrer" data-analytics-event={whatsapp.event} data-analytics-id={whatsapp.id} aria-label="Chamar no WhatsApp">
        <SiWhatsapp size={20} aria-hidden="true" />
        <span><strong>Chamar no WhatsApp</strong><small>resposta rápida · toca aqui</small></span>
      </a>}
    </main>
  </div></PageLangContext.Provider>;
}
