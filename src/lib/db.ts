import initSqlJs, { type Database } from 'sql.js';
import wasmUrl from 'sql.js/dist/sql-wasm.wasm?url';

export type Db = Database;
export type Param = string | number | null;

/** Loads the SQLite file from /public and opens it in the browser. */
export async function openDb(): Promise<Db> {
  const SQL = await initSqlJs({ locateFile: () => wasmUrl });
  const res = await fetch(`${import.meta.env.BASE_URL}site.db`);
  if (!res.ok) throw new Error(`Could not load site.db (HTTP ${res.status})`);
  return new SQL.Database(new Uint8Array(await res.arrayBuffer()));
}

export function rows<T extends object = Record<string, unknown>>(
  db: Db,
  sql: string,
  params: Param[] = [],
): T[] {
  const stmt = db.prepare(sql);
  try {
    stmt.bind(params);
    const out: T[] = [];
    while (stmt.step()) out.push(stmt.getAsObject() as T);
    return out;
  } finally {
    stmt.free();
  }
}

export function one<T extends object>(db: Db, sql: string, params: Param[] = []): T {
  const r = rows<T>(db, sql, params);
  if (!r.length) throw new Error('Expected one row, got none');
  return r[0];
}
