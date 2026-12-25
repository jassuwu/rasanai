import { Database } from 'bun:sqlite'
import { mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import { makeStore, type Sql, type StoreOptions } from './db.ts'

/** The store in a file on this machine, or in ':memory:'. */
export function openStore(path: string, opts?: StoreOptions) {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true })
  const db = new Database(path, { create: true })
  db.run('PRAGMA journal_mode = WAL')
  db.run('PRAGMA synchronous = NORMAL')
  db.run('PRAGMA busy_timeout = 2000')
  const sql: Sql = {
    all: (query, ...values) => db.query(query).all(...values),
    bytes: () => (db.query('SELECT (page_count - freelist_count) * page_size n FROM pragma_page_count(), pragma_freelist_count(), pragma_page_size()').get() as { n: number }).n,
    close() {
      db.run('PRAGMA wal_checkpoint(TRUNCATE)')
      db.close()
    },
  }
  return makeStore(sql, opts)
}
