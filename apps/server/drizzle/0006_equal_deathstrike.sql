CREATE TABLE `allocation` (
	`id` text PRIMARY KEY NOT NULL,
	`payment_id` text NOT NULL,
	`akte_id` text NOT NULL,
	`item_id` text NOT NULL,
	`project_cents` integer NOT NULL,
	`funded_cents` integer NOT NULL,
	`state` text NOT NULL,
	`note` text DEFAULT '' NOT NULL,
	`created_by` text NOT NULL,
	`access_name` text,
	`version` integer DEFAULT 1 NOT NULL,
	FOREIGN KEY (`payment_id`) REFERENCES `payment`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`item_id`,`akte_id`) REFERENCES `grant_plan_item`(`id`,`akte_id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "allocation_state" CHECK("allocation"."state" IN ('vorschlag', 'bestaetigt')),
	CONSTRAINT "allocation_cents" CHECK(typeof("allocation"."project_cents") = 'integer' AND "allocation"."project_cents" BETWEEN 1 AND 9007199254740991 AND typeof("allocation"."funded_cents") = 'integer' AND "allocation"."funded_cents" BETWEEN 0 AND 9007199254740991 AND "allocation"."funded_cents" <= "allocation"."project_cents")
);
--> statement-breakpoint
CREATE INDEX `allocation_payment` ON `allocation` (`payment_id`);--> statement-breakpoint
CREATE INDEX `allocation_case` ON `allocation` (`akte_id`);--> statement-breakpoint
CREATE TABLE `grant_plan` (
	`akte_id` text PRIMARY KEY NOT NULL,
	`version` integer NOT NULL,
	FOREIGN KEY (`akte_id`) REFERENCES `akte`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `grant_plan_item` (
	`id` text PRIMARY KEY NOT NULL,
	`akte_id` text NOT NULL,
	`position` integer NOT NULL,
	`label` text NOT NULL,
	`planned_cents` integer NOT NULL,
	FOREIGN KEY (`akte_id`) REFERENCES `akte`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "grant_plan_item_cents" CHECK(typeof("grant_plan_item"."planned_cents") = 'integer' AND "grant_plan_item"."planned_cents" BETWEEN 0 AND 9007199254740991)
);
--> statement-breakpoint
CREATE INDEX `grant_plan_item_order` ON `grant_plan_item` (`akte_id`,`position`);--> statement-breakpoint
CREATE UNIQUE INDEX `grant_plan_item_case` ON `grant_plan_item` (`id`,`akte_id`);--> statement-breakpoint
CREATE TABLE `payment` (
	`id` text PRIMARY KEY NOT NULL,
	`year` integer NOT NULL,
	`number` text NOT NULL,
	`role` text NOT NULL,
	`date` text NOT NULL,
	`name` text NOT NULL,
	`purpose` text NOT NULL,
	`amount_cents` integer NOT NULL,
	`account` text NOT NULL,
	`checked` integer NOT NULL,
	`hint` text DEFAULT '' NOT NULL,
	`missing` integer DEFAULT false NOT NULL,
	`no_receipt_reason` text,
	`no_receipt_by` text,
	`akte_id` text,
	`refund_of` text,
	`version` integer DEFAULT 1 NOT NULL,
	FOREIGN KEY (`akte_id`) REFERENCES `akte`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`refund_of`) REFERENCES `payment`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "payment_role" CHECK(("payment"."role" = 'ausgabe' AND "payment"."akte_id" IS NULL AND "payment"."refund_of" IS NULL)
    OR ("payment"."role" = 'foerderung' AND "payment"."akte_id" IS NOT NULL AND "payment"."refund_of" IS NULL)
    OR ("payment"."role" = 'erstattung' AND "payment"."akte_id" IS NULL AND "payment"."refund_of" IS NOT NULL)),
	CONSTRAINT "payment_date" CHECK(length("payment"."date") = 10 AND date("payment"."date", '+0 days') IS "payment"."date" AND substr("payment"."date", 1, 4) = printf('%04d', "payment"."year")),
	CONSTRAINT "payment_cents" CHECK(typeof("payment"."amount_cents") = 'integer' AND "payment"."amount_cents" BETWEEN 1 AND 9007199254740991),
	CONSTRAINT "payment_no_receipt" CHECK(("payment"."no_receipt_reason" IS NULL) = ("payment"."no_receipt_by" IS NULL)
    AND ("payment"."no_receipt_reason" IS NULL OR ("payment"."role" = 'ausgabe' AND length(trim("payment"."no_receipt_reason")) > 0)))
);
--> statement-breakpoint
CREATE INDEX `payment_case` ON `payment` (`akte_id`);--> statement-breakpoint
CREATE INDEX `payment_refund` ON `payment` (`refund_of`);--> statement-breakpoint
CREATE UNIQUE INDEX `payment_number` ON `payment` (`year`,`number`);--> statement-breakpoint
CREATE TABLE `receipt` (
	`id` text PRIMARY KEY NOT NULL,
	`sha256` text NOT NULL,
	`source` text NOT NULL,
	`year` integer,
	`list_name` text,
	`date` text,
	`kind` text,
	`issuer` text,
	`number` text,
	`amount_cents` integer,
	`match` text,
	`hint` text DEFAULT '' NOT NULL,
	`file_name` text,
	`file_type` text,
	`content` blob,
	CONSTRAINT "receipt_hash" CHECK(length("receipt"."sha256") = 64 AND "receipt"."sha256" NOT GLOB '*[^0-9a-f]*'),
	CONSTRAINT "receipt_source" CHECK("receipt"."source" IN ('liste', 'hand')),
	CONSTRAINT "receipt_date" CHECK("receipt"."date" IS NULL OR (length("receipt"."date") = 10 AND date("receipt"."date", '+0 days') IS "receipt"."date")),
	CONSTRAINT "receipt_cents" CHECK("receipt"."amount_cents" IS NULL OR typeof("receipt"."amount_cents") = 'integer'),
	CONSTRAINT "receipt_file" CHECK(("receipt"."file_name" IS NULL) = ("receipt"."file_type" IS NULL)
    AND ("receipt"."file_type" IS NULL) = ("receipt"."content" IS NULL)
    AND ("receipt"."file_type" IS NULL OR "receipt"."file_type" IN ('application/pdf', 'image/jpeg', 'image/png'))
    AND ("receipt"."content" IS NULL OR length("receipt"."content") BETWEEN 1 AND 10000000))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `receipt_sha256_unique` ON `receipt` (`sha256`);--> statement-breakpoint
CREATE TABLE `receipt_payment` (
	`receipt_id` text NOT NULL,
	`payment_id` text NOT NULL,
	`source` text NOT NULL,
	PRIMARY KEY(`receipt_id`, `payment_id`),
	FOREIGN KEY (`receipt_id`) REFERENCES `receipt`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`payment_id`) REFERENCES `payment`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "receipt_payment_source" CHECK("receipt_payment"."source" IN ('liste', 'hand'))
);
--> statement-breakpoint
CREATE INDEX `receipt_payment_payment` ON `receipt_payment` (`payment_id`);--> statement-breakpoint
CREATE TABLE `obligation` (
	`id` text PRIMARY KEY NOT NULL,
	`akte_id` text NOT NULL,
	`kind` text NOT NULL,
	`title` text NOT NULL,
	`due` text,
	`source` text DEFAULT '' NOT NULL,
	`requirements` text DEFAULT '' NOT NULL,
	`include_receipts` integer DEFAULT false NOT NULL,
	`entry_id` text,
	`fulfilled_at` integer,
	`fulfilled_by` text,
	`fulfilled_note` text,
	`version` integer DEFAULT 1 NOT NULL,
	FOREIGN KEY (`akte_id`) REFERENCES `akte`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`entry_id`) REFERENCES `deadline_entry`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "obligation_kind" CHECK("obligation"."kind" IN ('zwischenbericht', 'abschlussbericht', 'verwendungsnachweis', 'sonstiges')),
	CONSTRAINT "obligation_due" CHECK("obligation"."due" IS NULL OR (length("obligation"."due") = 10 AND date("obligation"."due", '+0 days') IS "obligation"."due")),
	CONSTRAINT "obligation_entry" CHECK(("obligation"."due" IS NULL) = ("obligation"."entry_id" IS NULL)),
	CONSTRAINT "obligation_fulfilled" CHECK(("obligation"."fulfilled_at" IS NULL) = ("obligation"."fulfilled_by" IS NULL)
    AND ("obligation"."fulfilled_note" IS NULL OR "obligation"."fulfilled_at" IS NOT NULL))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `obligation_entry_id_unique` ON `obligation` (`entry_id`);--> statement-breakpoint
CREATE INDEX `obligation_case` ON `obligation` (`akte_id`);--> statement-breakpoint
CREATE TABLE `report` (
	`obligation_id` text PRIMARY KEY NOT NULL,
	`version` integer DEFAULT 1 NOT NULL,
	`content` text NOT NULL,
	`approval_id` text,
	FOREIGN KEY (`obligation_id`) REFERENCES `obligation`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`approval_id`) REFERENCES `report_snapshot`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "report_json" CHECK(json_valid("report"."content") AND json_type("report"."content") = 'object')
);
--> statement-breakpoint
CREATE INDEX `report_approval_id` ON `report` (`approval_id`);--> statement-breakpoint
CREATE TABLE `report_snapshot` (
	`id` text PRIMARY KEY NOT NULL,
	`obligation_id` text NOT NULL,
	`actor_id` text NOT NULL,
	`actor_name` text NOT NULL,
	`approved_at` integer NOT NULL,
	`checksum` text NOT NULL,
	`source_hash` text NOT NULL,
	`payload` text NOT NULL,
	`pdf` blob NOT NULL,
	`mime` blob,
	`message_id` text,
	FOREIGN KEY (`obligation_id`) REFERENCES `obligation`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "report_snapshot_json" CHECK(json_valid("report_snapshot"."payload") AND json_type("report_snapshot"."payload") = 'object'),
	CONSTRAINT "report_snapshot_hash" CHECK(length("report_snapshot"."checksum") = 64 AND "report_snapshot"."checksum" NOT GLOB '*[^0-9a-f]*'
    AND length("report_snapshot"."source_hash") = 64 AND "report_snapshot"."source_hash" NOT GLOB '*[^0-9a-f]*'),
	CONSTRAINT "report_snapshot_mail" CHECK(("report_snapshot"."mime" IS NULL) = ("report_snapshot"."message_id" IS NULL))
);
--> statement-breakpoint
CREATE INDEX `report_snapshot_obligation` ON `report_snapshot` (`obligation_id`);--> statement-breakpoint
CREATE TABLE `report_submission` (
	`id` text PRIMARY KEY NOT NULL,
	`obligation_id` text NOT NULL,
	`snapshot_id` text NOT NULL,
	`way` text NOT NULL,
	`status` text NOT NULL,
	`actor_id` text NOT NULL,
	`actor_name` text NOT NULL,
	`started_at` integer NOT NULL,
	`submitted_at` integer,
	`reference` text,
	`resolved_by` text,
	`copy_status` text,
	FOREIGN KEY (`obligation_id`) REFERENCES `obligation`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`snapshot_id`) REFERENCES `report_snapshot`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "report_submission_way" CHECK("report_submission"."way" IN ('email', 'portal', 'post')),
	CONSTRAINT "report_submission_status" CHECK("report_submission"."status" IN ('sending', 'failed', 'uncertain', 'sent')
    AND ("report_submission"."status" = 'sent') = ("report_submission"."submitted_at" IS NOT NULL)
    AND ("report_submission"."way" = 'email' OR "report_submission"."status" = 'sent')),
	CONSTRAINT "report_submission_copy" CHECK("report_submission"."copy_status" IS NULL OR
    ("report_submission"."way" = 'email' AND "report_submission"."status" = 'sent' AND "report_submission"."copy_status" IN ('pending', 'sent', 'failed')))
);
--> statement-breakpoint
CREATE INDEX `report_submission_obligation` ON `report_submission` (`obligation_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `report_submission_active` ON `report_submission` (`obligation_id`) WHERE "report_submission"."status" IN ('sending', 'uncertain', 'sent');--> statement-breakpoint
CREATE VIEW payment_usage AS
SELECT p.id AS payment_id,
  p.amount_cents - coalesce((SELECT sum(r.amount_cents) FROM payment r WHERE r.refund_of = p.id), 0) AS paid_cents,
  coalesce((SELECT sum(a.funded_cents) FROM allocation a
    WHERE a.payment_id = p.id AND a.state = 'bestaetigt'), 0) AS funded_cents,
  coalesce((SELECT sum(a.project_cents) FROM allocation a
    WHERE a.payment_id = p.id AND a.state = 'bestaetigt'
    GROUP BY a.akte_id ORDER BY 1 DESC LIMIT 1), 0) AS project_cents
FROM payment p WHERE p.role = 'ausgabe';
--> statement-breakpoint
CREATE TRIGGER allocation_inserted AFTER INSERT ON allocation
BEGIN
  SELECT RAISE(ABORT, 'only expenses can be allocated')
  WHERE NOT EXISTS (SELECT 1 FROM payment_usage WHERE payment_id = NEW.payment_id);
  SELECT RAISE(ABORT, 'allocation exceeds payment') FROM payment_usage
  WHERE payment_id = NEW.payment_id AND max(funded_cents, project_cents) > paid_cents;
END;
--> statement-breakpoint
CREATE TRIGGER allocation_updated AFTER UPDATE ON allocation
BEGIN
  SELECT RAISE(ABORT, 'only expenses can be allocated')
  WHERE NOT EXISTS (SELECT 1 FROM payment_usage WHERE payment_id = NEW.payment_id);
  SELECT RAISE(ABORT, 'allocation exceeds payment') FROM payment_usage
  WHERE payment_id = NEW.payment_id AND max(funded_cents, project_cents) > paid_cents;
END;
--> statement-breakpoint
CREATE TRIGGER payment_no_replace BEFORE INSERT ON payment
WHEN EXISTS (SELECT 1 FROM payment WHERE id = NEW.id OR (year = NEW.year AND number = NEW.number))
BEGIN SELECT RAISE(ABORT, 'payment already exists'); END;
--> statement-breakpoint
CREATE TRIGGER payment_inserted AFTER INSERT ON payment WHEN NEW.role = 'erstattung'
BEGIN
  SELECT RAISE(ABORT, 'refund needs an expense')
  WHERE NOT EXISTS (SELECT 1 FROM payment_usage WHERE payment_id = NEW.refund_of);
  SELECT RAISE(ABORT, 'allocation exceeds payment') FROM payment_usage
  WHERE payment_id = NEW.refund_of AND max(funded_cents, project_cents) > paid_cents;
END;
--> statement-breakpoint
CREATE TRIGGER payment_updated AFTER UPDATE ON payment
BEGIN
  SELECT RAISE(ABORT, 'refund needs an expense')
  WHERE NEW.role = 'erstattung'
    AND NOT EXISTS (SELECT 1 FROM payment_usage WHERE payment_id = NEW.refund_of);
  SELECT RAISE(ABORT, 'only expenses can be allocated')
  WHERE NEW.role != 'ausgabe' AND (EXISTS (SELECT 1 FROM allocation WHERE payment_id = NEW.id)
    OR EXISTS (SELECT 1 FROM payment WHERE refund_of = NEW.id));
  SELECT RAISE(ABORT, 'allocation exceeds payment') FROM payment_usage
  WHERE payment_id IN (NEW.id, NEW.refund_of) AND max(funded_cents, project_cents) > paid_cents;
END;
--> statement-breakpoint
CREATE TRIGGER report_snapshot_no_update BEFORE UPDATE ON report_snapshot
BEGIN SELECT RAISE(ABORT, 'report snapshot is immutable'); END;
--> statement-breakpoint
CREATE TRIGGER report_snapshot_no_delete BEFORE DELETE ON report_snapshot
BEGIN SELECT RAISE(ABORT, 'report snapshot is immutable'); END;
--> statement-breakpoint
CREATE TRIGGER report_snapshot_no_replace BEFORE INSERT ON report_snapshot
WHEN EXISTS (SELECT 1 FROM report_snapshot WHERE id = NEW.id)
BEGIN SELECT RAISE(ABORT, 'report snapshot is immutable'); END;
