import crypto from 'crypto';
import fs from 'fs';
import path from 'path';

const UPSTREAM_ORIGIN = 'https://cwi.studybeepro.site';

function hashKey(value) {
  return crypto.createHash('sha256').update(value).digest('hex');
}

function readCachedFile(urlPath) {
  const filePath = path.join(process.cwd(), 'data', 'cache', 'api', `${hashKey(urlPath)}.json`);
  if (!fs.existsSync(filePath)) return null;
  try {
    return fs.readFileSync(filePath, 'utf-8');
  } catch {
    return null;
  }
}

export async function proxyWithCache(req, res, fallbackNormalizedPath) {
  const rawUrl = req.url || '/';
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 6000);

  try {
    const headers = {
      Accept: 'application/json',
      'User-Agent': 'Mozilla/5.0',
    };
    const authHeader = req.headers?.authorization;
    if (typeof authHeader === 'string') {
      headers.Authorization = authHeader;
    }
    const xToken = req.headers?.['x-token'];
    if (typeof xToken === 'string' && !xToken.startsWith('local_')) {
      headers['X-Token'] = xToken;
    }

    const upstream = await fetch(`${UPSTREAM_ORIGIN}${rawUrl}`, {
      method: 'GET',
      headers,
      signal: controller.signal,
    });
    const contentType = upstream.headers.get('content-type') || 'application/json';
    const bodyText = await upstream.text();

    if (upstream.ok) {
      res.setHeader('X-Data-Source', 'upstream');
      res.setHeader('Content-Type', contentType);
      res.status(upstream.status).send(bodyText);
      return;
    }
    if (upstream.status < 500) {
      res.setHeader('Content-Type', contentType);
      res.status(upstream.status).send(bodyText);
      return;
    }
  } catch {
    // Upstream offline or timed out — serve local cache
  } finally {
    clearTimeout(timer);
  }

  let cached = readCachedFile(rawUrl);
  if (!cached && fallbackNormalizedPath) {
    cached = readCachedFile(fallbackNormalizedPath);
  }

  if (cached) {
    res.setHeader('X-Data-Source', 'local-cache');
    res.setHeader('Content-Type', 'application/json');
    res.status(200).send(cached);
    return;
  }

  res.status(503).json({
    responseCode: 503,
    responseMessage: 'Upstream server is offline and no cached data is available for this item.',
  });
}
