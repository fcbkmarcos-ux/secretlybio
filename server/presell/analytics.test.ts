import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

// Analytics usa o mesmo getDb() do repositório; aqui vai um fake em memória
// menor, cobrindo só o subconjunto de Drizzle usado por analytics.ts e
// repository.ts (select com eq/and, projeção, orderBy desc, limit, insert).
vi.mock("../db", () => ({
  getDb: vi.fn(),
  upsertUser: vi.fn(),
  getUserByOpenId: vi.fn(),
}));

import { Column, Param } from "drizzle-orm";
import express from "express";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { randomUUID } from "node:crypto";
import { getDb } from "../db";
import { presellAnalyticsEvents, presellPages } from "../../drizzle/schema";
import { createDefaultPresellConfig, createTemplateConfig, type PresellConfig } from "../../shared/presell";
import { appRouter } from "../routers";
import type { TrpcContext } from "../_core/context";
import { createPage, publishPage } from "./repository";
import {
  classifyTrafficSource,
  getAnalyticsOverview,
  getAnalyticsSummary,
  recordAnalyticsEvent,
  referrerOrigin,
  resetAnalyticsRateLimit,
  summarizeUserAgent,
} from "./analytics";
import { registerPublicPresellRoute } from "./publicRoute";

const mockGetDb = vi.mocked(getDb);

type Row = Record<string, unknown>;
type Condition = { col: string; op: "=" | "<>"; value: unknown };
type Token =
  | { kind: "col"; name: string }
  | { kind: "param"; value: unknown }
  | { kind: "text"; value: string };

function tokensOf(value: unknown, out: Token[] = []): Token[] {
  if (value instanceof Column) { out.push({ kind: "col", name: value.name }); return out; }
  if (value instanceof Param) { out.push({ kind: "param", value: (value as unknown as { value: unknown }).value }); return out; }
  const chunks = (value as { queryChunks?: unknown[] } | null)?.queryChunks;
  if (Array.isArray(chunks)) { for (const chunk of chunks) tokensOf(chunk, out); return out; }
  const raw = (value as { value?: unknown } | null)?.value;
  if (typeof raw === "string") out.push({ kind: "text", value: raw });
  else if (Array.isArray(raw)) out.push({ kind: "text", value: raw.join("") });
  return out;
}

function parseConditions(sql: unknown): Condition[] {
  const tokens = tokensOf(sql);
  const conditions: Condition[] = [];
  for (let i = 0; i + 2 < tokens.length; i += 1) {
    const col = tokens[i];
    const op = tokens[i + 1];
    const param = tokens[i + 2];
    if (col?.kind === "col" && op?.kind === "text" && param?.kind === "param") {
      if (op.value.includes("<>")) conditions.push({ col: col.name, op: "<>", value: param.value });
      else if (op.value.includes("=")) conditions.push({ col: col.name, op: "=", value: param.value });
    }
  }
  return conditions;
}

function valuesEqual(a: unknown, b: unknown): boolean {
  if (a instanceof Date && b instanceof Date) return a.getTime() === b.getTime();
  if (a instanceof Date && typeof b === "string") return a.getTime() === new Date(b).getTime();
  if (typeof a === "string" && b instanceof Date) return new Date(a).getTime() === b.getTime();
  return a === b;
}

function matches(row: Row, conditions: Condition[]): boolean {
  return conditions.every(condition =>
    condition.op === "=" ? valuesEqual(row[condition.col], condition.value) : !valuesEqual(row[condition.col], condition.value),
  );
}

function compareValues(a: unknown, b: unknown): number {
  const left = a instanceof Date ? a.getTime() : a;
  const right = b instanceof Date ? b.getTime() : b;
  if (left === right) return 0;
  if (typeof left === "number" && typeof right === "number") return left - right;
  return String(left) < String(right) ? -1 : 1;
}

type Thenable<T> = {
  then<TResult1 = T, TResult2 = never>(
    onfulfilled?: ((value: T) => TResult1 | PromiseLike<TResult1>) | null,
    onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null,
  ): Promise<TResult1 | TResult2>;
};

