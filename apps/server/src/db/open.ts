import { Database } from "bun:sqlite";
import { drizzle } from "drizzle-orm/bun-sqlite";
import { assignMissingGivers } from "../fit/giver-link.ts";
import { stampOldRatings } from "../suche/pairs.ts";
import { assignMissingSources } from "../suche/sources.ts";
import { migrate } from "./migrate.ts";
import { migrations } from "./migrations.gen.ts";

export const openDatabase = (path: string) => {
  const sqlite = new Database(path, { strict: true });
  try {
    sqlite.exec(
      "PRAGMA busy_timeout = 5000; PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA recursive_triggers = ON;",
    );
    migrate(sqlite, migrations);
    const db = drizzle(sqlite);
    assignMissingGivers(db);
    assignMissingSources(db);
    stampOldRatings(db);
    return { sqlite, db };
  } catch (error) {
    sqlite.close();
    throw error;
  }
};

export type Db = ReturnType<typeof openDatabase>["db"];
