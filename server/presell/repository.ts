import { randomUUID } from "node:crypto";
import { and, desc, eq, ne } from "drizzle-orm";
import { TRPCError } from "@trpc/server";
import { presellAnalyticsEvents, presellHistory, presellImages, presellPages, type PresellHistory, type PresellPage } from "../../drizzle/schema";
import { normalizeCollectionIds, presellConfigSchema, validatePublicLink, type PresellConfig } from "../../shared/presell";
import { getDb } from "../db";

/**
 * Limitação conhecida do lock otimista (saveDraft/publishPage): a coluna
 * `updatedAt` é `timestamp` sem fração de segundo, então duas gravações no
 * mesmo segundo têm o mesmo valor. O lock compara `updatedAt` e verifica
 * `affectedRows`, e as leituras dentro das transações usam `FOR UPDATE`
 * para travar a linha durante a gravação — o que minimiza a janela, mas não
 * a elimina por completo: dois saves concorrentes dentro do mesmo segundo
 * podem passar. A correção definitiva seria migrar `updatedAt` para
 * `timestamp(3)` e comparar com precisão de milissegundos — o que exige uma
 * migration no banco e não foi feito aqui para não alterar o schema em
 * produção sem aplicar a migration.
 */

const reservedSlugs = new Set(["api", "login", "preview", "404", "manus-storage", "uploads", "favicon.ico", "sitemap.xml", "robots.txt"]);
const slugPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export function normalizeSlug(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 120)
    .replace(/-+$/g, "");
}

/** Domínio próprio: só hostname, sem protocolo, caminho ou porta. */
export function normalizeCustomDomain(value: string): string | null {
  const clean = value.trim().toLowerCase().replace(/^https?:\/\//, "").split("/")[0].split("?")[0].split("#")[0];
  if (!clean) return null;
  if (clean.length > 255) return null;
  if (!/^(?!-)[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(clean)) return null;
  return clean;
}

export function isValidSlug(value: string): boolean {
  return value.length >= 3 && value.length <= 120 && slugPattern.test(value) && !reservedSlugs.has(value);
}

/** Erro de unique constraint do MySQL (ER_DUP_ENTRY / 1062). */
function isDuplicateKeyError(error: unknown): boolean {
  const code = (error as { code?: unknown } | null)?.code;
  const errno = (error as { errno?: unknown } | null)?.errno;
  return code === "ER_DUP_ENTRY" || errno === 1062 || (error instanceof Error && /duplicate entry/i.test(error.message));
}

/** Bloqueio explícito no servidor de URLs inválidas em botões/redes/destaques. */
function assertValidDestinations(value: unknown): void {
  if (!value || typeof value !== "object") return;
  const raw = value as Record<string, unknown>;
  const checks: Array<[unknown, string]> = [];
  if (Array.isArray(raw.socials)) for (const item of raw.socials as Array<Record<string, unknown>>) checks.push([item?.url, "rede social"]);
  if (Array.isArray(raw.buttons)) for (const item of raw.buttons as Array<Record<string, unknown>>) checks.push([item?.url, "botão"]);
  if (Array.isArray(raw.highlights)) for (const item of raw.highlights as Array<Record<string, unknown>>) checks.push([item?.destination, "destaque"]);
  if (Array.isArray(raw.buttons)) for (const item of raw.buttons as Array<Record<string, unknown>>) checks.push([item?.checkoutUrl, "checkout"]);
  if (Array.isArray(raw.blocks)) for (const item of raw.blocks as Array<Record<string, unknown>>) {
    checks.push([item?.destination, "bloco"]);
    if (Array.isArray(item?.items)) for (const sub of item.items as Array<Record<string, unknown>>) checks.push([sub?.destination, "bloco"]);
  }
  for (const [url, label] of checks) {
    if (typeof url !== "string") continue;
    const error = validatePublicLink(url);
    if (error) throw new TRPCError({ code: "BAD_REQUEST", message: `Link inválido em ${label}: ${error}` });
  }
}

export function validateConfig(value: unknown): PresellConfig {
  // Validação de destinos antes do schema, para devolver uma mensagem
  // específica em vez do erro genérico do Zod. O schema continua como
  // segunda camada (destinationSchema também rejeita URLs inválidas).
  assertValidDestinations(value);
  const result = presellConfigSchema.safeParse(value);
  if (!result.success) {
    throw new TRPCError({ code: "BAD_REQUEST", message: "A configuração contém campos ou valores inválidos." });
  }
  return normalizeCollectionIds(result.data);
}

async function requiredDb() {
  const db = await getDb();
  if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "O banco de dados está indisponível no momento." });
  return db;
}

