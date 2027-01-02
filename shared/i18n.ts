import type { PresellConfig } from "./presell";

/**
 * Multilíngue da presell (2027-01-01).
 * Uma presell só: o conteúdo original fica em `config` (idioma principal) e
 * as traduções ficam em `config.i18n.translations[idioma][hashDoTexto]`.
 * Hash por texto = cache por página/idioma/versão: copy alterada gera hash
 * novo e só ela é retraduzida; copy igual reaproveita. Links, IDs, mídia e
 * parâmetros nunca entram na coleta — só texto visível.
 */
export const PAGE_LANGS = ["pt-BR", "es", "en", "pt-PT", "fr", "de", "it"] as const;
export type PageLang = (typeof PAGE_LANGS)[number];
export const PAGE_LANG_LABELS: Record<PageLang, string> = {
  "pt-BR": "Português (Brasil)",
  es: "Español",
  en: "English",
  "pt-PT": "Português (Portugal)",
  fr: "Français",
  de: "Deutsch",
  it: "Italiano",
};
/** Código curto para o serviço de tradução. */
export const PAGE_LANG_API: Record<PageLang, string> = {
  "pt-BR": "pt", es: "es", en: "en", "pt-PT": "pt", fr: "fr", de: "de", it: "it",
};
export const isPageLang = (value: unknown): value is PageLang =>
  typeof value === "string" && (PAGE_LANGS as readonly string[]).includes(value);

/** Normaliza "es-CO", "en-US", "pt-PT", "fr-FR"... para um idioma suportado. */
export function normalizePageLang(value: string | null | undefined): PageLang | null {
  if (!value) return null;
  const clean = value.trim().replace("_", "-");
  const exact = PAGE_LANGS.find(lang => lang.toLowerCase() === clean.toLowerCase());
  if (exact) return exact;
  const base = clean.split("-")[0]?.toLowerCase();
  if (base === "pt") return /-pt$/i.test(clean) ? "pt-PT" : "pt-BR";
  if (base === "es" || base === "en" || base === "fr" || base === "de" || base === "it") return base;
  return null;
}

/** País (header da CDN) -> idioma provável. Só alternativa, nunca sozinho. */
const COUNTRY_TO_LANG: Record<string, PageLang> = {
  BR: "pt-BR", PT: "pt-PT", AO: "pt-PT", MZ: "pt-PT", CV: "pt-PT",
  ES: "es", MX: "es", CO: "es", AR: "es", CL: "es", PE: "es", VE: "es", EC: "es", GT: "es", CU: "es", BO: "es", DO: "es", HN: "es", PY: "es", SV: "es", NI: "es", CR: "es", PA: "es", UY: "es",
  US: "en", GB: "en", CA: "en", AU: "en", NZ: "en", IE: "en",
  FR: "fr", BE: "fr", CH: "fr", DE: "de", AT: "de", IT: "it",
};

/**
 * Prioridade: escolha manual do visitante > Accept-Language do navegador >
 * país > idioma padrão do admin. Só devolve idioma ativado na página;
 * fora da lista cai para o alternativo/padrão configurado.
 */
export function detectPageLang(input: {
  manual?: string | null;
  acceptLanguage?: string | null;
  country?: string | null;
  enabledLangs: PageLang[];
  defaultLang: PageLang;
  fallbackLang: PageLang;
}): PageLang {
  const allowed = (lang: PageLang | null): PageLang | null =>
    lang && (lang === input.defaultLang || input.enabledLangs.includes(lang)) ? lang : null;
  const manual = allowed(normalizePageLang(input.manual));
  if (manual) return manual;
  if (input.acceptLanguage) {
    const ranked = input.acceptLanguage.split(",")
      .map(part => {
        const [tag, ...params] = part.trim().split(";");
        const q = params.map(p => p.trim()).find(p => p.startsWith("q="));
        return { tag: tag.trim(), q: q ? Number(q.slice(2)) || 0 : 1 };
      })
      .filter(item => item.tag && item.tag !== "*")
      .sort((a, b) => b.q - a.q);
    for (const item of ranked) {
      const lang = allowed(normalizePageLang(item.tag));
      if (lang) return lang;
    }
  }
  const byCountry = allowed(COUNTRY_TO_LANG[(input.country ?? "").trim().toUpperCase()] ?? null);
  if (byCountry) return byCountry;
  return allowed(input.fallbackLang) ?? input.defaultLang;
}