class FakeSelect implements Thenable<Row[]> {
  private table?: object;
  private whereSql?: unknown;
  private limitN?: number;
  private order?: { col: string; desc: boolean };

  constructor(private db: FakeDb, private projection?: Record<string, { name: string }>) {}
  from(table: object) { this.table = table; return this; }
  where(sql: unknown) { this.whereSql = sql; return this; }
  limit(n: number) { this.limitN = n; return this; }
  orderBy(sql: unknown) {
    const tokens = tokensOf(sql);
    const col = tokens.find(token => token.kind === "col");
    if (col?.kind === "col") this.order = { col: col.name, desc: tokens.some(token => token.kind === "text" && token.value.includes("desc")) };
    return this;
  }
  for(_mode: string) { return this; }
  private run(): Row[] {
    if (!this.table) throw new Error("FakeDb: select sem from()");
    let rows = [...this.db.rowsOf(this.table)];
    if (this.whereSql !== undefined) rows = rows.filter(row => matches(row, parseConditions(this.whereSql)));
    if (this.order) {
      const { col, desc } = this.order;
      rows = [...rows].sort((a, b) => (desc ? -1 : 1) * compareValues(a[col], b[col]));
    }
    if (this.limitN !== undefined) rows = rows.slice(0, this.limitN);
    if (!this.projection) return rows.map(row => ({ ...row }));
    return rows.map(row => {
      const out: Row = {};
      for (const [key, column] of Object.entries(this.projection!)) out[key] = row[column.name];
      return out;
    });
  }
  then<TResult1 = Row[], TResult2 = never>(
    onfulfilled?: ((value: Row[]) => TResult1 | PromiseLike<TResult1>) | null,
    onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null,
  ): Promise<TResult1 | TResult2> {
    return Promise.resolve(this.run()).then(onfulfilled, onrejected);
  }
}

class FakeUpdate implements Thenable<Array<{ affectedRows: number }>> {
  private patch?: Row;
  private whereSql?: unknown;
  constructor(private db: FakeDb, private table: object) {}
  set(patch: Row) { this.patch = patch; return this; }
  where(sql: unknown) { this.whereSql = sql; return this; }
  private run() {
    const conditions = this.whereSql === undefined ? [] : parseConditions(this.whereSql);
    let affectedRows = 0;
    for (const row of this.db.rowsOf(this.table)) {
      if (matches(row, conditions)) { Object.assign(row, this.patch ?? {}); affectedRows += 1; }
    }
    return [{ affectedRows }];
  }
  then<TResult1 = Array<{ affectedRows: number }>, TResult2 = never>(
    onfulfilled?: ((value: Array<{ affectedRows: number }>) => TResult1 | PromiseLike<TResult1>) | null,
    onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null,
  ): Promise<TResult1 | TResult2> {
    return Promise.resolve(this.run()).then(onfulfilled, onrejected);
  }
}

class FakeDb {
  private tables = new Map<object, Row[]>();
  seed(table: object, row: Row) { this.rowsOf(table).push({ ...row }); }
  rowsOf(table: object): Row[] {
    const rows = this.tables.get(table);
    if (rows) return rows;
    const created: Row[] = [];
    this.tables.set(table, created);
    return created;
  }
  select(projection?: Record<string, { name: string }>) { return new FakeSelect(this, projection); }
  update(table: object) { return new FakeUpdate(this, table); }
  insert(table: object) {
    return {
      values: async (rows: Row | Row[]) => {
        for (const row of Array.isArray(rows) ? rows : [rows]) this.seed(table, row);
        return [];
      },
    };
  }
  async transaction<T>(callback: (tx: FakeDb) => Promise<T>): Promise<T> { return callback(this); }
}

let fakeDb = new FakeDb();

function makeCaller(userId: number | null) {
  const ctx: TrpcContext = {
    user: userId === null ? null : {
      id: userId,
      openId: `user-${userId}`,
      email: `user${userId}@example.com`,
      name: `User ${userId}`,
      loginMethod: "manus",
      role: "user",
      createdAt: new Date(),
      updatedAt: new Date(),
      lastSignedIn: new Date(),
    },
    req: { protocol: "https", headers: {} } as TrpcContext["req"],
    res: { clearCookie: () => undefined } as TrpcContext["res"],
  };
  return appRouter.createCaller(ctx);
}

