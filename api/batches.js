import fs from 'fs';
import path from 'path';

const UPSTREAM_ORIGIN = 'https://cwi.studybeepro.site';

export default async function handler(_req, res) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);

  try {
    const upstream = await fetch(`${UPSTREAM_ORIGIN}/api/batches`, {
      method: 'GET',
      headers: { Accept: 'application/json', 'User-Agent': 'Mozilla/5.0' },
      signal: controller.signal,
    });
    if (upstream.ok) {
      const bodyText = await upstream.text();
      const parsed = JSON.parse(bodyText);
      if (Array.isArray(parsed) && parsed.length > 0) {
        res.setHeader('X-Data-Source', 'upstream');
        res.setHeader('Content-Type', 'application/json');
        res.status(200).send(bodyText);
        return;
      }
    }
  } catch {
    // Upstream offline or timed out — fall back to bundled snapshot
  } finally {
    clearTimeout(timer);
  }

  const candidates = [
    path.join(process.cwd(), 'data', 'batches-cache.json'),
    path.join(process.cwd(), 'public', 'batches-cache.json'),
  ];

  for (const filePath of candidates) {
    if (fs.existsSync(filePath)) {
      try {
        const bodyText = fs.readFileSync(filePath, 'utf-8');
        res.setHeader('X-Data-Source', 'local-cache');
        res.setHeader('Content-Type', 'application/json');
        res.status(200).send(bodyText);
        return;
      } catch {
        // try next candidate
      }
    }
  }

  res.status(503).json({ responseCode: 503, responseMessage: 'No batch cache available.' });
}