/** Hash estável do texto (FNV-1a 32 bits, hex). Mesmo no client e server. */
export function textHash(text: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, "0");
}

export interface TranslatableText { key: string; label: string; text: string; hash: string }

/**
 * Coleta TODAS as copies visíveis cadastradas pelo admin. Nunca coleta
 * URL, destino, usuário, código, e-mail, telefone nem mídia.
 */
export function collectTranslatableTexts(config: PresellConfig): TranslatableText[] {
  const out: TranslatableText[] = [];
  const seen = new Set<string>();
  const add = (key: string, label: string, text: string | undefined) => {
    const value = (text ?? "").trim();
    if (!value || !/\p{L}/u.test(value)) return; // sem letra = emoji/número, não traduz
    const hash = textHash(value);
    if (seen.has(hash)) return;
    seen.add(hash);
    out.push({ key, label, text: value, hash });
  };
  const p = config.profile;
  add("profile.name", "Nome exibido", p.name);
  add("profile.subtitle", "Subtítulo", p.subtitle);
  add("profile.description", "Bio / descrição", p.description);
  add("profile.status", "Status", p.status);
  add("profile.helper", "Texto de ajuda", p.helper);
  add("profile.footer", "Rodapé", p.footer);
  add("sectionTitles.highlights", "Título dos destaques", config.sectionTitles.highlights);
  add("leadCapture.title", "Captura: título", config.leadCapture.title);
  add("leadCapture.subtitle", "Captura: subtítulo", config.leadCapture.subtitle);
  add("leadCapture.buttonLabel", "Captura: botão", config.leadCapture.buttonLabel);
  add("leadCapture.successMessage", "Captura: sucesso", config.leadCapture.successMessage);
  add("abTest.variantBTitle", "Teste A/B: título B", config.abTest.variantBTitle);
  config.socials.forEach((item, i) => add(`socials.${item.id}.label`, `Rede social ${i + 1}`, item.label));
  config.buttons.forEach((item, i) => {
    add(`buttons.${item.id}.title`, `Botão ${i + 1}: texto`, item.title);
    add(`buttons.${item.id}.description`, `Botão ${i + 1}: texto menor`, item.description);
    add(`buttons.${item.id}.whatsappMessage`, `Botão ${i + 1}: mensagem do WhatsApp`, item.whatsappMessage);
  });
  config.highlights.forEach((item, i) => {
    add(`highlights.${item.id}.title`, `Destaque ${i + 1}: título`, item.title);
    add(`highlights.${item.id}.category`, `Destaque ${i + 1}: categoria`, item.category);
    add(`highlights.${item.id}.description`, `Destaque ${i + 1}: legenda`, item.description);
    add(`highlights.${item.id}.label`, `Destaque ${i + 1}: selo`, item.label);
    add(`highlights.${item.id}.lockText`, `Destaque ${i + 1}: texto do cadeado`, item.lockText);
  });
  (config.blocks ?? []).forEach((block, i) => {
    add(`blocks.${block.id}.title`, `Bloco ${i + 1}: título`, block.title);
    add(`blocks.${block.id}.subtitle`, `Bloco ${i + 1}: subtítulo`, block.subtitle);
    add(`blocks.${block.id}.text`, `Bloco ${i + 1}: texto`, block.text);
    add(`blocks.${block.id}.buttonLabel`, `Bloco ${i + 1}: botão`, block.buttonLabel);
    add(`blocks.${block.id}.expiredText`, `Bloco ${i + 1}: texto ao expirar`, block.expiredText);
    block.items.forEach((item, j) => {
      add(`blocks.${block.id}.items.${item.id}.name`, `Bloco ${i + 1}, item ${j + 1}: nome`, item.name);
      add(`blocks.${block.id}.items.${item.id}.text`, `Bloco ${i + 1}, item ${j + 1}: texto`, item.text);
      add(`blocks.${block.id}.items.${item.id}.badge`, `Bloco ${i + 1}, item ${j + 1}: selo`, item.badge);
      add(`blocks.${block.id}.items.${item.id}.question`, `Bloco ${i + 1}, item ${j + 1}: pergunta`, item.question);
      add(`blocks.${block.id}.items.${item.id}.answer`, `Bloco ${i + 1}, item ${j + 1}: resposta`, item.answer);
    });
  });
  return out;
}

