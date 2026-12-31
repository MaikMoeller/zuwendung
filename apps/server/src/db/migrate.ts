import type { Database } from "bun:sqlite";
import { createHash } from "node:crypto";

type Migration = { tag: string; sql: string };

export const migrate = (sqlite: Database, migrations: readonly Migration[]) => {
  // SQLite cannot change this pragma inside the transaction. Check references before committing.
  sqlite.run("PRAGMA foreign_keys = OFF");
  try {
    sqlite
      .transaction(() => {
        sqlite.run(
          "CREATE TABLE IF NOT EXISTS zuwendung_migrations (tag TEXT PRIMARY KEY, hash TEXT NOT NULL)",
        );
        const applied = sqlite
          .query<{ tag: string; hash: string }, []>(
            "SELECT tag, hash FROM zuwendung_migrations ORDER BY rowid",
          )
          .all();
        if (applied.length > migrations.length)
          throw new Error("Database is newer than this server");
        migrations.forEach(({ tag, sql }, index) => {
          const hash = createHash("sha256").update(sql).digest("hex");
          const old = applied[index];
          if (old) {
            if (old.tag !== tag || old.hash !== hash)
              throw new Error(`Applied migration differs: ${tag}`);
            return;
          }
          for (const statement of sql.split("--> statement-breakpoint")) {
            if (statement.trim()) sqlite.run(statement);
          }
          sqlite.query("INSERT INTO zuwendung_migrations (tag, hash) VALUES (?, ?)").run(tag, hash);
        });
        if (sqlite.query("PRAGMA foreign_key_check").get())
          throw new Error("Migration broke a foreign key");
      })
      .immediate();
  } finally {
    sqlite.run("PRAGMA foreign_keys = ON");
  }
};
