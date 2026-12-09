import { randomBytes, randomUUID } from "node:crypto";
import { and, desc, eq, isNull } from "drizzle-orm";
import { TRPCError } from "@trpc/server";
import { presellPages, presellPreviewTokens } from "../../drizzle/schema";
import { getDb } from "../db";
import { getOwnedPage, validateConfig } from "./repository";
import { hashPreviewToken } from "./leads";

/**
 * Prévia compartilhável do rascunho — link direto, sem login, sem etapas.
 *
 * - O link é `/preview/<token>`: abre o rascunho direto, sem conta, sem
 *   senha, sem confirmação. Quem tem o link vê só aquele rascunho — não
 *   o painel, não outras páginas, não a página pública.
 * - O token é aleatório (32 bytes) e não adivinhável; só o hash SHA-256
 *   é guardado no banco.
 * - Expiração configurável na criação (padrão 72h, 1–720h) e revogável
 *   a qualquer momento pelo dono. Expirado ou revogado = 404.
 */

export const PREVIEW_TOKEN_DEFAULT_HOURS = 72;
export const PREVIEW_TOKEN_MAX_HOURS = 720;

export async function createPreviewToken(
  pageId: string,
  ownerId: number,
  expiresInHours = PREVIEW_TOKEN_DEFAULT_HOURS,
  now = new Date(),
): Promise<{ token: string; expiresAt: Date }> {
  await getOwnedPage(pageId, ownerId);
  const hours = Math.min(Math.max(1, Math.floor(expiresInHours) || PREVIEW_TOKEN_DEFAULT_HOURS), PREVIEW_TOKEN_MAX_HOURS);
  const db = await getDb();
  if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "O banco de dados está indisponível no momento." });
  const token = randomBytes(32).toString("hex");
  const expiresAt = new Date(now.getTime() + hours * 60 * 60 * 1000);
  await db.insert(presellPreviewTokens).values({
    id: randomUUID(),
    pageId,
    tokenHash: hashPreviewToken(token),
    expiresAt,
    revokedAt: null,
    createdAt: now,
  });
  return { token, expiresAt };
}

export async function listPreviewTokens(pageId: string, ownerId: number) {
  await getOwnedPage(pageId, ownerId);
  const db = await getDb();
  if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "O banco de dados está indisponível no momento." });
  return db.select({
    id: presellPreviewTokens.id,
    expiresAt: presellPreviewTokens.expiresAt,
    revokedAt: presellPreviewTokens.revokedAt,
    createdAt: presellPreviewTokens.createdAt,
  }).from(presellPreviewTokens).where(eq(presellPreviewTokens.pageId, pageId)).orderBy(desc(presellPreviewTokens.createdAt)).limit(20);
}

export async function revokePreviewToken(tokenId: string, pageId: string, ownerId: number, now = new Date()) {
  await getOwnedPage(pageId, ownerId);
  const db = await getDb();
  if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "O banco de dados está indisponível no momento." });
  await db.update(presellPreviewTokens).set({ revokedAt: now }).where(and(
    eq(presellPreviewTokens.id, tokenId),
    eq(presellPreviewTokens.pageId, pageId),
    isNull(presellPreviewTokens.revokedAt),
  ));
  return { success: true } as const;
}

/**
 * Resolve um token de prévia para o rascunho da página. Devolve null
 * quando o token não existe, expirou ou foi revogado — sem revelar qual
 * foi o motivo.
 */
export async function resolvePreviewToken(token: string, now = new Date()) {
  if (!token || token.length > 128) return null;
  const db = await getDb();
  if (!db) return null;
  const [row] = await db.select().from(presellPreviewTokens).where(eq(presellPreviewTokens.tokenHash, hashPreviewToken(token))).limit(1);
  if (!row) return null;
  if (row.revokedAt) return null;
  const expiresAt = row.expiresAt instanceof Date ? row.expiresAt : new Date(row.expiresAt as string);
  if (expiresAt.getTime() <= now.getTime()) return null;
  // O rascunho é lido sem checar ownership: o token é a autorização.
  const [page] = await db.select().from(presellPages).where(eq(presellPages.id, row.pageId)).limit(1);
  if (!page) return null;
  try {
    return { pageId: page.id, name: page.name, slug: page.slug, draftConfig: validateConfig(page.draftConfig) };
  } catch {
    return null;
  }
}
