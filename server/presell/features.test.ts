import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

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
import { presellAnalyticsEvents, presellLeads, presellPages, presellPreviewTokens } from "../../drizzle/schema";
import {
  createDefaultPresellConfig,
  createTemplateConfig,
  normalizeUtmSource,
  presellConfigSchema,
  sourceFromReferrer,
  validateWhatsApp,
  withUtm,
  type PresellConfig,
} from "../../shared/presell";
import { appRouter } from "../routers";
import type { TrpcContext } from "../_core/context";
import { createPage, duplicatePage, getPublishedPageByCustomDomain, publishPage, updatePageMetadata } from "./repository";
import { getAnalyticsSummary, recordAnalyticsEvent, resetAnalyticsRateLimit } from "./analytics";
import { exportLeadsCsv, listLeads, resetLeadRateLimit, submitLead } from "./leads";
import { createPreviewToken, listPreviewTokens, resolvePreviewToken, revokePreviewToken } from "./preview";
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

function seedEvent(pageId: string, eventType: "view" | "button_click" | "social_click" | "highlight_click", createdAt: Date, elementId?: string) {
  fakeDb.seed(presellAnalyticsEvents, {
    id: randomUUID(),
    pageId,
    eventType,
    elementId: elementId ?? null,
    referrer: null,
    userAgent: "desktop",
    createdAt,
  });
}

beforeEach(() => {
  fakeDb = new FakeDb();
  mockGetDb.mockResolvedValue(fakeDb as never);
  resetAnalyticsRateLimit();
});

describe("helpers de UTM e WhatsApp", () => {
  it("normaliza origem UTM e mapeia referrer", () => {
    expect(normalizeUtmSource("Instagram")).toBe("instagram");
    expect(normalizeUtmSource("tiktok")).toBe("tiktok");
    expect(normalizeUtmSource("origem-qualquer")).toBe("other");
    expect(normalizeUtmSource(null)).toBeNull();
    expect(sourceFromReferrer("https://www.instagram.com/p/abc")).toBe("instagram");
    expect(sourceFromReferrer("https://tiktok.com/@alguem")).toBe("tiktok");
    expect(sourceFromReferrer("https://google.com/search?q=x")).toBe("google");
    expect(sourceFromReferrer("https://site-desconhecido.example/")).toBe("other");
    expect(sourceFromReferrer(undefined)).toBeNull();
  });

  it("marca links de saída com UTM sem quebrar URLs", () => {
    expect(withUtm("https://example.com/oferta", "instagram")).toBe("https://example.com/oferta?utm_source=instagram&utm_medium=social");
    expect(withUtm("https://example.com/oferta?utm_source=tiktok", "instagram")).toBe("https://example.com/oferta?utm_source=tiktok&utm_medium=social");
    expect(withUtm("https://example.com/oferta?x=1", "tiktok")).toContain("utm_source=tiktok");
    expect(withUtm("mailto:oi@example.com", "instagram")).toBe("mailto:oi@example.com");
    expect(withUtm("https://example.com/oferta", null)).toBe("https://example.com/oferta");
    expect(withUtm("nao-e-url", "instagram")).toBe("nao-e-url");
  });

  it("valida WhatsApp com DDD", () => {
    expect(validateWhatsApp("(11) 99999-9999")).toBeNull();
    expect(validateWhatsApp("+55 11 99999 9999")).toBeNull();
    expect(validateWhatsApp("")).toBe("Informe seu WhatsApp.");
    expect(validateWhatsApp("123")).toContain("válido");
    expect(validateWhatsApp("1".repeat(20))).toContain("válido");
  });
});

