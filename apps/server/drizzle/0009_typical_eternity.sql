CREATE TABLE `change_proposal` (
	`id` text PRIMARY KEY NOT NULL,
	`treffer_id` text NOT NULL,
	`change_group` text NOT NULL,
	`target` text NOT NULL,
	`condition_id` text,
	`old_value` text NOT NULL,
	`new_value` text NOT NULL,
	`passage` text NOT NULL,
	`source_url` text NOT NULL,
	`checked_at` text NOT NULL,
	`state` text DEFAULT 'offen' NOT NULL,
	`access_name` text NOT NULL,
	`created_at` integer NOT NULL,
	`decided_by_name` text,
	`decided_at` integer,
	`reason` text,
	FOREIGN KEY (`treffer_id`) REFERENCES `treffer`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "change_proposal_state_known" CHECK("change_proposal"."state" IN ('offen', 'angenommen', 'verworfen', 'ersetzt')),
	CONSTRAINT "change_proposal_json" CHECK(json_valid("change_proposal"."old_value") AND json_valid("change_proposal"."new_value")),
	CONSTRAINT "change_proposal_checked_at" CHECK((length("change_proposal"."checked_at") = 10 AND date("change_proposal"."checked_at", '+0 days') IS "change_proposal"."checked_at"))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `change_proposal_open` ON `change_proposal` (`treffer_id`,`target`) WHERE "change_proposal"."state" = 'offen';--> statement-breakpoint
CREATE INDEX `change_proposal_state` ON `change_proposal` (`state`);--> statement-breakpoint
CREATE INDEX `change_proposal_treffer` ON `change_proposal` (`treffer_id`,`target`);--> statement-breakpoint
CREATE TABLE `search_part` (
	`key` text PRIMARY KEY NOT NULL,
	`done_on` text NOT NULL,
	CONSTRAINT "search_part_done_on" CHECK((length("search_part"."done_on") = 10 AND date("search_part"."done_on", '+0 days') IS "search_part"."done_on"))
);
--> statement-breakpoint
CREATE TABLE `search_run` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`finished_at` integer NOT NULL,
	`day` text NOT NULL,
	`access_name` text NOT NULL,
	`parts` text NOT NULL,
	`numbers` text NOT NULL,
	`remark` text DEFAULT '' NOT NULL,
	CONSTRAINT "search_run_day" CHECK((length("search_run"."day") = 10 AND date("search_run"."day", '+0 days') IS "search_run"."day")),
	CONSTRAINT "search_run_json" CHECK(json_valid("search_run"."parts") AND json_valid("search_run"."numbers"))
);
--> statement-breakpoint
CREATE TABLE `search_setting` (
	`id` integer PRIMARY KEY NOT NULL,
	`paused` integer DEFAULT false NOT NULL,
	`resumed_on` text,
	`version` integer DEFAULT 1 NOT NULL,
	CONSTRAINT "search_setting_single" CHECK("search_setting"."id" = 1)
);
--> statement-breakpoint
CREATE TABLE `source` (
	`id` text PRIMARY KEY NOT NULL,
	`url` text NOT NULL,
	`giver_id` text,
	`rhythm` text DEFAULT 'monatlich' NOT NULL,
	`checked_on` text,
	`next_check_on` text,
	`hash` text,
	`last_result` text,
	`failures` integer DEFAULT 0 NOT NULL,
	`version` integer DEFAULT 1 NOT NULL,
	FOREIGN KEY (`giver_id`) REFERENCES `giver`(`id`) ON UPDATE no action ON DELETE set null,
	CONSTRAINT "source_rhythm" CHECK("source"."rhythm" IN ('woechentlich', 'monatlich', 'vierteljaehrlich', 'aus')),
	CONSTRAINT "source_result" CHECK("source"."last_result" IS NULL OR "source"."last_result" IN ('unveraendert', 'geaendert', 'nicht_pruefbar')),
	CONSTRAINT "source_checked_on" CHECK("source"."checked_on" IS NULL OR (length("source"."checked_on") = 10 AND date("source"."checked_on", '+0 days') IS "source"."checked_on")),
	CONSTRAINT "source_next_check_on" CHECK("source"."next_check_on" IS NULL OR (length("source"."next_check_on") = 10 AND date("source"."next_check_on", '+0 days') IS "source"."next_check_on")),
	CONSTRAINT "source_failures" CHECK("source"."failures" >= 0)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `source_url_unique` ON `source` (`url`);--> statement-breakpoint
CREATE INDEX `source_giver` ON `source` (`giver_id`);--> statement-breakpoint
ALTER TABLE `assessment` ADD `search_stamp` text;--> statement-breakpoint
-- The links kept with a giver become rows. Of a duplicate address the newest check stays.
INSERT INTO source (id, url, giver_id, checked_on, next_check_on)
SELECT
  lower(hex(randomblob(4)) || '-' || hex(randomblob(2)) || '-4' || substr(hex(randomblob(2)), 2)
    || '-a' || substr(hex(randomblob(2)), 2) || '-' || hex(randomblob(6))),
  url, giver_id, checked_on, next_check_on
FROM (
  SELECT giver.id AS giver_id,
    json_extract(entry.value, '$.url') AS url,
    json_extract(entry.value, '$.checkedOn') AS checked_on,
    json_extract(entry.value, '$.nextCheckOn') AS next_check_on,
    row_number() OVER (
      PARTITION BY json_extract(entry.value, '$.url')
      ORDER BY json_extract(entry.value, '$.checkedOn') DESC NULLS LAST, giver.id
    ) AS place
  FROM giver, json_each(giver.sources) AS entry
)
WHERE place = 1 AND url IS NOT NULL;
--> statement-breakpoint
UPDATE giver SET sources = '[]' WHERE sources != '[]';
