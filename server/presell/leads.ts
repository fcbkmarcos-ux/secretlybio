import { createHash, randomUUID } from "node:crypto";
import { desc, eq } from "drizzle-orm";
import type { Express, Request, Response } from "express";
import { TRPCError } from "@trpc/server";
import { presellLeads } from "../../drizzle/schema";
import { validateWhatsApp } from "../../shared/presell";
import { getDb } from "../db";
import { getOwnedPage, resolvePublishedPageId } from "./repository";

/**
 * Captura de lead na página pública — sem login, sem etapas extras.
 *
 * Privacidade, por desenho:
 * - Só é guardado o que o visitante digitou no formulário (nome + WhatsApp).
 * - NENHUM IP, fingerprint, cookie ou dado além do formulário é coletado.
 * - O envio nunca bloqueia a página: em caso de erro o formulário mostra
 *   a mensagem e o visitante pode tentar de novo; o slug de rascunho
 *   nunca vaza (só slugs publicados aceitam leads).
 * - Leads NUNCA são copiados na duplicação de uma presell.
 */

export type SubmitLeadInput = {
  slug: string;
  name: string;
  whatsapp: string;
};

/* Rate limit em memória (por página): 20 envios/minuto por página. Sem IP,
 * o limite é por slug — folga para tráfego legítimo e segura rajadas. */
const RATE_LIMIT_WINDOW_MS = 60_000;
const RATE_LIMIT_MAX = 20;
const rateLimitHits = new Map<string, number[]>();

export function resetLeadRateLimit(): void {
  rateLimitHits.clear();
}

function isRateLimited(pageId: string, now: number): boolean {
  const hits = (rateLimitHits.get(pageId) ?? []).filter(timestamp => now - timestamp < RATE_LIMIT_WINDOW_MS);
  if (hits.length >= RATE_LIMIT_MAX) {
    rateLimitHits.set(pageId, hits);
    return true;
  }
  hits.push(now);
  rateLimitHits.set(pageId, hits);
  return false;
}

function cleanLead(input: SubmitLeadInput): { name: string; whatsapp: string } {
  const name = input.name.trim().slice(0, 160);
  const whatsapp = input.whatsapp.trim().slice(0, 32);
  if (!name) throw new TRPCError({ code: "BAD_REQUEST", message: "Informe seu nome." });
  const whatsappError = validateWhatsApp(whatsapp);
  if (whatsappError) throw new TRPCError({ code: "BAD_REQUEST", message: whatsappError });
  return { name, whatsapp };
}

/** Envia um lead de um slug publicado. Devolve erro de validação para o formulário. */
export async function submitLead(input: SubmitLeadInput, now = new Date()): Promise<{ ok: boolean }> {
  const slug = input.slug.trim().toLowerCase();
  if (!slug || slug.length > 120) throw new TRPCError({ code: "BAD_REQUEST", message: "Página inválida." });
  const clean = cleanLead(input);
  const db = await getDb();
  if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Não foi possível registrar agora. Tente novamente em instantes." });
  const pageId = await resolvePublishedPageId(slug);
  if (!pageId) throw new TRPCError({ code: "NOT_FOUND", message: "Página não encontrada." });
  if (isRateLimited(pageId, now.getTime())) {
    throw new TRPCError({ code: "TOO_MANY_REQUESTS", message: "Muitos envios em pouco tempo. Aguarde um minuto e tente novamente." });
  }
  await db.insert(presellLeads).values({
    id: randomUUID(),
    pageId,
    name: clean.name,
    whatsapp: clean.whatsapp,
    createdAt: now,
  });
  return { ok: true };
}

/** Lista de leads de uma página do dono, mais recentes primeiro. */
export async function listLeads(pageId: string, ownerId: number) {
  await getOwnedPage(pageId, ownerId);
  const db = await getDb();
  if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "O banco de dados está indisponível no momento." });
  return db.select({
    id: presellLeads.id,
    name: presellLeads.name,
    whatsapp: presellLeads.whatsapp,
    createdAt: presellLeads.createdAt,
  }).from(presellLeads).where(eq(presellLeads.pageId, pageId)).orderBy(desc(presellLeads.createdAt)).limit(500);
}

/** Contagem de leads por página do dono (para o painel/analytics). */
export async function countLeadsByPage(ownerId: number): Promise<Array<{ pageId: string; count: number }>> {
  const db = await getDb();
  if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "O banco de dados está indisponível no momento." });
  // Ownership: só páginas do dono entram na contagem.
  const { listOwnedPages } = await import("./repository");
  const pages = await listOwnedPages(ownerId);
  const rows = await db.select().from(presellLeads);
  return pages.map(page => ({
    pageId: page.id,
    count: rows.filter(row => row.pageId === page.id).length,
  }));
}

function csvCell(value: string): string {
  return `"${value.replace(/"/g, '""')}"`;
}

/** Exporta os leads de uma página como CSV (nome, WhatsApp, data). */
export async function exportLeadsCsv(pageId: string, ownerId: number): Promise<string> {
  const leads = await listLeads(pageId, ownerId);
  const lines = ["nome,whatsapp,data"];
  for (const lead of leads) {
    const date = lead.createdAt instanceof Date ? lead.createdAt : new Date(lead.createdAt as string);
    lines.push([csvCell(lead.name), csvCell(lead.whatsapp), csvCell(date.toISOString())].join(","));
  }
  return lines.join("\n");
}

/**
 * Rota pública do formulário de lead. Sem login, sem etapas extras:
 * - JSON (fetch do formulário): responde { ok: true } ou { ok: false, error }.
 * - Formulário sem JS (action/method): redireciona de volta à página
 *   pública com ?lead=ok (ou ?lead=erro), onde a confirmação é exibida.
 */
export function registerLeadSubmitRoute(app: Express): void {
  app.post("/api/leads/submit", async (req: Request, res: Response) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const slug = typeof body.slug === "string" ? body.slug : "";
    const isForm = typeof req.headers["content-type"] === "string" && req.headers["content-type"].includes("application/x-www-form-urlencoded");
    const backTo = typeof body.backTo === "string" && body.backTo.startsWith("/p/") ? body.backTo : slug ? `/p/${encodeURIComponent(slug)}` : "/";
    try {
      await submitLead({
        slug,
        name: typeof body.name === "string" ? body.name : "",
        whatsapp: typeof body.whatsapp === "string" ? body.whatsapp : "",
      });
      if (isForm) {
        res.status(303).set("Location", `${backTo}${backTo.includes("?") ? "&" : "?"}lead=ok`).end();
        return;
      }
      res.status(200).json({ ok: true });
    } catch (error) {
      const message = error instanceof TRPCError ? error.message : "Não foi possível registrar agora.";
      if (isForm) {
        res.status(303).set("Location", `${backTo}${backTo.includes("?") ? "&" : "?"}lead=erro`).end();
        return;
      }
      res.status(200).json({ ok: false, error: message });
    }
  });
}

/** Hash do token de prévia (só o hash é guardado; o token em si não). */
export function hashPreviewToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}
