import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadEnvFile } from 'node:process';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { createApp } from '../src/server.js';

try { loadEnvFile(fileURLToPath(new URL('../.env', import.meta.url))); }
catch (error) { if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error; }

test('PostgreSQL registration, duplicate protection, login, persistent sessions and logout', async () => {
  assert.ok(process.env.DATABASE_URL, 'Run db:setup and db:migrate first');
  const admin = new pg.Client({ connectionString: process.env.DATABASE_URL, connectionTimeoutMillis: 5000 });
  await admin.connect();
  const schema = `test_${randomUUID().replaceAll('-', '')}`;
  let app: Awaited<ReturnType<typeof createApp>> | undefined;
  try {
    await admin.query(`CREATE SCHEMA "${schema}"`);
    const url = new URL(process.env.DATABASE_URL);
    url.searchParams.set('options', `-c search_path=${schema}`);
    async function start() {
      app = await createApp(url.toString());
      await new Promise<void>(resolve => app!.server.listen(0, '127.0.0.1', resolve));
      const address = app.server.address();
      assert.ok(address && typeof address === 'object');
      return `http://127.0.0.1:${address.port}`;
    }
    let base = await start();
    const input = { name: 'Test User', email: 'Student@example.com', password: randomUUID() };
    const post = (path: string, body: unknown) => fetch(base + path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const registration = await post('/api/auth/register', input);
    assert.equal(registration.status, 201);
    const user = (await registration.json()).user;
    assert.equal(user.email, 'student@example.com');
    assert.equal(user.password_hash, undefined);
    assert.equal((await post('/api/auth/register', input)).status, 409);
    assert.equal((await post('/api/auth/login', { ...input, password: 'wrong-password' })).status, 401);
    const login = await post('/api/auth/login', input);
    assert.equal(login.status, 200);
    const cookie = login.headers.get('set-cookie')!.split(';')[0];
    const auth = { headers: { cookie } };
    assert.equal((await fetch(base + '/api/auth/me', auth)).status, 200);
    await app!.close();
    app = undefined;
    base = await start();
    assert.equal((await fetch(base + '/api/auth/me', auth)).status, 200);
    assert.equal((await fetch(base + '/api/auth/logout', { ...auth, method: 'POST' })).status, 200);
    assert.equal((await fetch(base + '/api/auth/me', auth)).status, 401);
    // Native clients use a token returned only by the mobile login endpoint.
    const mobileInput = { ...input, email: 'mobile@example.com' };
    assert.equal((await post('/api/mobile/auth/register', mobileInput)).status, 201);
    const mobileLogin = await post('/api/mobile/auth/login', mobileInput);
    assert.equal(mobileLogin.status, 200);
    assert.equal(mobileLogin.headers.get('set-cookie'), null);
    const { token, user: mobileUser } = await mobileLogin.json();
    assert.match(token, /^[a-f0-9]{64}$/);
    assert.equal(mobileUser.email, mobileInput.email);
    const nativeAuth = { headers: { Authorization: `Bearer ${token}` } };
    assert.equal((await fetch(base + '/api/mobile/auth/me', nativeAuth)).status, 200);
    assert.equal((await fetch(base + '/api/mobile/auth/me')).status, 401);
    // A native session never authenticates a browser request through a header.
    assert.equal((await fetch(base + '/api/auth/me', nativeAuth)).status, 401);
    await app!.close();
    app = undefined;
    base = await start();
    assert.equal((await fetch(base + '/api/mobile/auth/me', nativeAuth)).status, 200);
    assert.equal((await fetch(base + '/api/mobile/auth/logout', { ...nativeAuth, method: 'POST' })).status, 200);
    assert.equal((await fetch(base + '/api/mobile/auth/me', nativeAuth)).status, 401);
  } finally {
    await app?.close();
    await admin.query(`DROP SCHEMA "${schema}" CASCADE`);
    await admin.end();
  }
});
