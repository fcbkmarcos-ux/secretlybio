import {
  collectTranslatableTexts, missingTranslations, PAGE_LANG_API,
  type PageLang, type TranslatableText,
} from "../../shared/i18n";
import type { PresellConfig } from "../../shared/presell";

/**
 * Tradução real e gratuita, sem chave e sem serviço pago:
 * 1) endpoint público do Google Translate (client=gtx, sem chave);
 * 2) MyMemory free API (sem chave) como reserva.
 * Limites honestos: são cotas gratuitas por IP — se limitarem/falharem,
 * devolvemos null e a página mostra o idioma padrão (nunca vazio), com a
 * tradução manual do editor sempre disponível. O cache por hash no config
 * faz cada texto ser traduzido uma vez só.
 */

const PROTECTED = /(https?:\/\/[^\s]+|www\.[^\s]+|[\w.+-]+@[\w-]+\.[\w.]+|@[\w.]{2,}|#[\wÀ-ÿ]+|\{[^}]+\})/g;

/** Protege URLs, e-mails, @usuários, #hashtags e {variáveis} da tradução. */
export function protectTokens(text: string): { text: string; tokens: string[] } {
  const tokens: string[] = [];
  const masked = text.replace(PROTECTED, match => {
    tokens.push(match);
    return `⟦${tokens.length - 1}⟧`;
  });
  return { text: masked, tokens };
}
export function restoreTokens(text: string, tokens: string[]): string {
  return text.replace(/⟦\s*(\d+)\s*⟧/g, (_m, index: string) => tokens[Number(index)] ?? "");
}

type FetchFn = typeof fetch;

async function fetchWithTimeout(fetchFn: FetchFn, url: string, timeoutMs: number): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetchFn(url, { signal: controller.signal, headers: { "User-Agent": "Mozilla/5.0 LinkMach" } });
  } finally {
    clearTimeout(timer);
  }
}

async function viaGoogleGtx(text: string, from: string, to: string, fetchFn: FetchFn, timeoutMs: number): Promise<string | null> {
  const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=${from}&tl=${to}&dt=t&q=${encodeURIComponent(text)}`;
  const response = await fetchWithTimeout(fetchFn, url, timeoutMs);
  if (!response.ok) return null;
  const data = await response.json() as unknown;
  if (!Array.isArray(data) || !Array.isArray(data[0])) return null;
  const joined = (data[0] as unknown[])
    .map(part => Array.isArray(part) && typeof part[0] === "string" ? part[0] : "")
    .join("").trim();
  return joined || null;
}

async function viaMyMemory(text: string, from: string, to: string, fetchFn: FetchFn, timeoutMs: number): Promise<string | null> {
  const url = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(text)}&langpair=${from}|${to}`;
  const response = await fetchWithTimeout(fetchFn, url, timeoutMs);
  if (!response.ok) return null;
  const data = await response.json() as { responseStatus?: number; responseData?: { translatedText?: string } };
  const translated = data.responseData?.translatedText?.trim();
  if (!translated || data.responseStatus !== 200 || /MYMEMORY WARNING|QUERY LENGTH LIMIT/i.test(translated)) return null;
  return translated;
}

/** Traduz um texto; null = serviço indisponível/limitado (usa o padrão). */
export async function translateText(
  text: string, from: PageLang, to: PageLang,
  options: { fetchFn?: FetchFn; timeoutMs?: number } = {},
): Promise<string | null> {
  const source = PAGE_LANG_API[from];
  const target = PAGE_LANG_API[to];
  if (source === target && from === to) return text;
  const fetchFn = options.fetchFn ?? fetch;
  const timeoutMs = options.timeoutMs ?? 4000;
  const { text: masked, tokens } = protectTokens(text);
  for (const provider of [viaGoogleGtx, viaMyMemory]) {
    try {
      const result = await provider(masked, source, target, fetchFn, timeoutMs);
      if (result) return restoreTokens(result, tokens);
    } catch {
      // tenta o próximo provedor gratuito
    }
  }
  return null;
}

export interface FillResult {
  config: PresellConfig;
  translated: number;
  failed: number;
  pending: number;
}

/**
 * Gera as traduções que faltam (só hashes novos = só copies alteradas) e
 * grava no cache do config. Respeita tradução manual (nunca sobrescreve).
 * Orçamento de tempo para não atrasar publicação/abertura.
 */
export async function fillTranslations(
  config: PresellConfig,
  langs: PageLang[],
  options: { fetchFn?: FetchFn; budgetMs?: number; concurrency?: number } = {},
): Promise<FillResult> {
  const next: PresellConfig = JSON.parse(JSON.stringify(config)) as PresellConfig;
  if (!next.i18n.enabled) return { config: next, translated: 0, failed: 0, pending: 0 };
  // Em teste, nunca chama a rede de verdade (testes injetam fetchFn).
  if (process.env.NODE_ENV === "test" && !options.fetchFn) {
    return { config: next, translated: 0, failed: 0, pending: 0 };
  }
  const deadline = Date.now() + (options.budgetMs ?? 20000);
  const concurrency = options.concurrency ?? 4;
  let translated = 0;
  let failed = 0;
  let pending = 0;

  for (const lang of langs) {
    if (lang === next.i18n.defaultLang || !next.i18n.enabledLangs.includes(lang)) continue;
    const missing: TranslatableText[] = missingTranslations(next, lang);
    next.i18n.translations[lang] = { ...(next.i18n.translations[lang] ?? {}) };
    let index = 0;
    const worker = async () => {
      while (index < missing.length) {
        if (Date.now() > deadline) { pending += missing.length - index; index = missing.length; return; }
        const item = missing[index++];
        const result = await translateText(item.text, next.i18n.defaultLang, lang, {
          fetchFn: options.fetchFn,
          timeoutMs: Math.max(800, Math.min(4000, deadline - Date.now())),
        });
        if (result) {
          next.i18n.translations[lang]![item.hash] = { text: result.slice(0, 4000) };
          translated += 1;
        } else {
          failed += 1;
        }
      }
    };
    await Promise.all(Array.from({ length: Math.min(concurrency, missing.length || 1) }, worker));
  }
  return { config: next, translated, failed, pending };
}

/** Quantos textos faltam por idioma (para o editor mostrar o estado). */
export function translationStatus(config: PresellConfig): Record<string, { total: number; done: number }> {
  const total = collectTranslatableTexts(config).length;
  const status: Record<string, { total: number; done: number }> = {};
  for (const lang of config.i18n.enabledLangs) {
    status[lang] = lang === config.i18n.defaultLang
      ? { total, done: total }
      : { total, done: total - missingTranslations(config, lang).length };
  }
  return status;
}
