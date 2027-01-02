import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { Express, Request, Response } from "express";
import { PresellPageView } from "../../client/src/components/presell/PresellPageView";
import { renderPublicErrorDocument, renderSeoHead, SOCIAL_IMAGE_PATH, type PageSeo } from "../_core/seo";
import { createDefaultPresellConfig, normalizeUtmSource, sourceFromReferrer, type UtmSource, transformDefaults } from "../../shared/presell";
import { getPublishedPageByCustomDomain, getPublishedPageBySlug, isValidSlug, updatePublishedTranslations } from "./repository";
import { applyTranslations, detectPageLang, isPageLang, missingTranslations, PAGE_LANG_LABELS, SYSTEM_STRINGS, type PageLang } from "../../shared/i18n";
import { fillTranslations } from "./translate";
import type { PresellConfig } from "../../shared/presell";
import { resolvePreviewToken } from "./preview";
import { registerAnalyticsTrackRoute } from "./analytics";
import { registerLeadSubmitRoute } from "./leads";
import { createHash, randomInt, timingSafeEqual } from "node:crypto";

const escapeAttr = (value: string) => value.replace(/[&<>"']/g, character => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[character]!);

/**
 * Telemetria agregada da página pública, sem dados pessoais e sem cloaking:
 * o conteúdo servido é idêntico para humanos e crawlers; este script só
 * observa o carregamento (1 view) e cliques nos links marcados com
 * `data-analytics-event`. Usa `navigator.sendBeacon` (com fallback para
 * fetch keepalive), que não atrasa nem bloqueia a navegação — inclusive
 * quando o destino abre em nova aba. Sem o script (JS desligado, crawler),
 * a página continua completa; só não há contagem.
 */
function analyticsScript(slug: string, variant?: "a" | "b", source?: UtmSource | null): string {
  const safeSlug = JSON.stringify(slug).replaceAll("<", "\\u003c");
  const safeVariant = variant ? JSON.stringify(variant) : "null";
  const safeSource = source ? JSON.stringify(source) : "null";
  return `<script>(function(){try{var slug=${safeSlug};var variant=${safeVariant};var source=${safeSource};function send(t,id){var p={slug:slug,eventType:t};if(id)p.elementId=id;if(variant)p.variant=variant;if(source)p.source=source;if(document.referrer)p.referrer=document.referrer;var body=JSON.stringify(p);if(navigator.sendBeacon){navigator.sendBeacon("/api/analytics/track",new Blob([body],{type:"application/json"}));}else{fetch("/api/analytics/track",{method:"POST",headers:{"Content-Type":"application/json"},body:body,keepalive:true}).catch(function(){});}}send("view");document.addEventListener("click",function(e){var el=e.target&&e.target.closest?e.target.closest("[data-analytics-event]"):null;if(!el)return;send(el.getAttribute("data-analytics-event"),el.getAttribute("data-analytics-id"));},true);}catch(e){}})();</script>`;
}

/**
 * Tela cheia do destaque na página pública estática: a página é servida
 * com `renderToStaticMarkup`, sem hidratação do React, então o `onClick`
 * do componente não existe no navegador — sem este script o clique no
 * destaque não fazia nada. O script usa as mesmas classes CSS do
 * lightbox do React (`.pv-lightbox` etc.) e lê título, categoria,
 * descrição, imagem e destino do próprio botão do destaque no DOM.
 * A imagem já está em cache (pré-carregada com `loading="eager"`), então
 * abre na hora. Fecha com o X, clicando fora da imagem ou com Escape.
 * Sem JS a página continua completa; só não há a tela cheia.
 */
function lightboxScript(): string {
  return `<script>(function(){try{function text(el,sel){var n=el.querySelector(sel);return n?n.textContent:"";}function closeLb(){var lb=document.querySelector(".pv-lightbox");if(lb)lb.remove();document.body.style.overflow="";document.removeEventListener("keydown",onKey);}function onKey(e){if(e.key==="Escape")closeLb();}document.addEventListener("click",function(e){var btn=e.target&&e.target.closest?e.target.closest("button.pv-highlight"):null;if(!btn||document.querySelector(".pv-lightbox"))return;var img=btn.querySelector("img");var dest=btn.getAttribute("data-destination")||"";var lb=document.createElement("div");lb.className="pv-lightbox";lb.setAttribute("role","dialog");lb.setAttribute("aria-modal","true");var label=[text(btn,"strong"),text(btn,".highlight-overlay small:not(.pv-highlight-label)")].filter(Boolean).join(" — ");if(label)lb.setAttribute("aria-label",label);var close=document.createElement("button");close.type="button";close.className="pv-lightbox-close";close.setAttribute("aria-label","Fechar");close.textContent="✕";close.addEventListener("click",closeLb);lb.appendChild(close);var media=document.createElement("div");media.className="pv-lightbox-media";if(img&&img.getAttribute("src")){var big=document.createElement("img");big.src=img.getAttribute("src");big.alt=img.getAttribute("alt")||"Imagem do destaque";media.appendChild(big);}var cap=document.createElement("div");cap.className="pv-lightbox-caption";var cat=text(btn,".highlight-overlay small:not(.pv-highlight-label)");var title=text(btn,"strong");var desc=text(btn,".highlight-overlay span");if(cat){var s=document.createElement("small");s.textContent=cat;cap.appendChild(s);}if(title){var t=document.createElement("strong");t.textContent=title;cap.appendChild(t);}if(desc){var d=document.createElement("span");d.textContent=desc;cap.appendChild(d);}if(dest){var a=document.createElement("a");a.className="pv-lightbox-reel";a.href=dest;a.target="_blank";a.rel="noopener noreferrer";a.textContent="Ver reel no Instagram";cap.appendChild(a);}media.appendChild(cap);lb.appendChild(media);lb.addEventListener("click",function(ev){if(ev.target===lb)closeLb();});document.body.appendChild(lb);document.body.style.overflow="hidden";document.addEventListener("keydown",onKey);});}catch(e){}})();</script>`;
}

function blocksScript(copyProtection: boolean): string {
  return `<script>(function(){try{
  document.querySelectorAll("[data-copy-code]").forEach(function(b){b.addEventListener("click",function(){var c=b.getAttribute("data-copy-code");if(navigator.clipboard)navigator.clipboard.writeText(c);b.querySelector("small").textContent="copiado!";});});
  document.querySelectorAll(".pv-countdown").forEach(function(el){var mode=el.getAttribute("data-countdown-mode");var end=mode==="date"?new Date(el.getAttribute("data-countdown-end")).getTime():mode==="daily"?new Date().setHours(23,59,59,999):Date.now()+Number(el.getAttribute("data-countdown-minutes")||15)*60000;
  function tick(){var left=Math.max(0,end-Date.now());var t=Math.floor(left/1000);var parts=[Math.floor(t/86400),Math.floor(t%86400/3600),Math.floor(t%3600/60),t%60];var labels=["dias","horas","min","seg"];
  el.innerHTML=parts.map(function(v,i){return "<span><strong>"+String(v).padStart(2,"0")+"</strong><small>"+labels[i]+"</small></span>";}).join("");}
  tick();setInterval(tick,1000);});
  var gate=document.querySelector("[data-age-gate]");
  if(gate){if(localStorage.getItem("lm-age-ok")==="1")gate.remove();
  else gate.querySelector("[data-age-confirm]").addEventListener("click",function(){localStorage.setItem("lm-age-ok","1");gate.remove();});}
  ${copyProtection ? 'document.addEventListener("contextmenu",function(e){e.preventDefault();});document.addEventListener("selectstart",function(e){e.preventDefault();});' : ""}
  }catch(e){}})();</script>`;
}
function trackingScript(gaId: string, pixelId: string, tiktokPixelId = ""): string {
  let out = "";
  if (/^G-[A-Z0-9]+$/i.test(gaId)) out += `<script async src="https://www.googletagmanager.com/gtag/js?id=${gaId}"></script><script>window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}gtag("js",new Date());gtag("config","${gaId}");</script>`;
  if (/^\d+$/.test(pixelId)) out += `<script>!function(f,b,e,v,n,t,s){if(f.fbq)return;n=f.fbq=function(){n.callMethod?n.callMethod.apply(n,arguments):n.queue.push(arguments)};if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version="2.0";n.queue=[];t=b.createElement(e);t.async=!0;t.src=v;s=b.getElementsByTagName(e)[0];s.parentNode.insertBefore(t,s)}(window,document,"script","https://connect.facebook.net/en_US/fbevents.js");fbq("init","${pixelId}");fbq("track","PageView");</script>`;
  if (/^[A-Za-z0-9]+$/.test(tiktokPixelId)) out += `<script>!function(w,d,t){w.TiktokAnalyticsObject=t;var ttq=w[t]=w[t]||[];ttq.methods=["page","track","identify","instances","debug","on","off","once","ready","alias","group","enableCookie","disableCookie"];ttq.setAndDefer=function(t,e){t[e]=function(){t.push([e].concat(Array.prototype.slice.call(arguments,0)))}};for(var i=0;i<ttq.methods.length;i++)ttq.setAndDefer(ttq,ttq.methods[i]);ttq.instance=function(t){for(var e=ttq._i[t]||[],n=0;n<ttq.methods.length;n++)ttq.setAndDefer(e,ttq.methods[n]);return e};ttq.load=function(e){var n="https://analytics.tiktok.com/i18n/pixel/events.js";ttq._i=ttq._i||{};ttq._i[e]=[];ttq._i[e]._u=n;ttq._t=ttq._t||{};ttq._t[e]=+new Date;ttq._o=ttq._o||{};ttq._o[e]={};var o=d.createElement("script");o.type="text/javascript";o.async=!0;o.src=n+"?sdkid="+e+"&lib="+t;var a=d.getElementsByTagName("script")[0];a.parentNode.insertBefore(o,a)};ttq.load("${tiktokPixelId}");ttq.page()}(window,document,"ttq");</script>`;
  return out;
}
function makeDocument(stylesheetHref: string, body: string, analyticsSlug?: string, analytics?: { variant?: "a" | "b"; source?: UtmSource | null }, previewBanner = false, extra = "", faviconUrl = "", lang: PageLang = "pt-BR"): string {
  const banner = previewBanner
    ? `<div style="background:#6366F1;color:#fff;text-align:center;font:600 13px/1.4 'DM Sans',sans-serif;padding:10px 16px">Prévia compartilhada — isto é um rascunho, não a página pública.</div>`
    : "";
  return `<!doctype html><html lang="${lang}"><head><meta charset="utf-8" /><meta name="viewport" content="width=device-width, initial-scale=1" /><meta name="theme-color" content="#100e14" /><link rel="preconnect" href="https://fonts.googleapis.com" /><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin /><link rel="stylesheet" href="${escapeAttr(stylesheetHref)}" />${/^https:\/\//.test(faviconUrl) ? `<link rel="icon" href="${escapeAttr(faviconUrl)}" />` : ""}<!-- SEO_METADATA_START --><!-- SEO_METADATA_END --></head><body>${banner}${body}${extra}${lightboxScript()}${analyticsSlug ? analyticsScript(analyticsSlug, analytics?.variant, analytics?.source) : ""}</body></html>`;
}

export function publicMetadata(page: NonNullable<Awaited<ReturnType<typeof getPublishedPageBySlug>>>): Partial<PageSeo> {
  const config = page.publishedConfig;
  const profile = config.profile;
  const nameIsVisible = config.layout.sectionVisibility.name && profile.visibility.name && config.textStyles.name.visible;
  const handleIsVisible = config.layout.sectionVisibility.handle && profile.visibility.handle && config.textStyles.handle.visible;
  const subtitleIsVisible = config.layout.sectionVisibility.subtitle && profile.visibility.subtitle && config.textStyles.subtitle.visible;
  const descriptionIsVisible = config.layout.sectionVisibility.description && profile.visibility.description && config.textStyles.description.visible;
  const avatarIsVisible = config.layout.sectionVisibility.avatar && profile.visibility.avatar;
  const highlightsAreVisible = config.layout.sectionVisibility.highlights && profile.visibility.highlights;
  const publicName = nameIsVisible && profile.name.trim() ? profile.name.trim().slice(0, 24) : "";
  // SEO por página: título/descrição/imagem editáveis na presell; vazios
  // usam o SEO gerado a partir do perfil (comportamento anterior).
  const pageSeo = config.seo ?? { title: "", description: "", imageUrl: "" };
  const title = pageSeo.title.trim()
    ? pageSeo.title.trim().slice(0, 160)
    : publicName ? `${publicName} | LinkMach · links e identidade` : "Página de links | LinkMach · links e identidade";
  const customDescription = [
    subtitleIsVisible ? profile.subtitle.trim() : "",
    descriptionIsVisible ? profile.description.trim() : "",
  ].filter(Boolean).join(" ").trim();
  const expandedDescription = customDescription
    ? `${customDescription}${customDescription.length < 50 ? " Confira os principais links e projetos em destaque." : ""}`
      : "Conheça esta página de links, seus principais destinos e projetos em destaque.";
  const description = pageSeo.description.trim()
    ? pageSeo.description.trim().slice(0, 300)
    : expandedDescription.slice(0, 155);
  const visibleHighlight = highlightsAreVisible ? config.highlights.find(item => item.enabled && item.visible && item.imageUrl) : undefined;
  // Data URL (fallback sem armazenamento) não serve como og:image: crawlers
  // ignoram e ela inflaria o HTML. Só URL http(s)/local entra aqui.
  const shareable = (value?: string) => value && !value.startsWith("data:") ? value : "";
  const imageUrl = shareable(pageSeo.imageUrl.trim())
    || (avatarIsVisible ? shareable(profile.avatar.url) : "")
    || shareable(visibleHighlight?.imageUrl) || SOCIAL_IMAGE_PATH;
  const visibleNameTerms = nameIsVisible ? profile.name.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean) : [];
  const visibleHandleTerms = handleIsVisible ? profile.handle.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean) : [];
  const keywordSet = new Set(["presell", "página de apresentação", "links na bio", ...visibleNameTerms, ...visibleHandleTerms]);
  return {
    title,
    description,
    keywords: [...keywordSet].slice(0, 8).join(", "),
    imageAlt: avatarIsVisible && profile.avatar.url && nameIsVisible && profile.name.trim()
      ? `Foto de ${profile.name.trim()}`
      : visibleHighlight ? "Imagem de projeto em destaque" : "LinkMach",
    imageUrl,
    robots: pageSeo.noindex ? "noindex,nofollow" : "index,follow",
    canonicalPath: `/p/${page.slug}`,
    status: 200,
  };
}