function configNamed(name: string): PresellConfig {
  const config = createDefaultPresellConfig();
  config.profile.name = name;
  return config;
}

function seedEvent(pageId: string, eventType: "view" | "button_click" | "social_click" | "highlight_click", createdAt: Date, elementId?: string, extra: Row = {}) {
  fakeDb.seed(presellAnalyticsEvents, {
    id: randomUUID(),
    pageId,
    eventType,
    elementId: elementId ?? null,
    referrer: null,
    userAgent: "desktop",
    createdAt,
    ...extra,
  });
}

beforeEach(() => {
  fakeDb = new FakeDb();
  mockGetDb.mockResolvedValue(fakeDb as never);
  resetAnalyticsRateLimit();
});

describe("resumo de privacidade (sem dados pessoais)", () => {
  it("classifica o user-agent e descarta o valor bruto", () => {
    expect(summarizeUserAgent("Mozilla/5.0 (iPhone; CPU iPhone OS 17_0) AppleWebKit/605.1.15")).toBe("mobile");
    expect(summarizeUserAgent("Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/120")).toBe("desktop");
    expect(summarizeUserAgent("Googlebot/2.1 (+http://www.google.com/bot.html)")).toBe("bot");
    expect(summarizeUserAgent(undefined)).toBe("unknown");
  });

  it("separa tablet de mobile (iPad e Android sem 'mobile')", () => {
    expect(summarizeUserAgent("Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X) AppleWebKit/605.1.15")).toBe("tablet");
    expect(summarizeUserAgent("Mozilla/5.0 (Linux; Android 13; SM-X710) AppleWebKit/537.36 Chrome/120 Safari/537.36")).toBe("tablet");
    expect(summarizeUserAgent("Mozilla/5.0 (Linux; Android 13; SM-S918B Build/TP1A) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120 Mobile Safari/537.36")).toBe("mobile");
  });

  it("classifica a origem do tráfego só com UTM e referrer, sem IP", () => {
    expect(classifyTrafficSource({ source: "instagram" })).toBe("social");
    expect(classifyTrafficSource({ source: "tiktok", referrer: "https://tiktok.com/@exemplo" })).toBe("social");
    expect(classifyTrafficSource({ referrer: "https://www.youtube.com/watch?v=x" })).toBe("social");
    expect(classifyTrafficSource({ source: "google" })).toBe("search");
    expect(classifyTrafficSource({ referrer: "https://www.google.com/search?q=x" })).toBe("search");
    expect(classifyTrafficSource({ referrer: "https://www.bing.com/search?q=x" })).toBe("search");
    expect(classifyTrafficSource({})).toBe("direct");
    expect(classifyTrafficSource({ source: null, referrer: null })).toBe("direct");
    expect(classifyTrafficSource({ source: "other" })).toBe("other");
    expect(classifyTrafficSource({ referrer: "https://example.com/pagina" })).toBe("other");
  });

  it("guarda só a origem do referrer, sem caminho ou query", () => {
    expect(referrerOrigin("https://instagram.com/marcos?fbclid=abc&utm=x")).toBe("https://instagram.com");
    expect(referrerOrigin("https://example.com/pagina/secreta?token=123")).toBe("https://example.com");
    expect(referrerOrigin("javascript:alert(1)")).toBeNull();
    expect(referrerOrigin(undefined)).toBeNull();
    expect(referrerOrigin("")).toBeNull();
  });
});

