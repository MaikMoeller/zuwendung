CREATE TABLE `akte` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`treffer_id` text,
	`status` text DEFAULT 'entwurf' NOT NULL,
	FOREIGN KEY (`treffer_id`) REFERENCES `treffer`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "akte_status" CHECK("akte"."status" IN ('entwurf', 'eingereicht', 'bewilligt', 'abgelehnt', 'abgeschlossen'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `akte_treffer_id_unique` ON `akte` (`treffer_id`);--> statement-breakpoint
CREATE TABLE `club` (
	`id` integer PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	CONSTRAINT "only_one_club" CHECK("club"."id" = 1)
);
--> statement-breakpoint
CREATE TABLE `invitation` (
	`hash` text PRIMARY KEY NOT NULL,
	`created_by` text NOT NULL,
	`expires_at` integer NOT NULL,
	`used_at` integer,
	FOREIGN KEY (`created_by`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `protokoll` (
	`id` text PRIMARY KEY NOT NULL,
	`actor` text NOT NULL,
	`actor_name` text NOT NULL,
	`timestamp` integer NOT NULL,
	`action` text NOT NULL,
	`subject` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `treffer` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`giver` text NOT NULL,
	`kind` text NOT NULL,
	`source_url` text NOT NULL,
	`checked_at` integer NOT NULL,
	`deadline_state` text DEFAULT 'unklar' NOT NULL,
	`deadline` text,
	`amount_state` text DEFAULT 'unklar' NOT NULL,
	`amount_cents` integer,
	`rationale` text NOT NULL,
	`status` text DEFAULT 'neu' NOT NULL,
	`rejection_reason` text,
	CONSTRAINT "treffer_deadline" CHECK(("treffer"."deadline_state" = 'bekannt' AND "treffer"."deadline" IS NOT NULL
    AND date("treffer"."deadline") IS "treffer"."deadline")
    OR ("treffer"."deadline_state" IN ('unklar', 'laufend') AND "treffer"."deadline" IS NULL)),
	CONSTRAINT "treffer_amount" CHECK(("treffer"."amount_state" = 'bekannt' AND typeof("treffer"."amount_cents") = 'integer'
    AND "treffer"."amount_cents" BETWEEN 0 AND 9007199254740991)
    OR ("treffer"."amount_state" = 'unklar' AND "treffer"."amount_cents" IS NULL)),
	CONSTRAINT "treffer_status" CHECK("treffer"."status" IN ('neu', 'verfolgt', 'abgelehnt')),
	CONSTRAINT "treffer_rejection" CHECK(("treffer"."status" = 'abgelehnt' AND "treffer"."rejection_reason" IS NOT NULL
    AND length(trim("treffer"."rejection_reason")) > 0) OR ("treffer"."status" != 'abgelehnt' AND "treffer"."rejection_reason" IS NULL))
);
--> statement-breakpoint
CREATE TABLE `account` (
	`id` text PRIMARY KEY NOT NULL,
	`account_id` text NOT NULL,
	`provider_id` text NOT NULL,
	`user_id` text NOT NULL,
	`access_token` text,
	`refresh_token` text,
	`id_token` text,
	`access_token_expires_at` integer,
	`refresh_token_expires_at` integer,
	`scope` text,
	`password` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `passkey` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text,
	`public_key` text NOT NULL,
	`user_id` text NOT NULL,
	`credential_id` text NOT NULL,
	`counter` integer NOT NULL,
	`device_type` text NOT NULL,
	`backed_up` integer NOT NULL,
	`transports` text,
	`created_at` integer,
	`aaguid` text,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `passkey_credential_id_unique` ON `passkey` (`credential_id`);--> statement-breakpoint
CREATE TABLE `session` (
	`id` text PRIMARY KEY NOT NULL,
	`expires_at` integer NOT NULL,
	`token` text NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`ip_address` text,
	`user_agent` text,
	`user_id` text NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `session_token_unique` ON `session` (`token`);--> statement-breakpoint
CREATE TABLE `user` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`email` text NOT NULL,
	`email_verified` integer NOT NULL,
	`image` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `user_email_unique` ON `user` (`email`);--> statement-breakpoint
CREATE TABLE `verification` (
	`id` text PRIMARY KEY NOT NULL,
	`identifier` text NOT NULL,
	`value` text NOT NULL,
	`expires_at` integer NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