function previewDemoPage() {
  const config = createDefaultPresellConfig();
  config.profile.name = "Marcos Freitas";
  config.profile.handle = "@marcosfreitas";
  config.profile.subtitle = "Design, estratégia e projetos com intenção";
  config.profile.description = "Uma demonstração temporária de uma página pública LinkMach, executada sem banco de dados.";
  config.profile.status = "Disponível para novos projetos";
  config.profile.badge = "✦";
  config.socials = [
    { id: "demo-instagram", network: "instagram", label: "Instagram", url: "https://instagram.com", enabled: true, color: "#e8d8f2", size: 28 },
    { id: "demo-website", network: "website", label: "Website", url: "https://example.com", enabled: true, color: "#e8d8f2", size: 28 },
  ];
  config.buttons = [
    {
      id: "demo-contact", internalName: "Contato", title: "Vamos conversar", description: "Agende uma conversa sobre seu próximo projeto", url: "https://example.com/contato", destinationType: "link", telegramUsername: "", emailAddress: "", phoneNumber: "", copyText: "", robotUsername: "", whatsappNumber: "", whatsappMessage: "", checkoutUrl: "", visibleFrom: "any", audience: "all", showFrom: "", showUntil: "", icon: "arrow", iconMode: "library", iconNetwork: "telegram", iconUrl: "", layout: "line", imageUrl: "", ...transformDefaults("image"), ...transformDefaults("iconImage"), iconPosition: "right", cardBlur: 0, enabled: true, visible: true, openInNewTab: true, inheritGlobalBackground: false, featured: false, autoClick: false, autoClickSeconds: 5,
      style: { backgroundType: "gradient", backgroundColor: "#d49cff", gradientStart: "#d49cff", gradientEnd: "#ff7eb6", textColor: "#21132c", width: "full", height: 52, fontSize: 13, fontWeight: 700, borderRadius: 12, borderColor: "#59495f", borderWidth: 1, shadow: 16, glow: 12, animation: "none", marginTop: 0, marginBottom: 0 },
    },
  ];
  config.highlights = [
    { id: "demo-highlight-1", internalName: "Projeto editorial", title: "Identidade editorial", category: "Branding", description: "Direção visual para uma marca autoral.", imageUrl: "", destination: "https://example.com/projeto", label: "VER PROJETO", enabled: true, visible: true, imagePositionX: 50, imagePositionY: 50, imageZoom: 1, imageRotation: 0, imageFlipX: false, imageFlipY: false, imageFitMode: "fill", customAspectRatio: 1.5, inheritGlobalBorderColor: false, width: 360, height: 240, aspectRatio: "3:2", shape: "card", borderColor: "#59495f", borderWidth: 1, borderRadius: 10, shadow: 16, overlayColor: "#100d16", overlayOpacity: 0.75, textAlignment: "left", textPosition: "bottom", blurred: false, lockText: "Conteúdo bloqueado", autoPlay: true, gallery: [], galleryTransforms: [], videoUrl: "", ...transformDefaults("video"), cardHeight: 480, blurIntensity: 70, autoPlayInterval: 5, telegramOpenInNewTab: true },
    { id: "demo-highlight-2", internalName: "Projeto digital", title: "Experiência digital", category: "Produto", description: "Interface clara para uma experiência simples.", imageUrl: "", destination: "", label: "", enabled: true, visible: true, imagePositionX: 50, imagePositionY: 50, imageZoom: 1, imageRotation: 0, imageFlipX: false, imageFlipY: false, imageFitMode: "fill", customAspectRatio: 1.5, inheritGlobalBorderColor: false, width: 360, height: 240, aspectRatio: "3:2", shape: "card", borderColor: "#59495f", borderWidth: 1, borderRadius: 10, shadow: 16, overlayColor: "#100d16", overlayOpacity: 0.75, textAlignment: "left", textPosition: "bottom", blurred: false, lockText: "Conteúdo bloqueado", autoPlay: true, gallery: [], galleryTransforms: [], videoUrl: "", ...transformDefaults("video"), cardHeight: 480, blurIntensity: 70, autoPlayInterval: 5, telegramOpenInNewTab: true },
  ];
  return { slug: "demo", publishedConfig: config };
}

