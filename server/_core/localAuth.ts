// Auth local (email + senha) — substitui o OAuth do Manus.
// POST /api/auth/login {email,password} -> cookie de sessão (1 ano)
// POST /api/auth/logout -> limpa o cookie
// POST /api/auth/register {email,password,name?} -> só quando ainda não
//   existe nenhum usuário (primeiro acesso); depois, 403.
// Erros em pt-BR e genéricos no login: nunca revelam se o email existe.
import { COOKIE_NAME } from "@shared/const";
import type { Express, Request, Response } from "express";
import * as db from "../db";
import { getDb } from "../db";
import { getSessionCookieOptions } from "./cookies";
import { ENV } from "./env";
import { hashPassword, verifyPassword } from "./password";
import { sdk } from "./sdk";
import { clientIp, hashKey, RateLimiter } from "./security";

// Sessão de 30 dias (antes 1 ano: cookie roubado valia demais). Tokens já
// emitidos seguem até expirar; logins novos nascem com o prazo curto.
export const SESSION_MS = 1000 * 60 * 60 * 24 * 30;

// Anti brute-force em memória (por instância): 10 falhas/15min por IP+email
// e 30 tentativas/15min por IP. Sucesso limpa o contador do email.
const loginFailures = new RateLimiter(15 * 60_000, 10);
const loginAttempts = new RateLimiter(15 * 60_000, 30);
const registerAttempts = new RateLimiter(60 * 60_000, 5);
function isBlocked(failKey: string): boolean { return loginFailures.isBlocked(failKey); }
export function resetAuthRateLimits(): void { loginFailures.reset(); loginAttempts.reset(); registerAttempts.reset(); }

const GENERIC_LOGIN_ERROR = "Email ou senha inválidos.";
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// Hash fixo para gastar o mesmo tempo quando o email não existe — evita
// que o tempo de resposta revele se a conta existe.
const DUMMY_HASH = "scrypt:00000000000000000000000000000000:0000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000";

function readBody(req: Request): { email: string; password: string; name: string } {
  const body = (req.body ?? {}) as Record<string, unknown>;
  return {
    email: typeof body.email === "string" ? body.email.trim().toLowerCase().slice(0, 320) : "",
    password: typeof body.password === "string" ? body.password.slice(0, 256) : "",
    name: typeof body.name === "string" ? body.name.replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, 120) : "",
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
    const ipKey = hashKey(clientIp(req));
    const failKey = `${ipKey}:${hashKey(email)}`;
    if (isBlocked(failKey) || loginAttempts.hit(ipKey)) {
      res.status(429).set("Retry-After", String(Math.max(loginAttempts.retryAfterSeconds(ipKey), loginFailures.retryAfterSeconds(failKey), 1))).json({ error: "Muitas tentativas. Aguarde alguns minutos e tente novamente." });
      return;
    }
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
      loginFailures.hit(failKey);
      res.status(401).json({ error: GENERIC_LOGIN_ERROR });
      return;
    }
    loginFailures.clear(failKey);
    try {
      const sessionToken = await sdk.createSessionToken(user.openId, {
        name: user.name || "",
        expiresInMs: SESSION_MS,
      });
      await db.upsertUser({ openId: user.openId, lastSignedIn: new Date() });
      const cookieOptions = getSessionCookieOptions(req);
      res.cookie(COOKIE_NAME, sessionToken, { ...cookieOptions, maxAge: SESSION_MS });
      res.json({ success: true, user: { id: user.id, name: user.name, email: user.email } });
    } catch (error) {
      console.error("[Auth] Login failed", error instanceof Error ? error.message : "unknown error");
      res.status(500).json({ error: "Não foi possível entrar. Tente novamente." });
    }
  });

  app.post("/api/auth/logout", (_req: Request, res: Response) => {
    res.clearCookie(COOKIE_NAME, { path: "/", secure: true, sameSite: "lax", httpOnly: true, maxAge: -1 });
    res.json({ success: true });
  });

  app.post("/api/auth/register", async (req: Request, res: Response) => {
    if (!requireSessionSecret(res)) return;
    const { email, password, name } = readBody(req);
    if (registerAttempts.hit(hashKey(clientIp(req)))) {
      res.status(429).json({ error: "Muitas tentativas. Aguarde e tente novamente." });
      return;
    }
    if (!EMAIL_RE.test(email) || password.length < 8 || password.length > 128) {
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
        expiresInMs: SESSION_MS,
      });
      const cookieOptions = getSessionCookieOptions(req);
      res.cookie(COOKIE_NAME, sessionToken, { ...cookieOptions, maxAge: SESSION_MS });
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
