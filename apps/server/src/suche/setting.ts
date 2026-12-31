import { searchSetting } from "../db/search-schema.ts";
import type { ReadDb } from "../dispatch/subject.ts";

export const settingOf = (db: ReadDb) =>
  db.select().from(searchSetting).get() ?? { id: 1, paused: false, resumedOn: null, version: 1 };
