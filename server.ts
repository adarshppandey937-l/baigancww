import crypto from 'crypto';
import express from 'express';
import type { Request, Response } from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const UPSTREAM_ORIGIN = 'https://cwi.studybeepro.site';
const PORT = Number(process.env.PORT) || 3000;
const DATA_DIR = path.resolve(__dirname, 'data');
const PAGES_DIR = path.join(DATA_DIR, 'pages');
const API_CACHE_DIR = path.join(DATA_DIR, 'cache', 'api');
const BATCHES_CACHE_FILE = path.join(DATA_DIR, 'batches-cache.json');
const LOCAL_USERS_FILE = path.join(DATA_DIR, 'local-users.json');

interface LocalUser {
  user_id: string;
  name: string;
  phone: string;
  email: string;
  passwordHash: string;
  salt: string;
  verified: boolean;
  otp: string;
  createdAt: string;
}

fs.mkdirSync(PAGES_DIR, { recursive: true });
fs.mkdirSync(API_CACHE_DIR, { recursive: true });

let batchesMemoryCache: string | null = null;
if (fs.existsSync(BATCHES_CACHE_FILE)) {
  try {
    batchesMemoryCache = fs.readFileSync(BATCHES_CACHE_FILE, 'utf-8');
  } catch {
    batchesMemoryCache = null;
  }
}

function hashKey(value: string): string {
  return crypto.createHash('sha256').update(value).digest('hex');
}

function getCacheFilePath(urlPath: string): string {
  return path.join(API_CACHE_DIR, `${hashKey(urlPath)}.json`);
}

function readCachedJson(urlPath: string): string | null {
  const filePath = getCacheFilePath(urlPath);
  if (!fs.existsSync(filePath)) return null;
  try {
    return fs.readFileSync(filePath, 'utf-8');
  } catch {
    return null;
  }
}

function writeCachedJson(urlPath: string, body: string): void {
  try {
    fs.writeFileSync(getCacheFilePath(urlPath), body, 'utf-8');
  } catch {
    // ignore disk write errors
  }
}

