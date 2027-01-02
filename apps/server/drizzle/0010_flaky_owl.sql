CREATE TABLE `club_logo` (
	`id` integer PRIMARY KEY NOT NULL,
	`content` blob NOT NULL,
	`version` text NOT NULL,
	CONSTRAINT "club_logo_single" CHECK("club_logo"."id" = 1),
	CONSTRAINT "club_logo_size" CHECK(length("club_logo"."content") BETWEEN 1 AND 204800)
);
