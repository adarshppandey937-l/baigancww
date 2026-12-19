import { proxyWithCache } from './_proxy.js';

export default async function handler(req, res) {
  const rawId = req.query?.id;
  const safeId = typeof rawId === 'string' ? rawId.replace(/[^a-zA-Z0-9_-]/g, '') : '';
  const fallback = safeId ? `/api/content?id=${safeId}` : undefined;
  await proxyWithCache(req, res, fallback);
}
