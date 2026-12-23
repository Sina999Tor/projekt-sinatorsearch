// Proxy na api.hellspy.to (obchází CORS). ?q=název  nebo  ?id=123&hash=abc
export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  if (req.method === 'OPTIONS') return res.status(204).end();
  const { q, id, hash } = req.query;
  let url;
  if (q) url = 'https://api.hellspy.to/gw/search?query=' + encodeURIComponent(String(q).slice(0, 150)) + '&offset=0&limit=64';
  else if (/^\d+$/.test(id || '') && /^[a-z0-9]+$/i.test(hash || '')) url = 'https://api.hellspy.to/gw/video/' + id + '/' + hash;
  else return res.status(400).json({ error: 'chybí q nebo id+hash' });
  try {
    const r = await fetch(url, { headers: { Accept: 'application/json', 'User-Agent': 'Mozilla/5.0' }, signal: AbortSignal.timeout(8000) });
    const body = await r.text();
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    return res.status(r.status).send(body);
  } catch (e) {
    return res.status(502).json({ error: 'Hellspy neodpovídá' });
  }
}
