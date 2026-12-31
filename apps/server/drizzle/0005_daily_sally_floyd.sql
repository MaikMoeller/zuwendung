CREATE TABLE `calendar_event` (
	`uid` text PRIMARY KEY NOT NULL,
	`fingerprint` text
);
--> statement-breakpoint
CREATE TABLE `calendar_state` (
	`id` integer PRIMARY KEY NOT NULL,
	`target` text NOT NULL,
	`retry_at` integer DEFAULT 0 NOT NULL,
	`failures` integer DEFAULT 0 NOT NULL,
	`owner` text,
	`lease_until` integer DEFAULT 0 NOT NULL,
	CONSTRAINT "only_one_calendar" CHECK("calendar_state"."id" = 1)
);
--> statement-breakpoint
CREATE TABLE `case_assignee` (
	`akte_id` text PRIMARY KEY NOT NULL,
	`assignee_id` text,
	FOREIGN KEY (`akte_id`) REFERENCES `akte`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`assignee_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE TABLE `deadline_entry` (
	`id` text PRIMARY KEY NOT NULL,
	`akte_id` text NOT NULL,
	`kind` text NOT NULL,
	`title` text NOT NULL,
	`due` text,
	`note` text NOT NULL,
	`assignee_id` text,
	`done_at` integer,
	`done_by` text,
	`version` integer DEFAULT 1 NOT NULL,
	FOREIGN KEY (`akte_id`) REFERENCES `akte`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`assignee_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE set null,
	CONSTRAINT "deadline_entry_kind" CHECK("deadline_entry"."kind" IN ('frist', 'aufgabe')),
	CONSTRAINT "deadline_entry_due" CHECK(("deadline_entry"."kind" = 'aufgabe' AND "deadline_entry"."due" IS NULL) OR
    (length("deadline_entry"."due") = 10 AND date("deadline_entry"."due", '+0 days') IS "deadline_entry"."due" AND "deadline_entry"."due" IS NOT NULL)),
	CONSTRAINT "deadline_entry_done" CHECK(("deadline_entry"."done_at" IS NULL) = ("deadline_entry"."done_by" IS NULL))
);
--> statement-breakpoint
CREATE INDEX `deadline_entry_case` ON `deadline_entry` (`akte_id`);--> statement-breakpoint
CREATE TABLE `deadline_shift` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`key` text NOT NULL,
	`akte_id` text NOT NULL,
	`kind` text NOT NULL,
	`title` text,
	`old_due` text,
	`new_due` text,
	`assignee_id` text,
	`mail_id` text,
	`suppressed` integer DEFAULT false NOT NULL,
	FOREIGN KEY (`akte_id`) REFERENCES `akte`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`assignee_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`mail_id`) REFERENCES `reminder_mail`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `deadline_shift_key` ON `deadline_shift` (`key`);--> statement-breakpoint
CREATE INDEX `deadline_shift_mail` ON `deadline_shift` (`mail_id`);--> statement-breakpoint
CREATE TABLE `grant_notice` (
	`akte_id` text PRIMARY KEY NOT NULL,
	`version` integer NOT NULL,
	`granted_cents` integer,
	`date` text,
	`reference` text,
	`period_from` text,
	`period_to` text,
	`file_name` text,
	`file_type` text,
	`file_content` blob,
	FOREIGN KEY (`akte_id`) REFERENCES `akte`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "grant_notice_period" CHECK("grant_notice"."period_from" <= "grant_notice"."period_to"),
	CONSTRAINT "grant_notice_cents" CHECK("grant_notice"."granted_cents" IS NULL OR
    (typeof("grant_notice"."granted_cents") = 'integer' AND "grant_notice"."granted_cents" BETWEEN 0 AND 9007199254740991)),
	CONSTRAINT "grant_notice_file" CHECK(("grant_notice"."file_name" IS NULL) = ("grant_notice"."file_type" IS NULL)
    AND ("grant_notice"."file_type" IS NULL) = ("grant_notice"."file_content" IS NULL)
    AND length("grant_notice"."file_content") BETWEEN 1 AND 10000000)
);
--> statement-breakpoint
CREATE TABLE `reminder_mail` (
	`id` text PRIMARY KEY NOT NULL,
	`kind` text NOT NULL,
	`period` text NOT NULL,
	`status` text NOT NULL,
	`subject` text NOT NULL,
	`body` text NOT NULL,
	`created_at` integer NOT NULL,
	`retry_at` integer NOT NULL,
	`sent_at` integer
);
--> statement-breakpoint
CREATE INDEX `reminder_mail_outbox` ON `reminder_mail` (`status`,`retry_at`);--> statement-breakpoint
CREATE TABLE `reminder_mark` (
	`key` text PRIMARY KEY NOT NULL,
	`mail_id` text NOT NULL,
	FOREIGN KEY (`mail_id`) REFERENCES `reminder_mail`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `reminder_mark_mail` ON `reminder_mark` (`mail_id`);--> statement-breakpoint
CREATE TABLE `reminder_run` (
	`kind` text NOT NULL,
	`period` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `reminder_run_kind_period_unique` ON `reminder_run` (`kind`,`period`);