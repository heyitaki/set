// expo-sqlite's sync API on Node's built-in SQLite, so tests run the app's real SQL.
import { DatabaseSync, type SQLInputValue } from "node:sqlite";

type Params = SQLInputValue[] | [SQLInputValue[]];
// expo-sqlite takes bind values either spread or as one array.
const flat = (p: Params) => (Array.isArray(p[0]) ? p[0] : (p as SQLInputValue[]));

export function openDatabaseSync() {
  const db = new DatabaseSync(":memory:");
  return {
    execSync: (sql: string) => db.exec(sql),
    getAllSync: (sql: string, ...p: Params) =>
      db
        .prepare(sql)
        .all(...flat(p))
        .map((r) => ({ ...r })),
    getFirstSync: (sql: string, ...p: Params) => {
      const row = db.prepare(sql).get(...flat(p));
      return row ? { ...row } : null;
    },
    runSync: (sql: string, ...p: Params) => db.prepare(sql).run(...flat(p)),
    withTransactionSync: (fn: () => void) => {
      db.exec("BEGIN");
      try {
        fn();
        db.exec("COMMIT");
      } catch (e) {
        db.exec("ROLLBACK");
        throw e;
      }
    },
  };
}
