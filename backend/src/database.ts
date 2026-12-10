import pg from 'pg';
import { readFile } from 'node:fs/promises';

export async function openDatabase(connectionString = process.env.DATABASE_URL) {
  if (!connectionString) throw new Error('DATABASE_URL is missing. Run npm run db:setup first.');
  // Idle connections close so Neon can sleep; allow time for a cold database to wake.
  // TLS settings come from DATABASE_URL (use sslmode=verify-full for Neon).
  const pool = new pg.Pool({ connectionString, max: 10, connectionTimeoutMillis: 15000, idleTimeoutMillis: 10000 });
  pool.on('error', (error: Error) => console.error('PostgreSQL pool error:', error.message));
  try {
    await pool.query(await readFile(new URL('../sql/001-auth.sql', import.meta.url), 'utf8'));
    return pool;
  } catch (error) {
    await pool.end();
    throw error;
  }
}