function unavailable() {
  return new TRPCError({ code: "NOT_FOUND", message: "Presell não encontrada." });
}

/** Confere posse da página sem validar o JSON da configuração: usado pelo
 * delete, que precisa funcionar mesmo quando o draft gravado está inválido. */
async function requireOwnedPageRow(pageId: string, ownerId: number): Promise<PresellPage> {
  const db = await requiredDb();
  const [page] = await db.select().from(presellPages).where(and(eq(presellPages.id, pageId), eq(presellPages.ownerId, ownerId))).limit(1);
  if (!page) throw unavailable();
  return page;
}

export async function getOwnedPage(pageId: string, ownerId: number): Promise<PresellPage> {
  const db = await requiredDb();
  const [page] = await db.select().from(presellPages).where(and(eq(presellPages.id, pageId), eq(presellPages.ownerId, ownerId))).limit(1);
  if (!page) throw unavailable();
  const draftConfig = validateConfig(page.draftConfig);
  const publishedConfig = page.publishedConfig ? validateConfig(page.publishedConfig) : null;
  return { ...page, draftConfig, publishedConfig };
}

export async function listOwnedPages(ownerId: number) {
  const db = await requiredDb();
  const rows = await db.select({
    id: presellPages.id,
    name: presellPages.name,
    slug: presellPages.slug,
    customDomain: presellPages.customDomain,
    status: presellPages.status,
    createdAt: presellPages.createdAt,
    updatedAt: presellPages.updatedAt,
    publishedAt: presellPages.publishedAt,
  }).from(presellPages).where(eq(presellPages.ownerId, ownerId)).orderBy(desc(presellPages.updatedAt));
  return rows;
}

async function findSlug(db: NonNullable<Awaited<ReturnType<typeof getDb>>>, slug: string, exceptId?: string) {
  const where = exceptId
    ? and(eq(presellPages.slug, slug), ne(presellPages.id, exceptId))
    : eq(presellPages.slug, slug);
  const [row] = await db.select({ id: presellPages.id }).from(presellPages).where(where).limit(1);
  return row;
}

async function uniqueSlug(db: NonNullable<Awaited<ReturnType<typeof getDb>>>, value: string) {
  const base = normalizeSlug(value) || "minha-presell";
  for (let attempt = 0; attempt < 10; attempt += 1) {
    const suffix = attempt === 0 ? "" : `-${randomUUID().slice(0, 6)}`;
    const candidate = `${base.slice(0, 120 - suffix.length).replace(/-+$/g, "")}${suffix}`;
    if (!reservedSlugs.has(candidate) && !(await findSlug(db, candidate))) return candidate;
  }
  throw new TRPCError({ code: "CONFLICT", message: "Não foi possível reservar um slug único. Tente novamente." });
}

export async function isSlugAvailable(slug: string, ownerId: number, excludePageId?: string) {
  if (!isValidSlug(slug)) return false;
  const db = await requiredDb();
  if (excludePageId) await getOwnedPage(excludePageId, ownerId);
  return !(await findSlug(db, slug, excludePageId));
}

