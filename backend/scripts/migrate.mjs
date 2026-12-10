import { loadEnvFile } from 'node:process';
import { fileURLToPath } from 'node:url';
import { existsSync, readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import pg from 'pg';

try { loadEnvFile(fileURLToPath(new URL('../.env', import.meta.url))); }
catch (error) { if (error.code !== 'ENOENT') throw error; }
if (!process.env.DATABASE_URL) throw new Error('Set DATABASE_URL before running migrations.');
const client = new pg.Client({ connectionString: process.env.DATABASE_URL, connectionTimeoutMillis: 15000 });
await client.connect();
try {
  await client.query(readFileSync(new URL('../sql/001-auth.sql', import.meta.url), 'utf8'));
  const source = fileURLToPath(new URL('../data/users.sqlite', import.meta.url));
  let imported = 0;
  if (existsSync(source)) {
    const sqlite = new DatabaseSync(source, { readOnly: true });
    try {
      await client.query('BEGIN');
      for (const row of sqlite.prepare('SELECT * FROM users').all()) {
        const result = await client.query('INSERT INTO users (id, name, email, password_hash, created_at) VALUES ($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING', [row.id, row.name, row.email, row.password_hash, row.created_at]);
        imported += result.rowCount ?? 0;
      }
      await client.query('COMMIT');
    } catch (error) { await client.query('ROLLBACK'); throw error; }
    finally { sqlite.close(); }
  }
  console.log(`Schema ready. Imported ${imported} SQLite users; source file preserved.`);
} finally { await client.end(); }
