import { Database } from "bun:sqlite";
import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/bun-sqlite";
import { assignMissingGivers } from "../fit/giver-link.ts";
import { stampOldRatings } from "../suche/pairs.ts";
import { assignMissingSources } from "../suche/sources.ts";
import { migrate } from "./migrate.ts";
import { migrations } from "./migrations.gen.ts";

const busyTimeout = 5000;

export const openDatabase = (path: string) => {
  const sqlite = new Database(path, { strict: true });
  try {
    sqlite.exec(
      `PRAGMA busy_timeout = ${busyTimeout}; PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA recursive_triggers = ON;`,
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

/** Reads the file, which "select 1" would not. Waiting blocks the whole process, so it stays short. */
export const checkReadable = (db: Db) => {
  db.$client.exec("PRAGMA busy_timeout = 250");
  try {
    db.get(sql`select count(*) from sqlite_schema`);
  } finally {
    db.$client.exec(`PRAGMA busy_timeout = ${busyTimeout}`);
  }
};