describe("registro público de eventos", () => {
  it("registra view de página publicada com UA resumido e origem do referrer", async () => {
    const page = await createPage(1, "Pública", configNamed("Pública"));
    await publishPage(page.id, 1, 1);
    const result = await recordAnalyticsEvent(
      { slug: page.slug, eventType: "view", referrer: "https://instagram.com/perfil?x=1" },
      { userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0)", referer: "https://instagram.com/perfil" },
    );
    expect(result).toEqual({ recorded: true });
    const rows = fakeDb.rowsOf(presellAnalyticsEvents);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ pageId: page.id, eventType: "view", elementId: null, referrer: "https://instagram.com", userAgent: "mobile" });
  });

  it("registra cliques com o id do elemento", async () => {
    const page = await createPage(1, "Cliques", configNamed("Cliques"));
    await publishPage(page.id, 1, 1);
    await expect(recordAnalyticsEvent({ slug: page.slug, eventType: "button_click", elementId: "btn-1" })).resolves.toEqual({ recorded: true });
    await expect(recordAnalyticsEvent({ slug: page.slug, eventType: "social_click", elementId: "soc-1" })).resolves.toEqual({ recorded: true });
    await expect(recordAnalyticsEvent({ slug: page.slug, eventType: "highlight_click", elementId: "hl-1" })).resolves.toEqual({ recorded: true });
    expect(fakeDb.rowsOf(presellAnalyticsEvents)).toHaveLength(3);
  });

  it("não registra clique sem identificador do elemento nem evento inválido", async () => {
    const page = await createPage(1, "Sem Id", configNamed("Sem Id"));
    await publishPage(page.id, 1, 1);
    await expect(recordAnalyticsEvent({ slug: page.slug, eventType: "button_click" })).resolves.toEqual({ recorded: false });
    await expect(recordAnalyticsEvent({ slug: page.slug, eventType: "nonsense" as never })).resolves.toEqual({ recorded: false });
    expect(fakeDb.rowsOf(presellAnalyticsEvents)).toHaveLength(0);
  });

  it("não registra eventos de rascunho ou slug inexistente (sem vazar existência)", async () => {
    const draft = await createPage(1, "Rascunho", configNamed("Rascunho"));
    await expect(recordAnalyticsEvent({ slug: draft.slug, eventType: "view" })).resolves.toEqual({ recorded: false });
    await expect(recordAnalyticsEvent({ slug: "nao-existe", eventType: "view" })).resolves.toEqual({ recorded: false });
    expect(fakeDb.rowsOf(presellAnalyticsEvents)).toHaveLength(0);
  });

  it("aplica rate-limit por página sem travar o registro", async () => {
    const page = await createPage(1, "Popular", configNamed("Popular"));
    await publishPage(page.id, 1, 1);
    const results = [];
    for (let i = 0; i < 125; i += 1) results.push(await recordAnalyticsEvent({ slug: page.slug, eventType: "view" }));
    expect(results.filter(result => result.recorded)).toHaveLength(120);
    expect(results.filter(result => !result.recorded)).toHaveLength(5);
    expect(fakeDb.rowsOf(presellAnalyticsEvents)).toHaveLength(120);
  });

  it("rejeita tipo de evento inválido via tRPC e aceita view válida sem login", async () => {
    const anon = makeCaller(null);
    const page = await createPage(1, "Via tRPC", configNamed("Via tRPC"));
    await publishPage(page.id, 1, 1);
    await expect(anon.presell.analytics.record({ slug: page.slug, eventType: "view" })).resolves.toEqual({ recorded: true });
    await expect(
      anon.presell.analytics.record({ slug: page.slug, eventType: "nonsense" as never }),
    ).rejects.toThrow();
    expect(fakeDb.rowsOf(presellAnalyticsEvents)).toHaveLength(1);
  });
});

