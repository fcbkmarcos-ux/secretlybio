import express from "express";
import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import { get } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { registerStorageProxy } from "./storageProxy";

let uploadsDir = "";

beforeEach(async () => {
  uploadsDir = await mkdtemp(join(tmpdir(), "secretly-proxy-"));
  process.env.UPLOADS_DIR = uploadsDir;
  await mkdir(join(uploadsDir, "presells", "page"), { recursive: true });
  await writeFile(join(uploadsDir, "presells", "page", "avatar.webp"), Buffer.from([82, 73, 70, 70]));
});

afterEach(async () => {
  delete process.env.UPLOADS_DIR;
  await rm(uploadsDir, { recursive: true, force: true });
});

async function fetchPath(port: number, path: string) {
  return new Promise<{ status: number; body: Buffer; headers: Record<string, string | string[] | undefined> }>((resolve, reject) => {
    get(`http://127.0.0.1:${port}${path}`, result => {
      const chunks: Buffer[] = [];
      result.on("data", chunk => chunks.push(Buffer.from(chunk)));
      result.on("end", () => resolve({ status: result.statusCode ?? 0, body: Buffer.concat(chunks), headers: result.headers }));
      result.on("error", reject);
    }).on("error", reject);
  });
}

describe("Storage local (proxy)", () => {
  it("serve um arquivo local em /uploads/ e o mesmo em /manus-storage/ legado, sem chamar serviço externo", async () => {
    const fetchSpy = (...args: any[]) => { throw new Error("não deve chamar fetch externo"); };
    const originalFetch = globalThis.fetch;
    (globalThis as any).fetch = fetchSpy;
    const app = express();
    registerStorageProxy(app);
    const server = app.listen(0);
    try {
      const address = server.address();
      if (!address || typeof address === "string") throw new Error("Não foi possível iniciar o servidor de teste.");
      const port = address.port;
      const uploads = await fetchPath(port, "/uploads/presells/page/avatar.webp");
      expect(uploads.status).toBe(200);
      expect(uploads.body.equals(Buffer.from([82, 73, 70, 70]))).toBe(true);
      const legacy = await fetchPath(port, "/manus-storage/presells/page/avatar.webp");
      expect(legacy.status).toBe(200);
      expect(legacy.body.equals(Buffer.from([82, 73, 70, 70]))).toBe(true);
      const missing = await fetchPath(port, "/uploads/presells/page/nao-existe.webp");
      expect(missing.status).toBe(404);
      const traversal = await fetchPath(port, "/uploads/..%2F..%2Fetc%2Fpasswd");
      expect([400, 404]).toContain(traversal.status);
    } finally {
      (globalThis as any).fetch = originalFetch;
      await new Promise<void>(resolve => server.close(() => resolve()));
    }
  });
});
