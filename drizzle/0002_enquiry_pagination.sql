CREATE INDEX IF NOT EXISTS `requests_created_id` ON `requests` (`created`,`id`);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `requests_status_created_id` ON `requests` (`status`,`created`,`id`);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `requests_user_created_id` ON `requests` (`user_id`,`created`,`id`);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `requests_user_status_created_id` ON `requests` (`user_id`,`status`,`created`,`id`);