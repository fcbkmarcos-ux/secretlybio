// Proxy de arquivos locais: serve /uploads/* (storage local) e os
// /manus-storage/* legados que existam em disco. Sem MANUS_API_URL —
// nenhuma chamada externa é feita; o que não existe em disco dá 404.
import type { Express, Response } from "express";
import { storageReadLocal } from "../storage";

function isSafeKey(key: string): boolean {
  if (!key || key.length > 512) return false;
  if (key.includes("\\") || key.includes("//")) return false;
  const segments = key.split("/");
  return segments.every(segment => segment && segment !== "." && segment !== "..");
}

export function registerStorageProxy(app: Express) {
  const serveLocal = async (key: string, res: Response) => {
    if (!isSafeKey(key)) {
      res.status(400).send("Missing storage key");
      return;
    }
    const file = await storageReadLocal(key);
    if (!file) {
      res.status(404).send("Arquivo não encontrado");
      return;
    }
    res.set({
      "Cache-Control": "public, max-age=31536000, immutable",
      "Content-Type": file.mimeType,
      "X-Content-Type-Options": "nosniff",
      // Upload nunca executa como página da origem (SVG com script incluso).
      "Content-Security-Policy": "default-src 'none'; sandbox",
      "Content-Disposition": "inline",
    });
    res.send(file.buffer);
  };

  app.get("/uploads/*", async (req, res) => {
    const rawKey = (req.params as Record<string, string>)[0];
    const key = typeof rawKey === "string" ? rawKey.replace(/^\/+/, "") : "";
    await serveLocal(key, res);
  });

  app.get("/manus-storage/*", async (req, res) => {
    const rawKey = (req.params as Record<string, string>)[0];
    const key = typeof rawKey === "string" ? rawKey.replace(/^\/+/, "") : "";
    if (!/^(?:presells|async-images)\/[A-Za-z0-9][A-Za-z0-9._/-]*$/.test(key)) {
      res.status(400).send("Missing storage key");
      return;
    }
    await serveLocal(key, res);
  });
}
