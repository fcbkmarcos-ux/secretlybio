// Auth local (email + senha) — substitui o OAuth do Manus.
// POST /api/auth/login {email,password} -> cookie de sessão (1 ano)
// POST /api/auth/logout -> limpa o cookie
// POST /api/auth/register {email,password,name?} -> só quando ainda não
//   existe nenhum usuário (primeiro acesso); depois, 403.
// Erros em pt-BR e genéricos no login: nunca revelam se o email existe.
import { COOKIE_NAME, ONE_YEAR_MS } from "@shared/const";
import type { Express, Request, Response } from "express";
import * as db from "../db";
import { getDb } from "../db";
import { getSessionCookieOptions } from "./cookies";
import { ENV } from "./env";
import { hashPassword, verifyPassword } from "./password";
import { sdk } from "./sdk";

const GENERIC_LOGIN_ERROR = "Email ou senha inválidos.";
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// Hash fixo para gastar o mesmo tempo quando o email não existe — evita
// que o tempo de resposta revele se a conta existe.
const DUMMY_HASH = "scrypt:00000000000000000000000000000000:0000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000";

function readBody(req: Request): { email: string; password: string; name: string } {
  const body = (req.body ?? {}) as Record<string, unknown>;
  return {
    email: typeof body.email === "string" ? body.email.trim().toLowerCase() : "",
    password: typeof body.password === "string" ? body.password : "",
    name: typeof body.name === "string" ? body.name.trim() : "",
  };
}

function requireSessionSecret(res: Response): boolean {
  if (ENV.sessionSecret) return true;
  if (ENV.isProduction) {
    res.status(500).json({ error: "Login não configurado: defina SESSION_SECRET nas variáveis de ambiente." });
    return false;
  }
  return true;
}

export function registerLocalAuthRoutes(app: Express) {
  app.post("/api/auth/login", async (req: Request, res: Response) => {
    if (!requireSessionSecret(res)) return;
    const { email, password } = readBody(req);
    if (!EMAIL_RE.test(email) || !password) {
      res.status(401).json({ error: GENERIC_LOGIN_ERROR });
      return;
    }
    if (!(await getDb())) {
      res.status(503).json({ error: "O banco de dados está indisponível no momento." });
      return;
    }
    let user: Awaited<ReturnType<typeof db.getUserByEmail>>;
    try {
      user = await db.getUserByEmail(email);
    } catch {
      res.status(503).json({ error: "O banco de dados está indisponível no momento." });
      return;
    }
    const ok = user ? await verifyPassword(password, user.passwordHash) : await verifyPassword(password, DUMMY_HASH);
    if (!ok || !user) {
      res.status(401).json({ error: GENERIC_LOGIN_ERROR });
      return;
    }
    try {
      const sessionToken = await sdk.createSessionToken(user.openId, {
        name: user.name || "",
        expiresInMs: ONE_YEAR_MS,
      });
      await db.upsertUser({ openId: user.openId, lastSignedIn: new Date() });
      const cookieOptions = getSessionCookieOptions(req);
      res.cookie(COOKIE_NAME, sessionToken, { ...cookieOptions, maxAge: ONE_YEAR_MS });
      res.json({ success: true, user: { id: user.id, name: user.name, email: user.email } });
    } catch (error) {
      console.error("[Auth] Login failed", error instanceof Error ? error.message : "unknown error");
      res.status(500).json({ error: "Não foi possível entrar. Tente novamente." });
    }
  });

  app.post("/api/auth/logout", (_req: Request, res: Response) => {
    res.clearCookie(COOKIE_NAME, { path: "/", secure: true, sameSite: "none", httpOnly: true, maxAge: -1 });
    res.json({ success: true });
  });

  app.post("/api/auth/register", async (req: Request, res: Response) => {
    if (!requireSessionSecret(res)) return;
    const { email, password, name } = readBody(req);
    if (!EMAIL_RE.test(email) || password.length < 8) {
      res.status(400).json({ error: "Informe um email válido e uma senha com pelo menos 8 caracteres." });
      return;
    }
    let count: number;
    try {
      count = await db.countUsers();
    } catch {
      res.status(503).json({ error: "O banco de dados está indisponível no momento." });
      return;
    }
    if (count > 0) {
      res.status(403).json({ error: "Já existe uma conta. Faça login." });
      return;
    }
    try {
      const passwordHash = await hashPassword(password);
      await db.upsertUser({
        openId: `email:${email}`,
        name: name || email.split("@")[0] || null,
        email,
        passwordHash,
        loginMethod: "local",
        role: "admin",
        lastSignedIn: new Date(),
      });
      const user = await db.getUserByEmail(email);
      if (!user) throw new Error("Usuário não encontrado após o cadastro");
      const sessionToken = await sdk.createSessionToken(user.openId, {
        name: user.name || "",
        expiresInMs: ONE_YEAR_MS,
      });
      const cookieOptions = getSessionCookieOptions(req);
      res.cookie(COOKIE_NAME, sessionToken, { ...cookieOptions, maxAge: ONE_YEAR_MS });
      res.status(201).json({ success: true, user: { id: user.id, name: user.name, email: user.email } });
    } catch (error) {
      console.error("[Auth] Register failed", error instanceof Error ? error.message : "unknown error");
      res.status(500).json({ error: "Não foi possível criar a conta. Tente novamente." });
    }
  });

  // Compat: o callback OAuth do Manus não existe mais.
  app.get("/api/oauth/callback", (_req: Request, res: Response) => {
    res.status(410).json({ error: "Login com Manus removido. Entre com email e senha em /login." });
  });
}

// Nome antigo mantido como alias para não quebrar importações.
export const registerOAuthRoutes = registerLocalAuthRoutes;
