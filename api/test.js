import { proxyWithCache } from './_proxy.js';

export default async function handler(req, res) {
  await proxyWithCache(req, res);
}
