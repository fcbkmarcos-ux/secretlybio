import { relations } from "drizzle-orm";
import { presellAnalyticsEvents, presellHistory, presellImages, presellLeads, presellPages, presellPreviewTokens, users } from "./schema";

export const usersRelations = relations(users, ({ many }) => ({
  presellPages: many(presellPages),
  presellHistory: many(presellHistory),
}));

export const presellPagesRelations = relations(presellPages, ({ one, many }) => ({
  owner: one(users, { fields: [presellPages.ownerId], references: [users.id] }),
  images: many(presellImages),
  history: many(presellHistory),
  analyticsEvents: many(presellAnalyticsEvents),
  leads: many(presellLeads),
  previewTokens: many(presellPreviewTokens),
}));

export const presellImagesRelations = relations(presellImages, ({ one }) => ({
  page: one(presellPages, { fields: [presellImages.pageId], references: [presellPages.id] }),
}));

export const presellHistoryRelations = relations(presellHistory, ({ one }) => ({
  page: one(presellPages, { fields: [presellHistory.pageId], references: [presellPages.id] }),
  user: one(users, { fields: [presellHistory.userId], references: [users.id] }),
}));

export const presellAnalyticsEventsRelations = relations(presellAnalyticsEvents, ({ one }) => ({
  page: one(presellPages, { fields: [presellAnalyticsEvents.pageId], references: [presellPages.id] }),
}));

export const presellLeadsRelations = relations(presellLeads, ({ one }) => ({
  page: one(presellPages, { fields: [presellLeads.pageId], references: [presellPages.id] }),
}));

export const presellPreviewTokensRelations = relations(presellPreviewTokens, ({ one }) => ({
  page: one(presellPages, { fields: [presellPreviewTokens.pageId], references: [presellPages.id] }),
}));