describe("config nova é retrocompatível e modelos prontos", () => {
  it("config antiga (sem leadCapture/abTest/seo) ganha os defaults ao validar", () => {
    const old = createDefaultPresellConfig();
    const stripped = { ...old } as Record<string, unknown>;
    delete stripped.leadCapture;
    delete stripped.abTest;
    delete stripped.seo;
    const parsed = presellConfigSchema.parse(stripped);
    expect(parsed.leadCapture.enabled).toBe(false);
    expect(parsed.abTest.enabled).toBe(false);
    expect(parsed.seo.title).toBe("");
  });

  it("os três modelos criam configs distintas e válidas", () => {
    for (const kind of ["affiliate", "infoproduct", "profile"] as const) {
      const config = presellConfigSchema.parse(createTemplateConfig(kind));
      expect(config.buttons.length).toBeGreaterThanOrEqual(1);
      expect(config.buttons[0]?.url).toContain("https://");
    }
    const affiliate = createTemplateConfig("affiliate");
    expect(affiliate.leadCapture.enabled).toBe(true);
    expect(affiliate.profile.status).toContain("Oferta");
    const infoproduct = createTemplateConfig("infoproduct");
    expect(infoproduct.highlights).toHaveLength(1);
    const profile = createTemplateConfig("profile");
    expect(profile.socials.length).toBe(3);
    expect(createTemplateConfig("affiliate").profile.name).not.toBe(createTemplateConfig("profile").profile.name);
  });
});

describe("captura de lead (sem login)", () => {
  beforeEach(() => { resetLeadRateLimit(); });

  async function publishedPage(name: string, leadEnabled = true) {
    const config = configNamed(name);
    config.leadCapture.enabled = leadEnabled;
    const page = await createPage(1, name, config);
    await publishPage(page.id, 1, 1);
    return page;
  }

  it("registra lead de slug publicado e lista com ownership", async () => {
    const page = await publishedPage("Com Leads");
    await expect(submitLead({ slug: page.slug, name: "Ana Silva", whatsapp: "(11) 99999-8888" })).resolves.toEqual({ ok: true });
    const leads = await listLeads(page.id, 1);
    expect(leads).toHaveLength(1);
    expect(leads[0]).toMatchObject({ name: "Ana Silva", whatsapp: "(11) 99999-8888" });
    await expect(listLeads(page.id, 2)).rejects.toThrow("não encontrada");
  });

  it("rejeita nome vazio, WhatsApp inválido e slug de rascunho", async () => {
    const page = await publishedPage("Validação");
    await expect(submitLead({ slug: page.slug, name: "  ", whatsapp: "(11) 99999-8888" })).rejects.toThrow("nome");
    await expect(submitLead({ slug: page.slug, name: "Ana", whatsapp: "123" })).rejects.toThrow("válido");
    const draft = await createPage(1, "Rascunho", configNamed("Rascunho"));
    await expect(submitLead({ slug: draft.slug, name: "Ana", whatsapp: "(11) 99999-8888" })).rejects.toThrow("não encontrada");
    expect(fakeDb.rowsOf(presellLeads)).toHaveLength(0);
  });

  it("aplica rate-limit por página e exporta CSV", async () => {
    const page = await publishedPage("Rate Limit");
    const results = [];
    for (let i = 0; i < 22; i += 1) results.push(await submitLead({ slug: page.slug, name: `Lead ${i}`, whatsapp: `(11) 99999-${String(1000 + i)}` }).then(() => true).catch(() => false));
    expect(results.filter(Boolean)).toHaveLength(20);
    const csv = await exportLeadsCsv(page.id, 1);
    expect(csv.split("\n")[0]).toBe("nome,whatsapp,data");
    expect(csv).toContain("Lead 0");
  });

  it("duplicar nunca copia leads, com ou sem analytics", async () => {
    const page = await publishedPage("Original Leads");
    await submitLead({ slug: page.slug, name: "Ana", whatsapp: "(11) 99999-8888" });
    const copy = await duplicatePage(page.id, 1, true);
    expect(await listLeads(copy.id, 1)).toHaveLength(0);
    expect(await listLeads(page.id, 1)).toHaveLength(1);
  });
});

