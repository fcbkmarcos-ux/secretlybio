import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  cloudinaryIsConfigured,
  cloudinarySignature,
  storageProvider,
  storagePut,
} from "./storage";

const CLOUD = "nuvem-teste";
const API_KEY = "123456789012345";
const API_SECRET = "segredo-teste";

function setCloudinaryEnv() {
  process.env.CLOUDINARY_CLOUD_NAME = CLOUD;
  process.env.CLOUDINARY_API_KEY = API_KEY;
  process.env.CLOUDINARY_API_SECRET = API_SECRET;
}

function clearCloudinaryEnv() {
  delete process.env.CLOUDINARY_CLOUD_NAME;
  delete process.env.CLOUDINARY_API_KEY;
  delete process.env.CLOUDINARY_API_SECRET;
}

describe("storage com Cloudinary", () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    clearCloudinaryEnv();
    delete process.env.UPLOADS_DIR;
  });

  afterEach(() => {
    clearCloudinaryEnv();
    delete process.env.UPLOADS_DIR;
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it("sem Cloudinary usa disco local e nunca chama fetch", async () => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), "secretly-uploads-"));
    process.env.UPLOADS_DIR = dir;
    const fetchSpy = vi.fn();
    globalThis.fetch = fetchSpy as never;
    try {
      expect(cloudinaryIsConfigured()).toBe(false);
      expect(storageProvider()).toBe("Local");
      const stored = await storagePut("presells/1/pagina/foto.jpg", Buffer.from([0xff, 0xd8, 0xff]), "image/jpeg");
      expect(stored.url).toMatch(/^\/uploads\/presells\/1\/pagina\/foto_[a-z0-9]+\.jpg$/);
      expect(fetchSpy).not.toHaveBeenCalled();
      const saved = await fs.readFile(path.join(dir, stored.key));
      expect(saved.equals(Buffer.from([0xff, 0xd8, 0xff]))).toBe(true);
    } finally {
      await fs.rm(dir, { recursive: true, force: true });
    }
  });

  it("com Cloudinary configurado faz upload assinado e retorna a secure_url", async () => {
    setCloudinaryEnv();
    expect(cloudinaryIsConfigured()).toBe(true);
    expect(storageProvider()).toBe("Cloudinary");

    let capturedUrl = "";
    let capturedInit: RequestInit | undefined;
    globalThis.fetch = (async (url: string, init?: RequestInit) => {
      capturedUrl = url;
      capturedInit = init;
      return new Response(JSON.stringify({
        secure_url: "https://res.cloudinary.com/nuvem-teste/image/upload/v1/secretly/presells/1/pagina/foto_abc12345.jpg",
        public_id: "secretly/presells/1/pagina/foto_abc12345",
      }), { status: 200, headers: { "Content-Type": "application/json" } });
    }) as never;

    const stored = await storagePut("presells/1/pagina/foto.jpg", Buffer.from([0xff, 0xd8, 0xff]), "image/jpeg");
    expect(stored.url).toBe("https://res.cloudinary.com/nuvem-teste/image/upload/v1/secretly/presells/1/pagina/foto_abc12345.jpg");
    expect(stored.key).toMatch(/^presells\/1\/pagina\/foto_[a-z0-9]+\.jpg$/);
    expect(capturedUrl).toBe(`https://api.cloudinary.com/v1_1/${CLOUD}/image/upload`);
    expect(capturedInit?.method).toBe("POST");

    const form = capturedInit?.body as FormData;
    expect(form.get("api_key")).toBe(API_KEY);
    expect(form.get("folder")).toBe("secretly");
    expect(form.get("public_id")).toMatch(/^presells\/1\/pagina\/foto_[a-z0-9]+$/);
    const timestamp = form.get("timestamp") as string;
    expect(Number(timestamp)).toBeGreaterThan(0);
    const signature = form.get("signature") as string;
    const expected = createHash("sha1")
      .update(`folder=secretly&public_id=${form.get("public_id")}&timestamp=${timestamp}${API_SECRET}`, "utf8")
      .digest("hex");
    expect(signature).toBe(expected);
    const file = form.get("file");
    expect(file).toBeInstanceOf(Blob);
    expect((file as Blob).type).toBe("image/jpeg");
    expect(new Uint8Array(await (file as Blob).arrayBuffer())).toEqual(new Uint8Array([0xff, 0xd8, 0xff]));
  });

  it("gera a assinatura SHA-1 com os parâmetros ordenados", () => {
    const signature = cloudinarySignature(
      { timestamp: "1700000000", public_id: "presells/1/foto_x", folder: "secretly" },
      API_SECRET,
    );
    const expected = createHash("sha1")
      .update(`folder=secretly&public_id=presells/1/foto_x&timestamp=1700000000${API_SECRET}`, "utf8")
      .digest("hex");
    expect(signature).toBe(expected);
    expect(signature).toMatch(/^[a-f0-9]{40}$/);
  });

  it("falha da API propaga erro claro e não cai para disco local", async () => {
    setCloudinaryEnv();
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), "secretly-uploads-"));
    process.env.UPLOADS_DIR = dir;
    globalThis.fetch = (async () => new Response(JSON.stringify({
      error: { message: "Invalid API key" },
    }), { status: 401, headers: { "Content-Type": "application/json" } })) as never;
    try {
      await expect(storagePut("presells/1/pagina/foto.jpg", Buffer.from("x"), "image/jpeg"))
        .rejects.toThrow(/Cloudinary.*401.*Invalid API key/);
      // Nada foi gravado no disco local: sem fallback silencioso.
      const entries = await fs.readdir(dir);
      expect(entries).toEqual([]);
    } finally {
      await fs.rm(dir, { recursive: true, force: true });
    }
  });

  it("só considera Cloudinary configurado com as 3 variáveis", () => {
    process.env.CLOUDINARY_CLOUD_NAME = CLOUD;
    process.env.CLOUDINARY_API_KEY = API_KEY;
    expect(cloudinaryIsConfigured()).toBe(false);
    process.env.CLOUDINARY_API_SECRET = API_SECRET;
    expect(cloudinaryIsConfigured()).toBe(true);
  });
});