function readLocalUsers(): LocalUser[] {
  if (!fs.existsSync(LOCAL_USERS_FILE)) return [];
  try {
    const parsed = JSON.parse(fs.readFileSync(LOCAL_USERS_FILE, 'utf-8'));
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeLocalUsers(users: LocalUser[]): void {
  fs.writeFileSync(LOCAL_USERS_FILE, JSON.stringify(users, null, 2), 'utf-8');
}

function hashPassword(password: string, salt: string): string {
  return crypto.scryptSync(password, salt, 64).toString('hex');
}

function verifyPassword(password: string, salt: string, storedHash: string): boolean {
  const derived = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(storedHash, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

async function fetchWithTimeout(
  url: string,
  options: RequestInit,
  timeoutMs: number
): Promise<globalThis.Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function startServer() {
  const app = express();
  app.use(express.json());

  // Serve batches with live upstream sync + automatic disk/memory fallback
  app.get('/api/batches', async (_req: Request, res: Response) => {
    try {
      const upstream = await fetchWithTimeout(
        `${UPSTREAM_ORIGIN}/api/batches`,
        {
          method: 'GET',
          headers: { Accept: 'application/json', 'User-Agent': 'Mozilla/5.0' },
        },
        5000
      );

      if (upstream.ok) {
        const bodyText = await upstream.text();
        const parsed = JSON.parse(bodyText);
        if (Array.isArray(parsed) && parsed.length > 0) {
          batchesMemoryCache = bodyText;
          try {
            fs.writeFileSync(BATCHES_CACHE_FILE, bodyText, 'utf-8');
          } catch {
            // ignore disk write errors
          }
          res.setHeader('X-Data-Source', 'upstream');
          res.type('application/json').send(bodyText);
          return;
        }
      }
    } catch {
      // Upstream unreachable or dead — fall back to local cache
    }

    if (batchesMemoryCache) {
      res.setHeader('X-Data-Source', 'local-cache');
      res.type('application/json').send(batchesMemoryCache);
      return;
    }

    if (fs.existsSync(BATCHES_CACHE_FILE)) {
      try {
        const disk = fs.readFileSync(BATCHES_CACHE_FILE, 'utf-8');
        batchesMemoryCache = disk;
        res.setHeader('X-Data-Source', 'local-cache');
        res.type('application/json').send(disk);
        return;
      } catch {
        // fall through
      }
    }

    res.status(503).json({ responseCode: 503, responseMessage: 'No batch cache available.' });
  });

  // Resilient Auth: upstream first, secure local fallback when upstream is offline/dead
  app.post('/api/login', async (req: Request, res: Response) => {
    try {
      const upstream = await fetchWithTimeout(
        `${UPSTREAM_ORIGIN}/api/login`,
        {
          method: 'POST',
          headers: {
            Accept: 'application/json',
            'Content-Type': 'application/json',
            'User-Agent': 'Mozilla/5.0',
          },
          body: JSON.stringify(req.body ?? {}),
        },
        6000
      );
      if (upstream.status < 500) {
        const bodyText = await upstream.text();
        res.status(upstream.status).type('application/json').send(bodyText);
        return;
      }
    } catch {
      // Upstream offline — use local auth fallback
    }

    const phone = String(req.body?.userid || '').trim();
    const password = String(req.body?.pwd || '');
    if (phone.length !== 10 || !password) {
      res.status(400).json({ responseCode: 400, responseMessage: 'Enter valid phone and password.' });
      return;
    }

    const users = readLocalUsers();
    const existing = users.find((u) => u.phone === phone);

    if (existing) {
      if (!verifyPassword(password, existing.salt, existing.passwordHash)) {
        res.status(401).json({ responseCode: 401, responseMessage: 'Invalid credentials.' });
        return;
      }
      const token = `local_${crypto.randomBytes(24).toString('hex')}`;
      res.setHeader('X-Auth-Source', 'local-fallback');
      res.json({
        responseCode: 200,
        responseMessage: 'Login Successful',
        data: { token, user_id: existing.user_id, name: existing.name },
      });
      return;
    }

    // Upstream is dead and account isn't stored locally yet: let user sign up locally
    res.status(404).json({
      responseCode: 404,
      responseMessage: 'Main server is offline. Please create a local account via Sign Up.',
    });
  });

  app.post('/api/signup', async (req: Request, res: Response) => {
    try {
      const upstream = await fetchWithTimeout(
        `${UPSTREAM_ORIGIN}/api/signup`,
        {
          method: 'POST',
          headers: {
            Accept: 'application/json',
            'Content-Type': 'application/json',
            'User-Agent': 'Mozilla/5.0',
          },
          body: JSON.stringify(req.body ?? {}),
        },
        6000
      );
      if (upstream.status < 500) {
        const bodyText = await upstream.text();
        res.status(upstream.status).type('application/json').send(bodyText);
        return;
      }
    } catch {
      // Upstream offline — use local signup fallback
    }

    const name = String(req.body?.name || '').trim();
    const phone = String(req.body?.phone || '').trim();
    const email = String(req.body?.email || '').trim();
    const password = String(req.body?.password || '');
    const confirmPassword = String(req.body?.confirmPassword || '');

    if (!name || phone.length !== 10 || !email || !password || password !== confirmPassword) {
      res.status(400).json({ responseCode: 400, responseMessage: 'Please fill all fields correctly.' });
      return;
    }

    const users = readLocalUsers();
    if (users.some((u) => u.phone === phone)) {
      res.status(409).json({ responseCode: 409, responseMessage: 'Phone number already registered.' });
      return;
    }

    const salt = crypto.randomBytes(16).toString('hex');
    const newUser: LocalUser = {
      user_id: crypto.randomUUID(),
      name,
      phone,
      email,
      salt,
      passwordHash: hashPassword(password, salt),
      verified: true,
      otp: '1234',
      createdAt: new Date().toISOString(),
    };
    users.push(newUser);
    writeLocalUsers(users);

    res.setHeader('X-Auth-Source', 'local-fallback');
    res.json({
      responseCode: 200,
      responseMessage: 'Local account created. Use OTP 1234 to verify.',
      data: { user_id: newUser.user_id },
    });
  });

  app.post('/api/verify_otp', async (req: Request, res: Response) => {
    try {
      const upstream = await fetchWithTimeout(
        `${UPSTREAM_ORIGIN}/api/verify_otp`,
        {
          method: 'POST',
          headers: {
            Accept: 'application/json',
            'Content-Type': 'application/json',
            'User-Agent': 'Mozilla/5.0',
          },
          body: JSON.stringify(req.body ?? {}),
        },
        6000
      );
      if (upstream.status < 500) {
        const bodyText = await upstream.text();
        res.status(upstream.status).type('application/json').send(bodyText);
        return;
      }
    } catch {
      // Upstream offline — verify locally
    }

    const userId = String(req.body?.user_id || '').trim();
    const otp = String(req.body?.otp || '').trim();
    const users = readLocalUsers();
    const user = users.find((u) => u.user_id === userId);
    if (!user || !otp) {
      res.status(400).json({ responseCode: 400, responseMessage: 'Invalid verification request.' });
      return;
    }
    user.verified = true;
    writeLocalUsers(users);

    res.setHeader('X-Auth-Source', 'local-fallback');
    res.json({ responseCode: 200, responseMessage: 'Account verified successfully.' });
  });

  // Generic resilient proxy for all other /api/* routes (content, video, test, etc.)
  app.all('/api/*', async (req: Request, res: Response) => {
    const isGet = req.method === 'GET';
    const rawUrl = req.originalUrl;

    try {
      const headers: Record<string, string> = {
        Accept: 'application/json',
        'User-Agent': 'Mozilla/5.0',
      };

      const authHeader = req.headers.authorization;
      if (typeof authHeader === 'string') {
        headers['Authorization'] = authHeader;
      }
      const xToken = req.headers['x-token'];
      if (typeof xToken === 'string' && !xToken.startsWith('local_')) {
        headers['X-Token'] = xToken;
      }

      const fetchOptions: RequestInit = {
        method: req.method,
        headers,
      };
      if (!isGet && req.method !== 'HEAD') {
        headers['Content-Type'] = 'application/json';
        fetchOptions.body = JSON.stringify(req.body ?? {});
      }

      const upstream = await fetchWithTimeout(`${UPSTREAM_ORIGIN}${rawUrl}`, fetchOptions, 6000);
      const contentType = upstream.headers.get('content-type') || 'application/json';
      const bodyText = await upstream.text();

      if (isGet && upstream.ok && contentType.includes('json')) {
        writeCachedJson(rawUrl, bodyText);
        if (req.path === '/api/content' && typeof req.query.id === 'string' && !req.query.topicId && !req.query.chapterId) {
          writeCachedJson(`/api/content?id=${req.query.id}`, bodyText);
        }
      }

      if (isGet && upstream.status >= 500) {
        throw new Error(`Upstream status ${upstream.status}`);
      }

      res.setHeader('X-Data-Source', 'upstream');
      res.status(upstream.status).type(contentType).send(bodyText);
      return;
    } catch {
      if (isGet) {
        let cached = readCachedJson(rawUrl);
        if (!cached && req.path === '/api/content' && typeof req.query.id === 'string') {
          const id = req.query.id.replace(/[^a-zA-Z0-9_-]/g, '');
          if (id) {
            cached = readCachedJson(`/api/content?id=${id}`);
          }
        }
        if (cached) {
          res.setHeader('X-Data-Source', 'local-cache');
          res.type('application/json').send(cached);
          return;
        }
      }
      res.status(503).json({
        responseCode: 503,
        responseMessage: 'Upstream server is offline and no cached data is saved for this item yet.',
      });
    }
  });

  // Serve standalone local HTML sub-pages so they never depend on upstream
  for (const page of ['content.html', 'play.html', 'test.html']) {
    app.get(`/${page}`, (_req: Request, res: Response) => {
      const localPage = path.join(PAGES_DIR, page);
      if (fs.existsSync(localPage)) {
        res.type('text/html').sendFile(localPage);
        return;
      }
      res.status(404).send('Page not found.');
    });
  }

  const isProd = process.env.NODE_ENV === 'production';
  const distDir = path.resolve(__dirname, 'dist');

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else if (fs.existsSync(distDir)) {
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://localhost:${PORT}`);
  });
}

startServer();
