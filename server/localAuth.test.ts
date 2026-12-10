import express from "express";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("./db", () => {
  const usersByEmail = new Map<string, any>();
  const usersByOpenId = new Map<string, any>();
  return {
    getDb: vi.fn(async () => ({})),
    getUserByEmail: vi.fn(async (email: string) => usersByEmail.get(email.trim().toLowerCase())),
    getUserByOpenId: vi.fn(async (openId: string) => usersByOpenId.get(openId)),
    countUsers: vi.fn(async () => usersByEmail.size),
    upsertUser: vi.fn(async (user: any) => {
      const existing = usersByOpenId.get(user.openId);
      const merged = { id: existing?.id ?? usersByOpenId.size + 1, ...existing, ...user };
      usersByOpenId.set(user.openId, merged);
      if (merged.email) usersByEmail.set(String(merged.email).toLowerCase(), merged);
      return undefined;
    }),
    __usersByEmail: usersByEmail,
    __usersByOpenId: usersByOpenId,
  };
});

import { hashPassword, verifyPassword } from "./_core/password";
import { registerLocalAuthRoutes } from "./_core/localAuth";
import { sdk } from "./_core/sdk";
import { storagePut, storageReadLocal } from "./storage";

const mockedDb = await import("./db") as any;

function startApp() {
  const app = express();
  app.use(express.json());
  registerLocalAuthRoutes(app);
  const server = app.listen(0);
  return { app, server, port: () => {
    const address = server.address();
    if (!address || typeof address === "string") throw new Error("sem porta");
    return address.port;
  }};
}

async function post(port: number, path: string, body: unknown) {
  const res = await fetch(`http://127.0.0.1:${port}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  return { status: res.status, json: await res.json().catch(() => ({})), cookie: res.headers.get("set-cookie") };
}

describe("hash de senha (scrypt)", () => {
  it("verifica a senha certa e rejeita a errada e hashes malformados", async () => {
    const hash = await hashPassword("senha-forte-123");
    expect(hash.startsWith("scrypt:")).toBe(true);
    expect(hash).not.toContain("senha-forte-123");
    expect(await verifyPassword("senha-forte-123", hash)).toBe(true);
    expect(await verifyPassword("senha-errada", hash)).toBe(false);
    expect(await verifyPassword("senha-forte-123", null)).toBe(false);
    expect(await verifyPassword("senha-forte-123", "bcrypt:$2b$10$xyz")).toBe(false);
    // Sal aleatório: dois hashes da mesma senha são diferentes.
    expect(await hashPassword("senha-forte-123")).not.toBe(hash);
  });
});

describe("login local", () => {
  beforeEach(() => {
    vi.stubEnv("SESSION_SECRET", "test-only-session-secret-never-deployed");
    vi.stubEnv("NODE_ENV", "test");
    mockedDb.__usersByEmail.clear();
    mockedDb.__usersByOpenId.clear();
  });
  afterEach(() => { vi.unstubAllEnvs(); vi.restoreAllMocks(); });

  it("cadastra o primeiro usuário, entra com a senha certa e rejeita a errada sem vazar se o email existe", async () => {
    const { server, port } = startApp();
    try {
      const created = await post(port(), "/api/auth/register", { email: "dex@exemplo.com", password: "senha-forte-123", name: "dex" });
      expect(created.status).toBe(201);
      expect(created.json.user.email).toBe("dex@exemplo.com");

      const second = await post(port(), "/api/auth/register", { email: "outra@exemplo.com", password: "senha-forte-123" });
      expect(second.status).toBe(403);

      const ok = await post(port(), "/api/auth/login", { email: "dex@exemplo.com", password: "senha-forte-123" });
      expect(ok.status).toBe(200);
      expect(ok.cookie ?? "").toContain("webdev_app_session=");

      const wrongPass = await post(port(), "/api/auth/login", { email: "dex@exemplo.com", password: "errada" });
      expect(wrongPass.status).toBe(401);
      expect(wrongPass.json.error).toBe("Email ou senha inválidos.");

      const unknown = await post(port(), "/api/auth/login", { email: "nao-existe@exemplo.com", password: "errada" });
      expect(unknown.status).toBe(401);
      expect(unknown.json.error).toBe("Email ou senha inválidos.");
    } finally {
      await new Promise<void>(resolve => server.close(() => resolve()));
    }
  });

  it("rejeita sessão inválida e sessão de outro appId", async () => {
    expect(await sdk.verifySession("não-é-um-jwt")).toBeNull();
    const token = await sdk.signSession({ openId: "user-test", appId: "outro-app", name: "" });
    expect(await sdk.verifySession(token)).toBeNull();
    const good = await sdk.signSession({ openId: "user-test", appId: "secretly", name: "dex" });
    expect(await sdk.verifySession(good)).toMatchObject({ openId: "user-test", appId: "secretly" });
    await expect(sdk.authenticateRequest({ headers: {} } as never)).rejects.toThrow("Invalid session cookie");
  });
});

describe("storage local", () => {
  it("grava em disco, devolve /uploads/ e rejeita path traversal", async () => {
    const fs = await import("node:fs/promises");
    const os = await import("node:os");
    const path = await import("node:path");
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), "secretly-uploads-"));
    process.env.UPLOADS_DIR = dir;
    try {
      const stored = await storagePut("presells/1/pagina/foto.jpg", Buffer.from([0xff, 0xd8, 0xff]), "image/jpeg");
      expect(stored.url).toMatch(/^\/uploads\/presells\/1\/pagina\/foto_[a-z0-9]+\.jpg$/);
      const read = await storageReadLocal(stored.key);
      expect(read?.buffer.equals(Buffer.from([0xff, 0xd8, 0xff]))).toBe(true);
      expect(read?.mimeType).toBe("image/jpeg");
      await expect(storagePut("../fora.jpg", Buffer.from("x"))).rejects.toThrow("Chave de armazenamento inválida");
      await expect(storagePut("a/../../fora.jpg", Buffer.from("x"))).rejects.toThrow("Chave de armazenamento inválida");
      expect(await storageReadLocal("inexistente.jpg")).toBeNull();
    } finally {
      delete process.env.UPLOADS_DIR;
      await fs.rm(dir, { recursive: true, force: true });
    }
  });
});