export type TranslationEntry = { text: string; manual?: boolean };
export type PageTranslations = Partial<Record<PageLang, Record<string, TranslationEntry>>>;

/**
 * Devolve uma cópia do config com as copies traduzidas para `lang`.
 * Texto sem tradução pronta fica no idioma padrão (nunca espaço vazio).
 * Links/mídia/IDs são os mesmos objetos/valores — só texto muda.
 */
export function applyTranslations(config: PresellConfig, lang: PageLang): PresellConfig {
  const i18n = config.i18n;
  if (!i18n?.enabled || lang === i18n.defaultLang) return config;
  const table = i18n.translations?.[lang] ?? {};
  const fallbackTable = i18n.fallbackLang !== lang ? i18n.translations?.[i18n.fallbackLang] ?? {} : {};
  const tr = (text: string | undefined): string => {
    const value = (text ?? "").trim();
    if (!value || !/\p{L}/u.test(value)) return text ?? "";
    const hash = textHash(value);
    return table[hash]?.text || fallbackTable[hash]?.text || text || "";
  };
  const clone: PresellConfig = JSON.parse(JSON.stringify(config)) as PresellConfig;
  clone.profile.name = tr(clone.profile.name);
  clone.profile.subtitle = tr(clone.profile.subtitle);
  clone.profile.description = tr(clone.profile.description);
  clone.profile.status = tr(clone.profile.status);
  clone.profile.helper = tr(clone.profile.helper);
  clone.profile.footer = tr(clone.profile.footer);
  clone.sectionTitles.highlights = tr(clone.sectionTitles.highlights);
  clone.leadCapture.title = tr(clone.leadCapture.title);
  clone.leadCapture.subtitle = tr(clone.leadCapture.subtitle);
  clone.leadCapture.buttonLabel = tr(clone.leadCapture.buttonLabel);
  clone.leadCapture.successMessage = tr(clone.leadCapture.successMessage);
  clone.abTest.variantBTitle = tr(clone.abTest.variantBTitle);
  clone.socials.forEach(item => { item.label = tr(item.label); });
  clone.buttons.forEach(item => {
    item.title = tr(item.title);
    item.description = tr(item.description);
    item.whatsappMessage = tr(item.whatsappMessage);
  });
  clone.highlights.forEach(item => {
    item.title = tr(item.title);
    item.category = tr(item.category);
    item.description = tr(item.description);
    item.label = tr(item.label);
    item.lockText = tr(item.lockText);
  });
  (clone.blocks ?? []).forEach(block => {
    block.title = tr(block.title);
    block.subtitle = tr(block.subtitle);
    block.text = tr(block.text);
    block.buttonLabel = tr(block.buttonLabel);
    block.expiredText = tr(block.expiredText);
    block.items.forEach(item => {
      item.name = tr(item.name);
      item.text = tr(item.text);
      item.badge = tr(item.badge);
      item.question = tr(item.question);
      item.answer = tr(item.answer);
    });
  });
  return clone;
}

/** Textos ainda sem tradução automática/manual para o idioma. */
export function missingTranslations(config: PresellConfig, lang: PageLang): TranslatableText[] {
  if (lang === config.i18n.defaultLang) return [];
  const table = config.i18n.translations?.[lang] ?? {};
  return collectTranslatableTexts(config).filter(item => !table[item.hash]?.text);
}