export async function createPage(
  ownerId: number,
  name: string,
  draftConfig: unknown,
  requestedSlug?: string,
  publishedConfig?: unknown,
  importedHistory: Array<{ changeType: "save" | "publish" | "unpublish" | "restore"; configurationSnapshot: unknown; createdAt: Date }> = [],
) {
  const db = await requiredDb();
  const cleanName = name.trim();
  if (!cleanName || cleanName.length > 160) throw new TRPCError({ code: "BAD_REQUEST", message: "Informe um nome de até 160 caracteres." });
  const config = validateConfig(draftConfig);
  const archivedPublishedConfig = publishedConfig == null ? null : validateConfig(publishedConfig);
  const validatedHistory = importedHistory.slice(0, 100).map(record => ({
    changeType: record.changeType,
    configurationSnapshot: validateConfig(record.configurationSnapshot),
    createdAt: record.createdAt,
  }));
  let slug: string;
  if (requestedSlug) {
    // Normaliza em vez de rejeitar: "Meu Slug", "café" ou "meu_slug"
    // viram "meu-slug", "cafe" e "meu-slug".
    slug = normalizeSlug(requestedSlug);
    if (!isValidSlug(slug)) throw new TRPCError({ code: "BAD_REQUEST", message: "Use 3–120 caracteres: letras sem acento, números e hífens; não use uma rota reservada." });
    if (await findSlug(db, slug)) throw new TRPCError({ code: "CONFLICT", message: "Este endereço já está em uso." });
  } else {
    slug = await uniqueSlug(db, cleanName);
  }
  const id = randomUUID();
  const now = new Date();
  // Import de backup: se veio uma publicação arquivada, a página já nasce
  // publicada — antes ela nascia como rascunho com publishedConfig órfão,
  // invisível na página pública até um novo publish (que a sobrescrevia).
  const status = archivedPublishedConfig ? "published" as const : "draft" as const;
  try {
    await db.transaction(async tx => {
      await tx.insert(presellPages).values({
        id,
        ownerId,
        name: cleanName,
        slug,
        status,
        draftConfig: config,
        publishedConfig: archivedPublishedConfig,
        createdAt: now,
        updatedAt: now,
        publishedAt: status === "published" ? now : null,
      });
      if (validatedHistory.length) await tx.insert(presellHistory).values(validatedHistory.map(record => ({
        id: randomUUID(),
        pageId: id,
        userId: ownerId,
        changeType: record.changeType,
        configurationSnapshot: record.configurationSnapshot,
        createdAt: record.createdAt,
      })));
    });
  } catch (error) {
    // Corrida de slug: a checagem acima e o insert não são atômicos; dois
    // requests simultâneos com o mesmo slug estouram a unique constraint.
    if (isDuplicateKeyError(error)) throw new TRPCError({ code: "CONFLICT", message: "Este endereço já está em uso." });
    throw error;
  }
  return getOwnedPage(id, ownerId);
}

export async function updatePageMetadata(pageId: string, ownerId: number, name: string, slug: string, customDomain?: string | null) {
  const db = await requiredDb();
  await getOwnedPage(pageId, ownerId);
  const cleanName = name.trim();
  const cleanSlug = normalizeSlug(slug);
  if (!cleanName || cleanName.length > 160) throw new TRPCError({ code: "BAD_REQUEST", message: "Informe um nome de até 160 caracteres." });
  if (!isValidSlug(cleanSlug)) throw new TRPCError({ code: "BAD_REQUEST", message: "Slug inválido ou reservado." });
  if (await findSlug(db, cleanSlug, pageId)) throw new TRPCError({ code: "CONFLICT", message: "Este endereço já está em uso." });
  let cleanDomain: string | null | undefined;
  if (customDomain !== undefined) {
    if (!customDomain || !customDomain.trim()) cleanDomain = null;
    else {
      cleanDomain = normalizeCustomDomain(customDomain);
      if (!cleanDomain) throw new TRPCError({ code: "BAD_REQUEST", message: "Domínio inválido. Use só o hostname, ex.: links.meudominio.com." });
      const [taken] = await db.select({ id: presellPages.id }).from(presellPages).where(and(eq(presellPages.customDomain, cleanDomain), ne(presellPages.id, pageId))).limit(1);
      if (taken) throw new TRPCError({ code: "CONFLICT", message: "Este domínio já está em uso por outra presell." });
    }
  }
  try {
    await db.update(presellPages).set({ name: cleanName, slug: cleanSlug, ...(cleanDomain !== undefined ? { customDomain: cleanDomain } : {}), updatedAt: new Date() }).where(and(eq(presellPages.id, pageId), eq(presellPages.ownerId, ownerId)));
  } catch (error) {
    if (isDuplicateKeyError(error)) throw new TRPCError({ code: "CONFLICT", message: "Este endereço já está em uso." });
    throw error;
  }
  return getOwnedPage(pageId, ownerId);
}

