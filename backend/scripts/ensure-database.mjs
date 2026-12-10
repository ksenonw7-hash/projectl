import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const root = fileURLToPath(new URL('../', import.meta.url));
if (process.env.NODE_ENV === 'production' && !process.env.DATABASE_URL) {
  throw new Error('Set DATABASE_URL to the Neon PostgreSQL connection string in the hosting environment.');
}
if (!process.env.DATABASE_URL && !existsSync(new URL('../.env', import.meta.url))) {
  console.log('First launch: configuring local PostgreSQL...');
  for (const script of ['postgres.mjs', 'migrate.mjs']) {
    const result = spawnSync(process.execPath, [fileURLToPath(new URL(script, import.meta.url))], {
      cwd: root, stdio: 'inherit', windowsHide: true,
    });
    if (result.error) throw result.error;
    if (result.status !== 0) {
      console.error('Database setup did not finish. Resolve the error above and run npm run db:setup, then npm run db:migrate.');
      process.exit(result.status ?? 1);
    }
  }
}
