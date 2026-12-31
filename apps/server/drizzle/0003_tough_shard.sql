CREATE TABLE `mcp_access` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`right` text NOT NULL,
	`person_id` text NOT NULL,
	`hash` text NOT NULL,
	`display` text NOT NULL,
	`created_at` integer NOT NULL,
	`expires_at` integer NOT NULL,
	`last_used_at` integer,
	FOREIGN KEY (`person_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "mcp_access_right" CHECK("mcp_access"."right" IN ('suche', 'schreiben'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `mcp_access_hash_unique` ON `mcp_access` (`hash`);