export async function saveDraft(pageId: string, ownerId: number, userId: number, value: unknown, recordHistory: boolean, expectedUpdatedAt?: Date) {
  const db = await requiredDb();
  const config = validateConfig(value);
  const now = new Date();
  await db.transaction(async tx => {
    const [page] = await tx.select().from(presellPages).where(and(eq(presellPages.id, pageId), eq(presellPages.ownerId, ownerId))).limit(1).for("update");
    if (!page) throw unavailable();
    if (expectedUpdatedAt && page.updatedAt.getTime() !== expectedUpdatedAt.getTime()) {
      throw new TRPCError({ code: "CONFLICT", message: "Este rascunho mudou em outra aba ou dispositivo. Recarregue antes de salvar novamente." });
    }
    if (recordHistory) {
      const [latestHistory] = await tx.select({ configurationSnapshot: presellHistory.configurationSnapshot })
        .from(presellHistory)
        .where(and(eq(presellHistory.pageId, pageId), eq(presellHistory.userId, userId)))
        .orderBy(desc(presellHistory.createdAt))
        .limit(1);
      if (!latestHistory || JSON.stringify(validateConfig(latestHistory.configurationSnapshot)) !== JSON.stringify(config)) {
      await tx.insert(presellHistory).values({
        id: randomUUID(), pageId, userId, changeType: "save",
        configurationSnapshot: config, createdAt: now,
      });
      }
    }
    const updateResult = await tx.update(presellPages).set({ draftConfig: config, updatedAt: now }).where(and(
      eq(presellPages.id, pageId),
      eq(presellPages.ownerId, ownerId),
      ...(expectedUpdatedAt ? [eq(presellPages.updatedAt, expectedUpdatedAt)] : []),
    ));
    if (expectedUpdatedAt && updateResult[0].affectedRows !== 1) {
      throw new TRPCError({ code: "CONFLICT", message: "Este rascunho mudou em outra aba ou dispositivo. Recarregue antes de salvar novamente." });
    }
  });
  return getOwnedPage(pageId, ownerId);
}

/**
 * A cópia compartilha as imagens por referência: os registros do acervo da
 * cópia apontam para o mesmo `storageKey`/`imageUrl` do original (não há
 * cópia física do objeto no Storage). Isso é seguro hoje porque o Storage
 * gerenciado não tem API de delete físico — a exclusão é só lógica. Se um
 * delete físico for implementado no futuro, ele precisa contar referências
 * (não apagar um objeto ainda usado por outra página) ou copiar o objeto
 * na duplicação.
 */
/**
 * Duplica uma presell. Analytics só viaja junto quando `copyAnalytics`
 * for true (padrão: zerado). Leads NUNCA são copiados — são dados de
 * visitantes da página original, não da cópia.
 */
