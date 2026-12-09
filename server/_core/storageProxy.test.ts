import express from "express";
import { get } from "node:http";
import { afterEach, describe, expect, it, vi } from "vitest";
import { registerStorageProxy } from "./storageProxy";

const originalApiUrl = process.env.MANUS_API_URL;
const originalApiKey = process.env.MANUS_API_KEY;

afterEach(() => {
  if (originalApiUrl === undefined) delete process.env.MANUS_API_URL;
  else process.env.MANUS_API_URL = originalApiUrl;
  if (originalApiKey === undefined) delete process.env.MANUS_API_KEY;
  else process.env.MANUS_API_KEY = originalApiKey;
  vi.restoreAllMocks();
});

describe("Manus Storage proxy", () => {
  it("redirects a stored image through a signed URL without exposing credentials", async () => {
    process.env.MANUS_API_URL = "https://api.example.test/";
    process.env.MANUS_API_KEY = "secret-test-key";
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify({ url: "https://storage.example.test/signed-image" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );
    const app = express();
    registerStorageProxy(app);
    const server = app.listen(0);

    try {
      const address = server.address();
      if (!address || typeof address === "string") throw new Error("Não foi possível iniciar o servidor de teste.");
      const response = await new Promise<{ status: number; headers: Record<string, string | string[] | undefined> }>((resolve, reject) => {
        const request = get(`http://127.0.0.1:${address.port}/manus-storage/presells/page/avatar.webp`, result => {
          resolve({ status: result.statusCode ?? 0, headers: result.headers });
          result.resume();
        });
        request.on("error", reject);
      });
      expect(response.status).toBe(307);
      expect(response.headers.location).toBe("https://storage.example.test/signed-image");
      expect(response.headers["cache-control"]).toBe("no-store");
      expect(String(fetchMock.mock.calls[0]?.[0])).toBe("https://api.example.test/v1/storage/presign/get?path=presells%2Fpage%2Favatar.webp");
      expect(fetchMock.mock.calls[0]?.[1]).toEqual({ headers: { Authorization: "Bearer secret-test-key" } });
    } finally {
      await new Promise<void>(resolve => server.close(() => resolve()));
    }
  });
});
