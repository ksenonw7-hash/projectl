import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { closeSync, existsSync, mkdirSync, openSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const bin = process.env.PG_BIN ?? 'C:/Program Files/PostgreSQL/18/bin';
const data = resolve(root, 'data/postgres');
const passwordFile = resolve(root, 'data/postgres-admin-password');
const action = process.argv[2] ?? 'setup';
function run(name, args, allowFailure = false) {
  // PostgreSQL is a background process. Do not let it inherit captured pipes:
  // on Windows that can keep spawnSync waiting after pg_ctl has exited.
  const starting = name === 'pg_ctl' && args.includes('start');
  const outputPath = resolve(root, 'data/postgres-control.log');
  const output = starting ? openSync(outputPath, 'w') : undefined;
  let result;
  try {
    result = spawnSync(resolve(bin, `${name}.exe`), args, {
      encoding: 'utf8', windowsHide: true, timeout: 90000,
      ...(output !== undefined ? { stdio: ['ignore', output, output] } : {}),
    });
  } finally { if (output !== undefined) closeSync(output); }
  if (result.error) throw result.error;
  if (result.status !== 0 && !allowFailure) throw new Error(result.stderr || result.stdout || (starting ? readFileSync(outputPath, 'utf8') : '') || `${name} failed`);
  return result;
}
if (!['setup', 'start', 'stop', 'status'].includes(action)) throw new Error('Use setup, start, stop, or status');
if (action === 'stop' || action === 'status') {
  const result = run('pg_ctl', ['-D', data, ...(action === 'stop' ? ['stop', '-m', 'fast', '-w'] : ['status'])], true);
  console.log(result.stdout || result.stderr);
  process.exitCode = result.status ?? 1;
} else {
  mkdirSync(resolve(root, 'data'), { recursive: true });
  if (!existsSync(resolve(data, 'PG_VERSION'))) {
    if (action !== 'setup') throw new Error('Run npm run db:setup first.');
    writeFileSync(passwordFile, randomBytes(32).toString('hex'), { mode: 0o600 });
    run('initdb', ['-D', data, '-U', 'postgres', '--pwfile', passwordFile, '-A', 'scram-sha-256', '--encoding=UTF8', '--locale=C']);
  }
  if (run('pg_ctl', ['-D', data, 'status'], true).status !== 0) {
    run('pg_ctl', ['-D', data, '-l', resolve(root, 'data/postgres.log'), '-o', '-h 127.0.0.1 -p 5433', '-t', '15', '-w', 'start']);
  }
  if (action === 'setup') {
    function sql(query) {
      const result = spawnSync(resolve(bin, 'psql.exe'), ['-X', '-v', 'ON_ERROR_STOP=1', '-h', '127.0.0.1', '-p', '5433', '-U', 'postgres', '-d', 'postgres'], {
        input: query, encoding: 'utf8', windowsHide: true,
        env: { ...process.env, PGPASSWORD: readFileSync(passwordFile, 'utf8'), PGCONNECT_TIMEOUT: '5' },
      });
      if (result.error) throw result.error;
      if (result.status !== 0) throw new Error(result.stderr || 'PostgreSQL setup failed');
    }
    const envPath = resolve(root, '.env');
    const appPasswordFile = resolve(root, 'data/postgres-app-password');
    if (!existsSync(envPath)) {
      if (!existsSync(appPasswordFile)) writeFileSync(appPasswordFile, randomBytes(32).toString('hex'), { mode: 0o600 });
      const password = readFileSync(appPasswordFile, 'utf8');
      if (!/^[a-f0-9]{64}$/.test(password)) throw new Error('Invalid local application password file');
      // Generated hexadecimal password; psql executes only missing objects.
      sql(`SELECT 'CREATE ROLE lnu_app LOGIN PASSWORD ''${password}'' NOSUPERUSER NOCREATEDB NOCREATEROLE' WHERE NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'lnu_app')\n\\gexec\nSELECT 'CREATE DATABASE lnu_hub OWNER lnu_app' WHERE NOT EXISTS (SELECT FROM pg_database WHERE datname = 'lnu_hub')\n\\gexec\n`);
      writeFileSync(envPath, `DATABASE_URL=postgresql://lnu_app:${password}@127.0.0.1:5433/lnu_hub\n`, { mode: 0o600 });
    }
    console.log('PostgreSQL ready: 127.0.0.1:5433 / lnu_hub. Run npm run db:migrate.');
  } else console.log('PostgreSQL started on 127.0.0.1:5433');
}
