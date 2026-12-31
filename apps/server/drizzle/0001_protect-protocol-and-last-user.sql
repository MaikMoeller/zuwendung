CREATE TRIGGER protokoll_no_update BEFORE UPDATE ON protokoll
BEGIN
  SELECT RAISE(ABORT, 'protokoll is append only');
END;
--> statement-breakpoint
CREATE TRIGGER protokoll_no_delete BEFORE DELETE ON protokoll
BEGIN
  SELECT RAISE(ABORT, 'protokoll is append only');
END;
--> statement-breakpoint
CREATE TRIGGER protokoll_no_replace BEFORE INSERT ON protokoll
WHEN EXISTS (SELECT 1 FROM protokoll WHERE id = NEW.id OR rowid = NEW.rowid)
BEGIN
  SELECT RAISE(ABORT, 'protokoll is append only');
END;
--> statement-breakpoint
CREATE TRIGGER user_keep_last BEFORE DELETE ON user
WHEN (SELECT count(*) FROM user) = 1
BEGIN
  SELECT RAISE(ABORT, 'the last account must remain');
END;
