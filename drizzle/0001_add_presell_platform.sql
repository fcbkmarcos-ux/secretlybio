CREATE TABLE `presell_history` (
	`id` varchar(36) NOT NULL,
	`pageId` varchar(36) NOT NULL,
	`userId` int NOT NULL,
	`changeType` enum('save','publish','unpublish','restore','import') NOT NULL DEFAULT 'save',
	`configurationSnapshot` json NOT NULL,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `presell_history_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `presell_images` (
	`id` varchar(36) NOT NULL,
	`pageId` varchar(36) NOT NULL,
	`storageKey` varchar(512) NOT NULL,
	`imageUrl` varchar(2048) NOT NULL,
	`fileName` varchar(255) NOT NULL,
	`mimeType` varchar(80) NOT NULL,
	`fileSize` int NOT NULL,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `presell_images_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `presell_pages` (
	`id` varchar(36) NOT NULL,
	`ownerId` int NOT NULL,
	`name` varchar(160) NOT NULL,
	`slug` varchar(120) NOT NULL,
	`status` enum('draft','published') NOT NULL DEFAULT 'draft',
	`draftConfig` json NOT NULL,
	`publishedConfig` json,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	`publishedAt` timestamp,
	CONSTRAINT `presell_pages_id` PRIMARY KEY(`id`),
	CONSTRAINT `presell_pages_slug_uq` UNIQUE(`slug`)
);
--> statement-breakpoint
ALTER TABLE `presell_history` ADD CONSTRAINT `presell_history_pageId_presell_pages_id_fk` FOREIGN KEY (`pageId`) REFERENCES `presell_pages`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `presell_history` ADD CONSTRAINT `presell_history_userId_users_id_fk` FOREIGN KEY (`userId`) REFERENCES `users`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `presell_images` ADD CONSTRAINT `presell_images_pageId_presell_pages_id_fk` FOREIGN KEY (`pageId`) REFERENCES `presell_pages`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `presell_pages` ADD CONSTRAINT `presell_pages_ownerId_users_id_fk` FOREIGN KEY (`ownerId`) REFERENCES `users`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `presell_history_page_created_idx` ON `presell_history` (`pageId`,`createdAt`);--> statement-breakpoint
CREATE INDEX `presell_history_user_created_idx` ON `presell_history` (`userId`,`createdAt`);--> statement-breakpoint
CREATE INDEX `presell_images_page_created_idx` ON `presell_images` (`pageId`,`createdAt`);--> statement-breakpoint
CREATE INDEX `presell_images_storage_key_idx` ON `presell_images` (`storageKey`);--> statement-breakpoint
CREATE INDEX `presell_pages_owner_updated_idx` ON `presell_pages` (`ownerId`,`updatedAt`);--> statement-breakpoint
CREATE INDEX `presell_pages_owner_status_idx` ON `presell_pages` (`ownerId`,`status`);
