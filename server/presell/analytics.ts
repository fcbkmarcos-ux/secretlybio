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
 *   "bot" | "unknown"), nunca o valor bruto do header.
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
export function summarizeUserAgent(rawUserAgent?: string): "mobile" | "desktop" | "bot" | "unknown" {
  if (!rawUserAgent) return "unknown";
  const ua = rawUserAgent.toLowerCase();
  if (/(bot|crawler|spider|slurp|facebookexternalhit|twitterbot|linkedinbot|whatsapp|telegram)/.test(ua)) return "bot";
  if (/(mobile|android|iphone|ipad|ipod)/.test(ua)) return "mobile";
  return "desktop";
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
  const elementId = input.elementId?.trim().slice(0, 80) || null;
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

export type AnalyticsAbVariant = { views: number; clicks: number; clickRate: number };

export type AnalyticsSummary = {
  pageId: string;
  days: number;
  from: string;
  to: string;
  totalViews: number;
  totalClicks: number;
  clicksByType: { button_click: number; social_click: number; highlight_click: number };
  topButtons: AnalyticsTopItem[];
  topSocials: AnalyticsTopItem[];
  topHighlights: AnalyticsTopItem[];
  daily: AnalyticsDay[];
  /** Origem dos eventos (UTM/referrer) — só contagens por origem. */
  sources: Array<{ source: string; events: number }>;
  /** Teste A/B do botão principal: views e cliques por variante. */
  ab: { a: AnalyticsAbVariant; b: AnalyticsAbVariant };
};

function dayKey(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function clickRate(clicks: number, views: number): number {
  return views > 0 ? Math.round((clicks / views) * 1000) / 1000 : 0;
}

export async function getAnalyticsSummary(
  pageId: string,
  ownerId: number,
  days: 7 | 30,
  now = new Date(),
): Promise<AnalyticsSummary> {
  // Ownership primeiro: página inexistente ou de outro dono dá NOT_FOUND.
  await getOwnedPage(pageId, ownerId);
  const db = await getDb();
  if (!db) throw new Error("O banco de dados está indisponível no momento.");
  const from = new Date(now.getTime() - days * 24 * 60 * 60 * 1000);
  const rows = await db.select().from(presellAnalyticsEvents).where(eq(presellAnalyticsEvents.pageId, pageId));
  const events = rows.filter(row => {
    const createdAt = row.createdAt instanceof Date ? row.createdAt : new Date(row.createdAt as string);
    return createdAt.getTime() >= from.getTime() && createdAt.getTime() <= now.getTime();
  });

  const totalViews = events.filter(event => event.eventType === "view").length;
  const clicks = events.filter(event => event.eventType !== "view");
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
    const day = new Date(now.getTime() - offset * 24 * 60 * 60 * 1000);
    const key = dayKey(day);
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
  return {
    pageId,
    days,
    from: from.toISOString(),
    to: now.toISOString(),
    totalViews,
    totalClicks: clicks.length,
    clicksByType,
    topButtons: topFor("button_click"),
    topSocials: topFor("social_click"),
    topHighlights: topFor("highlight_click"),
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
  days: 7 | 30,
  now = new Date(),
): Promise<{ days: number; totalViews: number; totalClicks: number; pages: AnalyticsOverviewPage[] }> {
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
      };
    }),
  );
  return {
    days,
    totalViews: summaries.reduce((sum, page) => sum + page.views, 0),
    totalClicks: summaries.reduce((sum, page) => sum + page.clicks, 0),
    pages: summaries.sort((a, b) => b.views - a.views || a.name.localeCompare(b.name)),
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
