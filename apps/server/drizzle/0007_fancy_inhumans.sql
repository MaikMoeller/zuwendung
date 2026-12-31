CREATE TABLE `giver` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`focus` text DEFAULT '' NOT NULL,
	`region` text DEFAULT '' NOT NULL,
	`sources` text DEFAULT '[]' NOT NULL,
	`persons` text DEFAULT '[]' NOT NULL,
	`contacts` text DEFAULT '[]' NOT NULL,
	`version` integer DEFAULT 1 NOT NULL,
	CONSTRAINT "giver_json" CHECK(json_valid("giver"."sources") AND json_valid("giver"."persons") AND json_valid("giver"."contacts"))
);
--> statement-breakpoint
CREATE TABLE `giver_alias` (
	`key` text PRIMARY KEY NOT NULL,
	`giver_id` text NOT NULL,
	`name` text NOT NULL,
	FOREIGN KEY (`giver_id`) REFERENCES `giver`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `giver_alias_giver` ON `giver_alias` (`giver_id`);--> statement-breakpoint
CREATE TABLE `idea` (
	`id` text PRIMARY KEY NOT NULL,
	`title` text NOT NULL,
	`problem` text DEFAULT '' NOT NULL,
	`goal` text DEFAULT '' NOT NULL,
	`audience` text DEFAULT '' NOT NULL,
	`measures` text DEFAULT '' NOT NULL,
	`location` text DEFAULT '' NOT NULL,
	`period` text DEFAULT '' NOT NULL,
	`purposes` text DEFAULT '' NOT NULL,
	`total_cost_cents` integer,
	`funding_need_cents` integer,
	`released` text DEFAULT '{}' NOT NULL,
	`version` integer DEFAULT 1 NOT NULL,
	`content_version` integer DEFAULT 1 NOT NULL,
	`archived_at` integer,
	CONSTRAINT "idea_title" CHECK(length(trim("idea"."title")) > 0),
	CONSTRAINT "idea_released" CHECK(json_valid("idea"."released")),
	CONSTRAINT "idea_cents" CHECK(("idea"."total_cost_cents" IS NULL OR (typeof("idea"."total_cost_cents") = 'integer' AND "idea"."total_cost_cents" >= 0))
    AND ("idea"."funding_need_cents" IS NULL OR (typeof("idea"."funding_need_cents") = 'integer' AND "idea"."funding_need_cents" >= 0)))
);
--> statement-breakpoint
CREATE TABLE `assessment` (
	`id` text PRIMARY KEY NOT NULL,
	`condition_id` text NOT NULL,
	`condition_kind` text NOT NULL,
	`idea_id` text,
	`rating` text NOT NULL,
	`reason` text NOT NULL,
	`state` text NOT NULL,
	`condition_version` integer NOT NULL,
	`subject_version` integer NOT NULL,
	`author_name` text NOT NULL,
	`access_name` text,
	`assessed_at` integer NOT NULL,
	`version` integer DEFAULT 1 NOT NULL,
	FOREIGN KEY (`idea_id`) REFERENCES `idea`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`condition_id`,`condition_kind`) REFERENCES `condition`(`id`,`kind`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "assessment_subject" CHECK(("assessment"."condition_kind" = 'verein') = ("assessment"."idea_id" IS NULL)),
	CONSTRAINT "assessment_rating" CHECK("assessment"."rating" IN ('erfuellt', 'unklar', 'nicht_erfuellt')),
	CONSTRAINT "assessment_state" CHECK("assessment"."state" IN ('vorschlag', 'bestaetigt'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `assessment_club` ON `assessment` (`condition_id`,`state`) WHERE "assessment"."idea_id" IS NULL;--> statement-breakpoint
CREATE UNIQUE INDEX `assessment_idea` ON `assessment` (`condition_id`,`idea_id`,`state`) WHERE "assessment"."idea_id" IS NOT NULL;--> statement-breakpoint
CREATE TABLE `charity_proof` (
	`file_id` text PRIMARY KEY NOT NULL,
	FOREIGN KEY (`file_id`) REFERENCES `application_file`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `condition` (
	`id` text PRIMARY KEY NOT NULL,
	`treffer_id` text NOT NULL,
	`kind` text NOT NULL,
	`text` text NOT NULL,
	`source` text NOT NULL,
	`state` text NOT NULL,
	`access_name` text,
	`version` integer DEFAULT 1 NOT NULL,
	`content_version` integer DEFAULT 1 NOT NULL,
	FOREIGN KEY (`treffer_id`) REFERENCES `treffer`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "condition_kind" CHECK("condition"."kind" IN ('verein', 'projekt')),
	CONSTRAINT "condition_state" CHECK("condition"."state" IN ('vorschlag', 'bestaetigt')),
	CONSTRAINT "condition_source" CHECK(length(trim("condition"."source")) > 0)
);
--> statement-breakpoint
CREATE INDEX `condition_treffer` ON `condition` (`treffer_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `condition_id_kind` ON `condition` (`id`,`kind`);--> statement-breakpoint
CREATE TABLE `obligation_match` (
	`akte_id` text NOT NULL,
	`program_obligation_id` text NOT NULL,
	`decision` text NOT NULL,
	`reason` text,
	`obligation_id` text,
	`decided_by` text NOT NULL,
	`decided_at` integer NOT NULL,
	PRIMARY KEY(`akte_id`, `program_obligation_id`),
	FOREIGN KEY (`akte_id`) REFERENCES `akte`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`program_obligation_id`) REFERENCES `program_obligation`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`obligation_id`) REFERENCES `obligation`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "obligation_match_decision" CHECK("obligation_match"."decision" IN ('uebernommen', 'geaendert', 'verworfen')
    AND ("obligation_match"."decision" = 'verworfen') = ("obligation_match"."obligation_id" IS NULL)
    AND ("obligation_match"."decision" != 'verworfen' OR length(trim(coalesce("obligation_match"."reason", ''))) > 0))
);
--> statement-breakpoint
CREATE TABLE `profile_field` (
	`field` text PRIMARY KEY NOT NULL,
	`text` text DEFAULT '' NOT NULL,
	`released` integer DEFAULT false NOT NULL,
	`version` integer DEFAULT 1 NOT NULL,
	CONSTRAINT "profile_field_release" CHECK("profile_field"."released" = 0 OR length(trim("profile_field"."text")) > 0)
);
--> statement-breakpoint
CREATE TABLE `profile_state` (
	`id` integer PRIMARY KEY NOT NULL,
	`version` integer DEFAULT 1 NOT NULL,
	`pending_purposes` text DEFAULT '' NOT NULL,
	`pending_version` integer DEFAULT 1 NOT NULL,
	`purposes_registered_on` text,
	CONSTRAINT "profile_state_single" CHECK("profile_state"."id" = 1)
);
--> statement-breakpoint
CREATE TABLE `program_document` (
	`id` text PRIMARY KEY NOT NULL,
	`treffer_id` text NOT NULL,
	`name` text NOT NULL,
	`source` text NOT NULL,
	`file_id` text,
	`version` integer DEFAULT 1 NOT NULL,
	FOREIGN KEY (`treffer_id`) REFERENCES `treffer`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`file_id`) REFERENCES `application_file`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `program_document_treffer` ON `program_document` (`treffer_id`);--> statement-breakpoint
CREATE TABLE `program_obligation` (
	`id` text PRIMARY KEY NOT NULL,
	`treffer_id` text NOT NULL,
	`kind` text NOT NULL,
	`title` text NOT NULL,
	`timing` text NOT NULL,
	`source` text NOT NULL,
	`requirements` text DEFAULT '' NOT NULL,
	`include_receipts` integer DEFAULT false NOT NULL,
	`state` text NOT NULL,
	`access_name` text,
	`version` integer DEFAULT 1 NOT NULL,
	FOREIGN KEY (`treffer_id`) REFERENCES `treffer`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "program_obligation_kind" CHECK("program_obligation"."kind" IN ('zwischenbericht', 'abschlussbericht', 'verwendungsnachweis', 'sonstiges')),
	CONSTRAINT "program_obligation_state" CHECK("program_obligation"."state" IN ('vorschlag', 'bestaetigt'))
);
--> statement-breakpoint
CREATE INDEX `program_obligation_treffer` ON `program_obligation` (`treffer_id`);--> statement-breakpoint
CREATE TABLE `treffer_idea` (
	`treffer_id` text NOT NULL,
	`idea_id` text NOT NULL,
	PRIMARY KEY(`treffer_id`, `idea_id`),
	FOREIGN KEY (`treffer_id`) REFERENCES `treffer`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`idea_id`) REFERENCES `idea`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `treffer_priority` (
	`treffer_id` text NOT NULL,
	`state` text NOT NULL,
	`priority` text NOT NULL,
	`reason` text NOT NULL,
	`author_name` text NOT NULL,
	`access_name` text,
	`set_at` integer NOT NULL,
	`version` integer DEFAULT 1 NOT NULL,
	PRIMARY KEY(`treffer_id`, `state`),
	FOREIGN KEY (`treffer_id`) REFERENCES `treffer`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "treffer_priority_value" CHECK("treffer_priority"."priority" IN ('hoch', 'mittel', 'niedrig')),
	CONSTRAINT "treffer_priority_state" CHECK("treffer_priority"."state" IN ('vorschlag', 'bestaetigt'))
);
--> statement-breakpoint
DROP INDEX `akte_treffer_id_unique`;--> statement-breakpoint
ALTER TABLE `akte` ADD `giver_id` text REFERENCES giver(id);--> statement-breakpoint
ALTER TABLE `akte` ADD `idea_id` text REFERENCES idea(id);--> statement-breakpoint
ALTER TABLE `treffer` ADD `giver_id` text REFERENCES giver(id);--> statement-breakpoint
ALTER TABLE `treffer` ADD `funding_type` text;--> statement-breakpoint
ALTER TABLE `treffer` ADD `funding_rate` integer CONSTRAINT "treffer_funding_rate" CHECK(funding_rate IS NULL OR (typeof(funding_rate) = 'integer' AND funding_rate BETWEEN 0 AND 100));--> statement-breakpoint
ALTER TABLE `treffer` ADD `own_share` text;--> statement-breakpoint
ALTER TABLE `treffer` ADD `eligible_costs` text;--> statement-breakpoint
ALTER TABLE `treffer` ADD `early_start` text CONSTRAINT "treffer_early_start" CHECK(early_start IS NULL OR early_start IN ('ja', 'nein'));--> statement-breakpoint
ALTER TABLE `treffer` ADD `reporting_duties` text;--> statement-breakpoint
ALTER TABLE `treffer` ADD `effort` integer CONSTRAINT "treffer_effort" CHECK(effort IS NULL OR (typeof(effort) = 'integer' AND effort BETWEEN 1 AND 5));--> statement-breakpoint
ALTER TABLE `treffer` ADD `deadline_rule` text CONSTRAINT "treffer_deadline_rule" CHECK(deadline_rule IS NULL OR (deadline_rule IN ('jaehrlich', 'fenster') AND deadline_state = 'bekannt') OR (deadline_rule = 'pausiert' AND deadline_state = 'unklar'));--> statement-breakpoint
ALTER TABLE `treffer` ADD `deadline_from` text CONSTRAINT "treffer_deadline_from" CHECK(deadline_from IS NULL OR (deadline_rule IS 'fenster' AND length(deadline_from) = 10 AND date(deadline_from, '+0 days') IS deadline_from AND deadline_from <= deadline));