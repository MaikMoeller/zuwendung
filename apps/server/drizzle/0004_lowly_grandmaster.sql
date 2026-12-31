CREATE TABLE `application` (
	`akte_id` text PRIMARY KEY NOT NULL,
	`version` integer DEFAULT 1 NOT NULL,
	`content` text NOT NULL,
	`approval_id` text,
	FOREIGN KEY (`akte_id`) REFERENCES `akte`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`approval_id`) REFERENCES `application_snapshot`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "application_version" CHECK(typeof("application"."version") = 'integer' AND "application"."version" BETWEEN 1 AND 9007199254740991),
	CONSTRAINT "application_json" CHECK(json_valid("application"."content") AND json_type("application"."content") = 'object')
);
--> statement-breakpoint
CREATE INDEX `application_approval_id` ON `application` (`approval_id`);--> statement-breakpoint
CREATE TABLE `application_file` (
	`id` text PRIMARY KEY NOT NULL,
	`akte_id` text,
	`name` text NOT NULL,
	`type` text NOT NULL,
	`content` blob NOT NULL,
	`valid_until` text,
	FOREIGN KEY (`akte_id`) REFERENCES `akte`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "application_file_size" CHECK(typeof("application_file"."content") = 'blob' AND length("application_file"."content") BETWEEN 1 AND 10000000),
	CONSTRAINT "application_file_date" CHECK("application_file"."valid_until" IS NULL OR (length("application_file"."valid_until") = 10 AND date("application_file"."valid_until", '+0 days') IS "application_file"."valid_until")),
	CONSTRAINT "application_file_type" CHECK("application_file"."type" IN ('application/pdf', 'image/jpeg', 'image/png',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'))
);
--> statement-breakpoint
CREATE INDEX `application_file_case` ON `application_file` (`akte_id`);--> statement-breakpoint
CREATE TABLE `application_snapshot` (
	`id` text PRIMARY KEY NOT NULL,
	`akte_id` text NOT NULL,
	`actor_id` text NOT NULL,
	`actor_name` text NOT NULL,
	`approved_at` integer NOT NULL,
	`checksum` text NOT NULL,
	`source_hash` text NOT NULL,
	`payload` text NOT NULL,
	`pdf` blob,
	`mime` blob,
	`message_id` text,
	FOREIGN KEY (`akte_id`) REFERENCES `akte`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "application_snapshot_json" CHECK(json_valid("application_snapshot"."payload") AND json_type("application_snapshot"."payload") = 'object'),
	CONSTRAINT "application_snapshot_hash" CHECK(length("application_snapshot"."checksum") = 64 AND "application_snapshot"."checksum" NOT GLOB '*[^0-9a-f]*'
    AND length("application_snapshot"."source_hash") = 64 AND "application_snapshot"."source_hash" NOT GLOB '*[^0-9a-f]*'),
	CONSTRAINT "application_snapshot_mail" CHECK(("application_snapshot"."mime" IS NULL) = ("application_snapshot"."message_id" IS NULL)
    AND ("application_snapshot"."mime" IS NULL OR "application_snapshot"."pdf" IS NOT NULL))
);
--> statement-breakpoint
CREATE INDEX `application_snapshot_case` ON `application_snapshot` (`akte_id`);--> statement-breakpoint
CREATE TABLE `application_submission` (
	`id` text PRIMARY KEY NOT NULL,
	`akte_id` text NOT NULL,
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
	FOREIGN KEY (`akte_id`) REFERENCES `akte`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`snapshot_id`) REFERENCES `application_snapshot`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "application_submission_way" CHECK("application_submission"."way" IN ('email', 'portal', 'post')),
	CONSTRAINT "application_submission_status" CHECK("application_submission"."status" IN ('sending', 'failed', 'uncertain', 'sent')
    AND ("application_submission"."status" = 'sent') = ("application_submission"."submitted_at" IS NOT NULL)
    AND ("application_submission"."way" = 'email' OR "application_submission"."status" = 'sent')),
	CONSTRAINT "application_submission_copy" CHECK("application_submission"."copy_status" IS NULL OR
    ("application_submission"."way" = 'email' AND "application_submission"."status" = 'sent' AND "application_submission"."copy_status" IN ('pending', 'sent', 'failed')))
);
--> statement-breakpoint
CREATE INDEX `application_submission_case` ON `application_submission` (`akte_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `application_submission_active` ON `application_submission` (`akte_id`) WHERE "application_submission"."status" IN ('sending', 'uncertain', 'sent');
--> statement-breakpoint
CREATE TRIGGER application_snapshot_no_update BEFORE UPDATE ON application_snapshot
BEGIN SELECT RAISE(ABORT, 'application snapshot is immutable'); END;
--> statement-breakpoint
CREATE TRIGGER application_snapshot_no_delete BEFORE DELETE ON application_snapshot
BEGIN SELECT RAISE(ABORT, 'application snapshot is immutable'); END;
--> statement-breakpoint
CREATE TRIGGER application_snapshot_no_replace BEFORE INSERT ON application_snapshot
WHEN EXISTS (SELECT 1 FROM application_snapshot WHERE id = NEW.id)
BEGIN SELECT RAISE(ABORT, 'application snapshot is immutable'); END;
--> statement-breakpoint
CREATE TRIGGER application_content_changed AFTER UPDATE OF content ON application
WHEN NEW.content IS NOT OLD.content
BEGIN
  UPDATE application SET approval_id = NULL, version = OLD.version + 1 WHERE akte_id = NEW.akte_id;
END;
--> statement-breakpoint
CREATE TRIGGER application_case_changed AFTER UPDATE OF name, giver, deadline, status ON akte
WHEN NEW.name IS NOT OLD.name OR NEW.giver IS NOT OLD.giver OR NEW.deadline IS NOT OLD.deadline
  OR (NEW.status = 'verworfen' AND OLD.status != 'verworfen')
BEGIN
  UPDATE application SET approval_id = NULL, version = version + 1 WHERE akte_id = NEW.id;
END;
--> statement-breakpoint
CREATE TRIGGER application_club_changed AFTER UPDATE OF name ON club
WHEN NEW.name IS NOT OLD.name
BEGIN UPDATE application SET approval_id = NULL, version = version + 1; END;
--> statement-breakpoint
CREATE TRIGGER application_member_removed AFTER DELETE ON user
BEGIN
  UPDATE application SET approval_id = NULL
  WHERE approval_id IN (SELECT id FROM application_snapshot WHERE actor_id = OLD.id);
END;
--> statement-breakpoint
CREATE TRIGGER application_file_added AFTER INSERT ON application_file
WHEN NEW.akte_id IS NOT NULL
BEGIN
  UPDATE application SET approval_id = NULL, version = version + 1 WHERE akte_id = NEW.akte_id;
END;
--> statement-breakpoint
CREATE TRIGGER application_file_removed AFTER DELETE ON application_file
WHEN OLD.akte_id IS NOT NULL
BEGIN
  UPDATE application SET approval_id = NULL, version = version + 1 WHERE akte_id = OLD.akte_id;
END;
--> statement-breakpoint
CREATE TRIGGER application_file_changed AFTER UPDATE ON application_file
WHEN OLD.akte_id IS NOT NULL OR NEW.akte_id IS NOT NULL
BEGIN
  UPDATE application SET approval_id = NULL, version = version + 1 WHERE akte_id IN (OLD.akte_id, NEW.akte_id);
END;

