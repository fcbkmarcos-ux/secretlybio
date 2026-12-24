import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import type { Express, Request, Response } from "express";
import { presellAnalyticsEvents, type AnalyticsEventType } from "../../drizzle/schema";
import { getDb } from "../db";
import { getOwnedPage, listOwnedPages, resolvePublishedPageId } from "./repository";

/**
 * Analytics de páginas públicas — telemetria agregada para o dono da página.
 *
 * Privacidade, por desenho:
 * - Nenhum IP, fingerprint, cookie de rastreamento ou identificador de
 *   visitante é coletado ou armazenado. Não há como reidentificar quem
 *   visitou: os agregados contam eventos, não pessoas.
 * - `referrer` guarda só a origem (esquema + host, ex.: https://instagram.com),
 *   sem caminho, query ou fragmento — que poderiam conter dados pessoais.
 * - `userAgent` guarda só a categoria resumida ("mobile" | "desktop" |
 *   "tablet" | "bot" | "unknown"), nunca o valor bruto do header.
 *   Eventos antigos, gravados antes do tablet existir como categoria,
 *   continuam como "mobile" — não há como reclassificá-los depois, pois
 *   o valor bruto foi descartado na gravação.
 * - Localização/país NÃO é coletada: sem IP não há geolocalização. O
 *   painel mostra "Top Origem" (UTM/referrer) e nunca "Top Location".
 * - Humanos e crawlers recebem exatamente o mesmo conteúdo (sem cloaking):
 *   o script de telemetria só observa cliques e o carregamento; ele não
 *   altera nada do que é exibido.
 * - A leitura dos agregados exige login + ownership da página; o registro
 *   público só aceita eventos de slugs publicados e nunca devolve dados.
 */

export const analyticsEventTypes = ["view", "button_click", "social_click", "highlight_click"] as const;

export type RecordAnalyticsInput = {
  slug: string;
  eventType: AnalyticsEventType;
  /** Id do elemento clicado (buttonId/socialId/highlightId); omitido em views. */
  elementId?: string;
  /** Referrer completo informado pelo cliente; só a origem é persistida. */
  referrer?: string;
  /** Variante do teste A/B ("a" | "b"); só quando o A/B está ativo. */
  variant?: "a" | "b";
  /** Origem UTM do visitante (instagram, tiktok, ...); validada na gravação. */
  source?: string;
};

export type RecordAnalyticsHeaders = {
  userAgent?: string;
  referer?: string;
};

/** Classifica o user-agent bruto numa categoria; o valor bruto é descartado. */
export function summarizeUserAgent(rawUserAgent?: string): "mobile" | "desktop" | "tablet" | "bot" | "unknown" {
  if (!rawUserAgent) return "unknown";
  const ua = rawUserAgent.toLowerCase();
  if (/(bot|crawler|spider|slurp|facebookexternalhit|twitterbot|linkedinbot|whatsapp|telegram)/.test(ua)) return "bot";
  // Tablet antes de mobile: iPad e tablets Android ("android" sem "mobile")
  // caem aqui; iPhone/Android com "mobile" continuam "mobile".
  if (/(ipad|tablet|kindle|silk|playbook)/.test(ua) || (/android/.test(ua) && !/mobile/.test(ua))) return "tablet";
  if (/(mobile|android|iphone|ipod)/.test(ua)) return "mobile";
  return "desktop";
}

/** Origem de tráfego de um evento, derivada só de UTM (`source`) e da
 * origem do referrer — nunca de IP. "direct" = sem UTM e sem referrer. */
export type TrafficSourceKey = "social" | "direct" | "search" | "other";

const SOCIAL_SOURCES = new Set(["instagram", "tiktok", "x", "facebook", "youtube", "whatsapp", "telegram"]);
const SOCIAL_HOSTS = ["instagram.", "tiktok.", "twitter.", "x.com", "facebook.", "fb.com", "youtube.", "youtu.be", "whatsapp", "telegram", "linkedin."];
const SEARCH_HOSTS = ["google.", "bing.", "duckduckgo.", "search.yahoo", "yahoo.", "ecosia.", "brave."];

export function classifyTrafficSource(event: { source?: string | null; referrer?: string | null }): TrafficSourceKey {
  const source = (event.source ?? "").trim().toLowerCase();
  let host = "";
  if (event.referrer) {
    try { host = new URL(event.referrer).hostname.toLowerCase(); }
    catch { host = event.referrer.toLowerCase(); }
  }
  if (source === "google" || SEARCH_HOSTS.some(h => host.includes(h))) return "search";
  if (SOCIAL_SOURCES.has(source) || SOCIAL_HOSTS.some(h => host.includes(h))) return "social";
  if (!source && !host) return "direct";
  return "other";
}