const COUNTRY_LANGS: Record<string, string[]> = { BR:["pt"], PT:["pt"], AO:["pt"], MZ:["pt"], CV:["pt"], US:["en"], GB:["en"], CA:["en","fr"], AU:["en"], NZ:["en"], ES:["es"], MX:["es"], AR:["es"], CO:["es"], CL:["es"], PE:["es"], FR:["fr"], DE:["de"], IT:["it"], NL:["nl"], JP:["ja"], KR:["ko"], CN:["zh"], IN:["hi","en"] };
function protectionBlock(req: Request, config: { protection: { botFilter: string; allowedCountries: string; blockedCountries: string; countryFilterEnabled?: boolean; countryMode?: string; checkBrowserLanguage?: boolean; blockDestination?: string; blockRedirectUrl?: string; botDestination?: string; botRedirectUrl?: string; scheduleEnabled: boolean; scheduleDays: string; scheduleStart: string; scheduleEnd: string; expiresAt: string } }): { message: string; destination: string; redirectUrl?: string } | null {
  const p = config.protection; const ua = String(req.headers["user-agent"] || "");
  if (p.expiresAt && Date.now() > new Date(p.expiresAt).getTime()) return { message: "Esta página expirou.", destination: "block-page" };
  const bot = /bot|crawler|spider|headless|curl|wget|python-requests/i.test(ua);
  const searchBot = /googlebot|bingbot|duckduckbot/i.test(ua);
  if (bot && (p.botFilter === "strict" || (p.botFilter === "normal" && !searchBot) || (p.botFilter === "light" && /headless|curl|wget/i.test(ua)))) return { message: "Acesso bloqueado.", destination: p.botDestination ?? "not-found", redirectUrl: p.botRedirectUrl };
  const country = String(req.headers["cf-ipcountry"] || req.headers["x-vercel-ip-country"] || "").toUpperCase();
  const list = (v: string) => v.split(/[,\s]+/).map(x => x.trim().toUpperCase()).filter(Boolean);
  const filterOn = p.countryFilterEnabled ?? Boolean(list(p.allowedCountries).length || list(p.blockedCountries).length);
  if (filterOn) {
    const mode = p.countryMode ?? (list(p.allowedCountries).length ? "allow" : "block");
    const codes = list(mode === "allow" ? p.allowedCountries : p.blockedCountries);
    if (country && codes.length && (mode === "allow" ? !codes.includes(country) : codes.includes(country))) return { message: "Página indisponível no seu país.", destination: p.blockDestination ?? "block-page", redirectUrl: p.blockRedirectUrl };
    if (p.checkBrowserLanguage && codes.length) {
      const lang = String(req.headers["accept-language"] || "").split(",")[0]?.trim().slice(0,2).toLowerCase();
      const expected = new Set(codes.flatMap(c => COUNTRY_LANGS[c] ?? []));
      if (lang && expected.size && (mode === "allow" ? !expected.has(lang) : expected.has(lang) && country && codes.includes(country))) return { message: "Página indisponível no seu país.", destination: p.blockDestination ?? "block-page", redirectUrl: p.blockRedirectUrl };
    }
  }
  if (p.scheduleEnabled) {
    const now = new Date(new Date().toLocaleString("en-US", { timeZone: "America/Sao_Paulo" }));
    const hhmm = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
    if (!list(p.scheduleDays).includes(String(now.getDay())) || hhmm < p.scheduleStart || hhmm > p.scheduleEnd) return { message: "Fora do horário de funcionamento.", destination: "block-page" };
  }
  return null;
}
function blockPageDocument(stylesheetHref: string, name: string, avatarUrl: string): string {
  const initials = name.trim().split(/\s+/).slice(0,2).map(x=>x[0]?.toUpperCase()).join("") || "•";
  const avatar = /^https:\/\//.test(avatarUrl) ? `<img src="${escapeAttr(avatarUrl)}" alt="" style="width:92px;height:92px;border-radius:50%;object-fit:cover">` : `<div style="width:92px;height:92px;border-radius:50%;background:#27272a;color:#fff;display:grid;place-items:center;font:800 30px Manrope,sans-serif">${escapeAttr(initials)}</div>`;
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>${escapeAttr(name || "Página")}</title><link rel="stylesheet" href="${escapeAttr(stylesheetHref)}"></head><body style="background:#09090b;margin:0"><main style="min-height:100vh;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:16px;color:#fff;font-family:Manrope,sans-serif">${avatar}<h1 style="font-size:22px;margin:0">${escapeAttr(name)}</h1></main></body></html>`;
}
const gateCookie = (slug: string) => `lm_gate_${slug.replace(/[^a-z0-9]/gi, "_")}`;
function hasGateCookie(req: Request, slug: string, hash: string): boolean {
  const raw = String(req.headers.cookie || "").split(";").map(x => x.trim()).find(x => x.startsWith(`${gateCookie(slug)}=`));
  if (!raw) return false;
  const value = raw.slice(gateCookie(slug).length + 1);
  return value.length === hash.length && timingSafeEqual(Buffer.from(value), Buffer.from(hash));
}

const LANG_COOKIE = "lm_lang";
function cookieValue(req: Request, name: string): string | null {
  const raw = String(req.headers.cookie || "").split(";").map(x => x.trim()).find(x => x.startsWith(`${name}=`));
  return raw ? decodeURIComponent(raw.slice(name.length + 1)) : null;
}
/** Seletor discreto de idioma: links ?lang=xx (o servidor grava a escolha em cookie). */
function languageSelectorHtml(config: PresellConfig, current: PageLang, basePath: string): string {
  if (!config.i18n.enabled || !config.i18n.showSelector || config.i18n.enabledLangs.length < 2) return "";
  const links = config.i18n.enabledLangs.map(lang =>
    `<a href="${basePath}?lang=${lang}" hreflang="${lang}"${lang === current ? ' aria-current="true" style="opacity:1;font-weight:800"' : ' style="opacity:.65"'}>${lang.split("-")[0].toUpperCase()}</a>`,
  ).join('<span aria-hidden="true" style="opacity:.35">·</span>');
  return `<nav aria-label="Idioma / Language" style="position:fixed;top:10px;right:12px;z-index:60;display:flex;gap:6px;align-items:center;padding:6px 10px;border-radius:999px;background:rgba(10,10,12,.55);backdrop-filter:blur(8px);font:600 11px/1 Manrope,system-ui,sans-serif;color:#fff">${links}</nav>`;
}
/**
 * Resolve o idioma do visitante e devolve o config já traduzido.
 * Manual (?lang/cookie) > Accept-Language > país > padrão do admin.
 * Tradução faltando: tenta gerar com orçamento curto sem travar a
 * abertura; o que não der fica no idioma padrão e o cache persiste
 * para a próxima visita.
 */
async function localizedConfig(req: Request, slug: string, config: PresellConfig): Promise<{ config: PresellConfig; lang: PageLang; selector: string }> {
  const i18n = config.i18n;
  if (!i18n?.enabled) return { config, lang: i18n?.defaultLang ?? "pt-BR", selector: "" };
  const manual = typeof req.query.lang === "string" ? req.query.lang : cookieValue(req, LANG_COOKIE);
  const lang = detectPageLang({
    manual,
    acceptLanguage: String(req.headers["accept-language"] || ""),
    country: String(req.headers["cf-ipcountry"] || req.headers["x-vercel-ip-country"] || ""),
    enabledLangs: i18n.enabledLangs,
    defaultLang: i18n.defaultLang,
    fallbackLang: i18n.fallbackLang,
  });
  let effective = config;
  if (lang !== i18n.defaultLang && missingTranslations(config, lang).length > 0) {
    try {
      const filled = await fillTranslations(config, [lang], { budgetMs: 2500, concurrency: 6 });
      effective = filled.config;
      if (filled.translated > 0) {
        void updatePublishedTranslations(slug, filled.config.i18n.translations).catch(() => undefined);
      }
    } catch { /* padrão imediato, sem espaço vazio */ }
  }
  return {
    config: applyTranslations(effective, lang),
    lang,
    selector: languageSelectorHtml(config, lang, `/p/${slug}`),
  };
}
export function registerPublicPresellRoute(app: Express, getStylesheetHref: () => string) {
  registerAnalyticsTrackRoute(app);
  registerLeadSubmitRoute(app);

  /**
   * Prévia compartilhável do rascunho: GET /preview/<token>, sem login,
   * sem etapas. Abre o rascunho direto; token expirado/revogado = 404.
   * Não expõe painel, outras páginas nem a página pública.
   */
  app.get("/preview/:token", async (req: Request, res: Response) => {
    const stylesheetHref = getStylesheetHref();
    try {
      const preview = await resolvePreviewToken(String(req.params.token || ""));
      if (!preview) {
        const errorHtml = renderPublicErrorDocument("Prévia não encontrada | LinkMach", "Este link de prévia expirou, foi revogado ou não existe.", stylesheetHref, 404);
        res.status(404).set({ "Cache-Control": "no-store" }).type("html").send(errorHtml);
        return;
      }
      const body = renderToStaticMarkup(createElement(PresellPageView, { config: preview.draftConfig, standalone: true, slug: preview.slug }));
      const html = renderSeoHead(makeDocument(stylesheetHref, body, undefined, undefined, true), `/preview/${preview.slug}`, {
        title: `Prévia: ${preview.name} | LinkMach`,
        description: "Prévia compartilhada de um rascunho LinkMach.",
        keywords: "LinkMach, prévia",
        imageAlt: "LinkMach",
        imageUrl: SOCIAL_IMAGE_PATH,
        robots: "noindex,nofollow",
        status: 200,
      });
      res.status(200).set({ "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" }).type("html").send(html);
    } catch (error) {
      console.error("[Public preview] Rendering failed:", error instanceof Error ? error.message : error);
      const errorHtml = renderPublicErrorDocument("Prévia indisponível | LinkMach", "Não foi possível carregar esta prévia agora. Tente novamente em instantes.", stylesheetHref, 503);
      res.status(503).set({ "Cache-Control": "no-store" }).type("html").send(errorHtml);
    }
  });

  /**
   * Domínio próprio por presell: quando o host da requisição é um domínio
   * configurado numa presell publicada, a raiz (/) serve essa página.
   * Sem domínio configurado, ou host do próprio app/localhost, segue o
   * fluxo normal. O domínio só responde com a presell publicada.
   */
  app.get("/", async (req: Request, res: Response, next) => {
    const host = String(req.hostname || "").toLowerCase();
    const appHost = (() => { try { return new URL(process.env.PUBLIC_SITE_ORIGIN ?? "").hostname.toLowerCase(); } catch { return ""; } })();
    if (!host || host === "localhost" || host === "127.0.0.1" || host === appHost) { next(); return; }
    try {
      const page = await getPublishedPageByCustomDomain(host);
      if (!page) { next(); return; }
      const stylesheetHref = getStylesheetHref();
      const localized = await localizedConfig(req, page.slug, page.publishedConfig);
      const body = renderToStaticMarkup(createElement(PresellPageView, { config: localized.config, standalone: true, slug: page.slug, lang: localized.lang }));
      const html = renderSeoHead(makeDocument(stylesheetHref, body, page.slug, undefined, false, localized.selector, page.publishedConfig.seo.faviconUrl, localized.lang), `/p/${page.slug}`, publicMetadata(page));
      res.status(200).set({ "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" }).type("html").send(html);
    } catch (error) {
      console.error("[Custom domain] Rendering failed:", error instanceof Error ? error.message : error);
      next();
    }
  });
  app.post("/p/:slug/gate", async (req: Request, res: Response) => {
    const slug = String(req.params.slug || "").toLowerCase();
    const page = isValidSlug(slug) ? await getPublishedPageBySlug(slug) : null;
    const hash = page?.publishedConfig.protection.passwordHash ?? "";
    const password = String((req.body as { password?: unknown })?.password ?? "");
    const digest = createHash("sha256").update(password).digest("hex");
    if (!page || !hash || digest.length !== hash.length || !timingSafeEqual(Buffer.from(digest), Buffer.from(hash))) {
      res.redirect(303, `/p/${slug}?senha=erro`); return;
    }
    res.setHeader("Set-Cookie", `${gateCookie(slug)}=${hash}; Path=/p/${slug}; HttpOnly; SameSite=Lax; Max-Age=86400`);
    res.redirect(303, `/p/${slug}`);
  });
  app.get("/p/:slug", async (req: Request, res: Response) => {
    const slug = String(req.params.slug || "").toLowerCase();
    const stylesheetHref = getStylesheetHref();
    if (!isValidSlug(slug)) {
      const errorHtml = renderPublicErrorDocument("Página não encontrada | LinkMach", "Esta página não existe ou não está publicada. Confira o endereço ou volte ao LinkMach.", stylesheetHref, 404);
      res.status(404).set({ "Cache-Control": "no-store" }).type("html").send(errorHtml);
      return;
    }

    try {
      const page = process.env.NODE_ENV === "development" && process.env.ENABLE_DEMO_PREVIEW === "true" && slug === "demo"
        ? previewDemoPage()
        : await getPublishedPageBySlug(slug);
      if (!page) {
        const errorHtml = renderPublicErrorDocument("Página não encontrada | LinkMach", "Esta página não existe ou não está publicada. Confira o endereço ou volte ao LinkMach.", stylesheetHref, 404);
        res.status(404).set({ "Cache-Control": "no-store" }).type("html").send(errorHtml);
        return;
      }
      const blocked = protectionBlock(req, page.publishedConfig);
      if (blocked) {
        const redirectUrl = blocked.redirectUrl;
        if (blocked.destination === "redirect" && redirectUrl && /^https:\/\//i.test(redirectUrl)) {
          res.status(302).set({ "Cache-Control": "no-store", Location: redirectUrl }).send();
        } else if (blocked.destination === "not-found") {
          res.status(404).set({ "Cache-Control": "no-store" }).type("html").send(renderPublicErrorDocument("Página não encontrada | LinkMach", "Esta página não existe ou não está publicada. Confira o endereço ou volte ao LinkMach.", stylesheetHref, 404));
        } else {
          res.status(403).set({ "Cache-Control": "no-store" }).type("html").send(blockPageDocument(stylesheetHref, page.publishedConfig.profile.name, page.publishedConfig.profile.avatar.url));
        }
        return;
      }
      const passwordHash = page.publishedConfig.protection.passwordHash;
      if (passwordHash && !hasGateCookie(req, page.slug, passwordHash)) {
        const wrong = req.query.senha === "erro";
        const gateLang = page.publishedConfig.i18n?.enabled
          ? detectPageLang({ manual: typeof req.query.lang === "string" ? req.query.lang : cookieValue(req, LANG_COOKIE), acceptLanguage: String(req.headers["accept-language"] || ""), country: String(req.headers["cf-ipcountry"] || req.headers["x-vercel-ip-country"] || ""), enabledLangs: page.publishedConfig.i18n.enabledLangs, defaultLang: page.publishedConfig.i18n.defaultLang, fallbackLang: page.publishedConfig.i18n.fallbackLang })
          : "pt-BR";
        const sys = SYSTEM_STRINGS[gateLang];
        res.status(401).set({ "Cache-Control": "no-store" }).type("html").send(`<!doctype html><html lang="${gateLang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${sys.passwordTitle} | LinkMach</title><link rel="stylesheet" href="${escapeAttr(stylesheetHref)}"></head><body><main style="max-width:380px;margin:12vh auto;padding:28px;font-family:sans-serif;text-align:center"><h1>${sys.passwordTitle}</h1><p>${sys.passwordText}</p>${wrong ? `<p role="alert">${sys.passwordWrong}</p>` : ""}<form method="post" action="/p/${page.slug}/gate"><input type="password" name="password" required style="width:100%;padding:14px;border-radius:12px" aria-label="${sys.passwordTitle}"><button style="width:100%;padding:14px;margin-top:12px;border-radius:12px">${sys.passwordButton}</button></form></main></body></html>`);
        return;
      }
      // Origem UTM: ?utm_source=... tem prioridade; sem ela, o referrer.
      const utmSource = normalizeUtmSource(typeof req.query.utm_source === "string" ? req.query.utm_source : undefined)
        ?? sourceFromReferrer(req.headers.referer);
      // Teste A/B do botão principal: sorteio 50/50 por carregamento, sem
      // login e sem identificar o visitante. Sem variante B configurada,
      // todos veem a variante A.
      const ab = page.publishedConfig.abTest;
      const abVariant: "a" | "b" = ab.enabled && ab.variantBTitle.trim() ? (randomInt(2) === 0 ? "a" : "b") : "a";
      const leadSubmitted = req.query.lead === "ok";
      const leadError = req.query.lead === "erro";
      const localized = await localizedConfig(req, page.slug, page.publishedConfig);
      const body = renderToStaticMarkup(createElement(PresellPageView, { config: localized.config, standalone: true, slug: page.slug, utmSource, abVariant, leadSubmitted, leadError, lang: localized.lang }));
      const extra = localized.selector + blocksScript(page.publishedConfig.protection.copyProtection) + trackingScript(page.publishedConfig.seo.gaId, page.publishedConfig.seo.metaPixelId, page.publishedConfig.seo.tiktokPixelId);
      const html = renderSeoHead(makeDocument(stylesheetHref, body, page.slug, { variant: abVariant, source: utmSource }, false, extra, page.publishedConfig.seo.faviconUrl, localized.lang), `/p/${page.slug}`, publicMetadata(page));
      const headers: Record<string, string> = {
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
        "Content-Language": localized.lang,
        Vary: "Accept-Language, Cookie",
      };
      // Escolha manual (?lang=) fica salva e tem prioridade nas próximas visitas.
      if (typeof req.query.lang === "string" && isPageLang(req.query.lang)) {
        headers["Set-Cookie"] = `${LANG_COOKIE}=${req.query.lang}; Path=/; SameSite=Lax; Max-Age=${60 * 60 * 24 * 180}`;
      }
      res.status(200).set(headers).type("html").send(html);
    } catch (error) {
      // Keep the public response generic, but retain the real server-side
      // diagnostic. A 503 here can come from the database, an invalid stored
      // configuration, or SSR/SEO rendering; logging only error.name made
      // those failures impossible to distinguish in production.
      console.error("[Public presell] Rendering failed:", error instanceof Error ? {
        name: error.name,
        message: error.message,
        stack: error.stack,
      } : error);
      const errorHtml = renderPublicErrorDocument("Página temporariamente indisponível | LinkMach", "Não foi possível carregar esta página agora. Tente novamente em instantes.", stylesheetHref, 503);
      res.status(503).set({ "Cache-Control": "no-store" }).type("html").send(errorHtml);
    }
  });
}
