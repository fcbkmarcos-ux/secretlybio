// Ataque simulado local (auditoria 2026-12-18): sem auth, ID alheio via
// caller, XSS/CSV payload, brute-force e CSRF de origem.
import express from "express";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("./db", () => {
  const byEmail = new Map<string, any>();
  return {
    getDb: vi.fn(async () => ({})),
    getUserByEmail: vi.fn(async (e: string) => byEmail.get(e.toLowerCase())),
    getUserByOpenId: vi.fn(async () => undefined),
    countUsers: vi.fn(async () => byEmail.size),
    upsertUser: vi.fn(async (u: any) => { if (u.email) byEmail.set(u.email.toLowerCase(), { id: 1, ...u }); }),
    __byEmail: byEmail,
  };
});

import { appRouter } from "./routers";
import { registerLocalAuthRoutes, resetAuthRateLimits } from "./_core/localAuth";
import { RateLimiter, sameOriginGuard, securityHeaders } from "./_core/security";
import { renderSeoHead } from "./_core/seo";
import type { TrpcContext } from "./_core/context";

const mockedDb = await import("./db") as any;

describe("headers + CSRF de origem", () => {
  it("aplica CSP/nosniff/frame e recusa POST cross-site", async () => {
    const app = express();
    app.use(securityHeaders); app.use(sameOriginGuard); app.use(express.json());
    app.post("/api/x", (_req, res) => res.json({ ok: true }));
    const server = app.listen(0);
    const port = (server.address() as any).port;
    try {
      const evil = await fetch(`http://127.0.0.1:${port}/api/x`, { method: "POST", headers: { "Content-Type": "application/json", Origin: "https://evil.example" }, body: "{}" });
      expect(evil.status).toBe(403);
      const good = await fetch(`http://127.0.0.1:${port}/api/x`, { method: "POST", headers: { "Content-Type": "application/json", Origin: `http://127.0.0.1:${port}` }, body: "{}" });
      expect(good.status).toBe(200);
      expect(good.headers.get("x-content-type-options")).toBe("nosniff");
      expect(good.headers.get("content-security-policy")).toContain("object-src 'none'");
      // Upload direto de vídeo (destaque/fundo) vai do navegador ao
      // Cloudinary: sem isto na CSP o XHR é bloqueado ("Falha de rede").
      expect(good.headers.get("content-security-policy")).toContain("connect-src 'self' https://api.cloudinary.com");
      expect(good.headers.get("x-frame-options")).toBe("SAMEORIGIN");
    } finally { await new Promise<void>(r => server.close(() => r())); }
  });
});

describe("auth.me não vaza segredo", () => {
  it("omite passwordHash/openId mesmo com usuário completo no contexto", async () => {
    const ctx = { user: { id: 1, openId: "email:a@b.c", email: "a@b.c", name: "A", loginMethod: "local", role: "admin", passwordHash: "scrypt:segredo", createdAt: new Date(), updatedAt: new Date(), lastSignedIn: new Date() }, req: { headers: {} }, res: {} } as unknown as TrpcContext;
    const me = await appRouter.createCaller(ctx).auth.me();
    expect(me).toEqual({ id: 1, name: "A", email: "a@b.c", role: "admin", loginMethod: "local" });
    expect(JSON.stringify(me)).not.toContain("scrypt");
  });
  it("sem auth, procedimento protegido recusa (ID alheio nem chega ao banco)", async () => {
    const ctx = { user: null, req: { headers: {} }, res: {} } as unknown as TrpcContext;
    await expect(appRouter.createCaller(ctx).presell.pages.get({ pageId: "00000000-0000-4000-8000-000000000000" })).rejects.toThrow(/login/i);
    await expect(appRouter.createCaller(ctx).presell.leads.list({ pageId: "00000000-0000-4000-8000-000000000000" })).rejects.toThrow(/login/i);
  });
});

describe("brute-force de login", () => {
  beforeEach(() => { vi.stubEnv("SESSION_SECRET", "test-only"); mockedDb.__byEmail.clear(); resetAuthRateLimits(); });
  afterEach(() => vi.unstubAllEnvs());
  it("bloqueia após 10 falhas do mesmo IP+email", async () => {
    const app = express(); app.use(express.json()); registerLocalAuthRoutes(app);
    const server = app.listen(0); const port = (server.address() as any).port;
    const post = (path: string, body: unknown) => fetch(`http://127.0.0.1:${port}${path}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    try {
      expect((await post("/api/auth/register", { email: "dex@exemplo.com", password: "senha-forte-123" })).status).toBe(201);
      const codes: number[] = [];
      for (let i = 0; i < 12; i += 1) codes.push((await post("/api/auth/login", { email: "dex@exemplo.com", password: "errada" })).status);
      expect(codes.slice(0, 10).every(c => c === 401)).toBe(true);
      expect(codes[10]).toBe(429);
      // Nem a senha certa passa durante o bloqueio.
      expect((await post("/api/auth/login", { email: "dex@exemplo.com", password: "senha-forte-123" })).status).toBe(429);
    } finally { await new Promise<void>(r => server.close(() => r())); }
  });
});

describe("XSS/SEO e rate limiter", () => {
  it("título com payload e $` não injeta HTML", () => {
    const html = "<head><!-- SEO_METADATA_START --><!-- SEO_METADATA_END --></head>";
    const out = renderSeoHead(html, "/p/x", { title: "<script>alert(1)</script>$`$&" });
    expect(out).not.toContain("<script>alert(1)</script>");
    expect(out).toContain("&lt;script&gt;");
  });
  it("janela deslizante bloqueia e expira", () => {
    const rl = new RateLimiter(1000, 2);
    expect(rl.hit("k", 0)).toBe(false); expect(rl.hit("k", 1)).toBe(false);
    expect(rl.isBlocked("k", 2)).toBe(true); expect(rl.hit("k", 2)).toBe(true);
    expect(rl.isBlocked("k", 2000)).toBe(false);
  });
});
