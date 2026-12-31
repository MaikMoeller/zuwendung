CREATE TABLE `new_treffer` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`deadline_state` text DEFAULT 'unklar' NOT NULL,
	`deadline` text,
	`amount_state` text DEFAULT 'unklar' NOT NULL,
	`amount_from_cents` integer,
	`amount_to_cents` integer,
	`version` integer DEFAULT 1 NOT NULL,
	`giver` text NOT NULL,
	`kind` text NOT NULL,
	`source_url` text NOT NULL,
	`checked_at` text NOT NULL,
	`rationale` text NOT NULL,
	`status` text DEFAULT 'neu' NOT NULL,
	`rejection_reason` text,
	CONSTRAINT "treffer_kind" CHECK("new_treffer"."kind" IN ('Stiftung', 'Lotterie', 'Kommune', 'Land', 'Bund', 'EU', 'Unternehmen', 'Sonstiges')),
	CONSTRAINT "treffer_checked_at" CHECK("new_treffer"."checked_at" IS NULL OR (length("new_treffer"."checked_at") = 10 AND date("new_treffer"."checked_at", '+0 days') IS "new_treffer"."checked_at")),
	CONSTRAINT "treffer_deadline" CHECK(("new_treffer"."deadline_state" = 'bekannt' AND "new_treffer"."deadline" IS NOT NULL AND length("new_treffer"."deadline") = 10 AND date("new_treffer"."deadline", '+0 days') IS "new_treffer"."deadline")
    OR ("new_treffer"."deadline_state" IN ('unklar', 'laufend') AND "new_treffer"."deadline" IS NULL)),
	CONSTRAINT "treffer_amount" CHECK(("new_treffer"."amount_state" = 'bekannt'
    AND ("new_treffer"."amount_from_cents" IS NOT NULL OR "new_treffer"."amount_to_cents" IS NOT NULL)
    AND ("new_treffer"."amount_from_cents" IS NULL OR (typeof("new_treffer"."amount_from_cents") = 'integer' AND "new_treffer"."amount_from_cents" BETWEEN 0 AND 9007199254740991)) AND ("new_treffer"."amount_to_cents" IS NULL OR (typeof("new_treffer"."amount_to_cents") = 'integer' AND "new_treffer"."amount_to_cents" BETWEEN 0 AND 9007199254740991))
    AND ("new_treffer"."amount_from_cents" IS NULL OR "new_treffer"."amount_to_cents" IS NULL OR "new_treffer"."amount_from_cents" <= "new_treffer"."amount_to_cents"))
    OR ("new_treffer"."amount_state" = 'unklar' AND "new_treffer"."amount_from_cents" IS NULL AND "new_treffer"."amount_to_cents" IS NULL)),
	CONSTRAINT "treffer_version" CHECK(typeof("new_treffer"."version") = 'integer' AND "new_treffer"."version" BETWEEN 1 AND 9007199254740991),
	CONSTRAINT "treffer_status" CHECK("new_treffer"."status" IN ('neu', 'verfolgt', 'abgelehnt')),
	CONSTRAINT "treffer_rejection" CHECK(("new_treffer"."status" = 'abgelehnt' AND "new_treffer"."rejection_reason" IS NOT NULL
      AND length(trim("new_treffer"."rejection_reason")) > 0) OR ("new_treffer"."status" != 'abgelehnt' AND "new_treffer"."rejection_reason" IS NULL))
);
--> statement-breakpoint
-- Old review timestamps were Unix milliseconds. Their UTC date is independent of the server timezone.
INSERT INTO new_treffer (
  id, name, giver, kind, source_url, checked_at, deadline_state, deadline,
  amount_state, amount_from_cents, amount_to_cents, rationale, status, rejection_reason
)
SELECT id, name, giver,
  CASE lower(trim(kind))
    WHEN 'stiftung' THEN 'Stiftung' WHEN 'lotterie' THEN 'Lotterie'
    WHEN 'kommune' THEN 'Kommune' WHEN 'land' THEN 'Land' WHEN 'bund' THEN 'Bund'
    WHEN 'eu' THEN 'EU' WHEN 'unternehmen' THEN 'Unternehmen' ELSE 'Sonstiges'
  END,
  source_url, date(checked_at / 1000.0, 'unixepoch'), deadline_state, deadline,
  amount_state, amount_cents, amount_cents, rationale, status, rejection_reason