/** Extrai só a origem de um referrer; devolve null quando inválido ou vazio. */
export function referrerOrigin(rawReferrer?: string): string | null {
  if (!rawReferrer) return null;
  try {
    const url = new URL(rawReferrer);
    if (!["http:", "https:"].includes(url.protocol)) return null;
    return url.origin.slice(0, 255);
  } catch {
    return null;
  }
}

/* ------------------------------------------------------------------ */
/* Rate limit em memória (por página): sem IP, o limite é por slug.   */
/* 120 eventos/minuto por página é folga para tráfego legítimo e      */
/* segura rajadas de bots. O registro nunca bloqueia o carregamento:  */
/* em caso de limite ou erro, o evento é descartado silenciosamente.  */
/* ------------------------------------------------------------------ */

const RATE_LIMIT_WINDOW_MS = 60_000;
const RATE_LIMIT_MAX_EVENTS = 120;
const rateLimitHits = new Map<string, number[]>();

export function resetAnalyticsRateLimit(): void {
  rateLimitHits.clear();
}

function isRateLimited(pageId: string, now: number): boolean {
  const hits = (rateLimitHits.get(pageId) ?? []).filter(timestamp => now - timestamp < RATE_LIMIT_WINDOW_MS);
  if (hits.length >= RATE_LIMIT_MAX_EVENTS) {
    rateLimitHits.set(pageId, hits);
    return true;
  }
  hits.push(now);
  rateLimitHits.set(pageId, hits);
  return false;
}

/**
 * Registra um evento da página pública. Devolve `{ recorded: false }`
 * (sem erro) quando o slug não está publicado, o evento é inválido ou o
 * limite foi atingido — o cliente público não precisa distinguir os casos
 * e a existência de rascunhos nunca vaza por aqui.
 */
export async function recordAnalyticsEvent(
  input: RecordAnalyticsInput,
  headers: RecordAnalyticsHeaders = {},
  now = new Date(),
): Promise<{ recorded: boolean }> {
  const slug = input.slug.trim().toLowerCase();
  if (!slug || slug.length > 120 || !analyticsEventTypes.includes(input.eventType)) return { recorded: false };
  const rawElementId = input.elementId?.trim().slice(0, 80) || null;
  const elementId = rawElementId && /^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(rawElementId) ? rawElementId : null;
  // Cliques exigem o identificador do elemento; views não têm elemento.
  if (input.eventType !== "view" && !elementId) return { recorded: false };

  const db = await getDb();
  if (!db) return { recorded: false };
  const pageId = await resolvePublishedPageId(slug);
  if (!pageId) return { recorded: false };
  if (isRateLimited(pageId, now.getTime())) return { recorded: false };
  const variant = input.variant === "a" || input.variant === "b" ? input.variant : null;
  const knownSources = ["instagram", "tiktok", "whatsapp", "telegram", "youtube", "x", "facebook", "google", "other"];
  const source = input.source && knownSources.includes(input.source) ? input.source : null;

  try {
    await db.insert(presellAnalyticsEvents).values({
      id: randomUUID(),
      pageId,
      eventType: input.eventType,
      elementId,
      referrer: referrerOrigin(input.referrer ?? headers.referer),
      userAgent: summarizeUserAgent(headers.userAgent),
      createdAt: now,
      variant,
      source,
    });
  } catch {
    // Analytics nunca pode quebrar a página pública: falha de escrita é
    // descartada em silêncio (o erro fica no log do servidor, se houver).
    return { recorded: false };
  }
  return { recorded: true };
}

/* ------------------------------------------------------------------ */
/* Agregados (leitura autenticada, com ownership)                      */
/* ------------------------------------------------------------------ */

export type AnalyticsDay = { date: string; views: number; clicks: number };
export type AnalyticsTopItem = { elementId: string; clicks: number; clickRate: number };
/** Top Links unificado: botões + redes + destaques, com o nome resolvido
 * a partir da config da página (título/label), não só o elementId. */