/** Textos fixos do sistema (não são copy do admin): dicionário próprio. */
export const SYSTEM_STRINGS: Record<PageLang, {
  ageTitle: string; ageText: string; ageButton: string;
  leadName: string; leadNamePlaceholder: string; leadSending: string;
  featured: string; copied: string; passwordTitle: string; passwordText: string;
  passwordWrong: string; passwordButton: string; blocked: string;
}> = {
  "pt-BR": { ageTitle: "Conteúdo para maiores de 18 anos", ageText: "Confirme sua idade para continuar.", ageButton: "Tenho +18 anos", leadName: "Nome", leadNamePlaceholder: "Seu nome", leadSending: "Enviando…", featured: "DESTAQUE", copied: "Texto copiado.", passwordTitle: "Página protegida", passwordText: "Digite a senha para continuar.", passwordWrong: "Senha incorreta.", passwordButton: "Entrar", blocked: "Página indisponível." },
  es: { ageTitle: "Contenido para mayores de 18 años", ageText: "Confirma tu edad para continuar.", ageButton: "Tengo +18 años", leadName: "Nombre", leadNamePlaceholder: "Tu nombre", leadSending: "Enviando…", featured: "DESTACADO", copied: "Texto copiado.", passwordTitle: "Página protegida", passwordText: "Escribe la contraseña para continuar.", passwordWrong: "Contraseña incorrecta.", passwordButton: "Entrar", blocked: "Página no disponible." },
  en: { ageTitle: "Content for ages 18 and over", ageText: "Confirm your age to continue.", ageButton: "I am 18 or older", leadName: "Name", leadNamePlaceholder: "Your name", leadSending: "Sending…", featured: "FEATURED", copied: "Text copied.", passwordTitle: "Protected page", passwordText: "Enter the password to continue.", passwordWrong: "Incorrect password.", passwordButton: "Enter", blocked: "Page unavailable." },
  "pt-PT": { ageTitle: "Conteúdo para maiores de 18 anos", ageText: "Confirme a sua idade para continuar.", ageButton: "Tenho +18 anos", leadName: "Nome", leadNamePlaceholder: "O seu nome", leadSending: "A enviar…", featured: "DESTAQUE", copied: "Texto copiado.", passwordTitle: "Página protegida", passwordText: "Introduza a palavra-passe para continuar.", passwordWrong: "Palavra-passe incorreta.", passwordButton: "Entrar", blocked: "Página indisponível." },
  fr: { ageTitle: "Contenu réservé aux plus de 18 ans", ageText: "Confirmez votre âge pour continuer.", ageButton: "J'ai 18 ans ou plus", leadName: "Nom", leadNamePlaceholder: "Votre nom", leadSending: "Envoi…", featured: "À LA UNE", copied: "Texte copié.", passwordTitle: "Page protégée", passwordText: "Entrez le mot de passe pour continuer.", passwordWrong: "Mot de passe incorrect.", passwordButton: "Entrar", blocked: "Page indisponible." },
  de: { ageTitle: "Inhalte ab 18 Jahren", ageText: "Bestätige dein Alter, um fortzufahren.", ageButton: "Ich bin über 18", leadName: "Name", leadNamePlaceholder: "Dein Name", leadSending: "Senden…", featured: "TOP", copied: "Text kopiert.", passwordTitle: "Geschützte Seite", passwordText: "Gib das Passwort ein, um fortzufahren.", passwordWrong: "Falsches Passwort.", passwordButton: "Betreten", blocked: "Seite nicht verfügbar." },
  it: { ageTitle: "Contenuti per maggiori di 18 anni", ageText: "Conferma la tua età per continuare.", ageButton: "Ho più di 18 anni", leadName: "Nome", leadNamePlaceholder: "Il tuo nome", leadSending: "Invio…", featured: "IN EVIDENZA", copied: "Testo copiato.", passwordTitle: "Pagina protetta", passwordText: "Inserisci la password per continuare.", passwordWrong: "Password errata.", passwordButton: "Entra", blocked: "Pagina non disponibile." },
};