FROM treffer;
--> statement-breakpoint
DROP TABLE treffer;
--> statement-breakpoint
ALTER TABLE new_treffer RENAME TO treffer;
--> statement-breakpoint
CREATE TABLE `new_akte` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`deadline_state` text DEFAULT 'unklar' NOT NULL,
	`deadline` text,
	`amount_state` text DEFAULT 'unklar' NOT NULL,
	`amount_from_cents` integer,
	`amount_to_cents` integer,
	`version` integer DEFAULT 1 NOT NULL,
	`giver` text,
	`kind` text,
	`source_url` text,
	`checked_at` text,
	`rationale` text,
	`treffer_id` text,
	`status` text DEFAULT 'entwurf' NOT NULL,
	`notes` text DEFAULT '' NOT NULL,
	`discard_reason` text,
	`external` integer DEFAULT false NOT NULL,
	FOREIGN KEY (`treffer_id`) REFERENCES `treffer`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "akte_kind" CHECK("new_akte"."kind" IN ('Stiftung', 'Lotterie', 'Kommune', 'Land', 'Bund', 'EU', 'Unternehmen', 'Sonstiges')),
	CONSTRAINT "akte_checked_at" CHECK("new_akte"."checked_at" IS NULL OR (length("new_akte"."checked_at") = 10 AND date("new_akte"."checked_at", '+0 days') IS "new_akte"."checked_at")),
	CONSTRAINT "akte_deadline" CHECK(("new_akte"."deadline_state" = 'bekannt' AND "new_akte"."deadline" IS NOT NULL AND length("new_akte"."deadline") = 10 AND date("new_akte"."deadline", '+0 days') IS "new_akte"."deadline")
    OR ("new_akte"."deadline_state" IN ('unklar', 'laufend') AND "new_akte"."deadline" IS NULL)),
	CONSTRAINT "akte_amount" CHECK(("new_akte"."amount_state" = 'bekannt'
    AND ("new_akte"."amount_from_cents" IS NOT NULL OR "new_akte"."amount_to_cents" IS NOT NULL)
    AND ("new_akte"."amount_from_cents" IS NULL OR (typeof("new_akte"."amount_from_cents") = 'integer' AND "new_akte"."amount_from_cents" BETWEEN 0 AND 9007199254740991)) AND ("new_akte"."amount_to_cents" IS NULL OR (typeof("new_akte"."amount_to_cents") = 'integer' AND "new_akte"."amount_to_cents" BETWEEN 0 AND 9007199254740991))
    AND ("new_akte"."amount_from_cents" IS NULL OR "new_akte"."amount_to_cents" IS NULL OR "new_akte"."amount_from_cents" <= "new_akte"."amount_to_cents"))
    OR ("new_akte"."amount_state" = 'unklar' AND "new_akte"."amount_from_cents" IS NULL AND "new_akte"."amount_to_cents" IS NULL)),
	CONSTRAINT "akte_version" CHECK(typeof("new_akte"."version") = 'integer' AND "new_akte"."version" BETWEEN 1 AND 9007199254740991),
	CONSTRAINT "akte_status" CHECK("new_akte"."status" IN ('entwurf', 'eingereicht', 'bewilligt', 'abgelehnt', 'abgeschlossen', 'verworfen')),
	CONSTRAINT "akte_discard" CHECK(("new_akte"."status" = 'verworfen' AND "new_akte"."discard_reason" IS NOT NULL
      AND length(trim("new_akte"."discard_reason")) > 0) OR ("new_akte"."status" != 'verworfen' AND "new_akte"."discard_reason" IS NULL)),
	CONSTRAINT "akte_external" CHECK("new_akte"."external" IN (0, 1) AND ("new_akte"."external" = 0 OR "new_akte"."treffer_id" IS NULL))
);
--> statement-breakpoint
INSERT INTO new_akte (
  id, name, treffer_id, status, giver, kind, source_url, checked_at, rationale,
  deadline_state, deadline, amount_state, amount_from_cents, amount_to_cents, external
)
SELECT a.id, a.name, a.treffer_id, a.status, t.giver, t.kind, t.source_url, t.checked_at, t.rationale,
  coalesce(t.deadline_state, 'unklar'), t.deadline, coalesce(t.amount_state, 'unklar'),
  t.amount_from_cents, t.amount_to_cents, a.treffer_id IS NULL
FROM akte a LEFT JOIN treffer t ON a.treffer_id = t.id;
--> statement-breakpoint
DROP TABLE akte;
--> statement-breakpoint
ALTER TABLE new_akte RENAME TO akte;
--> statement-breakpoint
CREATE UNIQUE INDEX akte_treffer_id_unique ON akte (treffer_id);
--> statement-breakpoint
ALTER TABLE protokoll ADD COLUMN details text;