describe("agregados autenticados (leitura exige login + ownership)", () => {
  function seedSummaryData(pageId: string) {
    const now = Date.now();
    const day = 24 * 60 * 60 * 1000;
    // Hoje: 4 views, 2 cliques no botão A, 1 no botão B, 1 social.
    for (let i = 0; i < 4; i += 1) seedEvent(pageId, "view", new Date(now - i * 1000));
    seedEvent(pageId, "button_click", new Date(now - 1000), "btn-a");
    seedEvent(pageId, "button_click", new Date(now - 2000), "btn-a");
    seedEvent(pageId, "button_click", new Date(now - 3000), "btn-b");
    seedEvent(pageId, "social_click", new Date(now - 4000), "soc-insta");
    // Ontem: 2 views e 1 clique em destaque. Fora do período de 7 dias: 1 view antiga.
    seedEvent(pageId, "view", new Date(now - day - 1000));
    seedEvent(pageId, "view", new Date(now - day - 2000));
    seedEvent(pageId, "highlight_click", new Date(now - day - 3000), "hl-1");
    seedEvent(pageId, "view", new Date(now - 10 * day));
  }

  it("agrega totais, top botões, taxa de clique e evolução diária", async () => {
    const page = await createPage(1, "Com Dados", configNamed("Com Dados"));
    await publishPage(page.id, 1, 1);
    seedSummaryData(page.id);
    const summary = await getAnalyticsSummary(page.id, 1, 7);
    expect(summary.totalViews).toBe(6);
    expect(summary.totalClicks).toBe(5);
    expect(summary.clicksByType).toEqual({ button_click: 3, social_click: 1, highlight_click: 1 });
    expect(summary.topButtons).toEqual([
      { elementId: "btn-a", clicks: 2, clickRate: expect.closeTo(2 / 6, 3) },
      { elementId: "btn-b", clicks: 1, clickRate: expect.closeTo(1 / 6, 3) },
    ]);
    expect(summary.topSocials).toHaveLength(1);
    expect(summary.topSocials[0]?.elementId).toBe("soc-insta");
    expect(summary.topHighlights).toHaveLength(1);
    expect(summary.daily).toHaveLength(7);
    const today = summary.daily[summary.daily.length - 1]!;
    expect(today).toMatchObject({ views: 4, clicks: 4 });
    const yesterday = summary.daily[summary.daily.length - 2]!;
    expect(yesterday).toMatchObject({ views: 2, clicks: 1 });
    expect(summary.daily.slice(0, 5).every(day => day.views === 0 && day.clicks === 0)).toBe(true);
  });

  it("agrega dispositivos e origens de tráfego com percentual sobre os eventos", async () => {
    const page = await createPage(1, "Origens", configNamed("Origens"));
    await publishPage(page.id, 1, 1);
    const now = new Date();
    seedEvent(page.id, "view", now, undefined, { source: "instagram", userAgent: "mobile" });
    seedEvent(page.id, "view", now, undefined, { source: "google", userAgent: "desktop" });
    seedEvent(page.id, "view", now, undefined, { referrer: "https://example.com/pagina", userAgent: "tablet" });
    seedEvent(page.id, "view", now, undefined, { userAgent: "mobile" });
    seedEvent(page.id, "view", now, undefined, { source: "other", userAgent: "desktop" });
    const summary = await getAnalyticsSummary(page.id, 1, 7);
    expect(summary.totalViews).toBe(5);
    expect(summary.clickRate).toBe(0);
    const byDevice = new Map(summary.devices.map(d => [d.key, d]));
    expect(byDevice.get("mobile")).toMatchObject({ events: 2, percent: 0.4 });
    expect(byDevice.get("desktop")).toMatchObject({ events: 2, percent: 0.4 });
    expect(byDevice.get("tablet")).toMatchObject({ events: 1, percent: 0.2 });
    expect(byDevice.get("bot")).toMatchObject({ events: 0, percent: 0 });
    const bySource = new Map(summary.trafficSources.map(s => [s.key, s]));
    expect(bySource.get("social")).toMatchObject({ events: 1, percent: 0.2 });
    expect(bySource.get("search")).toMatchObject({ events: 1, percent: 0.2 });
    expect(bySource.get("direct")).toMatchObject({ events: 1, percent: 0.2 });
    expect(bySource.get("other")).toMatchObject({ events: 2, percent: 0.4 });
  });

  it("topLinks junta botões, redes e destaques com o nome da config", async () => {
    const config = createTemplateConfig("profile");
    config.highlights = createTemplateConfig("infoproduct").highlights;
    const page = await createPage(1, "Com Links", config);
    await publishPage(page.id, 1, 1);
    const now = new Date();
    seedEvent(page.id, "view", now);
    seedEvent(page.id, "view", now);
    seedEvent(page.id, "button_click", now, "template-cta");
    seedEvent(page.id, "button_click", now, "template-cta");
    seedEvent(page.id, "social_click", now, "template-instagram");
    seedEvent(page.id, "highlight_click", now, "template-highlight-1");
    const summary = await getAnalyticsSummary(page.id, 1, 7);
    expect(summary.clickRate).toBeCloseTo(4 / 2, 3);
    expect(summary.topLinks).toEqual([
      { elementId: "template-cta", label: "Fale comigo no WhatsApp", type: "button", clicks: 2, clickRate: 1 },
      { elementId: "template-instagram", label: "Instagram", type: "social", clicks: 1, clickRate: 0.5 },
      { elementId: "template-highlight-1", label: "O que você vai aprender", type: "highlight", clicks: 1, clickRate: 0.5 },
    ]);
    // Elemento sem nome na config cai para o próprio id.
    seedEvent(page.id, "button_click", now, "btn-desconhecido");
    const again = await getAnalyticsSummary(page.id, 1, 7);
    expect(again.topLinks.find(link => link.elementId === "btn-desconhecido")).toMatchObject({ label: "btn-desconhecido", type: "button", clicks: 1 });
  });

  it("usa o dia de São Paulo e nome interno do destaque sem título", async () => {
    const config = configNamed("Fuso");
    config.highlights = [{ ...createTemplateConfig("infoproduct").highlights[0]!, id: "hl-fuso", title: "", internalName: "Destaque interno" }];
    const page = await createPage(1, "Fuso", config);
    await publishPage(page.id, 1, 1);
    // 01:30 UTC = 22:30 do dia anterior em São Paulo.
    seedEvent(page.id, "view", new Date("2026-12-23T01:30:00Z"));
    seedEvent(page.id, "highlight_click", new Date("2026-12-23T01:30:00Z"), "hl-fuso");
    const summary = await getAnalyticsSummary(page.id, 1, 7, new Date("2026-12-23T15:00:00Z"));
    expect(summary.daily.at(-1)).toMatchObject({ date: "2026-12-23", views: 0, clicks: 0 });
    expect(summary.daily.at(-2)).toMatchObject({ date: "2026-12-22", views: 1, clicks: 1 });
    expect(summary.topLinks[0]).toMatchObject({ label: "Destaque interno", type: "highlight" });
  });

  it("visão geral soma todas as páginas do dono ordenadas por views", async () => {
    const first = await createPage(1, "Primeira", configNamed("Primeira"));
    await publishPage(first.id, 1, 1);
    const second = await createPage(1, "Segunda", configNamed("Segunda"));
    await publishPage(second.id, 1, 1);
    seedEvent(first.id, "view", new Date());
    seedEvent(first.id, "view", new Date());
    seedEvent(first.id, "button_click", new Date(), "btn-a");
    seedEvent(second.id, "view", new Date());
    const overview = await getAnalyticsOverview(1, 30);
    expect(overview.totalViews).toBe(3);
    expect(overview.totalClicks).toBe(1);
    expect(overview.pages.map(page => page.slug)).toEqual([first.slug, second.slug]);
    expect(overview.pages[0]).toMatchObject({ views: 2, clicks: 1, clickRate: 0.5 });
  });

  it("anônimo não lê agregados e outro dono não lê a página alheia", async () => {
    const page = await createPage(1, "Privada", configNamed("Privada"));
    await publishPage(page.id, 1, 1);
    seedEvent(page.id, "view", new Date());
    const anon = makeCaller(null);
    await expect(anon.presell.analytics.summary({ pageId: page.id, days: 30 })).rejects.toThrow();
    await expect(anon.presell.analytics.overview({ days: 30 })).rejects.toThrow();
    const otherOwner = makeCaller(2);
    await expect(otherOwner.presell.analytics.summary({ pageId: page.id, days: 30 })).rejects.toThrow("não encontrada");
    // O dono lê normalmente.
    const owner = makeCaller(1);
    await expect(owner.presell.analytics.summary({ pageId: page.id, days: 7 })).resolves.toMatchObject({ totalViews: 1 });
  });
});

