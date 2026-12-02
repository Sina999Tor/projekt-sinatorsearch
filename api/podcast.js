// Vercel serverless funkce pro okno "Podcasty" (YouTube kanály).
//   /api/podcast?q=jmeno          -> hledání kanálů
//   /api/podcast?resolve=@handle  -> zjištění kanálu z @handle / odkazu / UC… ID
//   /api/podcast?feed=UC…         -> poslední videa kanálu (RSS)
const H = { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36', 'Accept-Language': 'cs-CZ,cs;q=0.9,en;q=0.5', 'Cookie': 'CONSENT=YES+cb; SOCS=CAI' };
async function get(url) { const r = await fetch(url, { headers: H }); if (!r.ok) throw new Error('HTTP ' + r.status); return r.text(); }
const dec = s => String(s || '').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>');
const txt = x => !x ? '' : (x.simpleText || (x.runs || []).map(r => r.text).join(''));
const img = u => u ? (u.startsWith('//') ? 'https:' + u : u) : '';
function initial(html) { const m = html.match(/var ytInitialData\s*=\s*(\{[\s\S]*?\});<\/script>/); if (!m) throw new Error('YouTube nevrátil data'); return JSON.parse(m[1]); }
function walk(o, fn) { if (!o || typeof o !== 'object') return; if (Array.isArray(o)) { o.forEach(x => walk(x, fn)); return; } for (const k in o) { fn(k, o[k]); walk(o[k], fn); } }
async function search(q) {
  const data = initial(await get('https://www.youtube.com/results?hl=cs&gl=CZ&sp=EgIQAg%3D%3D&search_query=' + encodeURIComponent(q)));
  const out = [], seen = {};
  walk(data, (k, v) => {
    if (k !== 'channelRenderer' || !v.channelId || seen[v.channelId]) return;
    seen[v.channelId] = 1;
    const a = txt(v.subscriberCountText), b = txt(v.videoCountText);
    const subs = [a, b].find(t => /odběr|subscri/i.test(t)) || '';
    const handle = [a, b].find(t => /^@/.test(t)) || '';
    out.push({ id: v.channelId, name: txt(v.title), thumb: img(((v.thumbnail || {}).thumbnails || []).slice(-1)[0]?.url), subs: subs, handle: handle, desc: txt(v.descriptionSnippet) });
  });
  return out.slice(0, 30);
}
async function resolve(s) {
  s = String(s || '').trim();
  const uc = s.match(/UC[\w-]{22}/);
  const h = s.match(/@([\w.\-]{2,})/);
  const url = uc ? 'https://www.youtube.com/channel/' + uc[0] : h ? 'https://www.youtube.com/@' + h[1] : null;
  if (!url) throw new Error('neznámý odkaz');
  const html = await get(url + '?hl=cs');
  const id = uc ? uc[0] : ((html.match(/"externalId":"(UC[\w-]{22})"/) || html.match(/channel\/(UC[\w-]{22})/) || [])[1]);
  if (!id) throw new Error('kanál nenalezen');
  const name = dec((html.match(/<meta property="og:title" content="([^"]*)"/) || [])[1]) || id;
  return { id, name, thumb: dec((html.match(/<meta property="og:image" content="([^"]*)"/) || [])[1]), subs: '', handle: h ? '@' + h[1] : '' };
}
async function feed(id) {
  if (!/^UC[\w-]{22}$/.test(id)) throw new Error('špatné ID');
  const xml = await get('https://www.youtube.com/feeds/videos.xml?channel_id=' + id);
  return xml.split('<entry>').slice(1, 16).map(e => ({ id: (e.match(/<yt:videoId>([^<]+)/) || [])[1], title: dec((e.match(/<title>([^<]*)/) || [])[1]), published: (e.match(/<published>([^<]+)/) || [])[1] })).filter(x => x.id);
}
// Top žebříček: nejsledovanější česká / slovenská podcastová videa na YouTube (řazení podle zhlédnutí), sečtená po kanálech
const TOPPAGES = [
  ['podcast česky', 'podcast slovensky', 'český podcast rozhovor', 'slovenský podcast', 'podcast celá epizoda', 'podcast s hosty'],
  ['podcast true crime česky', 'podcast kriminálky případy', 'slovenský podcast true crime', 'podcast historie česky', 'podcast historia slovensky'],
  ['podcast věda česky', 'podcast technologie česky', 'podcast byznys finance česky', 'podcast investování česky', 'slovenský podcast byznis'],
  ['podcast zprávy politika česky', 'podcast humor česky', 'slovenský podcast humor', 'podcast stand-up česky', 'podcast rozhovory slovensky'],
  ['podcast zdraví psychologie česky', 'podcast sport česky', 'podcast fotbal hokej česky', 'slovenský podcast šport', 'podcast psychológia slovensky'],
  ['podcast hudba česky', 'podcast filmy seriály česky', 'podcast cestování česky', 'podcast vaření česky', 'podcast hry gaming česky'],
  ['podcast auta česky', 'podcast pro rodiče děti česky', 'podcast duchovno spiritualita česky', 'podcast angličtina česky', 'slovenský podcast životný štýl']
];
const TOPPAGES_YT = [
  ['česky', 'česká zábava', 'slovensky', 'vtipné česky', 'recenze česky', 'vlog česky'],
  ['hry česky gameplay', 'minecraft česky', 'slovenský youtuber', 'let\'s play česky'],
  ['technika recenze česky', 'mobil recenze česky', 'návody česky', 'dílna DIY česky'],
  ['vaření recept česky', 'cestování česky', 'auta test česky', 'motorky česky'],
  ['sport highlights česky', 'fitness cvičení česky', 'hudba česky klip', 'film trailer česky'],
  ['historie dokument česky', 'věda zajímavosti česky', 'záhady krimi česky', 'zprávy komentář česky'],
  ['pohádky pro děti česky', 'móda krása česky', 'finance investování česky', 'slovenský youtuber hry']
];
function views(t) {
  const m = String(t || '').toLowerCase().replace(/[\s\u00a0]/g, '').match(/([\d.,]+)(mld|mil|tis|k|m|b)?/); if (!m) return 0;
  const n = parseFloat(m[1].replace(',', '.')); if (isNaN(n)) return 0;
  return Math.round(n * ({ mld: 1e9, b: 1e9, mil: 1e6, m: 1e6, tis: 1e3, k: 1e3 }[m[2]] || 1));
}
const fmtV = n => n >= 1e6 ? (n / 1e6).toFixed(1).replace('.', ',').replace(',0', '') + ' mil.' : n >= 1e3 ? Math.round(n / 1e3) + ' tis.' : String(n);
async function top(page, kind) {
  const qs = (kind === 'yt' ? TOPPAGES_YT : TOPPAGES)[page] || [];
  const pages = await Promise.allSettled(qs.map(q => get('https://www.youtube.com/results?hl=cs&gl=CZ&sp=CAMSAhAB&search_query=' + encodeURIComponent(q)).then(initial)));
  const ch = {};
  pages.forEach(p => { if (p.status !== 'fulfilled') return; const seenV = {}; walk(p.value, (k, v) => {
    if (k !== 'videoRenderer' || !v.videoId || seenV[v.videoId]) return; seenV[v.videoId] = 1;
    const o = v.ownerText || v.longBylineText || {}, run = (o.runs || [])[0] || {}, id = (((run.navigationEndpoint || {}).browseEndpoint) || {}).browseId;
    if (!id || !/^UC/.test(id)) return;
    const c = ch[id] || (ch[id] = { id, name: run.text || id, thumb: '', views: 0, n: 0, vids: {} });
    if (c.vids[v.videoId]) return; c.vids[v.videoId] = 1; c.views += views(txt(v.viewCountText)); c.n++;
    if (!c.thumb) { try { c.thumb = img(v.channelThumbnailSupportedRenderers.channelThumbnailWithLinkRenderer.thumbnail.thumbnails[0].url); } catch (e) {} }
  }); });
  return Object.values(ch).sort((x, y) => y.views - x.views).slice(0, 40).map(c => ({ id: c.id, name: c.name, thumb: c.thumb, subs: '▶ ' + fmtV(c.views) + ' zhlédnutí v top videích' }));
}
module.exports = async (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Cache-Control', 's-maxage=21600, stale-while-revalidate=86400');
  try {
    const q = req.query || {};
    if (q.q) return res.status(200).json({ channels: await search(String(q.q).slice(0, 100)) });
    if (q.top) { const p = Math.max(0, parseInt(q.page, 10) || 0); const yt = q.kind === 'yt'; return res.status(200).json({ channels: await top(p, yt ? 'yt' : ''), more: p + 1 < (yt ? TOPPAGES_YT : TOPPAGES).length }); }
    if (q.resolve) return res.status(200).json({ channel: await resolve(q.resolve) });
    if (q.feed) return res.status(200).json({ items: await feed(String(q.feed)) });
    res.status(400).json({ error: 'chybí parametr' });
  } catch (e) { res.status(502).json({ error: String(e.message || e) }); }
};