describe("prévia compartilhável (sem login)", () => {
  it("cria, resolve e revoga token; expirado não resolve", async () => {
    const page = await createPage(1, "Prévia", configNamed("Prévia"));
    const { token, expiresAt } = await createPreviewToken(page.id, 1, 72);
    expect(token).toHaveLength(64);
    expect(expiresAt.getTime()).toBeGreaterThan(Date.now());
    const resolved = await resolvePreviewToken(token);
    expect(resolved?.pageId).toBe(page.id);
    expect(resolved?.draftConfig.profile.name).toBe("Prévia");
    // Outro dono não cria token para a página alheia.
    await expect(createPreviewToken(page.id, 2, 72)).rejects.toThrow("não encontrada");
    const tokens = await listPreviewTokens(page.id, 1);
    expect(tokens).toHaveLength(1);
    await revokePreviewToken(tokens[0]!.id, page.id, 1);
    expect(await resolvePreviewToken(token)).toBeNull();
    // Token inexistente também não resolve (sem vazar o motivo).
    expect(await resolvePreviewToken("0".repeat(64))).toBeNull();
    // Expirado não resolve.
    const short = await createPreviewToken(page.id, 1, 1);
    expect(await resolvePreviewToken(short.token, new Date(Date.now() + 2 * 60 * 60 * 1000))).toBeNull();
  });
});

describe("duplicar com escolha de analytics", () => {
  it("zerado por padrão e com dados quando pedido", async () => {
    const page = await createPage(1, "Com Analytics", configNamed("Com Analytics"));
    await publishPage(page.id, 1, 1);
    await recordAnalyticsEvent({ slug: page.slug, eventType: "view" });
    await recordAnalyticsEvent({ slug: page.slug, eventType: "button_click", elementId: "btn-1" });
    const copyZero = await duplicatePage(page.id, 1, false);
    const summaryZero = await getAnalyticsSummary(copyZero.id, 1, 30);
    expect(summaryZero.totalViews).toBe(0);
    const copyWith = await duplicatePage(page.id, 1, true);
    const summaryWith = await getAnalyticsSummary(copyWith.id, 1, 30);
    expect(summaryWith.totalViews).toBe(1);
    expect(summaryWith.totalClicks).toBe(1);
  });
});

describe("domínio próprio e SEO por página", () => {
  it("salva domínio válido, rejeita inválido e duplicado, e serve a página publicada", async () => {
    const caller = makeCaller(1);
    const page = await createPage(1, "Domínio", configNamed("Domínio"));
    await expect(caller.presell.pages.updateMetadata({ pageId: page.id, name: "Domínio", slug: page.slug, customDomain: "not a domain" })).rejects.toThrow("Domínio inválido");
    const updated = await caller.presell.pages.updateMetadata({ pageId: page.id, name: "Domínio", slug: page.slug, customDomain: "https://links.meudominio.com/" });
    expect(updated.customDomain).toBe("links.meudominio.com");
    // Rascunho não responde no domínio.
    expect(await getPublishedPageByCustomDomain("links.meudominio.com")).toBeNull();
    await publishPage(page.id, 1, 1);
    expect((await getPublishedPageByCustomDomain("links.meudominio.com"))?.slug).toBe(page.slug);
    // Outra página não pode usar o mesmo domínio.
    const other = await createPage(1, "Outra", configNamed("Outra"));
    await expect(caller.presell.pages.updateMetadata({ pageId: other.id, name: "Outra", slug: other.slug, customDomain: "links.meudominio.com" })).rejects.toThrow("já está em uso");
    // Limpar o domínio volta a null.
    const cleared = await caller.presell.pages.updateMetadata({ pageId: page.id, name: "Domínio", slug: page.slug, customDomain: null });
    expect(cleared.customDomain).toBeNull();
  });

  it("SEO por página usa os campos próprios e cai para o gerado quando vazios", async () => {
    const config = configNamed("SEO Próprio");
    config.seo.title = "Oferta imperdível | Minha Loja";
    config.seo.description = "Descrição própria da página.";
    config.seo.imageUrl = "https://example.com/capa.jpg";
    const page = await createPage(1, "SEO Próprio", config);
    await publishPage(page.id, 1, 1);
    const { publicMetadata } = await import("./publicRoute");
    const published = await import("./repository").then(m => m.getPublishedPageBySlug(page.slug));
    const meta = publicMetadata(published!);
    expect(meta.title).toBe("Oferta imperdível | Minha Loja");
    expect(meta.description).toBe("Descrição própria da página.");
    expect(meta.imageUrl).toBe("https://example.com/capa.jpg");
    const plain = await createPage(1, "SEO Padrão", configNamed("SEO Padrão"));
    await publishPage(plain.id, 1, 1);
    const plainPublished = await import("./repository").then(m => m.getPublishedPageBySlug(plain.slug));
    expect(publicMetadata(plainPublished!).title).toContain("SEO Padrão");
  });
});

