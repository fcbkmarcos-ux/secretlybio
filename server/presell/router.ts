import { randomUUID } from "node:crypto";
import path from "node:path";
import { and, desc, eq } from "drizzle-orm";
import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { presellImages } from "../../drizzle/schema";
import { createDefaultPresellConfig, createTemplateConfig, presellConfigSchema, type PresellConfig, type PresellTemplateId } from "../../shared/presell";
import { getDb } from "../db";
import { configuredPublicOrigin } from "../_core/seo";
import { signCloudinaryVideoUpload, storageIsConfigured, storageProvider, storagePut } from "../storage";
import { protectedProcedure, publicProcedure, router } from "../_core/trpc";
import { analyticsEventTypes, getAnalyticsOverview, getAnalyticsSummary, recordAnalyticsEvent } from "./analytics";
import { countLeadsByPage, exportLeadsCsv, listLeads, submitLead } from "./leads";
import { createPreviewToken, listPreviewTokens, revokePreviewToken } from "./preview";
import { fillTranslations, translationStatus } from "./translate";
import { PAGE_LANGS } from "../../shared/i18n";
import {
  createPage,
  deletePage,
  duplicatePage,
  exportPage,
  getOwnedPage,
  getPublishedPageBySlug,
  isSlugAvailable,
  listHistory,
  listOwnedPages,
  isValidSlug,
  listPageImages,
  normalizeSlug,
  publishPage,
  restoreHistory,
  saveDraft,
  unpublishPage,
  updatePageMetadata,
} from "./repository";

const pageId = z.string().uuid();
const historyId = z.string().uuid();
const pageConfig = presellConfigSchema;
const backupInput = z.object({
  format: z.literal("pressell-backup"),
  version: z.literal(1),
  page: z.object({
    name: z.string().min(1).max(160),
    draftConfig: pageConfig,
    publishedConfig: pageConfig.nullable().optional(),
  }),
  history: z.array(z.object({
    changeType: z.enum(["save", "publish", "unpublish", "restore"]),
    configurationSnapshot: pageConfig,
    createdAt: z.coerce.date(),
  })).max(100).optional(),
});

function databaseUnavailable() {
  return new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "O banco de dados está indisponível no momento." });
}

function publicPageUrl(slug: string) {
  // Só uma origem HTTPS explícita e válida gera URL absoluta (mesma regra
  // dos metadados SEO); sem ela, devolve só o caminho relativo.
  const origin = (configuredPublicOrigin() ?? "").replace(/\/+$/, "");
  return origin ? `${origin}/p/${encodeURIComponent(slug)}` : `/p/${encodeURIComponent(slug)}`;
}

function isImageSignature(bytes: Buffer, mimeType: string): boolean {
  if (mimeType === "image/jpeg") return bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  if (mimeType === "image/png") return bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  if (mimeType === "image/webp") return bytes.length >= 12 && bytes.toString("ascii", 0, 4) === "RIFF" && bytes.toString("ascii", 8, 12) === "WEBP";
  return false;
}

