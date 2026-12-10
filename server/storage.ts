// Storage local do Secret Ly — sem Manus Storage.
// Os arquivos vão para disco, em `client/public/uploads/` (dev) ou
// `dist/public/uploads/` (produção, mesmo critério do serveStatic), e são
// servidos em `/uploads/<chave>` pelo storageProxy.
// Atenção: em serverless (Vercel) o disco é efêmero — uploads feitos lá
// somem entre invocações. Em servidor persistente (local/Docker/Railway)
// eles duram. O fluxo principal não depende de nenhum serviço externo.
import fs from "node:fs";
import path from "node:path";

export function getUploadsDir(): string {
  if (process.env.UPLOADS_DIR) return path.resolve(process.env.UPLOADS_DIR);
  const here = import.meta.dirname;
  if (process.env.NODE_ENV === "development") {
    return path.resolve(here, "..", "client", "public", "uploads");
  }
  // Produção (bundle em dist/): dist/public/uploads. Em dev via tsx o
  // dirname é server/, então cai no mesmo dist/public do build.
  const bundled = path.resolve(here, "public", "uploads");
  if (here.endsWith("dist") || here.endsWith("dist/_core")) return bundled;
  return path.resolve(here, "..", "dist", "public", "uploads");
}

/** Reports configuration only; local storage is always available. */
export function storageIsConfigured(): boolean {
  return true;
}

function normalizeKey(relKey: string): string {
  const key = relKey.replace(/^\/+/, "");
  if (!key || key.length > 512) throw new Error("Chave de armazenamento inválida");
  if (key.includes("\\") || key.includes("//")) throw new Error("Chave de armazenamento inválida");
  const segments = key.split("/");
  if (segments.some(s => !s || s === "." || s === "..")) throw new Error("Chave de armazenamento inválida");
  return key;
}

function appendHashSuffix(relKey: string): string {
  const hash = crypto.randomUUID().replace(/-/g, "").slice(0, 8);
  const lastDot = relKey.lastIndexOf(".");
  if (lastDot === -1) return `${relKey}_${hash}`;
  return `${relKey.slice(0, lastDot)}_${hash}${relKey.slice(lastDot)}`;
}

export async function storagePut(
  relKey: string,
  data: Buffer | Uint8Array | string,
  contentType = "application/octet-stream",
): Promise<{ key: string; url: string }> {
  void contentType;
  const key = appendHashSuffix(normalizeKey(relKey));
  const filePath = path.join(getUploadsDir(), ...key.split("/"));
  await fs.promises.mkdir(path.dirname(filePath), { recursive: true });
  const buffer = typeof data === "string" ? Buffer.from(data) : Buffer.from(data as Uint8Array);
  await fs.promises.writeFile(filePath, buffer);
  return { key, url: `/uploads/${key}` };
}

export async function storageGet(relKey: string): Promise<{ key: string; url: string }> {
  const key = normalizeKey(relKey);
  return { key, url: `/uploads/${key}` };
}

export async function storageGetSignedUrl(relKey: string): Promise<string> {
  const key = normalizeKey(relKey);
  return `/uploads/${key}`;
}

/** Lê um arquivo local do uploads; null quando não existe ou é inválido. */
export async function storageReadLocal(relKey: string): Promise<{ buffer: Buffer; mimeType: string } | null> {
  let key: string;
  try {
    key = normalizeKey(relKey);
  } catch {
    return null;
  }
  const filePath = path.join(getUploadsDir(), ...key.split("/"));
  try {
    const buffer = await fs.promises.readFile(filePath);
    const ext = path.extname(key).toLowerCase();
    const mimeType =
      ext === ".jpg" || ext === ".jpeg" ? "image/jpeg"
      : ext === ".png" ? "image/png"
      : ext === ".webp" ? "image/webp"
      : ext === ".svg" ? "image/svg+xml"
      : ext === ".gif" ? "image/gif"
      : "application/octet-stream";
    return { buffer, mimeType };
  } catch {
    return null;
  }
}
