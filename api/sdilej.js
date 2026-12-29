/* Sdilej.cz: hledání a přímé odkazy (stejné rozhraní jako oficiální plugin pro Synology) */
const SITE = 'https://sdilej.cz';
const API = SITE + '/synology/';
const UA = 'Mozilla/5.0 (X11; Linux x86_64) Sinator';

async function get(url) {
  const r = await fetch(url, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(12000) });
  if (!r.ok) throw Object.assign(new Error('Sdilej.cz odpověděl ' + r.status), { status: r.status, own: true });
  return r.text();
}

const decode = (s) => s
  .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n))
  .replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');

export function parse(html) {
  const re = /<a\b[^>]*?href=["'](?:https?:\/\/(?:www\.)?sdilej\.cz)?\/(\d{5,})\/([^"'?#]+)["'][^>]*>/gi;
  const hits = [...html.matchAll(re)];
  const items = [];
  const seen = new Set();
  for (let i = 0; i < hits.length; i++) {
    const [tag, id, slug] = hits[i];
    if (seen.has(id)) continue;
    seen.add(id);
    let end = html.length;
    for (let j = i + 1; j < hits.length; j++) if (hits[j][1] !== id) { end = hits[j].index; break; }
    const text = html.slice(hits[i].index, end).replace(/<[^>]*>/g, ' ');
    const size = /(\d+(?:[.,]\d+)?)\s*([KMG])B\b/i.exec(text);
    const ext = (/\.([a-z0-9]{2,4})$/i.exec(slug) || [])[1] || '';
    const title = /\btitle=(["'])(.*?)\1/i.exec(tag);
    let name = title ? decode(title[2]).trim() : slug.replace(/-+/g, ' ');
    if (ext) name = name.replace(new RegExp('[\\s.]+' + ext + '$', 'i'), '') + '.' + ext;
    items.push({
      id, name, type: ext, v: /D[ée]lka/i.test(text),
      url: SITE + '/' + id + '/' + slug,
      size: size ? Math.round(parseFloat(size[1].replace(',', '.')) * 1024 ** ('KMG'.indexOf(size[2].toUpperCase()) + 1)) : 0
    });
  }
  return items;
}

const why = (e) => e.own ? e.message : e.name === 'TimeoutError' ? 'Sdilej.cz neodpověděl včas.' : 'Spojení se sdilej.cz selhalo.';

async function search(q) {
  const slug = String(q || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 120);
  if (!slug) return [];
  try { return parse(await get(SITE + '/' + slug + '/s/video-')); }
  catch (e) { if (e.status === 404) return []; throw e; }
}

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  res.setHeader('Cache-Control', 'no-store');
  if (req.method === 'OPTIONS') return res.status(204).end();
  /* otevření adresy v prohlížeči = rychlý test hledání */
  if (req.method === 'GET') {
    try { const items = await search('sam doma'); return res.status(200).json({ test: 'sam doma', found: items.length, first: items[0]?.name || null }); }
    catch (e) { return res.status(502).json({ error: why(e) }); }
  }
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST' });
  try {
    const b = typeof req.body === 'string' ? JSON.parse(req.body) : req.body || {};
    const enc = encodeURIComponent;
    const auth = 'login=' + enc(b.user || '') + '&pass=' + enc(b.pass || '');

    if (b.a === 'search') return res.status(200).json({ items: await search(b.q) });

    if (b.a === 'page') {
      if (!/^https:\/\/sdilej\.cz\/\d+\/[^?#\s]+$/.test(b.link || '')) return res.status(400).json({ error: 'Neplatný odkaz.' });
      return res.status(200).json({ html: await get(b.link) });
    }

    let account = null;
    try { account = JSON.parse(await get(API + 'check_acc.php?' + auth)); } catch (e) { /* neplatná odpověď = nepřihlášen */ }
    if (b.a === 'login') return res.status(200).json({ ok: true, premium: !!account });
    if (!account) return res.status(200).json({ premium: false });

    if (b.a === 'link') {
      if (!/^https:\/\/sdilej\.cz\/\d+\/[^?#\s]+$/.test(b.link || '')) return res.status(400).json({ error: 'Neplatný odkaz.' });
      if ((await get(API + 'check.php?link=' + enc(b.link))).startsWith('ERROR')) return res.status(404).json({ error: 'Sdilej: soubor už neexistuje.' });
      const url = (await get(API + 'gen_link.php?' + auth + '&link=' + enc(b.link))).trim();
      if (!/^https?:\/\/\S+$/.test(url)) return res.status(502).json({ error: 'Sdilej nevrátil odkaz ke stažení.' });
      return res.status(200).json({ url });
    }
    return res.status(400).json({ error: 'Neznámá akce.' });
  } catch (e) {
    /* text chyby neobsahuje adresu s heslem */
    return res.status(502).json({ error: why(e) });
  }
}
