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

// ===== Weby s podcasty: Seznam Podcasty (populární), ČeskéPodcasty.cz, Audiolibrix =====
const SZ = 'https://podcasty.seznam.cz', CP = 'https://ceskepodcasty.cz', AL = 'https://www.audiolibrix.com';
const strip = h => dec(String(h || '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim());
const absu = (u, base) => { try { return new URL(u, base).href; } catch (e) { return ''; } };
const imgIn = h => { const m = String(h || '').match(/<img[^>]+(?:data-src|src)="([^"]+)"/i); return m ? dec(m[1]) : ''; };
const deslug = s => decodeURIComponent(s).replace(/-/g, ' ').replace(/^./, c => c.toUpperCase());
async function getWith(url, headers) { const r = await fetch(url, { headers }); if (!r.ok) throw new Error('HTTP ' + r.status); return r.text(); }
function splitCount(text, slug) {   // "Vlevo dole550 epizod" -> název + počet epizod (číslice na konci názvu se rozliší podle adresy pořadu)
  const m = String(text || '').match(/^(.*?)(\d+)\s*epizod\w*$/i); if (!m) return { name: String(text || '').trim(), subs: '' };
  let name = m[1], d = m[2]; const st = (String(slug || '').match(/(\d+)$/) || [])[1];
  if (st && d.startsWith(st) && d.length > st.length) { name += st; d = d.slice(st.length); }
  return { name: name.trim(), subs: d + ' epizod' };
}
function szFromHtml(html) {
  const seen = {}, order = [], re = /<a\b[^>]*href="(?:https?:\/\/podcasty\.seznam\.cz)?(\/podcast\/[^"#?]+)"[^>]*>([\s\S]*?)<\/a>/g; let m;
  while ((m = re.exec(html))) {
    const slug = m[1], inner = m[2], t = strip(inner);
    const e = seen[slug] || (seen[slug] = { id: '', name: '', thumb: '', subs: '', url: SZ + slug, src: 'sz' }); if (!order.includes(slug)) order.push(slug);
    const im = imgIn(inner); if (im && !e.thumb) e.thumb = absu(im, SZ);
    if (t && !t.startsWith('/podcast') && !e.name) { const sc = splitCount(t.replace(/\s+(\d+\s*epizod\w*)$/i, '$1'), slug.replace('/podcast/', '')); e.name = sc.name; e.subs = e.subs || sc.subs; }
  }
  return order.map(s => { const e = seen[s]; if (!e.name) e.name = deslug(s.replace('/podcast/', '')); return e; });
}
function szFromMd(md) {
  const seen = {}, order = [], re = /\[([^\]\n]+?)\]\(https?:\/\/podcasty\.seznam\.cz\/podcast\/([^)\s#?]+)[^)]*\)/g; let m;
  while ((m = re.exec(md))) {
    const slug = m[2], t = m[1].trim(); if (t.startsWith('/podcast') || seen[slug]) continue;
    const sc = splitCount(t, slug); seen[slug] = 1; order.push({ id: '', name: sc.name || deslug(slug), thumb: '', subs: sc.subs, url: SZ + '/podcast/' + slug, src: 'sz' });
  }
  return order;
}
function szSlugs(html) {
  const seen = {}, out = [], re = /\/podcast\/([a-z0-9][a-z0-9-]{1,80})(?=["'?#\\\s<])/gi; let m;
  while ((m = re.exec(html))) { const s = m[1].toLowerCase(); if (seen[s] || /^(feed|rss|api)$/.test(s)) continue; seen[s] = 1; out.push({ id: '', name: deslug(s), thumb: '', subs: '', url: SZ + '/podcast/' + s, src: 'sz' }); }
  return out;
}

// Doplnění obrázků, názvů s diakritikou a počtu epizod ze stránek jednotlivých pořadů Seznam Podcastů
async function enrichSz(items) {
  await Promise.all(items.slice(0, 24).map(async e => {
    if (e.thumb && /[^\x00-\x7f]/.test(e.name) && e.subs) return;
    try {
      const c = new AbortController(), t = setTimeout(() => c.abort(), 6000);
      const r = await fetch(e.url, { headers: H, signal: c.signal }); clearTimeout(t); if (!r.ok) return;
      const html = await r.text();
      const og = p => { const m = html.match(new RegExp('<meta[^>]+(?:property|name)=["\']' + p + '["\'][^>]+content=["\']([^"\']*)', 'i')) || html.match(new RegExp('<meta[^>]+content=["\']([^"\']*)["\'][^>]+(?:property|name)=["\']' + p + '["\']', 'i')); return m ? dec(m[1]) : ''; };
      const img = og('og:image'); if (img && !e.thumb) e.thumb = absu(img, SZ);
      let ti = og('og:title') || strip((html.match(/<title>([\s\S]*?)<\/title>/i) || [])[1] || ''); ti = ti.replace(/\s*[|–—-]\s*Seznam Podcasty.*$/i, '').trim();
      if (ti && norm(ti) === norm(e.name)) e.name = ti;
      if (!e.subs) { const ec = html.match(/(\d[\d\s]*)\s*epizod/i); if (ec) e.subs = ec[1].replace(/\s/g, '') + ' epizod'; }
    } catch (er) {}
  }));
  return items;
}
async function webSz() {
  const url = SZ + '/popularni-porady', dbg = []; let html = '';
  for (const hdr of [H, { 'User-Agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36', 'Accept': 'text/html', 'Accept-Language': 'cs-CZ,cs;q=0.9' }]) {
    try { html = await getWith(url, hdr); if (html && html.length > 500) break; } catch (e) { dbg.push('přímo: ' + (e.message || e)); }
  }
  let items = html ? szFromHtml(html) : [];
  if (!items.length) { try { items = szFromMd(await get('https://r.jina.ai/' + url)); if (!items.length) dbg.push('záloha: žádné pořady'); } catch (e) { dbg.push('záloha: ' + (e.message || e)); } }
  if (!items.length && html) { items = szSlugs(html); if (!items.length) dbg.push('stránka bez odkazů na pořady (' + html.length + ' B)'); }
  if (items.length) items = await enrichSz(items);
  return { items, more: false, debug: items.length ? '' : (dbg.join('; ') || 'prázdná odpověď') };
}
const CPCATS = {};
async function webCp(cat) {
  const html = await get(CP + '/'), seen = {}, order = []; let cur = 0, curName = '';
  const re = /<a\b[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/g; let m;
  while ((m = re.exec(html))) {
    const href = dec(m[1]), inner = m[2], cm = href.match(/objevuj\?category=(\d+)/);
    if (cm) { cur = +cm[1]; curName = strip(inner); if (curName) CPCATS[cur] = curName; continue; }
    const pm = href.match(/^(?:https?:\/\/ceskepodcasty\.cz)?\/podcast\/([^"?#\/]+)/); if (!pm) continue;
    const slug = pm[1], t = strip(inner); let im = imgIn(inner), hero = '';
    if (/^poslechnout$/i.test(t)) { const back = html.slice(Math.max(0, m.index - 1500), m.index), h3 = [...back.matchAll(/<h3[^>]*>([\s\S]*?)<\/h3>/g)].pop(), ig = [...back.matchAll(/<img[^>]+(?:data-src|src)="([^"]+)"/g)].pop(); if (h3) hero = strip(h3[1]); if (!im && ig) im = dec(ig[1]); }
    const after = (html.slice(re.lastIndex, re.lastIndex + 200).match(/^\s*([^<]{1,80})/) || [])[1];
    const e = seen[slug] || (seen[slug] = { id: '', name: '', thumb: '', subs: '', url: CP + '/podcast/' + slug, src: 'cp', cat: cur }); if (!order.includes(slug)) order.push(slug);
    if (im && !e.thumb) { let u = im; try { const x = new URL(u, CP); if (/_next\/image/.test(x.pathname) && x.searchParams.get('url')) u = x.searchParams.get('url'); else u = x.href; } catch (er) {} e.thumb = u; }
    if (t && !e.name && !/^poslechnout$/i.test(t)) { e.name = t; if (after && after.trim()) e.subs = dec(after.trim()); }
    if (hero && !e.name) e.name = hero;
  }
  let items = order.map(s => { const e = seen[s]; if (!e.name) e.name = deslug(s); return e; });
  if (cat) items = items.filter(x => String(x.cat) === String(cat));
  return { items, more: false };
}
async function webAl(page, cat) {
  const url = AL + '/cs/Podcast' + (cat ? '/Category/' + cat : '') + '?sortBy=ListenCount' + (page ? '&page=' + page : '');
  const html = await get(url), out = [], seen = {}, imgs = {};
  let m; const ri = /<img[^>]+src="(https:\/\/[^"]*podcast-covers\/(\d+)\/[^"]*)"/g; while ((m = ri.exec(html))) imgs[m[2]] = dec(m[1]);
  const re = /<h2[^>]*>\s*<a[^>]*href="([^"]*\/Podcast\/(\d+)\/[^"?#]*)"[^>]*>([\s\S]*?)<\/a>/g;
  while ((m = re.exec(html))) {
    const id = m[2]; if (seen[id]) continue; seen[id] = 1;
    const au = (html.slice(re.lastIndex, re.lastIndex + 900).match(/Autor:\s*(?:<[^>]*>\s*)*([^<]{2,80})/) || [])[1];
    out.push({ id: '', name: strip(m[3]), thumb: imgs[id] || '', subs: au ? dec(au.trim()) : '', url: absu(dec(m[1]), AL), src: 'al' });
  }
  return { items: out, more: out.length > 0 && page < 25 };
}
async function web(src, page, cat) {
  if (src === 'sz') return webSz();
  if (src === 'cp') return webCp(cat);
  if (src === 'al') return webAl(page, cat);
  throw new Error('neznámý zdroj');
}

// ===== Přehrávání v appce: RSS kanál pořadu (přes katalog iTunes) a seznam epizod =====
const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
async function rssFor(name) {
  const n = norm(name); if (!n) throw new Error('chybí název');
  for (const cc of ['CZ', 'SK', 'US']) {
    let j; try { j = JSON.parse(await get('https://itunes.apple.com/search?media=podcast&entity=podcast&limit=8&country=' + cc + '&term=' + encodeURIComponent(name))); } catch (e) { continue; }
    const rs = (j.results || []).filter(r => r.feedUrl);
    const best = rs.find(r => norm(r.collectionName) === n) || rs.find(r => { const m = norm(r.collectionName); return m && (m.includes(n) || n.includes(m)) && Math.min(m.length, n.length) >= 4; });
    if (best) return { feed: best.feedUrl, title: best.collectionName, thumb: best.artworkUrl600 || '' };
  }
  throw new Error('Pořad nebyl nalezen v katalogu podcastů');
}
const cdata = s => String(s || '').replace(/^\s*<!\[CDATA\[([\s\S]*?)\]\]>\s*$/, '$1');
const tagv = (x, n) => { const m = x.match(new RegExp('<' + n + '[^>]*>([\\s\\S]*?)</' + n + '>', 'i')); return m ? cdata(m[1]).trim() : ''; };
const durF = d => { if (/^\d+$/.test(d)) { const s = +d, h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60); return (h ? h + ' h ' : '') + m + ' min'; } return d; };
async function episodes(feed) {
  if (!/^https?:\/\//i.test(feed) || /^https?:\/\/(localhost|127\.|10\.|192\.168\.|169\.254\.|0\.|\[)/i.test(feed)) throw new Error('špatný odkaz na kanál');
  const xml = await get(feed);
  return xml.split(/<item[\s>]/i).slice(1, 80).map(it => {
    const enc = (it.match(/<enclosure[^>]+url=["']([^"']+)["']/i) || [])[1]; let d = tagv(it, 'pubDate'); try { d = new Date(d).toISOString(); } catch (e) { d = ''; }
    return { title: strip(dec(tagv(it, 'title'))), url: enc ? dec(enc) : '', date: d, dur: durF(tagv(it, 'itunes:duration')) };
  }).filter(x => x.url && x.title).slice(0, 60);
}

// ===== Právě hraje v rádiu: název skladby =====
// 1) ICY metadata přímo ze streamu (fetch; pro starší Shoutcast „ICY 200 OK“ vlastní TCP klient)
// 2) když stream metadata neposílá (např. Evropa 2): veřejný playlist na onlineradiobox.com podle názvu stanice
const NP_UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36';
function icyDecode(buf) {
  let t = new TextDecoder('utf-8', { fatal: false }).decode(buf);
  if (t.includes('\uFFFD')) { try { t = new TextDecoder('windows-1250').decode(buf); } catch (e) { t = Buffer.from(buf).toString('latin1'); } }
  return t;
}
function icyTitle(buf) {
  const raw = icyDecode(buf).replace(/\0+$/, '');
  const m = raw.match(/StreamTitle='([\s\S]*?)';(?:\s*\w+=|\s*$)/) || raw.match(/StreamTitle='([\s\S]*?)'/);
  const title = m ? m[1].trim() : '';
  return title.length > 1 && !/^-+$/.test(title) ? title.slice(0, 200) : '';
}
const badStream = u => !/^https?:\/\//i.test(u) || /^https?:\/\/(localhost|127\.|10\.|192\.168\.|169\.254\.|0\.|\[)/i.test(u) || /\.m3u8(\?|$)/i.test(u);
async function icyFetch(url) {
  const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), 6500);
  try {
    const r = await fetch(url, { headers: { 'Icy-MetaData': '1', 'User-Agent': NP_UA }, signal: ctl.signal, redirect: 'follow' });
    const metaint = parseInt(r.headers.get('icy-metaint') || '0', 10);
    if (!r.ok || !metaint || metaint > 65536 || !r.body) return { title: '', note: 'stream neposílá metadata' };
    const reader = r.body.getReader(); let buf = Buffer.alloc(0), pos = 0;
    const need = async n => { while (buf.length < n) { const { done, value } = await reader.read(); if (done) return false; buf = Buffer.concat([buf, Buffer.from(value)]); } return true; };
    for (let k = 0; k < 3; k++) {   // první blok bývá prázdný → zkusit i další
      if (!(await need(pos + metaint + 1))) break;
      const len = buf[pos + metaint] * 16; pos += metaint + 1;
      if (len > 0) { if (!(await need(pos + len))) break; return { title: icyTitle(buf.subarray(pos, pos + len)) }; }
    }
    return { title: '' };
  } finally { clearTimeout(timer); ctl.abort(); }
}
const nodeNet = require('net'), nodeTls = require('tls');
function icyTcp(url, hops) {   // záloha: Shoutcast v1 odpovídá „ICY 200 OK“, což fetch ani node:http neumí → vlastní jednoduchý HTTP klient
  return new Promise(resolve => {
    let u; try { u = new URL(url); } catch (e) { return resolve({ title: '' }); }
    const secure = u.protocol === 'https:', port = u.port ? +u.port : (secure ? 443 : 80);
    let done = false, buf = Buffer.alloc(0), bodyAt = -1, metaint = 0, pos = 0, blocks = 0, sock;
    const timer = setTimeout(() => fin({ title: '' }), 6500);
    const fin = v => { if (done) return; done = true; clearTimeout(timer); try { sock && sock.destroy(); } catch (e) {} resolve(v); };
    try { sock = secure ? nodeTls.connect({ host: u.hostname, port, servername: u.hostname }) : nodeNet.connect({ host: u.hostname, port }); } catch (e) { return fin({ title: '' }); }
    sock.on('error', () => fin({ title: '' })); sock.on('close', () => fin({ title: '' }));
    sock.write('GET ' + (u.pathname || '/') + (u.search || '') + ' HTTP/1.0\r\nHost: ' + u.host + '\r\nUser-Agent: ' + NP_UA + '\r\nIcy-MetaData: 1\r\nConnection: close\r\n\r\n');
    sock.on('data', chunk => {
      buf = Buffer.concat([buf, chunk]);
      if (bodyAt < 0) {
        const he = buf.indexOf('\r\n\r\n'); if (he < 0) { if (buf.length > 16384) fin({ title: '' }); return; }
        const head = buf.subarray(0, he).toString('latin1'); bodyAt = he + 4;
        const code = parseInt((head.match(/^\S+\s+(\d{3})/) || [])[1] || '0', 10);
        const loc = (head.match(/^location:\s*(.+)$/im) || [])[1];
        if ([301, 302, 303, 307, 308].includes(code) && loc && (hops || 0) < 3) { done = true; clearTimeout(timer); try { sock.destroy(); } catch (e) {} return resolve(icyTcp(new URL(loc.trim(), url).href, (hops || 0) + 1)); }
        metaint = parseInt((head.match(/^icy-metaint:\s*(\d+)/im) || [])[1] || '0', 10);
        if (!metaint || metaint > 65536) return fin({ title: '', note: 'stream neposílá metadata' });
        pos = bodyAt;
      }
      for (;;) {
        if (buf.length < pos + metaint + 1) return;
        const len = buf[pos + metaint] * 16; if (buf.length < pos + metaint + 1 + len) return;
        const start = pos + metaint + 1;
        if (len > 0) return fin({ title: icyTitle(buf.subarray(start, start + len)) });
        pos = start; if (++blocks >= 3) return fin({ title: '' });
      }
    });
  });
}
const ORB = { slugs: {}, fail: {} };
async function orbFind(name) {
  const base = norm(name).replace(/ (sk|cz)$/, '').trim(); if (!base) return null;
  if (ORB.slugs[base]) return ORB.slugs[base];
  if (ORB.fail[base] && Date.now() - ORB.fail[base] < 600000) return null;
  const known = { 'evropa 2': 'cz/evropa2' }; let found = known[base] || null;
  for (const cc of ['cz', 'sk']) {
    for (let p = 0; p < 6 && !found; p++) {
      let html; try { html = await get('https://onlineradiobox.com/' + cc + '/' + (p ? '?p=' + p : '')); } catch (e) { break; }
      const re = new RegExp('<a[^>]+href="(?:https?:\\/\\/onlineradiobox\\.com)?\\/' + cc + '\\/([a-z0-9_-]+)\\/?(?:\\?[^"]*)?"[^>]*>([\\s\\S]*?)<\\/a>', 'gi'); let m;
      while ((m = re.exec(html))) { if (norm(strip(m[2])) === base) { found = cc + '/' + m[1]; break; } }
    }
    if (found) break;
  }
  if (found) ORB.slugs[base] = found; else ORB.fail[base] = Date.now();
  return found;
}
async function orbNow(name) {
  const slug = await orbFind(name); if (!slug) return '';
  const html = await get('https://onlineradiobox.com/' + slug + '/playlist/?lang=en');
  for (const row of (html.match(/<tr[\s\S]*?<\/tr>/gi) || [])) {
    const cells = [...row.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/gi)].map(c => strip(c[1]));
    if (cells.length >= 2 && /^(live|živě|zive|zivě)$/i.test(cells[0]) && cells[1]) return cells[1].slice(0, 200);
  }
  return '';
}
async function nowPlaying(url, name) {
  if (badStream(url)) throw new Error('nepodporovaný stream');
  let r; try { r = await icyFetch(url); } catch (e) { try { r = await icyTcp(url); } catch (e2) { r = { title: '' }; } }
  if (!r.title && name) { try { const o = await orbNow(name); if (o) return { title: o, src: 'orb' }; } catch (e) {} }
  return r;
}

module.exports = async (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Cache-Control', 's-maxage=21600, stale-while-revalidate=86400');
  try {
    const q = req.query || {};
    if (q.q) return res.status(200).json({ channels: await search(String(q.q).slice(0, 100)) });
    if (q.top) { const p = Math.max(0, parseInt(q.page, 10) || 0); const yt = q.kind === 'yt'; return res.status(200).json({ channels: await top(p, yt ? 'yt' : ''), more: p + 1 < (yt ? TOPPAGES_YT : TOPPAGES).length }); }
    if (q.web) return res.status(200).json(await web(String(q.web), parseInt(q.page, 10) || 0, String(q.cat || '').replace(/[^\w\/-]/g, '')));
    if (q.np) { res.setHeader('Cache-Control', 'no-store'); return res.status(200).json(await nowPlaying(String(q.np).slice(0, 400), String(q.n || '').slice(0, 80))); }
    if (q.rss) return res.status(200).json(await rssFor(String(q.rss).slice(0, 120)));
    if (q.eps) return res.status(200).json({ items: await episodes(String(q.eps)) });
    if (q.resolve) return res.status(200).json({ channel: await resolve(q.resolve) });
    if (q.feed) return res.status(200).json({ items: await feed(String(q.feed)) });
    res.status(400).json({ error: 'chybí parametr' });
  } catch (e) { res.status(502).json({ error: String(e.message || e) }); }
};
