import { drizzle } from 'drizzle-orm/node-postgres';
import pg from 'pg';
import * as schema from './schema.ts';

/**
 * Optional PostgreSQL / Neon / Supabase connection using DATABASE_URL.
 * When DATABASE_URL is absent (e.g., local preview), the server uses the
 * atomic JSON-backed relational store in `./store.ts` with identical semantics.
 */
export function createPgDb(connectionString?: string) {
  const url = connectionString ?? process.env.DATABASE_URL;
  if (!url) return null;
  const pool = new pg.Pool({
    connectionString: url,
    max: 10,
  });
  return { pool, db: drizzle(pool, { schema }) };
}