export type AnalyticsTopLink = { elementId: string; label: string; type: "button" | "social" | "highlight"; clicks: number; clickRate: number };
/** Percentual (0..1) sobre o total de eventos do período — views + cliques. */
export type AnalyticsTrafficSource = { key: TrafficSourceKey; events: number; percent: number };
export type DeviceKey = "mobile" | "desktop" | "tablet" | "bot" | "unknown";
export type AnalyticsDevice = { key: DeviceKey; events: number; percent: number };

export type AnalyticsAbVariant = { views: number; clicks: number; clickRate: number };

export type AnalyticsSummary = {
  pageId: string;
  days: number;
  from: string;
  to: string;
  totalViews: number;
  totalClicks: number;
  /** Taxa de clique geral (cliques / views, 0..1). */
  clickRate: number;
  clicksByType: { button_click: number; social_click: number; highlight_click: number };
  topButtons: AnalyticsTopItem[];
  topSocials: AnalyticsTopItem[];
  topHighlights: AnalyticsTopItem[];
  /** Top Links: botões + redes + destaques juntos, ordenados por cliques. */
  topLinks: AnalyticsTopLink[];
  /** Origem de tráfego por categoria (social/direct/search/other). */
  trafficSources: AnalyticsTrafficSource[];
  /** Dispositivos por categoria resumida (sem dados brutos de UA). */
  devices: AnalyticsDevice[];
  daily: AnalyticsDay[];
  /** Origem dos eventos (UTM/referrer) — só contagens por origem. */
  sources: Array<{ source: string; events: number }>;
  /** Teste A/B do botão principal: views e cliques por variante. */
  ab: { a: AnalyticsAbVariant; b: AnalyticsAbVariant };
};