export async function duplicatePage(pageId: string, ownerId: number, copyAnalytics = false) {
  const db = await requiredDb();
  const source = await getOwnedPage(pageId, ownerId);
  const copyConfig = structuredClone(source.draftConfig);
  for (const button of copyConfig.buttons) button.id = randomUUID();
  for (const social of copyConfig.socials) social.id = randomUUID();
  for (const highlight of copyConfig.highlights) highlight.id = randomUUID();
  for (const block of copyConfig.blocks ?? []) { block.id = randomUUID(); for (const item of block.items) item.id = randomUUID(); }
  const newId = randomUUID();
  const slug = await uniqueSlug(db, `${source.slug}-copia`);
  await db.transaction(async tx => {
    await tx.insert(presellPages).values({
      id: newId,
      ownerId,
      name: `${source.name} (cópia)`.slice(0, 160),
      slug,
      status: "draft",
      draftConfig: copyConfig,
      publishedConfig: null,
      createdAt: new Date(),
      updatedAt: new Date(),
      publishedAt: null,
    });
    const sourceImages = await tx.select().from(presellImages).where(eq(presellImages.pageId, pageId));
    if (sourceImages.length) {
      await tx.insert(presellImages).values(sourceImages.map(image => ({
        id: randomUUID(),
        pageId: newId,
        storageKey: image.storageKey,
        imageUrl: image.imageUrl,
        fileName: image.fileName,
        mimeType: image.mimeType,
        fileSize: image.fileSize,
        createdAt: image.createdAt,
      })));
    }
    if (copyAnalytics) {
      const sourceEvents = await tx.select().from(presellAnalyticsEvents).where(eq(presellAnalyticsEvents.pageId, pageId));
      if (sourceEvents.length) {
        await tx.insert(presellAnalyticsEvents).values(sourceEvents.map(event => ({
          id: randomUUID(),
          pageId: newId,
          eventType: event.eventType,
          elementId: event.elementId,
          referrer: event.referrer,
          userAgent: event.userAgent,
          variant: event.variant,
          source: event.source,
          createdAt: event.createdAt,
        })));
      }
    }
  });
  return getOwnedPage(newId, ownerId);
}

export async function deletePage(pageId: string, ownerId: number) {
  const db = await requiredDb();
  // Não valida o JSON da configuração: uma página com draft inválido
  // gravado precisa poder ser excluída (antes o delete falhava aqui).
  await requireOwnedPageRow(pageId, ownerId);
  await db.delete(presellPages).where(and(eq(presellPages.id, pageId), eq(presellPages.ownerId, ownerId)));
  return { success: true } as const;
}

export async function publishPage(pageId: string, ownerId: number, userId: number, expectedUpdatedAt?: Date) {
  const db = await requiredDb();
  const now = new Date();
  await db.transaction(async tx => {
    const [page] = await tx.select().from(presellPages).where(and(eq(presellPages.id, pageId), eq(presellPages.ownerId, ownerId))).limit(1).for("update");
    if (!page) throw unavailable();
    if (expectedUpdatedAt && page.updatedAt.getTime() !== expectedUpdatedAt.getTime()) {
      throw new TRPCError({ code: "CONFLICT", message: "O rascunho mudou enquanto a publicação era preparada. Recarregue e tente novamente." });
    }
    const config = validateConfig(page.draftConfig);
    // Publicar sem mudança real não grava outro registro de histórico nem
    // toca updatedAt: republicar o mesmo snapshot era "sucesso" com efeito
    // colateral de versionamento e de lock otimista.
    if (page.status === "published" && page.publishedConfig) {
      const published = validateConfig(page.publishedConfig);
      if (JSON.stringify(published) === JSON.stringify(config)) return;
    }
    await tx.insert(presellHistory).values({
      id: randomUUID(), pageId, userId, changeType: "publish",
      configurationSnapshot: config, createdAt: now,
    });
    const updateResult = await tx.update(presellPages).set({ status: "published", publishedConfig: config, publishedAt: now, updatedAt: now })
      .where(and(
        eq(presellPages.id, pageId),
        eq(presellPages.ownerId, ownerId),
        ...(expectedUpdatedAt ? [eq(presellPages.updatedAt, expectedUpdatedAt)] : []),
      ));
    if (expectedUpdatedAt && updateResult[0].affectedRows !== 1) {
      throw new TRPCError({ code: "CONFLICT", message: "O rascunho mudou enquanto a publicação era preparada. Recarregue e tente novamente." });
    }
  });
  return getOwnedPage(pageId, ownerId);
}