describe("página pública e rota de beacon", () => {
  let httpServer: Server;
  let baseUrl: string;

  beforeAll(async () => {
    const app = express();
    app.use(express.json());
    registerPublicPresellRoute(app, () => "/assets/app.css");
    httpServer = app.listen(0, "127.0.0.1");
    await new Promise<void>(resolve => httpServer.once("listening", () => resolve()));
    baseUrl = `http://127.0.0.1:${(httpServer.address() as AddressInfo).port}`;
  });

  afterAll(async () => {
    await new Promise<void>(resolve => httpServer.close(() => resolve()));
  });

  it("a página pública marca os links para tracking e não expõe agregados a anônimos", async () => {
    const config = configNamed("Página Rastreadora");
    config.buttons = [{
      id: "btn-track", internalName: "Principal", title: "Fale comigo", description: "",
      url: "https://example.com/contato", destinationType: "link", telegramUsername: "", emailAddress: "", phoneNumber: "", copyText: "", robotUsername: "", whatsappNumber: "", whatsappMessage: "", checkoutUrl: "", visibleFrom: "any", showFrom: "", showUntil: "", icon: "arrow", iconMode: "library", iconNetwork: "telegram", iconUrl: "", layout: "line", imageUrl: "", iconPosition: "right",
      enabled: true, visible: true, openInNewTab: true, inheritGlobalBackground: false, featured: false, autoClick: false, autoClickSeconds: 5,
      style: { backgroundType: "solid", backgroundColor: "#d49cff", gradientStart: "#d49cff", gradientEnd: "#ff7eb6", textColor: "#21132c", width: "full", height: 46, fontSize: 13, fontWeight: 700, borderRadius: 10, borderColor: "#59495f", borderWidth: 1, shadow: 16, glow: 12, animation: "none", marginTop: 0, marginBottom: 0 },
    }];
    config.socials = [{ id: "soc-track", network: "instagram", label: "Instagram", url: "https://instagram.com/exemplo", enabled: true, color: "#e8d8f2", size: 28 }];
    const page = await createPage(1, "Rastreadora", config);
    await publishPage(page.id, 1, 1);

    const res = await fetch(`${baseUrl}/p/${page.slug}`);
    expect(res.status).toBe(200);
    const html = await res.text();
    expect(html).toContain("Página Rastreadora");
    // Links marcados para o beacon; o conteúdo é o mesmo para qualquer visitante.
    expect(html).toContain('data-analytics-event="button_click"');
    expect(html).toContain('data-analytics-id="btn-track"');
    expect(html).toContain('data-analytics-event="social_click"');
    expect(html).toContain("/api/analytics/track");
    // Nenhum agregado vaza no HTML público.
    expect(html).not.toContain("totalViews");
    expect(html).not.toContain("clickRate");
    expect(html).not.toContain("topButtons");
  });

  it("a rota de beacon registra o evento e responde 200 mesmo para slug desconhecido", async () => {
    const page = await createPage(1, "Beacon", configNamed("Beacon"));
    await publishPage(page.id, 1, 1);
    const ok = await fetch(`${baseUrl}/api/analytics/track`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "User-Agent": "Mozilla/5.0 (Windows NT 10.0)" },
      body: JSON.stringify({ slug: page.slug, eventType: "view", referrer: "https://google.com/search?q=x" }),
    });
    expect(ok.status).toBe(200);
    await expect(ok.json()).resolves.toEqual({ recorded: true });
    expect(fakeDb.rowsOf(presellAnalyticsEvents)).toHaveLength(1);
    expect(fakeDb.rowsOf(presellAnalyticsEvents)[0]).toMatchObject({ referrer: "https://google.com", userAgent: "desktop" });

    const unknown = await fetch(`${baseUrl}/api/analytics/track`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ slug: "nao-existe", eventType: "view" }),
    });
    expect(unknown.status).toBe(200);
    await expect(unknown.json()).resolves.toEqual({ recorded: false });
    expect(fakeDb.rowsOf(presellAnalyticsEvents)).toHaveLength(1);
  });
});
