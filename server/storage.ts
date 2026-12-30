// Storage do Secret Ly — Cloudinary (quando configurado) ou disco local.
// Sem Manus Storage. Em dev, sem as variáveis do Cloudinary, os arquivos
// vão para disco, em `client/public/uploads/` (dev) ou
// `dist/public/uploads/` (produção, mesmo critério do serveStatic), e são
// servidos em `/uploads/<chave>` pelo storageProxy.
// Na Vercel o disco é efêmero e só de leitura: o upload local falha com
// "Não foi possível enviar a imagem ao armazenamento". Com as 3 variáveis
// CLOUDINARY_* configuradas, o upload vai para o Cloudinary (plano
// gratuito) e a URL devolvida é a secure_url pública — o arquivo não some
// e não depende do disco da função serverless.
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { ENV } from "./_core/env";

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

export type StorageProvider = "Cloudinary" | "Local";

/** Cloudinary só é usado quando as 3 variáveis estão configuradas. */
export function cloudinaryIsConfigured(): boolean {
  return Boolean(ENV.cloudinaryCloudName && ENV.cloudinaryApiKey && ENV.cloudinaryApiSecret);
}

export function storageProvider(): StorageProvider {
  return cloudinaryIsConfigured() ? "Cloudinary" : "Local";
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

/**
 * Assinatura de upload do Cloudinary: SHA-1 dos parâmetros ordenados
 * alfabeticamente (`chave=valor` unidos por `&`) + api_secret.
 * Exportada para testes — o segredo nunca vai para o cliente nem para logs.
 */
export function cloudinarySignature(params: Record<string, string>, apiSecret: string): string {
  const stringToSign = Object.keys(params).sort().map(k => `${k}=${params[k]}`).join("&") + apiSecret;
  return createHash("sha1").update(stringToSign, "utf8").digest("hex");
}

/** public_id do Cloudinary derivado da chave: sem extensão, só [A-Za-z0-9_/-]. */
function cloudinaryPublicId(key: string): string {
  const withoutExt = key.replace(/\.[a-z0-9]+$/i, "");
  return withoutExt.replace(/[^A-Za-z0-9_/-]/g, "_");
}

async function storagePutCloudinary(
  key: string,
  buffer: Buffer,
  contentType: string,
): Promise<{ key: string; url: string }> {
  const cloudName = ENV.cloudinaryCloudName;
  const apiKey = ENV.cloudinaryApiKey;
  const apiSecret = ENV.cloudinaryApiSecret;
  const timestamp = Math.floor(Date.now() / 1000).toString();
  const publicId = cloudinaryPublicId(key);
  const params = { folder: "secretly", public_id: publicId, timestamp };
  const signature = cloudinarySignature(params, apiSecret);

  const form = new FormData();
  // Blob aceita Uint8Array<ArrayBuffer>; o Buffer pode ser uma view com
  // byteOffset, então copia os bytes exatos antes de enviar.
  form.append("file", new Blob([new Uint8Array(buffer)], { type: contentType || "application/octet-stream" }));
  form.append("api_key", apiKey);
  form.append("timestamp", timestamp);
  form.append("folder", "secretly");
  form.append("public_id", publicId);
  form.append("signature", signature);

  let response: Response;
  try {
    response = await fetch(`https://api.cloudinary.com/v1_1/${cloudName}/image/upload`, {
      method: "POST",
      body: form,
    });
  } catch (error) {
    throw new Error(`Não foi possível enviar a imagem ao Cloudinary: ${error instanceof Error ? error.message : "erro de rede"}`);
  }
  let result: { secure_url?: string; error?: { message?: string } };
  try {
    result = (await response.json()) as typeof result;
  } catch {
    throw new Error(`Cloudinary respondeu com status ${response.status} e corpo inválido.`);
  }
  if (!response.ok) {
    const detail = result.error?.message ? `: ${result.error.message}` : "";
    throw new Error(`Upload ao Cloudinary falhou (${response.status})${detail}`);
  }
  if (!result.secure_url) {
    throw new Error("Cloudinary não devolveu a URL da imagem.");
  }
  return { key, url: result.secure_url };
}

async function storagePutLocal(
  key: string,
  buffer: Buffer,
): Promise<{ key: string; url: string }> {
  const filePath = path.join(getUploadsDir(), ...key.split("/"));
  await fs.promises.mkdir(path.dirname(filePath), { recursive: true });
  await fs.promises.writeFile(filePath, buffer);
  return { key, url: `/uploads/${key}` };
}

export async function storagePut(
  relKey: string,
  data: Buffer | Uint8Array | string,
  contentType = "application/octet-stream",
): Promise<{ key: string; url: string }> {
  const key = appendHashSuffix(normalizeKey(relKey));
  const buffer = typeof data === "string" ? Buffer.from(data) : Buffer.from(data as Uint8Array);
  if (cloudinaryIsConfigured()) {
    // Em produção o erro do Cloudinary propaga: cair para disco local
    // na Vercel só esconderia a falha e o arquivo sumiria depois.
    return storagePutCloudinary(key, buffer, contentType);
  }
  return storagePutLocal(key, buffer);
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

/**
 * Assinatura para upload DIRETO do navegador ao Cloudinary (vídeo de fundo).
 * Vídeo de até 50 MB não passa pela função serverless (limite de payload),
 * então o servidor só assina e o arquivo vai do navegador pro Cloudinary.
 * A api_key vai ao cliente (é pública em upload assinado); o segredo, nunca.
 * Retorna null quando o Cloudinary não está configurado.
 */
export function signCloudinaryVideoUpload(relKey: string) {
  if (!cloudinaryIsConfigured()) return null;
  const key = appendHashSuffix(normalizeKey(relKey));
  const timestamp = Math.floor(Date.now() / 1000).toString();
  const publicId = cloudinaryPublicId(key);
  const params = { folder: "secretly", public_id: publicId, timestamp };
  return {
    cloudName: ENV.cloudinaryCloudName,
    apiKey: ENV.cloudinaryApiKey,
    timestamp,
    folder: "secretly",
    publicId,
    signature: cloudinarySignature(params, ENV.cloudinaryApiSecret),
  };
}