export async function unpublishPage(pageId: string, ownerId: number, userId: number) {
  const db = await requiredDb();
  const now = new Date();
  await db.transaction(async tx => {
    const [page] = await tx.select().from(presellPages).where(and(eq(presellPages.id, pageId), eq(presellPages.ownerId, ownerId))).limit(1).for("update");
    if (!page) throw unavailable();
    // Despublicar um rascunho não tem efeito: antes retornava "sucesso"
    // silencioso. Agora avisa explicitamente.
    if (page.status !== "published") {
      throw new TRPCError({ code: "BAD_REQUEST", message: "Esta presell já está como rascunho; não há publicação para remover." });
    }
    if (page.publishedConfig) {
      await tx.insert(presellHistory).values({
        id: randomUUID(), pageId, userId, changeType: "unpublish",
        configurationSnapshot: validateConfig(page.publishedConfig), createdAt: now,
      });
    }
    await tx.update(presellPages).set({ status: "draft", publishedConfig: null, publishedAt: null, updatedAt: now })
      .where(and(eq(presellPages.id, pageId), eq(presellPages.ownerId, ownerId)));
  });
  return getOwnedPage(pageId, ownerId);
}

export async function listHistory(pageId: string, ownerId: number): Promise<Array<Pick<PresellHistory, "id" | "changeType" | "createdAt"> & { configurationSnapshot: PresellConfig }>> {
  await getOwnedPage(pageId, ownerId);
  const db = await requiredDb();
  const rows = await db.select({ id: presellHistory.id, changeType: presellHistory.changeType, createdAt: presellHistory.createdAt, configurationSnapshot: presellHistory.configurationSnapshot })
    .from(presellHistory).where(and(eq(presellHistory.pageId, pageId), eq(presellHistory.userId, ownerId)))
    .orderBy(desc(presellHistory.createdAt)).limit(100);
  // O snapshot é devolvido (validado) para permitir pré-visualizar a versão
  // antes de restaurar, sem precisar aplicar a restauração às cegas.
  return rows.map(row => ({ ...row, configurationSnapshot: validateConfig(row.configurationSnapshot) }));
}

export async function restoreHistory(pageId: string, ownerId: number, historyId: string) {
  const db = await requiredDb();
  const now = new Date();
  await db.transaction(async tx => {
    const [page] = await tx.select().from(presellPages).where(and(eq(presellPages.id, pageId), eq(presellPages.ownerId, ownerId))).limit(1).for("update");
    if (!page) throw unavailable();
    const [snapshot] = await tx.select().from(presellHistory).where(and(
      eq(presellHistory.id, historyId),
      eq(presellHistory.pageId, pageId),
      eq(presellHistory.userId, ownerId),
    )).limit(1);
    if (!snapshot) throw new TRPCError({ code: "NOT_FOUND", message: "Versão do histórico não encontrada." });
    // O registro de restore deve guardar o snapshot RESTAURADO. Antes ele
    // guardava o rascunho pré-restauração, então restaurar esse registro
    // devolveria o estado anterior ao restore.
    const restoredConfig = validateConfig(snapshot.configurationSnapshot);
    await tx.insert(presellHistory).values({
      id: randomUUID(), pageId, userId: ownerId, changeType: "restore",
      configurationSnapshot: restoredConfig, createdAt: now,
    });
    await tx.update(presellPages).set({ draftConfig: restoredConfig, updatedAt: now })
      .where(and(eq(presellPages.id, pageId), eq(presellPages.ownerId, ownerId)));
  });
  return getOwnedPage(pageId, ownerId);
}

export async function listPageImages(pageId: string, ownerId: number) {
  await getOwnedPage(pageId, ownerId);
  const db = await requiredDb();
  return db.select({
    id: presellImages.id,
    pageId: presellImages.pageId,
    imageUrl: presellImages.imageUrl,
    fileName: presellImages.fileName,
    mimeType: presellImages.mimeType,
    fileSize: presellImages.fileSize,
    createdAt: presellImages.createdAt,
  }).from(presellImages).where(eq(presellImages.pageId, pageId)).orderBy(desc(presellImages.createdAt));
}

export async function removePageImage(pageId: string, ownerId: number, imageId: string) {
  await getOwnedPage(pageId, ownerId);
  const db = await requiredDb();
  await db.delete(presellImages).where(and(eq(presellImages.id, imageId), eq(presellImages.pageId, pageId)));
  // O storage local não tem delete: só o registro indexado da página é removido.
  return { success: true } as const;
}