const ANALYTICS_TIME_ZONE = "America/Sao_Paulo";
const dayFormatter = new Intl.DateTimeFormat("en-CA", { timeZone: ANALYTICS_TIME_ZONE, year: "numeric", month: "2-digit", day: "2-digit" });
function dayKey(date: Date): string {
  return dayFormatter.format(date);
}
function shiftDayKey(key: string, offset: number): string {
  const date = new Date(`${key}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + offset);
  return date.toISOString().slice(0, 10);
}

function clickRate(clicks: number, views: number): number {
  return views > 0 ? Math.round((clicks / views) * 1000) / 1000 : 0;
}

export async function getAnalyticsSummary(
  pageId: string,
  ownerId: number,
  days: 7 | 30 | 90,
  now = new Date(),
): Promise<AnalyticsSummary> {
  // Ownership primeiro: página inexistente ou de outro dono dá NOT_FOUND.
  const page = await getOwnedPage(pageId, ownerId);
  const db = await getDb();
  if (!db) throw new Error("O banco de dados está indisponível no momento.");
  const todayKey = dayKey(now);
  const firstDayKey = shiftDayKey(todayKey, -(days - 1));
  const from = new Date(`${firstDayKey}T03:00:00.000Z`); // meia-noite em São Paulo (UTC-3)
  const rows = await db.select().from(presellAnalyticsEvents).where(eq(presellAnalyticsEvents.pageId, pageId));
  const events = rows.filter(row => {
    const createdAt = row.createdAt instanceof Date ? row.createdAt : new Date(row.createdAt as string);
    return createdAt.getTime() >= from.getTime() && createdAt.getTime() <= now.getTime();
  });

  const totalViews = events.filter(event => event.eventType === "view").length;
  const clicks = events.filter(event => event.eventType !== "view");
  const totalEvents = events.length;
  const percentOfEvents = (count: number): number => totalEvents > 0 ? Math.round((count / totalEvents) * 1000) / 1000 : 0;
  const clicksByType = {
    button_click: clicks.filter(event => event.eventType === "button_click").length,
    social_click: clicks.filter(event => event.eventType === "social_click").length,
    highlight_click: clicks.filter(event => event.eventType === "highlight_click").length,
  };
  const topFor = (eventType: AnalyticsEventType): AnalyticsTopItem[] => {
    const counts = new Map<string, number>();
    for (const event of events) {
      if (event.eventType !== eventType || !event.elementId) continue;
      counts.set(event.elementId, (counts.get(event.elementId) ?? 0) + 1);
    }
    return [...counts.entries()]
      .map(([elementId, itemClicks]) => ({ elementId, clicks: itemClicks, clickRate: clickRate(itemClicks, totalViews) }))
      .sort((a, b) => b.clicks - a.clicks || a.elementId.localeCompare(b.elementId))
      .slice(0, 10);
  };
  const daily: AnalyticsDay[] = [];
  for (let offset = days - 1; offset >= 0; offset -= 1) {
    const key = shiftDayKey(todayKey, -offset);
    daily.push({
      date: key,
      views: events.filter(event => event.eventType === "view" && dayKey(new Date(event.createdAt as Date)) === key).length,
      clicks: events.filter(event => event.eventType !== "view" && dayKey(new Date(event.createdAt as Date)) === key).length,
    });
  }
  const abFor = (variant: "a" | "b"): AnalyticsAbVariant => {
    const views = events.filter(event => event.eventType === "view" && event.variant === variant).length;
    const clicks = events.filter(event => event.eventType !== "view" && event.variant === variant).length;
    return { views, clicks, clickRate: clickRate(clicks, views) };
  };
  // Views sem variante (A/B desligado ou eventos antigos) contam para a
  // variante A, que é o comportamento padrão da página.
  const abA = abFor("a");
  const abB = abFor("b");
  const unassignedViews = events.filter(event => event.eventType === "view" && !event.variant).length;
  const unassignedClicks = events.filter(event => event.eventType !== "view" && !event.variant).length;
  abA.views += unassignedViews;
  abA.clicks += unassignedClicks;
  abA.clickRate = clickRate(abA.clicks, abA.views);
  const sourceCounts = new Map<string, number>();
  for (const event of events) {
    if (!event.source) continue;
    sourceCounts.set(event.source, (sourceCounts.get(event.source) ?? 0) + 1);
  }
  const sources = [...sourceCounts.entries()]
    .map(([source, count]) => ({ source, events: count }))
    .sort((a, b) => b.events - a.events);
  // Dispositivos: contagem por categoria resumida (percent sobre eventos).
  const deviceOrder: DeviceKey[] = ["mobile", "desktop", "tablet", "bot", "unknown"];
  const deviceCounts = new Map<DeviceKey, number>();
  for (const event of events) {
    const key = (["mobile", "desktop", "tablet", "bot", "unknown"].includes(event.userAgent as string) ? event.userAgent : "unknown") as DeviceKey;
    deviceCounts.set(key, (deviceCounts.get(key) ?? 0) + 1);
  }
  const devices: AnalyticsDevice[] = deviceOrder
    .map(key => ({ key, events: deviceCounts.get(key) ?? 0, percent: percentOfEvents(deviceCounts.get(key) ?? 0) }))
    .sort((a, b) => b.events - a.events);
  // Origens de tráfego: categoria derivada de UTM/referrer (percent sobre eventos).
  const trafficOrder: TrafficSourceKey[] = ["social", "direct", "search", "other"];
  const trafficCounts = new Map<TrafficSourceKey, number>();
  for (const event of events) {
    const key = classifyTrafficSource(event);
    trafficCounts.set(key, (trafficCounts.get(key) ?? 0) + 1);
  }
  const trafficSources: AnalyticsTrafficSource[] = trafficOrder
    .map(key => ({ key, events: trafficCounts.get(key) ?? 0, percent: percentOfEvents(trafficCounts.get(key) ?? 0) }))
    .sort((a, b) => b.events - a.events);
  // Top Links: junta botões + redes + destaques e resolve o nome a partir
  // da config publicada (ou do rascunho, se ainda não publicou); sem nome,
  // mostra o elementId.
  const config = page.publishedConfig ?? page.draftConfig;
  const labelFor = (type: AnalyticsTopLink["type"], elementId: string): string => {
    if (type === "button") return config.buttons.find(b => b.id === elementId)?.title?.trim() || elementId;
    if (type === "social") return config.socials.find(s => s.id === elementId)?.label?.trim() || elementId;
    const highlight = config.highlights.find(h => h.id === elementId); return highlight?.title?.trim() || highlight?.internalName?.trim() || elementId;
  };
  const topLinks: AnalyticsTopLink[] = (
    [
      ...topFor("button_click").map(item => ({ ...item, type: "button" as const })),
      ...topFor("social_click").map(item => ({ ...item, type: "social" as const })),
      ...topFor("highlight_click").map(item => ({ ...item, type: "highlight" as const })),
    ] as Array<AnalyticsTopItem & { type: AnalyticsTopLink["type"] }>)
    .map(item => ({ elementId: item.elementId, label: labelFor(item.type, item.elementId), type: item.type, clicks: item.clicks, clickRate: item.clickRate }))
    .sort((a, b) => b.clicks - a.clicks || a.label.localeCompare(b.label))
    .slice(0, 10);
  return {
    pageId,
    days,
    from: from.toISOString(),
    to: now.toISOString(),
    totalViews,
    totalClicks: clicks.length,
    clickRate: clickRate(clicks.length, totalViews),
    clicksByType,
    topButtons: topFor("button_click"),
    topSocials: topFor("social_click"),
    topHighlights: topFor("highlight_click"),
    topLinks,
    trafficSources,
    devices,
    daily,
    sources,
    ab: { a: abA, b: abB },
  };
}

export type AnalyticsOverviewPage = {
  pageId: string;
  name: string;
  slug: string;
  status: "draft" | "published";
  views: number;
  clicks: number;
  clickRate: number;
};

export async function getAnalyticsOverview(
  ownerId: number,
  days: 7 | 30 | 90,
  now = new Date(),
): Promise<{ days: number; totalViews: number; totalClicks: number; clickRate: number; daily: AnalyticsDay[]; topLinks: AnalyticsTopLink[]; pages: AnalyticsOverviewPage[] }> {
  const pages = await listOwnedPages(ownerId);
  const summaries = await Promise.all(
    pages.map(async page => {
      const summary = await getAnalyticsSummary(page.id, ownerId, days, now);
      return {
        pageId: page.id,
        name: page.name,
        slug: page.slug,
        status: page.status,
        views: summary.totalViews,
        clicks: summary.totalClicks,
        clickRate: clickRate(summary.totalClicks, summary.totalViews),
        topLinks: summary.topLinks,
        daily: summary.daily,
      };
    }),
  );
  const totalViews = summaries.reduce((sum, page) => sum + page.views, 0);
  const totalClicks = summaries.reduce((sum, page) => sum + page.clicks, 0);
  // Top Links do dashboard: agrega por nome + tipo (o mesmo link pode
  // existir em várias páginas); a taxa usa as views totais do período.
  const merged = new Map<string, AnalyticsTopLink>();
  for (const page of summaries) {
    for (const link of page.topLinks) {
      const key = `${link.type}:${link.label}`;
      const existing = merged.get(key);
      if (existing) existing.clicks += link.clicks;
      else merged.set(key, { ...link });
    }
  }
  const topLinks = [...merged.values()]
    .map(link => ({ ...link, clickRate: clickRate(link.clicks, totalViews) }))
    .sort((a, b) => b.clicks - a.clicks || a.label.localeCompare(b.label))
    .slice(0, 10);
  const dailyMap = new Map<string, AnalyticsDay>();
  for (const page of summaries) for (const day of page.daily) {
    const entry = dailyMap.get(day.date) ?? { date: day.date, views: 0, clicks: 0 };
    entry.views += day.views; entry.clicks += day.clicks; dailyMap.set(day.date, entry);
  }
  return {
    days,
    daily: [...dailyMap.values()].sort((a, b) => a.date.localeCompare(b.date)),
    totalViews,
    totalClicks,
    clickRate: clickRate(totalClicks, totalViews),
    topLinks,
    pages: summaries
      .map(({ topLinks: _ignored, daily: _daily, ...page }) => page)
      .sort((a, b) => b.views - a.views || a.name.localeCompare(b.name)),
  };
}

/* ------------------------------------------------------------------ */
/* Rota pública leve para o beacon da página pública (sendBeacon).     */
/* Mesma validação e privacidade do procedimento tRPC `record`.        */
/* ------------------------------------------------------------------ */

export function registerAnalyticsTrackRoute(app: Express): void {
  app.post("/api/analytics/track", async (req: Request, res: Response) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const eventType = typeof body.eventType === "string" ? body.eventType : "";
    if (!(analyticsEventTypes as readonly string[]).includes(eventType)) {
      res.status(200).json({ recorded: false });
      return;
    }
    const result = await recordAnalyticsEvent(
      {
        slug: typeof body.slug === "string" ? body.slug : "",
        eventType: eventType as AnalyticsEventType,
        elementId: typeof body.elementId === "string" ? body.elementId : undefined,
        referrer: typeof body.referrer === "string" ? body.referrer : undefined,
        variant: body.variant === "a" || body.variant === "b" ? body.variant : undefined,
        source: typeof body.source === "string" ? body.source : undefined,
      },
      {
        userAgent: req.headers["user-agent"],
        referer: req.headers.referer,
      },
    );
    // Sempre 200: o beacon não deve revelar se o slug existe nem falhar
    // o carregamento da página pública por causa de telemetria.
    res.status(200).json({ recorded: result.recorded });
  });
}