export const presellRouter = router({
  pages: router({
    list: protectedProcedure.query(({ ctx }) => listOwnedPages(ctx.user.id)),
    get: protectedProcedure.input(z.object({ pageId })).query(({ ctx, input }) => getOwnedPage(input.pageId, ctx.user.id)),
    create: protectedProcedure.input(z.object({
      name: z.string().trim().min(1).max(160),
      slug: z.string().trim().max(120).optional(),
      draftConfig: pageConfig.optional(),
    })).mutation(({ ctx, input }) => createPage(ctx.user.id, input.name, input.draftConfig ?? createDefaultPresellConfig(), input.slug || undefined)),
    createFromTemplate: protectedProcedure.input(z.object({
      name: z.string().trim().min(1).max(160),
      template: z.enum(["affiliate", "infoproduct", "profile"]),
    })).mutation(({ ctx, input }) => createPage(ctx.user.id, input.name, createTemplateConfig(input.template as PresellTemplateId))),
    updateMetadata: protectedProcedure.input(z.object({
      pageId,
      name: z.string().trim().min(1).max(160),
      slug: z.string().trim().min(1).max(120),
      customDomain: z.string().max(255).nullable().optional(),
    })).mutation(({ ctx, input }) => updatePageMetadata(input.pageId, ctx.user.id, input.name, input.slug, input.customDomain)),
    checkSlug: protectedProcedure.input(z.object({ slug: z.string().max(120), pageId: pageId.optional() })).query(async ({ ctx, input }) => {
      // `valid` (formato) e `available` (ocupação) são independentes: um slug
      // válido mas já em uso deve voltar como "ocupado", não como "formato
      // inválido". O slug devolvido é a forma normalizada do que foi digitado.
      const slug = normalizeSlug(input.slug);
      if (!slug) return { slug, valid: false, available: false };
      const valid = isValidSlug(slug);
      const available = valid ? await isSlugAvailable(slug, ctx.user.id, input.pageId) : false;
      return { slug, valid, available };
    }),
    saveDraft: protectedProcedure.input(z.object({ pageId, config: pageConfig, recordHistory: z.boolean().default(false), expectedUpdatedAt: z.coerce.date().optional() }))
      .mutation(({ ctx, input }) => saveDraft(input.pageId, ctx.user.id, ctx.user.id, input.config, input.recordHistory, input.expectedUpdatedAt)),
    duplicate: protectedProcedure.input(z.object({ pageId, copyAnalytics: z.boolean().default(false) })).mutation(({ ctx, input }) => duplicatePage(input.pageId, ctx.user.id, input.copyAnalytics)),
    delete: protectedProcedure.input(z.object({ pageId })).mutation(({ ctx, input }) => deletePage(input.pageId, ctx.user.id)),
    publish: protectedProcedure.input(z.object({ pageId, expectedUpdatedAt: z.coerce.date().optional() })).mutation(async ({ ctx, input }) => {
      // Ao publicar, gera as traduções que faltam (só copies novas/alteradas)
      // e grava no rascunho antes de publicar. Serviço gratuito indisponível
      // não bloqueia a publicação: a página sai no idioma padrão e completa depois.
      try {
        const owned = await getOwnedPage(input.pageId, ctx.user.id);
        const draft = owned.draftConfig as PresellConfig;
        if (draft.i18n?.enabled) {
          const filled = await fillTranslations(draft, draft.i18n.enabledLangs, { budgetMs: 15000 });
          if (filled.translated > 0) {
            await saveDraft(input.pageId, ctx.user.id, ctx.user.id, filled.config, false, input.expectedUpdatedAt);
            const page = await publishPage(input.pageId, ctx.user.id, ctx.user.id);
            return { ...page, publicUrl: publicPageUrl(page.slug) };
          }
        }
      } catch (error) {
        console.error("[i18n publish] fill failed:", error instanceof Error ? error.message : error);
      }
      const page = await publishPage(input.pageId, ctx.user.id, ctx.user.id, input.expectedUpdatedAt);
      return { ...page, publicUrl: publicPageUrl(page.slug) };
    }),
    /** Gera/atualiza traduções automáticas do rascunho (botão no editor). */
    translate: protectedProcedure.input(z.object({
      pageId,
      lang: z.enum(PAGE_LANGS).optional(),
      config: pageConfig.optional(),
    })).mutation(async ({ ctx, input }) => {
      const owned = await getOwnedPage(input.pageId, ctx.user.id);
      const base = (input.config ?? owned.draftConfig) as PresellConfig;
      const langs = input.lang ? [input.lang] : base.i18n.enabledLangs;
      const filled = await fillTranslations(base, langs, { budgetMs: 45000 });
      await saveDraft(input.pageId, ctx.user.id, ctx.user.id, filled.config, false);
      return {
        config: filled.config,
        translated: filled.translated,
        failed: filled.failed,
        pending: filled.pending,
        status: translationStatus(filled.config),
      };
    }),
    unpublish: protectedProcedure.input(z.object({ pageId })).mutation(({ ctx, input }) => unpublishPage(input.pageId, ctx.user.id, ctx.user.id)),
    history: protectedProcedure.input(z.object({ pageId })).query(({ ctx, input }) => listHistory(input.pageId, ctx.user.id)),
    restore: protectedProcedure.input(z.object({ pageId, historyId })).mutation(({ ctx, input }) => restoreHistory(input.pageId, ctx.user.id, input.historyId)),
    export: protectedProcedure.input(z.object({ pageId })).query(({ ctx, input }) => exportPage(input.pageId, ctx.user.id)),
    import: protectedProcedure.input(z.object({
      name: z.string().trim().min(1).max(160),
      backup: backupInput,
    })).mutation(({ ctx, input }) => createPage(
      ctx.user.id,
      input.name,
      input.backup.page.draftConfig,
      undefined,
      input.backup.page.publishedConfig ?? null,
      input.backup.history ?? [],
    )),
  }),
  images: router({
    list: protectedProcedure.input(z.object({ pageId })).query(({ ctx, input }) => listPageImages(input.pageId, ctx.user.id)),
    upload: protectedProcedure.input(z.object({
      pageId,
      fileName: z.string().min(1).max(255),
      mimeType: z.enum(["image/jpeg", "image/png", "image/webp"]),
      dataBase64: z.string().min(16).max(7_000_000).regex(/^[A-Za-z0-9+/]+={0,2}$/),
    })).mutation(async ({ ctx, input }) => {
      const page = await getOwnedPage(input.pageId, ctx.user.id);
      // Limite de 5 MB: estima o tamanho decodificado a partir do Base64
      // ANTES de decodificar, para rejeitar arquivos grandes sem alocar o
      // buffer. O input Zod já limita o texto a 7.000.000 caracteres
      // (~5,25 MB decodificados); o client também valida 5 MB antes de
      // converter o arquivo para Base64 (MediaPicker.onFileChange).
      const padding = input.dataBase64.endsWith("==") ? 2 : input.dataBase64.endsWith("=") ? 1 : 0;
      const estimatedBytes = Math.floor(input.dataBase64.length * 3 / 4) - padding;
      if (estimatedBytes <= 0 || estimatedBytes > 5 * 1024 * 1024) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "Arquivo de imagem inválido ou maior que 5 MB." });
      }
      const data = Buffer.from(input.dataBase64, "base64");
      if (data.byteLength === 0 || data.byteLength > 5 * 1024 * 1024 || !isImageSignature(data, input.mimeType)) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "Arquivo de imagem inválido ou maior que 5 MB." });
      }
      const extension = input.mimeType === "image/jpeg" ? "jpg" : input.mimeType === "image/png" ? "png" : "webp";
      const fileName = path.basename(input.fileName).replace(/[\u0000-\u001f\\/<>:"|?*]/g, "_").slice(0, 255) || `imagem.${extension}`;
      let stored: { key: string; url: string };
      try {
        stored = await storagePut(`presells/${ctx.user.id}/${page.id}/${randomUUID()}.${extension}`, data, input.mimeType);
      } catch (error) {
        const reason = error instanceof Error ? error.message.slice(0, 180) : "erro desconhecido";
        console.error("[Presell image upload] Storage failed:", reason.replace(/(Bearer\s+|https?:\/\/)[^\s]+/gi, "$1[redacted]"));
        throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Não foi possível enviar a imagem ao armazenamento. Tente novamente." });
      }
      const db = await getDb();
      if (!db) {
        console.error("[Presell image upload] Orphan storage object (database unavailable):", stored.key, "page:", page.id);
        throw databaseUnavailable();
      }
      const record = {
        id: randomUUID(),
        pageId: page.id,
        storageKey: stored.key,
        imageUrl: stored.url,
        fileName,
        mimeType: input.mimeType,
        fileSize: data.byteLength,
        createdAt: new Date(),
      };
      try {
        await db.insert(presellImages).values(record);
      } catch {
        // A API de Storage local não tem delete: se a indexação no banco
        // falhar, o objeto já enviado vira órfão (sem registro que o referencie).
        // Ele é registrado no log com a chave, para limpeza manual futura, e
        // a URL não é exposta ao usuário.
        console.error("[Presell image upload] Orphan storage object (index failed):", stored.key, "page:", page.id);
        throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "A imagem chegou ao armazenamento, mas não pôde ser vinculada à página." });
      }
      return { id: record.id, imageUrl: record.imageUrl, fileName: record.fileName, mimeType: record.mimeType, fileSize: record.fileSize };
    }),
    delete: protectedProcedure.input(z.object({ pageId, imageId: z.string().uuid() })).mutation(async ({ ctx, input }) => {
      const result = await (await import("./repository")).removePageImage(input.pageId, ctx.user.id, input.imageId);
      return { ...result, note: "A referência foi removida; o objeto físico permanece no Storage gerenciado." };
    }),
  }),
  videos: router({
    // Assina o upload direto do vídeo de fundo (MP4/WebM até 50 MB) do
    // navegador para o Cloudinary. Valida dono, formato e tamanho declarado
    // antes de assinar; o arquivo não passa pela função serverless.
    signUpload: protectedProcedure.input(z.object({
      pageId,
      fileName: z.string().min(1).max(255),
      mimeType: z.enum(["video/mp4", "video/webm"]),
      fileSize: z.number().int().positive().max(50 * 1024 * 1024),
    })).mutation(async ({ ctx, input }) => {
      const page = await getOwnedPage(input.pageId, ctx.user.id);
      const extension = input.mimeType === "video/mp4" ? "mp4" : "webm";
      const signed = signCloudinaryVideoUpload(`presells/${ctx.user.id}/${page.id}/fundo-${randomUUID()}.${extension}`);
      if (!signed) {
        throw new TRPCError({ code: "PRECONDITION_FAILED", message: "O envio de vídeo precisa do Cloudinary configurado. Use o link do vídeo por enquanto." });
      }
      return signed;
    }),
  }),
  publicPage: router({
    bySlug: publicProcedure.input(z.object({ slug: z.string().min(3).max(120).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/) }))
      .query(async ({ input }) => getPublishedPageBySlug(input.slug)),
  }),
  analytics: router({
    /**
     * Registro público, sem login: só aceita eventos de slugs publicados.
     * Nunca devolve dados nem revela se o slug existe; o rate-limit e a
     * validação acontecem no servidor sem bloquear a página pública.
     */
    record: publicProcedure.input(z.object({
      slug: z.string().min(3).max(120),
      eventType: z.enum(analyticsEventTypes),
      elementId: z.string().min(1).max(80).optional(),
      referrer: z.string().max(2048).optional(),
      variant: z.enum(["a", "b"]).optional(),
      source: z.string().max(32).optional(),
    })).mutation(async ({ ctx, input }) => recordAnalyticsEvent(input, {
      userAgent: ctx.req.headers["user-agent"],
      referer: ctx.req.headers.referer,
    })),
    /** Agregados de uma página do dono, por período (7 ou 30 dias). */
    summary: protectedProcedure.input(z.object({
      pageId,
      days: z.union([z.literal(7), z.literal(30), z.literal(90)]).default(30),
    })).query(({ ctx, input }) => getAnalyticsSummary(input.pageId, ctx.user.id, input.days)),
    /** Visão geral: views e cliques de todas as páginas do dono. */
    overview: protectedProcedure.input(z.object({
      days: z.union([z.literal(7), z.literal(30), z.literal(90)]).default(30),
    })).query(({ ctx, input }) => getAnalyticsOverview(ctx.user.id, input.days)),
  }),
  leads: router({
    /** Envio público, sem login: só aceita leads de slugs publicados. */
    submit: publicProcedure.input(z.object({
      slug: z.string().min(3).max(120),
      name: z.string().trim().min(1).max(160),
      whatsapp: z.string().trim().min(1).max(32),
    })).mutation(({ input }) => submitLead(input)),
    /** Lista de clientes/leads de uma página do dono. */
    list: protectedProcedure.input(z.object({ pageId })).query(({ ctx, input }) => listLeads(input.pageId, ctx.user.id)),
    /** Contagem de leads por página (painel/analytics). */
    counts: protectedProcedure.query(({ ctx }) => countLeadsByPage(ctx.user.id)),
    /** Exporta os leads de uma página como CSV. */
    exportCsv: protectedProcedure.input(z.object({ pageId })).query(({ ctx, input }) => exportLeadsCsv(input.pageId, ctx.user.id)),
  }),
  preview: router({
    /** Cria um link de prévia do rascunho: sem login para quem abre. */
    create: protectedProcedure.input(z.object({
      pageId,
      expiresInHours: z.number().int().min(1).max(720).default(72),
    })).mutation(async ({ ctx, input }) => {
      const { token, expiresAt } = await createPreviewToken(input.pageId, ctx.user.id, input.expiresInHours);
      return { token, url: `/preview/${token}`, expiresAt };
    }),
    list: protectedProcedure.input(z.object({ pageId })).query(({ ctx, input }) => listPreviewTokens(input.pageId, ctx.user.id)),
    revoke: protectedProcedure.input(z.object({ pageId, tokenId: z.string().uuid() })).mutation(({ ctx, input }) => revokePreviewToken(input.tokenId, input.pageId, ctx.user.id)),
  }),
  storage: router({
    status: protectedProcedure.query(() => ({ configured: storageIsConfigured(), provider: storageProvider() })),
  }),
});
