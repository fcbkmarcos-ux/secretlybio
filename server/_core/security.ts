// Defesas transversais HTTP do Secret Ly (auditoria 2026-12-18):
// headers de segurança, guarda anti-CSRF por Origin e rate-limit em memória.
// Sem serviço pago: o limite em memória vale por instância serverless —
// segura rajada/brute-force simples; não substitui WAF para ataque distribuído.
import { createHash } from "node:crypto";
import type { NextFunction, Request, Response } from "express";

// CSP compatível com o que a página realmente usa: scripts inline da página
// pública (analytics/lightbox) exigem 'unsafe-inline' em script-src — o
// restante fecha object/base/form/frame. Imagens HTTPS livres (Cloudinary/
// capas externas são o produto); connect same-origin (API própria) + upload
// direto de vídeo ao Cloudinary (assinado pelo servidor) — sem liberar
// api.cloudinary.com aqui, o navegador bloqueia o XHR e o editor mostra
// "Falha de rede" mesmo com internet (bug de 2027-01-01).
export const CONTENT_SECURITY_POLICY = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline'",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' https://fonts.gstatic.com data:",
  "img-src 'self' https: data: blob:",
  "media-src 'self' https: blob:",
  "connect-src 'self' https://api.cloudinary.com",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'self'",
].join("; ");

export function securityHeaders(_req: Request, res: Response, next: NextFunction): void {
  res.set({
    "Content-Security-Policy": CONTENT_SECURITY_POLICY,
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "SAMEORIGIN",
    "Referrer-Policy": "strict-origin-when-cross-origin",
    "Permissions-Policy": "camera=(), microphone=(), geolocation=(), payment=()",
    "Cross-Origin-Opener-Policy": "same-origin",
  });
  next();
}

/**
 * Anti-CSRF: navegador sempre manda Origin em POST cross-site. Se o Origin
 * existe e não é o próprio host, recusa. Sem Origin (curl/app) passa — a
 * autenticação continua sendo o cookie/Bearer; isto fecha o vetor do
 * navegador da vítima com a sessão logada.
 */
export function sameOriginGuard(req: Request, res: Response, next: NextFunction): void {
  if (!["POST", "PUT", "PATCH", "DELETE"].includes(req.method)) return next();
  const origin = req.headers.origin;
  if (!origin) return next();
  let originHost = "";
  try { originHost = new URL(origin).host; } catch { originHost = ""; }
  const host = req.headers.host ?? "";
  if (!originHost || originHost !== host) {
    res.status(403).json({ error: "Origem não permitida." });
    return;
  }
  next();
}

/** IP só para rate-limit transitório (nunca gravado): primeiro hop do proxy. */
export function clientIp(req: Request): string {
  const forwarded = req.headers["x-forwarded-for"];
  const first = Array.isArray(forwarded) ? forwarded[0] : forwarded?.split(",")[0];
  return (first?.trim() || req.socket?.remoteAddress || "unknown").slice(0, 64);
}

export function hashKey(value: string): string {
  return createHash("sha256").update(value).digest("hex").slice(0, 32);
}

type Bucket = { hits: number[] };

/** Janela deslizante em memória com teto de chaves (anti crescimento sem fim). */
export class RateLimiter {
  private buckets = new Map<string, Bucket>();
  constructor(private windowMs: number, private max: number, private maxKeys = 10_000) {}

  /** true se estourou (não registra); false e registra a tentativa. */
  hit(key: string, now = Date.now()): boolean {
    const bucket = this.buckets.get(key);
    const hits = (bucket?.hits ?? []).filter(t => now - t < this.windowMs);
    if (hits.length >= this.max) {
      this.buckets.set(key, { hits });
      return true;
    }
    hits.push(now);
    if (!bucket && this.buckets.size >= this.maxKeys) {
      // Descarta a chave mais antiga em vez de crescer sem limite.
      const oldest = this.buckets.keys().next().value;
      if (oldest) this.buckets.delete(oldest);
    }
    this.buckets.set(key, { hits });
    return false;
  }

  /** true se já estourou, sem registrar nova tentativa. */
  isBlocked(key: string, now = Date.now()): boolean {
    const hits = (this.buckets.get(key)?.hits ?? []).filter(t => now - t < this.windowMs);
    return hits.length >= this.max;
  }
  clear(key: string): void { this.buckets.delete(key); }
  reset(): void { this.buckets.clear(); }
  retryAfterSeconds(key: string, now = Date.now()): number {
    const hits = (this.buckets.get(key)?.hits ?? []).filter(t => now - t < this.windowMs);
    if (!hits.length) return 0;
    return Math.max(1, Math.ceil((hits[0] + this.windowMs - now) / 1000));
  }
}
