import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);

let driverName = 'better-sqlite3';
let openRaw = null;

try {
  const nodeSqlite = await import('node:sqlite');
  if (nodeSqlite && typeof nodeSqlite.DatabaseSync === 'function') {
    driverName = 'node:sqlite';
    openRaw = (file) => new nodeSqlite.DatabaseSync(file);
  }
} catch {
  openRaw = null;
}

if (!openRaw) {
  const Database = require('better-sqlite3');
  openRaw = (file) => new Database(file);
}

export const sqliteDriver = driverName;

/**
 * Adaptateur minimal et synchrone (meme surface que better-sqlite3) :
 * exec / prepare(...).run|get|all / transaction / close.
 * Il fonctionne avec node:sqlite (Node >= 24, sans compilation native)
 * comme avec better-sqlite3.
 */
export function openSqlite(file) {
  const raw = openRaw(file);

  const wrapStatement = (sql) => {
    const stmt = raw.prepare(sql);
    return {
      run: (...args) => {
        const res = stmt.run(...args);
        return {
          changes: Number(res?.changes ?? 0),
          lastInsertRowid: Number(res?.lastInsertRowid ?? 0),
        };
      },
      get: (...args) => stmt.get(...args),
      all: (...args) => stmt.all(...args),
    };
  };

  return {
    driver: driverName,
    exec: (sql) => raw.exec(sql),
    prepare: wrapStatement,
    transaction: (fn) => (...args) => {
      raw.exec('BEGIN IMMEDIATE');
      try {
        const out = fn(...args);
        raw.exec('COMMIT');
        return out;
      } catch (err) {
        try {
          raw.exec('ROLLBACK');
        } catch {
          /* ignore */
        }
        throw err;
      }
    },
    close: () => raw.close(),
  };
}
