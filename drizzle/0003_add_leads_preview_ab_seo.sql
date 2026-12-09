--> statement-breakpoint
CREATE TABLE `presell_leads` (
	`id` varchar(36) NOT NULL,
	`pageId` varchar(36) NOT NULL,
	`name` varchar(160) NOT NULL,
	`whatsapp` varchar(32) NOT NULL,
	`createdAt` timestamp DEFAULT (now()) NOT NULL,
	CONSTRAINT `presell_leads_id` PRIMARY KEY(`id`),
	CONSTRAINT `presell_leads_pageId_presell_pages_id_fk` FOREIGN KEY (`pageId`) REFERENCES `presell_pages`(`id`) ON DELETE CASCADE ON UPDATE NO ACTION
);
--> statement-breakpoint
CREATE INDEX `presell_leads_page_created_idx` ON `presell_leads` (`pageId`,`createdAt`);
--> statement-breakpoint
CREATE TABLE `presell_preview_tokens` (
	`id` varchar(36) NOT NULL,
	`pageId` varchar(36) NOT NULL,
	`tokenHash` varchar(128) NOT NULL,
	`expiresAt` timestamp NOT NULL,
	`revokedAt` timestamp,
	`createdAt` timestamp DEFAULT (now()) NOT NULL,
	CONSTRAINT `presell_preview_tokens_id` PRIMARY KEY(`id`),
	CONSTRAINT `presell_preview_tokens_tokenHash_unique` UNIQUE(`tokenHash`),
	CONSTRAINT `presell_preview_tokens_pageId_presell_pages_id_fk` FOREIGN KEY (`pageId`) REFERENCES `presell_pages`(`id`) ON DELETE CASCADE ON UPDATE NO ACTION
);
--> statement-breakpoint
CREATE INDEX `presell_preview_tokens_page_created_idx` ON `presell_preview_tokens` (`pageId`,`createdAt`);
--> statement-breakpoint
ALTER TABLE `presell_pages` ADD COLUMN `customDomain` varchar(255);
--> statement-breakpoint
ALTER TABLE `presell_analytics_events` ADD COLUMN `variant` varchar(2);
--> statement-breakpoint
ALTER TABLE `presell_analytics_events` ADD COLUMN `source` varchar(32);