describe("analytics: variante A/B e origem UTM", () => {
  it("agrega views/cliques por variante e eventos por origem", async () => {
    const page = await createPage(1, "AB UTM", configNamed("AB UTM"));
    await publishPage(page.id, 1, 1);
    await recordAnalyticsEvent({ slug: page.slug, eventType: "view", variant: "a", source: "instagram" });
    await recordAnalyticsEvent({ slug: page.slug, eventType: "view", variant: "a", source: "instagram" });
    await recordAnalyticsEvent({ slug: page.slug, eventType: "button_click", elementId: "btn-1", variant: "a", source: "instagram" });
    await recordAnalyticsEvent({ slug: page.slug, eventType: "view", variant: "b", source: "tiktok" });
    await recordAnalyticsEvent({ slug: page.slug, eventType: "button_click", elementId: "btn-1", variant: "b", source: "tiktok" });
    await recordAnalyticsEvent({ slug: page.slug, eventType: "button_click", elementId: "btn-1", variant: "b", source: "tiktok" });
    const summary = await getAnalyticsSummary(page.id, 1, 30);
    expect(summary.ab.a).toMatchObject({ views: 2, clicks: 1 });
    expect(summary.ab.b).toMatchObject({ views: 1, clicks: 2 });
    expect(summary.sources).toEqual([
      { source: "instagram", events: 3 },
      { source: "tiktok", events: 3 },
    ]);
  });
});

