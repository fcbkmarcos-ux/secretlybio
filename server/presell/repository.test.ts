import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

// O repositório lê o banco via getDb() (server/db.ts). Sem MySQL real, o
// teste injeta um banco em memória que entende o subconjunto de Drizzle
// usado pelo repositório (select/insert/update/delete/transaction + where
// com eq/and/ne e orderBy desc). Nenhum teste aqui toca no banco
// compartilhado nem exige credenciais externas.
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
import { presellImages } from "../../drizzle/schema";
import {
  createDefaultPresellConfig,
  migrateLegacyPresellConfig,
  validatePublicLink,
  type PresellConfig,
} from "../../shared/presell";
import { appRouter } from "../routers";
import { withPublicReadRetry } from "./repository";
import type { TrpcContext } from "../_core/context";
import {
  createPage,
  isValidSlug,
  listHistory,
  listPageImages,
  normalizeSlug,
  publishPage,
  restoreHistory,
  saveDraft,
  unpublishPage,
} from "./repository";
import { registerPublicPresellRoute } from "./publicRoute";

const mockGetDb = vi.mocked(getDb);
const previousOrigin = process.env.PUBLIC_SITE_ORIGIN;

/* ------------------------------------------------------------------ */
/* Fake do Drizzle: interpreta as condições eq/ne/and do `where`      */
/* ------------------------------------------------------------------ */

type Row = Record<string, unknown>;
type Condition = { col: string; op: "=" | "<>"; value: unknown };
type Token =
  | { kind: "col"; name: string }
  | { kind: "param"; value: unknown }
  | { kind: "text"; value: string };

