// Proxy pro Histru přímo u appky (obchází CORS) – nezávislá na sinator-backend.
// Nic neukládá ani neloguje. Funguje JEN pro token(y) v proměnné HISTRA_OWNER_TOKEN (více oddělit čárkou).
import { timingSafeEqual, createHash } from 'node:crypto';

const hash = v => createHash('sha256').update(String(v).trim()).digest();
const isOwner = t => String(process.env.HISTRA_OWNER_TOKEN || '').split(',')
  .filter(x => x.trim()).some(x => timingSafeEqual(hash(x), hash(t)));
export default async function handler(req, res) {
  res.setHeader('x-histra-proxy', '1');
  res.setHeader('Cache-Control', 'no-store');

  const token = req.headers['x-histra-token'];
  if (!token || !isOwner(token)) {
    res.setHeader('x-histra-denied', '1');
    return res.status(403).json({ error: 'Proxy je soukromá' });
  }
  if (!['GET', 'POST', 'PATCH', 'PUT', 'DELETE'].includes(req.method))
    return res.status(405).json({ error: 'Nepovolená metoda' });

  let url;
  try { url = new URL(String(req.query.path || ''), 'https://histra.net'); } catch (e) {}
  if (!url || url.origin !== 'https://histra.net' || !url.pathname.startsWith('/api/v1/'))
    return res.status(400).json({ error: 'Neplatná cesta' });

  const headers = { Authorization: `Bearer ${token}`, Accept: 'application/json' };
  let body;
  if (req.method !== 'GET' && req.body != null && req.body !== '') {
    headers['Content-Type'] = 'application/json';
    body = typeof req.body === 'string' ? req.body : JSON.stringify(req.body);
  }

  try {
    const r = await fetch(url, { method: req.method, headers, body });
    const text = await r.text();
    res.setHeader('Content-Type', r.headers.get('content-type') || 'application/json');
    return res.status(r.status).send(text);
  } catch (e) {
    return res.status(502).json({ error: 'Histra neodpovídá' });
  }
}
