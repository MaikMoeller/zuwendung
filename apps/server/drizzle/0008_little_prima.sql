ALTER TABLE `treffer` ADD `deadline_fixed` integer CONSTRAINT "treffer_deadline_fixed" CHECK(deadline_fixed IS NULL OR (deadline_fixed = 1 AND deadline_state = 'bekannt' AND deadline_rule IS NULL));--> statement-breakpoint
ALTER TABLE `obligation_match` ADD `duty_version` integer;--> statement-breakpoint
ALTER TABLE `treffer_priority` ADD `id` text DEFAULT '' NOT NULL;--> statement-breakpoint
UPDATE `treffer_priority` SET `id` = lower(hex(randomblob(16)));