describe("rotas públicas: lead, prévia e domínio (sem login)", () => {
  let httpServer: Server;
  let baseUrl: string;

  beforeAll(async () => {
    const app = express();
    app.use(express.json());
    app.use(express.urlencoded({ extended: true }));
    registerPublicPresellRoute(app, () => "/assets/app.css");
    httpServer = app.listen(0, "127.0.0.1");
    await new Promise<void>(resolve => httpServer.once("listening", () => resolve()));
    baseUrl = `http://127.0.0.1:${(httpServer.address() as AddressInfo).port}`;
  });

  afterAll(async () => {
    await new Promise<void>(resolve => httpServer.close(() => resolve()));
  });

  it("página pública mostra o formulário de lead e a UTM marca os links", async () => {
    const config = configNamed("Pública Lead");
    config.leadCapture.enabled = true;
    config.buttons = [{
      id: "btn-main", internalName: "Principal", title: "Comprar agora", description: "",
      url: "https://example.com/oferta", destinationType: "link", telegramUsername: "", emailAddress: "", phoneNumber: "", copyText: "", robotUsername: "", whatsappNumber: "", whatsappMessage: "", checkoutUrl: "", visibleFrom: "any", showFrom: "", showUntil: "", icon: "arrow", iconMode: "library", iconNetwork: "telegram", iconUrl: "", layout: "line", imageUrl: "", iconPosition: "right",
      enabled: true, visible: true, openInNewTab: true, inheritGlobalBackground: false, featured: false, autoClick: false, autoClickSeconds: 5,
      style: { backgroundType: "solid", backgroundColor: "#6366F1", gradientStart: "#6366F1", gradientEnd: "#8B5CF6", textColor: "#FFFFFF", width: "full", height: 46, fontSize: 13, fontWeight: 700, borderRadius: 10, borderColor: "#27272A", borderWidth: 1, shadow: 16, glow: 12, animation: "none", marginTop: 0, marginBottom: 0 },
    }];
    const page = await createPage(1, "Pública Lead", config);
    await publishPage(page.id, 1, 1);
    const res = await fetch(`${baseUrl}/p/${page.slug}?utm_source=instagram`);
    expect(res.status).toBe(200);
    const html = await res.text();
    expect(html).toContain("pv-lead-form");
    expect(html).toContain("/api/leads/submit");
    expect(html).toContain("utm_source=instagram");
    // Envio via JSON funciona sem login.
    const submit = await fetch(`${baseUrl}/api/leads/submit`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ slug: page.slug, name: "Visitante", whatsapp: "(11) 99999-7777" }),
    });
    expect(submit.status).toBe(200);
    await expect(submit.json()).resolves.toEqual({ ok: true });
    expect(fakeDb.rowsOf(presellLeads)).toHaveLength(1);
  });

  it("página pública traz o lightbox do destaque em JS puro (sem hidratação)", async () => {
    const config = configNamed("Pública Lightbox");
    config.highlights = [{
      id: "hl-1", internalName: "Destaque 1", title: "Conversa estranha", category: "Reels",
      description: "Veja a conversa.", imageUrl: "https://secretlybio.vercel.app/images/flagras00/reel-conversa.jpg",
      destination: "https://www.instagram.com/reel/abc123/", label: "VER REEL", enabled: true, visible: true,
      imagePositionX: 50, imagePositionY: 50, imageZoom: 1, imageRotation: 0, imageFlipX: false, imageFlipY: false,
      imageFitMode: "fill", customAspectRatio: 1.5, inheritGlobalBorderColor: false, width: 360, height: 240,
      aspectRatio: "3:2", shape: "card", borderColor: "#59495f", borderWidth: 1, borderRadius: 10, shadow: 16,
      overlayColor: "#100d16", overlayOpacity: 0.75, textAlignment: "left", textPosition: "bottom",
    }];
    const page = await createPage(1, "Pública Lightbox", config);
    await publishPage(page.id, 1, 1);
    const res = await fetch(`${baseUrl}/p/${page.slug}`);
    expect(res.status).toBe(200);
    const html = await res.text();
    // O botão do destaque carrega o destino para o script da tela cheia.
    expect(html).toContain("pv-highlight");
    expect(html).toContain("data-destination=\"https://www.instagram.com/reel/abc123/\"");
    // O script da tela cheia está no HTML estático (a página não hidrata React).
    expect(html).toContain("pv-lightbox");
    expect(html).toContain("Ver reel no Instagram");
    expect(html).toContain("pv-lightbox-close");
  });

  it("prévia por token abre o rascunho sem login; token inválido dá 404", async () => {
    const page = await createPage(1, "Rascunho Prévia", configNamed("Rascunho Prévia"));
    const { token } = await createPreviewToken(page.id, 1, 72);
    const res = await fetch(`${baseUrl}/preview/${token}`);
    expect(res.status).toBe(200);
    const html = await res.text();
    expect(html).toContain("Rascunho Prévia");
    expect(html).toContain("Prévia compartilhada");
    const bad = await fetch(`${baseUrl}/preview/${"0".repeat(64)}`);
    expect(bad.status).toBe(404);
  });

  it("domínio próprio serve a página publicada na raiz", async () => {
    const caller = makeCaller(1);
    const page = await createPage(1, "Domínio Raiz", configNamed("Domínio Raiz"));
    await caller.presell.pages.updateMetadata({ pageId: page.id, name: "Domínio Raiz", slug: page.slug, customDomain: "links.exemplo.test" });
    await publishPage(page.id, 1, 1);
    // fetch do Node ignora o header Host; usa http cru para simular o domínio.
    const { request } = await import("node:http");
    const { status, body } = await new Promise<{ status: number | undefined; body: string }>((resolvePromise, rejectPromise) => {
      const req = request(baseUrl, { headers: { Host: "links.exemplo.test" } }, response => {
        let data = "";
        response.on("data", chunk => { data += chunk; });
        response.on("end", () => resolvePromise({ status: response.statusCode, body: data }));
      });
      req.on("error", rejectPromise);
      req.end();
    });
    expect(status).toBe(200);
    expect(body).toContain("Domínio Raiz");
  });
});
