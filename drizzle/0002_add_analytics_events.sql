CREATE TABLE `presell_analytics_events` (
	`id` varchar(36) NOT NULL,
	`pageId` varchar(36) NOT NULL,
	`eventType` enum('view','button_click','social_click','highlight_click') NOT NULL,
	`elementId` varchar(80),
	`referrer` varchar(255),
	`userAgent` varchar(32),
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `presell_analytics_events_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
ALTER TABLE `presell_analytics_events` ADD CONSTRAINT `presell_analytics_events_pageId_presell_pages_id_fk` FOREIGN KEY (`pageId`) REFERENCES `presell_pages`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `presell_analytics_page_created_idx` ON `presell_analytics_events` (`pageId`,`createdAt`);--> statement-breakpoint
CREATE INDEX `presell_analytics_page_type_created_idx` ON `presell_analytics_events` (`pageId`,`eventType`,`createdAt`);