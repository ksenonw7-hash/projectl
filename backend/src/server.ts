import { createHash, randomBytes, randomUUID, scrypt, timingSafeEqual } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { openDatabase } from './database.js';
import { promisify } from 'node:util';
const deriveKey = promisify(scrypt);
class HttpError extends Error {
  constructor(readonly status: number, message: string) { super(message); }
}
function send(res: ServerResponse, status: number, body: unknown) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(body));
}
async function readJson(req: IncomingMessage): Promise<unknown> {
  if (req.headers['content-type']?.split(';')[0].trim().toLowerCase() !== 'application/json') {
    req.resume();
    throw new HttpError(415, 'Використовуйте Content-Type: application/json');
  }
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req.iterator({ destroyOnReturn: false })) {
    const buffer = Buffer.from(chunk);
    size += buffer.length;
    if (size > 16384) { req.resume(); throw new HttpError(413, 'Запит завеликий'); }
    chunks.push(buffer);
  }
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8')); }
  catch { throw new HttpError(400, 'Некоректний JSON'); }
}
function validate(body: unknown) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new HttpError(400, 'Очікується JSON-об’єкт');
  const { name = 'Користувач', email, password } = body as Record<string, unknown>;
  if (typeof name !== 'string' || name.trim().length < 2 || name.trim().length > 100) throw new HttpError(400, 'Ім’я має містити від 2 до 100 символів');
  if (typeof email !== 'string' || email.trim().length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) throw new HttpError(400, 'Введи коректну електронну пошту');
  if (typeof password !== 'string' || password.length < 8 || password.length > 128) throw new HttpError(400, 'Пароль має містити від 8 до 128 символів');
  return { name: name.trim(), email: email.trim().toLowerCase(), password };
}
export async function createApp(connectionString = process.env.DATABASE_URL) {
  const db = await openDatabase(connectionString);
  type UserRow = { id: string; name: string; email: string; password_hash: string; created_at: Date };
  const publicUser = (row: UserRow) => ({ id: row.id, name: row.name, email: row.email, createdAt: row.created_at.toISOString() });
  const tokenHash = (token: string) => createHash('sha256').update(token).digest('hex');
  const cookieName = 'lnu_session';
  const cookie = (token: string, maxAge: number) => `${cookieName}=${token}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${maxAge}${process.env.NODE_ENV === 'production' ? '; Secure' : ''}`;
  const getSession = async (req: IncomingMessage) => {
    const mobile = req.url?.startsWith('/api/mobile/auth/');
    const token = mobile
      ? req.headers.authorization?.match(/^Bearer ([a-f0-9]{64})$/)?.[1]
      : req.headers.cookie?.split(';').map(part => part.trim()).find(part => part.startsWith(`${cookieName}=`))?.slice(cookieName.length + 1);
    if (!token || !/^[a-f0-9]{64}$/.test(token)) return { token: undefined, session: undefined };
    const result = await db.query<UserRow>('SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = $1 AND s.expires_at > now()', [tokenHash(token)]);
    return { token, session: result.rows[0] ? { user: publicUser(result.rows[0]) } : undefined };
  };
  const assets: Record<string, { file: string; type: string }> = {
    '/': { file: 'index.html', type: 'text/html; charset=utf-8' },
    '/login': { file: 'index.html', type: 'text/html; charset=utf-8' },
    '/register': { file: 'index.html', type: 'text/html; charset=utf-8' },
    '/styles.css': { file: 'styles.css', type: 'text/css; charset=utf-8' },
    '/app.js': { file: 'app.js', type: 'text/javascript; charset=utf-8' },
    '/logo.svg': { file: 'logo.svg', type: 'image/svg+xml' },
  };
  let hashing = 0;
  const server = createServer((req, res) => {
    void (async () => {
      const requestedPath = req.url?.split('?')[0];
      const mobile = requestedPath?.startsWith('/api/mobile/auth/') ?? false;
      const path = mobile ? requestedPath!.replace('/api/mobile/auth/', '/api/auth/') : requestedPath;
      const asset = path && Object.hasOwn(assets, path) ? assets[path] : undefined;
      if (asset && (req.method === 'GET' || req.method === 'HEAD')) {
        const data = readFileSync(new URL(`../public/${asset.file}`, import.meta.url));
        res.writeHead(200, {
          'Content-Type': asset.type, 'Cache-Control': 'no-cache',
          'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'same-origin',
          'Content-Security-Policy': "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'",
        });
        return res.end(req.method === 'HEAD' ? undefined : data);
      }
      if (path === '/api/auth/me' && req.method === 'GET') {
        const { session } = await getSession(req);
        if (!session) throw new HttpError(401, 'Увійди у свій акаунт');
        return send(res, 200, { user: session.user });
      }
      if (path === '/api/auth/logout' && req.method === 'POST') {
        req.resume();
        const { token } = await getSession(req);
        if (token) await db.query('DELETE FROM sessions WHERE token_hash = $1', [tokenHash(token)]);
        if (!mobile) res.setHeader('Set-Cookie', cookie('', 0));
        return send(res, 200, { ok: true });
      }
      if (path === '/api/health' && req.method === 'GET') {
        await db.query('SELECT 1');
        return send(res, 200, { status: 'ok', database: 'postgresql' });
      }
      if (path !== '/api/auth/register' && path !== '/api/auth/login') { req.resume(); return send(res, 404, { error: 'Маршрут не знайдено' }); }
      if (req.method !== 'POST') {
        req.resume(); res.setHeader('Allow', 'POST');
        return send(res, 405, { error: 'Використовуйте POST' });
      }
      const input = validate(await readJson(req));
      if (path === '/api/auth/login') {
        if (hashing >= 4) throw new HttpError(503, 'Сервер зайнятий. Спробуй ще раз');
        hashing++;
        try {
          const row = (await db.query<UserRow>('SELECT * FROM users WHERE email = $1', [input.email])).rows[0];
          const [, salt, hash] = row?.password_hash.split('$') ?? ['scrypt', '00000000000000000000000000000000', '00'.repeat(64)];
          const key = await deriveKey(input.password, salt, 64) as Buffer;
          if (!row || !timingSafeEqual(key, Buffer.from(hash, 'hex'))) throw new HttpError(401, 'Неправильна пошта або пароль');
          await db.query('DELETE FROM sessions WHERE expires_at <= now()');
          const previousToken = (await getSession(req)).token;
          if (previousToken) await db.query('DELETE FROM sessions WHERE token_hash = $1', [tokenHash(previousToken)]);
          const token = randomBytes(32).toString('hex');
          const user = publicUser(row);
          await db.query("INSERT INTO sessions (token_hash, user_id, expires_at) VALUES ($1, $2, now() + interval '1 day')", [tokenHash(token), user.id]);
          if (!mobile) res.setHeader('Set-Cookie', cookie(token, 86400));
          return send(res, 200, mobile ? { user, token } : { user });
        } finally { hashing--; }
      }
      // Bound concurrent hashing to limit memory and CPU use.
      if (hashing >= 4) throw new HttpError(503, 'Сервер зайнятий. Спробуй ще раз');
      hashing++;
      let passwordHash: string;
      try {
        const salt = randomBytes(16).toString('hex');
        const key = await deriveKey(input.password, salt, 64) as Buffer;
        passwordHash = `scrypt$${salt}$${key.toString('hex')}`;
      } finally { hashing--; }
      const user = { id: randomUUID(), name: input.name, email: input.email, createdAt: new Date().toISOString() };
      const result = await db.query('INSERT INTO users (id, name, email, password_hash, created_at) VALUES ($1, $2, $3, $4, $5) ON CONFLICT(email) DO NOTHING', [user.id, user.name, user.email, passwordHash, user.createdAt]);
      if (result.rowCount === 0) throw new HttpError(409, 'Користувач із такою поштою вже існує');
      send(res, 201, { user });
    })().catch((error: unknown) => {
      if (error instanceof HttpError) send(res, error.status, { error: error.message });
      else { console.error('Registration request failed'); send(res, 500, { error: 'Внутрішня помилка сервера' }); }
    });
  });
  server.requestTimeout = 15000;
  server.headersTimeout = 10000;
  return { server, close: () => new Promise<void>((resolve, reject) => {
    const finish = () => { void db.end().then(resolve, reject); };
    if (server.listening) server.close(finish);
    else finish();
  }) };
}
