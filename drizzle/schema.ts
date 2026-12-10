import { index, int, json, mysqlEnum, mysqlTable, text, timestamp, uniqueIndex, varchar } from "drizzle-orm/mysql-core";
import type { PresellConfig } from "../shared/presell";

/** Core user table. Login é local (email + senha, hash scrypt em passwordHash). */
export const users = mysqlTable("users", {
  id: int("id").autoincrement().primaryKey(),
  openId: varchar("openId", { length: 64 }).notNull().unique(),
  name: text("name"),
  email: varchar("email", { length: 320 }),
  passwordHash: varchar("passwordHash", { length: 255 }),
  loginMethod: varchar("loginMethod", { length: 64 }),
  role: mysqlEnum("role", ["user", "admin"]).default("user").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
  lastSignedIn: timestamp("lastSignedIn").defaultNow().notNull(),
});

/** Each row is an independently editable/public presell owned by one application user. */
export const presellPages = mysqlTable("presell_pages", {
  id: varchar("id", { length: 36 }).primaryKey(),
  ownerId: int("ownerId").notNull().references(() => users.id, { onDelete: "cascade" }),
  name: varchar("name", { length: 160 }).notNull(),
  slug: varchar("slug", { length: 120 }).notNull(),
  /** Domínio próprio opcional (ex.: links.meudominio.com). Vazio = /p/:slug. */
  customDomain: varchar("customDomain", { length: 255 }),
  status: mysqlEnum("status", ["draft", "published"]).default("draft").notNull(),
  draftConfig: json("draftConfig").$type<PresellConfig>().notNull(),
  publishedConfig: json("publishedConfig").$type<PresellConfig>(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
  publishedAt: timestamp("publishedAt"),
}, table => [
  uniqueIndex("presell_pages_slug_uq").on(table.slug),
  index("presell_pages_owner_updated_idx").on(table.ownerId, table.updatedAt),
  index("presell_pages_owner_status_idx").on(table.ownerId, table.status),
]);

/** Application-side asset index; physical objects are soft-deleted because runtime storage has no delete API. */
export const presellImages = mysqlTable("presell_images", {
  id: varchar("id", { length: 36 }).primaryKey(),
  pageId: varchar("pageId", { length: 36 }).notNull().references(() => presellPages.id, { onDelete: "cascade" }),
  storageKey: varchar("storageKey", { length: 512 }).notNull(),
  imageUrl: varchar("imageUrl", { length: 2048 }).notNull(),
  fileName: varchar("fileName", { length: 255 }).notNull(),
  mimeType: varchar("mimeType", { length: 80 }).notNull(),
  fileSize: int("fileSize").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
}, table => [
  index("presell_images_page_created_idx").on(table.pageId, table.createdAt),
  index("presell_images_storage_key_idx").on(table.storageKey),
]);

/** Snapshots are always scoped to both an owned page and the user who created them. */
export const presellHistory = mysqlTable("presell_history", {
  id: varchar("id", { length: 36 }).primaryKey(),
  pageId: varchar("pageId", { length: 36 }).notNull().references(() => presellPages.id, { onDelete: "cascade" }),
  userId: int("userId").notNull().references(() => users.id, { onDelete: "cascade" }),
  changeType: mysqlEnum("changeType", ["save", "publish", "unpublish", "restore", "import"]).default("save").notNull(),
  configurationSnapshot: json("configurationSnapshot").$type<PresellConfig>().notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
}, table => [
  index("presell_history_page_created_idx").on(table.pageId, table.createdAt),
  index("presell_history_user_created_idx").on(table.userId, table.createdAt),
]);

export type User = typeof users.$inferSelect;
export type InsertUser = typeof users.$inferInsert;
export type PresellPage = typeof presellPages.$inferSelect;
export type PresellImage = typeof presellImages.$inferSelect;
export type PresellHistory = typeof presellHistory.$inferSelect;


/**
 * Leads capturados na página pública — só o que o visitante digitou
 * (nome + WhatsApp). NENHUM IP, fingerprint, cookie ou dado além do
 * formulário é coletado. Leads NUNCA são copiados na duplicação.
 */
export const presellLeads = mysqlTable("presell_leads", {
  id: varchar("id", { length: 36 }).primaryKey(),
  pageId: varchar("pageId", { length: 36 }).notNull().references(() => presellPages.id, { onDelete: "cascade" }),
  name: varchar("name", { length: 160 }).notNull(),
  whatsapp: varchar("whatsapp", { length: 32 }).notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
}, table => [
  index("presell_leads_page_created_idx").on(table.pageId, table.createdAt),
]);

export type PresellLead = typeof presellLeads.$inferSelect;

/**
 * Tokens de prévia compartilhável do rascunho: link direto, sem login.
 * O token é aleatório e não adivinhável; só o hash é guardado. Expira
 * (padrão 72h, configurável) e pode ser revogado. Revogar/expirar não
 * afeta a página pública nem o painel.
 */
export const presellPreviewTokens = mysqlTable("presell_preview_tokens", {
  id: varchar("id", { length: 36 }).primaryKey(),
  pageId: varchar("pageId", { length: 36 }).notNull().references(() => presellPages.id, { onDelete: "cascade" }),
  tokenHash: varchar("tokenHash", { length: 128 }).notNull().unique(),
  expiresAt: timestamp("expiresAt").notNull(),
  revokedAt: timestamp("revokedAt"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
}, table => [
  index("presell_preview_tokens_page_created_idx").on(table.pageId, table.createdAt),
]);

export type PresellPreviewToken = typeof presellPreviewTokens.$inferSelect;

/**
 * Analytics de páginas públicas — eventos agregados, sem dados pessoais.
 * Um evento por visualização de página pública ou clique em botão, rede
 * social ou destaque. NÃO coletamos IP, fingerprint, cookies de
 * rastreamento nem identificadores de visitante: `referrer` guarda só a
 * origem (esquema + host) e `userAgent` guarda só a categoria resumida
 * ("mobile" | "desktop" | "bot" | "unknown"). Humanos e crawlers veem o
 * mesmo conteúdo; o rastreamento é só telemetria agregada para o dono.
 */
export const presellAnalyticsEvents = mysqlTable("presell_analytics_events", {
  id: varchar("id", { length: 36 }).primaryKey(),
  pageId: varchar("pageId", { length: 36 }).notNull().references(() => presellPages.id, { onDelete: "cascade" }),
  eventType: mysqlEnum("eventType", ["view", "button_click", "social_click", "highlight_click"]).notNull(),
  /** Id do elemento clicado (buttonId/socialId/highlightId); null em views. */
  elementId: varchar("elementId", { length: 80 }),
  /** Só a origem do referrer (ex.: https://instagram.com), sem caminho/query. */
  referrer: varchar("referrer", { length: 255 }),
  /** Categoria resumida do user-agent, nunca o valor bruto. */
  userAgent: varchar("userAgent", { length: 32 }),
  /** Variante do teste A/B do botão principal ("a" | "b"); null quando A/B desligado. */
  variant: varchar("variant", { length: 2 }),
  /** Origem UTM do clique/view (instagram, tiktok, whatsapp, ...); null quando desconhecida. */
  source: varchar("source", { length: 32 }),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
}, table => [
  index("presell_analytics_page_created_idx").on(table.pageId, table.createdAt),
  index("presell_analytics_page_type_created_idx").on(table.pageId, table.eventType, table.createdAt),
]);

export type PresellAnalyticsEvent = typeof presellAnalyticsEvents.$inferSelect;
export type AnalyticsEventType = PresellAnalyticsEvent["eventType"];