function tokensOf(value: unknown, out: Token[] = []): Token[] {
  if (value instanceof Column) {
    out.push({ kind: "col", name: value.name });
    return out;
  }
  if (value instanceof Param) {
    out.push({ kind: "param", value: (value as unknown as { value: unknown }).value });
    return out;
  }
  const chunks = (value as { queryChunks?: unknown[] } | null)?.queryChunks;
  if (Array.isArray(chunks)) {
    for (const chunk of chunks) tokensOf(chunk, out);
    return out;
  }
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
    condition.op === "="
      ? valuesEqual(row[condition.col], condition.value)
      : !valuesEqual(row[condition.col], condition.value),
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

  constructor(
    private db: FakeDb,
    private projection?: Record<string, { name: string }>,
  ) {}

  from(table: object) {
    this.table = table;
    return this;
  }
  where(sql: unknown) {
    this.whereSql = sql;
    return this;
  }
  limit(n: number) {
    this.limitN = n;
    return this;
  }
  orderBy(sql: unknown) {
    const tokens = tokensOf(sql);
    const col = tokens.find(token => token.kind === "col");
    if (col?.kind === "col") {
      this.order = {
        col: col.name,
        desc: tokens.some(token => token.kind === "text" && token.value.includes("desc")),
      };
    }
    return this;
  }
  for(_mode: string) {
    return this;
  }
  private run(): Row[] {
    if (!this.table) throw new Error("FakeDb: select sem from()");
    let rows = [...this.db.rowsOf(this.table)];
    if (this.whereSql !== undefined) {
      const conditions = parseConditions(this.whereSql);
      rows = rows.filter(row => matches(row, conditions));
    }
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
  constructor(
    private db: FakeDb,
    private table: object,
  ) {}
  set(patch: Row) {
    this.patch = patch;
    return this;
  }
  where(sql: unknown) {
    this.whereSql = sql;
    return this;
  }
  private run() {
    const conditions = this.whereSql === undefined ? [] : parseConditions(this.whereSql);
    let affectedRows = 0;
    for (const row of this.db.rowsOf(this.table)) {
      if (matches(row, conditions)) {
        Object.assign(row, this.patch ?? {});
        affectedRows += 1;
      }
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

class FakeDelete implements Thenable<Array<{ affectedRows: number }>> {
  private whereSql?: unknown;
  constructor(
    private db: FakeDb,
    private table: object,
  ) {}
  where(sql: unknown) {
    this.whereSql = sql;
    return this;
  }
  private run() {
    const conditions = this.whereSql === undefined ? [] : parseConditions(this.whereSql);
    const rows = this.db.rowsOf(this.table);
    const kept = rows.filter(row => !matches(row, conditions));
    const affectedRows = rows.length - kept.length;
    rows.length = 0;
    rows.push(...kept);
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

  seed(table: object, row: Row) {
    this.rowsOf(table).push({ ...row });
  }
  rowsOf(table: object): Row[] {
    const rows = this.tables.get(table);
    if (rows) return rows;
    const created: Row[] = [];
    this.tables.set(table, created);
    return created;
  }
  select(projection?: Record<string, { name: string }>) {
    return new FakeSelect(this, projection);
  }
  insert(table: object) {
    return {
      values: async (rows: Row | Row[]) => {
        for (const row of Array.isArray(rows) ? rows : [rows]) this.seed(table, row);
        return [];
      },
    };
  }
  update(table: object) {
    return new FakeUpdate(this, table);
  }
  delete(table: object) {
    return new FakeDelete(this, table);
  }
  async transaction<T>(callback: (tx: FakeDb) => Promise<T>): Promise<T> {
    // Sem rollback no fake: cada teste usa um banco novo (beforeEach).
    return callback(this);
  }
}

let fakeDb = new FakeDb();

function createAuthCaller() {
  const ctx: TrpcContext = {
    user: {
      id: 1,
      openId: "sample-user",
      email: "sample@example.com",
      name: "Sample User",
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

beforeEach(() => {
  fakeDb = new FakeDb();
  mockGetDb.mockResolvedValue(fakeDb as never);
  delete process.env.PUBLIC_SITE_ORIGIN;
});

afterAll(() => {
  if (previousOrigin === undefined) delete process.env.PUBLIC_SITE_ORIGIN;
  else process.env.PUBLIC_SITE_ORIGIN = previousOrigin;
});

/* ------------------------------------------------------------------ */
/* Slug: normalização e validade (funções puras)                      */
/* ------------------------------------------------------------------ */

describe("normalizeSlug / isValidSlug", () => {
  it("normaliza acentos, espaços, underscores e caixa alta", () => {
    expect(normalizeSlug("Café com Leite")).toBe("cafe-com-leite");
    expect(normalizeSlug("Meu_Slug!")).toBe("meu-slug");
    expect(normalizeSlug("  --Olá Mundo-- ")).toBe("ola-mundo");
    expect(normalizeSlug("")).toBe("");
  });

  it("valida formato, tamanho mínimo e slugs reservados", () => {
    expect(isValidSlug("minha-pagina")).toBe(true);
    expect(isValidSlug("a-b")).toBe(true);
    expect(isValidSlug("ab")).toBe(false);
    expect(isValidSlug("meu slug")).toBe(false);
    expect(isValidSlug("UPPER")).toBe(false);
    for (const reserved of ["api", "login", "preview", "404", "manus-storage", "favicon.ico"]) {
      expect(isValidSlug(reserved)).toBe(false);
    }
  });

  it("usa o padrão Âmbar/vidro do molde para páginas novas", () => {
    const config = createDefaultPresellConfig();
    expect(config.appearance).toMatchObject({
      backgroundType: "solid",
      backgroundColor: "#171106",
      gradientStart: "#171106",
      gradientEnd: "#231A02",
      accent: "#F59E0B",
      accent2: "#D97706",
      textColor: "#FFFBEB",
      buttonColor: "#F59E0B",
      borderColor: "#786020",
      highlightColor: "#F59E0B",
    });
  });
});

describe("checkSlug via tRPC", () => {
  it("aceita slug válido e livre, devolvendo a forma normalizada", async () => {
    const caller = createAuthCaller();
    await expect(caller.presell.pages.checkSlug({ slug: "Meu Slug" })).resolves.toEqual({
      slug: "meu-slug",
      valid: true,
      available: true,
    });
  });

  it("marca slug ocupado como válido mas indisponível", async () => {
    const caller = createAuthCaller();
    await createPage(1, "Minha Página", createDefaultPresellConfig());
    await expect(caller.presell.pages.checkSlug({ slug: "minha-pagina" })).resolves.toEqual({
      slug: "minha-pagina",
      valid: true,
      available: false,
    });
  });

  it("rejeita formato inválido e slug reservado", async () => {
    const caller = createAuthCaller();
    await expect(caller.presell.pages.checkSlug({ slug: "ab" })).resolves.toEqual({
      slug: "ab",
      valid: false,
      available: false,
    });
    await expect(caller.presell.pages.checkSlug({ slug: "login" })).resolves.toEqual({
      slug: "login",
      valid: false,
      available: false,
    });
  });

  it("não marca a própria página como ocupada ao revalidar o slug", async () => {
    const caller = createAuthCaller();
    const page = await createPage(1, "Minha Página", createDefaultPresellConfig());
    await expect(
      caller.presell.pages.checkSlug({ slug: "minha-pagina", pageId: page.id }),
    ).resolves.toEqual({ slug: "minha-pagina", valid: true, available: true });
  });
});

/* ------------------------------------------------------------------ */
/* CRUD, publicação, restore e import                                 */
/* ------------------------------------------------------------------ */

describe("criação, duplicação e publicação", () => {
  it("cria com slug normalizado e rejeita slug duplicado", async () => {
    const caller = createAuthCaller();
    const page = await caller.presell.pages.create({ name: "Página Teste", slug: "Meu Slug!" });
    expect(page.slug).toBe("meu-slug");
    expect(page.status).toBe("draft");
    await expect(
      caller.presell.pages.create({ name: "Outra Página", slug: "meu-slug" }),
    ).rejects.toThrow("já está em uso");
  });

  it("duplica como rascunho independente, com novos ids e cópia do acervo", async () => {
    const caller = createAuthCaller();
    const config = createDefaultPresellConfig();
    const migrated = migrateLegacyPresellConfig({ ctaText: "Abrir", ctaUrl: "https://example.com" });
    config.buttons = migrated.buttons;
    const source = await createPage(1, "Original", config);
    fakeDb.seed(presellImages, {
      id: randomUUID(),
      pageId: source.id,
      storageKey: "presells/1/original.jpg",
      imageUrl: "https://storage.example/original.jpg",
      fileName: "original.jpg",
      mimeType: "image/jpeg",
      fileSize: 1234,
      createdAt: new Date(),
    });

    const copy = await caller.presell.pages.duplicate({ pageId: source.id });
    expect(copy.id).not.toBe(source.id);
    expect(copy.status).toBe("draft");
    expect(copy.name).toContain("(cópia)");
    expect(copy.slug).toContain("copia");
    expect(copy.draftConfig.buttons[0]?.title).toBe("Abrir");
    expect(copy.draftConfig.buttons[0]?.id).not.toBe(source.draftConfig.buttons[0]?.id);

    const copiedImages = await listPageImages(copy.id, 1);
    expect(copiedImages).toHaveLength(1);
    // listPageImages não projeta storageKey; a cópia é conferida pela URL.
    expect(copiedImages[0]?.imageUrl).toBe("https://storage.example/original.jpg");
    expect(copiedImages[0]?.id).not.toBe(fakeDb.rowsOf(presellImages)[0]?.id);
  });

  it("publica, despublica e recusa despublicar um rascunho", async () => {
    const caller = createAuthCaller();
    const page = await createPage(1, "Para Publicar", configNamed("Para Publicar"));

    const published = await caller.presell.pages.publish({ pageId: page.id });
    expect(published.status).toBe("published");
    expect(published.publishedAt).not.toBeNull();
    expect(published.publishedConfig?.profile.name).toBe("Para Publicar");
    // Sem PUBLIC_SITE_ORIGIN, a URL pública é só o caminho relativo.
    expect(published.publicUrl).toBe(`/p/${published.slug}`);

    const unpublished = await caller.presell.pages.unpublish({ pageId: page.id });
    expect(unpublished.status).toBe("draft");
    expect(unpublished.publishedConfig).toBeNull();
    expect(unpublished.publishedAt).toBeNull();

    await expect(caller.presell.pages.unpublish({ pageId: page.id })).rejects.toThrow(
      "não há publicação para remover",
    );
  });

  it("publica com origem explícita devolvendo URL absoluta", async () => {
    process.env.PUBLIC_SITE_ORIGIN = "https://secret-ly.example";
    const caller = createAuthCaller();
    const page = await createPage(1, "Com Origem", configNamed("Com Origem"));
    const published = await caller.presell.pages.publish({ pageId: page.id });
    expect(published.publicUrl).toBe(`https://secret-ly.example/p/${published.slug}`);
  });
});

describe("histórico e restore", () => {
  it("restaura o snapshot correto e registra o restore com esse snapshot", async () => {
    const page = await createPage(1, "Com Histórico", configNamed("Inicial"));
    await saveDraft(page.id, 1, 1, configNamed("Versão A"), true);
    await saveDraft(page.id, 1, 1, configNamed("Versão B"), true);

    const history = await listHistory(page.id, 1);
    const versionA = history.find(item => item.configurationSnapshot.profile.name === "Versão A");
    expect(versionA).toBeDefined();

    const restored = await restoreHistory(page.id, 1, versionA!.id);
    expect(restored.draftConfig.profile.name).toBe("Versão A");

    const afterRestore = await listHistory(page.id, 1);
    const restoreEntry = afterRestore.find(item => item.changeType === "restore");
    expect(restoreEntry).toBeDefined();
    // O registro de restore guarda o snapshot RESTAURADO (não o anterior).
    expect(restoreEntry!.configurationSnapshot.profile.name).toBe("Versão A");
  });
});

describe("import de backup", () => {
  it("importa backup publicado já como publicado", async () => {
    const caller = createAuthCaller();
    const imported = await caller.presell.pages.import({
      name: "Importada",
      backup: {
        format: "pressell-backup",
        version: 1,
        page: {
          name: "Importada",
          draftConfig: configNamed("Rascunho importado"),
          publishedConfig: configNamed("Publicada importada"),
        },
      },
    });
    expect(imported.status).toBe("published");
    expect(imported.publishedConfig?.profile.name).toBe("Publicada importada");
    expect(imported.draftConfig.profile.name).toBe("Rascunho importado");
  });

  it("importa backup só de rascunho como rascunho", async () => {
    const caller = createAuthCaller();
    const imported = await caller.presell.pages.import({
      name: "Só Rascunho",
      backup: {
        format: "pressell-backup",
        version: 1,
        page: { name: "Só Rascunho", draftConfig: configNamed("Rascunho"), publishedConfig: null },
      },
    });
    expect(imported.status).toBe("draft");
    expect(imported.publishedConfig).toBeNull();
  });
});

describe("validação de URL no servidor", () => {
  it("rejeita destino javascript: ao criar e ao salvar rascunho", async () => {
    const caller = createAuthCaller();
    const badConfig = migrateLegacyPresellConfig({ ctaText: "Abrir", ctaUrl: "https://example.com" });
    badConfig.buttons[0]!.url = "javascript:alert(1)";
    // No router, o schema Zod da entrada rejeita o destino antes do
    // repositório; no repositório, a mensagem é a específica de destino.
    await expect(
      caller.presell.pages.create({ name: "Com Link Ruim", draftConfig: badConfig }),
    ).rejects.toThrow();

    const page = await createPage(1, "Boa", createDefaultPresellConfig());
    await expect(saveDraft(page.id, 1, 1, badConfig, false)).rejects.toThrow("Link inválido em botão");
  });

  it("validatePublicLink aceita https e rejeita protocolos inseguros", () => {
    expect(validatePublicLink("https://example.com")).toBeNull();
    expect(validatePublicLink("")).toBeNull();
    expect(validatePublicLink("javascript:alert(1)")).not.toBeNull();
    expect(validatePublicLink("ftp://example.com")).not.toBeNull();
    expect(validatePublicLink("https://user:pass@example.com")).not.toBeNull();
  });
});

/* ------------------------------------------------------------------ */
/* Rota pública /p/:slug (HTTP real, sem login)                        */
/* ------------------------------------------------------------------ */

describe("rota pública /p/:slug", () => {
  let httpServer: Server;
  let baseUrl: string;

  beforeAll(async () => {
    const app = express();
    registerPublicPresellRoute(app, () => "/assets/app.css");
    httpServer = app.listen(0, "127.0.0.1");
    await new Promise<void>(resolve => httpServer.once("listening", () => resolve()));
    baseUrl = `http://127.0.0.1:${(httpServer.address() as AddressInfo).port}`;
  });

  afterAll(async () => {
    await new Promise<void>(resolve => httpServer.close(() => resolve()));
  });

  it("publicada responde 200 com o conteúdo; rascunho e inexistente respondem 404", async () => {
    const publishedPage = await createPage(1, "Pública", configNamed("Página Pública Demo"));
    await publishPage(publishedPage.id, 1, 1);
    const draftPage = await createPage(1, "Rascunho", configNamed("Rascunho Invisível"));

    const publishedRes = await fetch(`${baseUrl}/p/${publishedPage.slug}`);
    expect(publishedRes.status).toBe(200);
    await expect(publishedRes.text()).resolves.toContain("Página Pública Demo");

    const draftRes = await fetch(`${baseUrl}/p/${draftPage.slug}`);
    expect(draftRes.status).toBe(404);

    const missingRes = await fetch(`${baseUrl}/p/pagina-que-nao-existe`);
    expect(missingRes.status).toBe(404);

    const invalidRes = await fetch(`${baseUrl}/p/ab`);
    expect(invalidRes.status).toBe(404);
  });

  it("despublicada volta a responder 404", async () => {
    const page = await createPage(1, "Vai e Volta", configNamed("Vai e Volta"));
    await publishPage(page.id, 1, 1);
    expect((await fetch(`${baseUrl}/p/${page.slug}`)).status).toBe(200);
    await unpublishPage(page.id, 1, 1);
    expect((await fetch(`${baseUrl}/p/${page.slug}`)).status).toBe(404);
  });
});

describe("withPublicReadRetry (503 transitório do banco)", () => {
  it("repete uma vez em erro de conexão e entrega o resultado", async () => {
    let calls = 0;
    const result = await withPublicReadRetry(async () => {
      calls += 1;
      if (calls === 1) throw new Error("connect ETIMEDOUT");
      return "ok";
    }, 1);
    expect(result).toBe("ok");
    expect(calls).toBe(2);
  });
  it("não repete erro de validação de config", async () => {
    let calls = 0;
    await expect(withPublicReadRetry(async () => {
      calls += 1;
      throw new Error("validation failed");
    }, 1)).rejects.toThrow("validation");
    expect(calls).toBe(1);
  });
});