/**
 * Leitura pública com uma nova tentativa: o TiDB gratuito pode recusar/
 * demorar a primeira conexão após deploy ou ociosidade, e isso virava 503
 * na página pública mesmo com a página íntegra (flagras00, 2027-01-01).
 * Só repete erro de conexão/transiente; erro de validação de config sobe
 * na hora para não mascarar dado quebrado.
 */
export async function withPublicReadRetry<T>(read: () => Promise<T>, delayMs = 400): Promise<T> {
  try {
    return await read();
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (/zod|validation|invalid/i.test(message)) throw error;
    await new Promise(resolve => setTimeout(resolve, delayMs));
    return read();
  }
}

export async function getPublishedPageBySlug(slug: string) {
  return withPublicReadRetry(async () => {
  const db = await requiredDb();
  const [page] = await db.select({
    slug: presellPages.slug,
    publishedConfig: presellPages.publishedConfig,
  }).from(presellPages).where(and(eq(presellPages.slug, slug), eq(presellPages.status, "published"))).limit(1);
  if (!page?.publishedConfig) return null;
  return { ...page, publishedConfig: validateConfig(page.publishedConfig) };
  });
}

/**
 * Página publicada pelo domínio próprio. O domínio só responde quando a
 * presell está publicada; rascunhos continuam invisíveis no domínio.
 */
export async function getPublishedPageByCustomDomain(domain: string) {
  const db = await requiredDb();
  const clean = normalizeCustomDomain(domain);
  if (!clean) return null;
  const [page] = await db.select({
    slug: presellPages.slug,
    publishedConfig: presellPages.publishedConfig,
  }).from(presellPages).where(and(eq(presellPages.customDomain, clean), eq(presellPages.status, "published"))).limit(1);
  if (!page?.publishedConfig) return null;
  return { ...page, publishedConfig: validateConfig(page.publishedConfig) };
}

/** Id da página publicada por slug, sem expor a configuração: usado pelo
 * registro de analytics, que só precisa saber se o slug está publicado. */
export async function resolvePublishedPageId(slug: string): Promise<string | null> {
  const db = await requiredDb();
  const [page] = await db.select({ id: presellPages.id })
    .from(presellPages)
    .where(and(eq(presellPages.slug, slug), eq(presellPages.status, "published")))
    .limit(1);
  return page?.id ?? null;
}

/**
 * Persiste traduções geradas sob demanda na página pública: mescla só o
 * cache `i18n.translations` no config publicado, sem tocar em copy, link
 * ou qualquer outro campo. Melhor esforço — falha aqui não derruba a página.
 */
export async function updatePublishedTranslations(slug: string, translations: PresellConfig["i18n"]["translations"]): Promise<void> {
  const db = await requiredDb();
  const [page] = await db.select({ id: presellPages.id, publishedConfig: presellPages.publishedConfig })
    .from(presellPages).where(and(eq(presellPages.slug, slug), eq(presellPages.status, "published"))).limit(1);
  if (!page?.publishedConfig) return;
  const config = validateConfig(page.publishedConfig);
  for (const [lang, table] of Object.entries(translations)) {
    const key = lang as keyof typeof config.i18n.translations;
    config.i18n.translations[key] = { ...(config.i18n.translations[key] ?? {}), ...table };
  }
  await db.update(presellPages).set({ publishedConfig: config }).where(eq(presellPages.id, page.id));
}

export async function exportPage(pageId: string, ownerId: number) {
  const page = await getOwnedPage(pageId, ownerId);
  const db = await requiredDb();
  const history = await db.select({
    changeType: presellHistory.changeType,
    configurationSnapshot: presellHistory.configurationSnapshot,
    createdAt: presellHistory.createdAt,
  }).from(presellHistory).where(and(eq(presellHistory.pageId, pageId), eq(presellHistory.userId, ownerId)))
    .orderBy(desc(presellHistory.createdAt)).limit(100);
  return {
    format: "pressell-backup",
    version: 1,
    exportedAt: new Date().toISOString(),
    page: {
      name: page.name,
      slug: page.slug,
      status: page.status,
      draftConfig: page.draftConfig,
      publishedConfig: page.publishedConfig,
      publishedAt: page.publishedAt,
    },
    history,
  };
}
