// 高速公路封路狀況，只用允許的來源：
// 中部縱貫道（高山～飛騨清見）：高山国道事務所「ひだ道ガイド」，公共データ利用規約（PDL1.0）
// 東海北陸道、伊勢灣岸道・東名阪道：NEXCO 中日本首頁的封路公告，允許個人使用，所以和其他資料一起加密，只存判斷結果
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const IC = {
  E41: [[/一.?宮.?木/, 1], [/一.?宮/, 0], [/川島/, 1.5], [/各務原/, 2], [/美濃.?[JＪ]|美濃関/, 2.8], [/関広見/, 2.9], [/関/, 2.5], [/美並|瓢/, 3.5], [/美.?[濃漉]/, 3],
        [/郡.?上.?八.?幡|八幡/, 4], [/大和/, 4.5], [/白.?[鳥島烏]/, 5], [/高.?[鷲鶯]/, 6], [/ひるがの/, 6.5], [/[荘庄].?川/, 7], [/飛.{1,2}清.?見|清見/, 8],
        [/飛.{1,2}白川/, 9.5], [/白.?川.?[郷鄉]/, 9], [/五.{1,2}山/, 10], [/城端/, 10.5], [/福.?光/, 11], [/南.?砺/, 11.5], [/小矢部/, 12]],
  E1A: [[/豊田|大府|豊明|名古屋南/, -2], [/名港潮見/, -.5], [/名港中央/, 0], [/東海/, -1], [/飛島/, .3], [/湾岸弥富/, .6], [/湾岸長島|長島/, 1], [/湾岸桑名|桑名/, 1.3], [/みえ朝日/, 1.5], [/みえ川越/, 1.7], [/四日市/, 2]],
  E23: [[/名古屋西/, 0], [/蟹江/, .3], [/弥富/, .5], [/長島/, .7], [/桑名東/, .8], [/桑名/, 1], [/四日市.?[JＪ]/, 2], [/四日市東/, 2.3], [/四日市/, 2.5], [/鈴鹿/, 3], [/亀山|伊勢関/, 4]],
  E1: [[/小牧|春日井/, -1], [/一.?宮.?[JＪ]/, 1], [/一.?宮/, 0], [/岐阜羽島|羽島|安八|大垣|養老|関.?[ヶケが]?原/, 2], [/米原|彦根|八日市|湖東|竜王|栗東|草津|大津|京都/, 3]]
};
const ROAD = { E41: /東海北陸|東海北|E41/, E1A: /伊勢湾岸自動車道|伊勢湾岸道|伊勢湾岸|湾岸道/, E23: /東名阪自動車道|東名阪道|東名阪/, E1: /(?<!新)名神高速道路|(?<!新)名神高速|(?<!新)名神/ };
const KEYS = Object.keys(ROAD), LIM = { E41: [0, 13], E1A: [-1, 2], E23: [0, 3], E1: [0, 1] };

// 一列文字裡的交流道，往外取整數，寧可多算不少算
export function range(r, s) {
  const t = s.replace(ROAD[r], ' ').replace(/[\s|]/g, ''), hit = [];
  let rest = t;
  for (const [re, n] of IC[r]) { let m; while ((m = rest.match(re))) { hit.push(n); rest = rest.slice(0, m.index) + '＃'.repeat(m[0].length) + rest.slice(m.index + m[0].length); } }
  const u = [...new Set(hit)];
  if (u.length < 2) return hit.length > 1 ? 'out' : null;
  const a = Math.max(LIM[r][0], Math.floor(Math.min(...u))), b = Math.min(LIM[r][1], Math.ceil(Math.max(...u)));
  return a < b ? [a, b] : 'out';
}

// 一組列 → 各路的封路區間；讀不清楚的放 bad
export function rows(list) {
  const out = { bad: {} }; KEYS.forEach(k => { out[k] = []; });
  let cur = '';
  for (const s of list) {
    const t = s.replace(/\s/g, '');
    const r = KEYS.find(k => ROAD[k].test(t)) || '';
    if (r) cur = r; else if (/名神|東名|中央道|北陸道|舞鶴|環状|新東名|名二環|横断|小田原|E\d/.test(t)) cur = '';
    if (!cur || (!r && !/[IＩ][CＣ]|JCT/.test(t))) continue;
    const g = range(cur, t);
    if (g === null) { if (r) out.bad[cur] = 1; } else if (g !== 'out') out[cur].push(g);
  }
  return out;
}

function ocr(buf) {
  const d = mkdtempSync(join(tmpdir(), 'hw')), src = join(d, 'a');
  writeFileSync(src, buf);
  const res = [];
  for (const [scale, psm] of [[300, '11'], [200, '11'], [300, '4'], [300, '6']]) {
    const png = join(d, scale + '.png');
    execFileSync('convert', [src, '-resize', scale + '%', '-colorspace', 'Gray', png], { timeout: 20000 });
    const tsv = execFileSync('tesseract', [png, '-', '-l', 'jpn', '--psm', psm, 'tsv'], { timeout: 60000, stdio: ['ignore', 'pipe', 'ignore'] }).toString();
    const w = tsv.split('\n').slice(1).map(l => l.split('\t')).filter(c => c.length > 11 && c[11].trim())
      .map(c => ({ x: +c[6], y: +c[7] + c[9] / 2, t: c[11] })).sort((a, b) => a.y - b.y);
    const line = []; for (const q of w) { const l = line[line.length - 1]; if (l && q.y - l.y < scale * .12) { l.w.push(q); l.y = (l.y * (l.w.length - 1) + q.y) / l.w.length; } else line.push({ y: q.y, w: [q] }); }
    res.push(rows(line.map(l => l.w.sort((a, b) => a.x - b.x).map(q => q.t).join(''))));
  }
  return res;
}
const merge = l => { const o = []; for (const [a, b] of [...l].sort((x, y) => x[0] - y[0])) { const p = o[o.length - 1]; if (p && a <= p[1]) p[1] = Math.max(p[1], b); else o.push([a, b]); } return o; };
const plain = s => s.replace(/<br[^>]*>/gi, '\n').replace(/<[^>]*>/g, '').replace(/&nbsp;/g, ' ').replace(/[ \t　]+/g, ' ').normalize('NFKC').trim();

// 公告 HTML → 表格圖片或文字。只看「封路中」的標題，跳過解除、預定
export function notice(html) {
  const i = html.indexOf('important--area');
  if (!/NEXCO/.test(html) || html.length < 20000) return null;
  const items = i < 0 ? [] : [...html.slice(i).matchAll(/<dt>([\s\S]*?)<\/dt>\s*<dd[^>]*>([\s\S]*?)<\/dd>/g)].slice(0, 8);
  const out = { any: false, time: '', img: [], text: [] };
  for (const [, dt, dd] of items) {
    if (!/通行止/.test(plain(dt + dd).slice(0, 400))) continue;
    if (/リニューアル|工事/.test(plain(dt)) && !/雪|雨|風|事故|災害/.test(plain(dt))) continue;
    const t = plain(dd).match(/(\d{4})年(\d{1,2})月(\d{1,2})日[^\d午]*(午前|午後)?\s*(\d{1,2})時(?:(\d{1,2})分)?/);
    if (t) out.time = `${t[2].padStart(2, 0)}/${t[3].padStart(2, 0)} ${String(+t[5] + (t[4] === '午後' && +t[5] < 12 ? 12 : 0)).padStart(2, 0)}:${(t[6] || '0').padStart(2, 0)}`;
    const part = dd.split(/(?=<h[1-6][^>]*>)/);
    for (const p of part) {
      const h = plain((p.match(/<h[1-6][^>]*>([\s\S]*?)<\/h[1-6]>/) || [])[1] || '');
      if (!/通行止/.test(h) || /解除した|解除しました|解除区間|予定|可能性|おそれ|同時/.test(h)) continue;
      out.any = true;
      for (const m of p.matchAll(/<img[^>]+src="([^"]+)"/g)) out.img.push(new URL(m[1], 'https://www.c-nexco.co.jp/').href);
      out.text.push(...plain(p.replace(/<\/(tr|p|li|div)>/g, '\n')).split('\n').slice(1).filter(s => /[IＩ][CＣ]|JCT/.test(s)));
    }
    if (!out.any && /通行止めのお知らせ|通行止めを実施しています/.test(plain(dt + dd))) out.any = true;
  }
  return out;
}

const memo = new Map(), all = f => Object.fromEntries(KEYS.map(k => [k, f()]));
async function nexco(get) {
  const ask = all(() => ({ s: 'ask' }));
  let h; try { h = new TextDecoder().decode(await get('https://www.c-nexco.co.jp/')); } catch (e) { return ask; }
  const n = notice(h);
  if (!n) return ask;
  if (!n.any) return all(() => ({ s: 'none', c: [] }));
  const sum = all(() => []), bad = all(() => false), lost = () => KEYS.forEach(k => { bad[k] = true; });
  const t = rows(n.text); for (const r of KEYS) { sum[r].push(...t[r]); if (t.bad[r]) bad[r] = true; }
  let seen = n.text.length;
  for (const u of n.img.slice(0, 8)) {
    try {
      if (!memo.has(u)) memo.set(u, ocr(Buffer.from(await get(u))));
      const v = memo.get(u); seen++;
      for (const r of KEYS) { const ok = v.filter(x => x[r].length); ok.forEach(x => sum[r].push(...x[r])); if (!ok.length && v.some(x => x.bad[r])) bad[r] = true; }
    } catch (e) { lost(); }
  }
  if (!seen) lost();
  const o = {};
  for (const r of KEYS) o[r] = sum[r].length && !bad[r] ? { s: 'shut', c: merge(sum[r]), n: n.time } : bad[r] ? { s: 'ask', n: n.time } : { s: 'none', c: [], n: n.time };
  return o;
}

// 名古屋高速道路公社首頁的「重要なお知らせ」，允許私人使用；只存判斷結果
export function nagoya(html) {
  if (!/名古屋高速道路公社/.test(html) || html.length < 15000) return { s: 'ask' };
  const m = html.match(/class="l-alert__content[^>]*>([\s\S]*?)<\/div>/), t = m ? plain(m[1].replace(/<script[\s\S]*?<\/script>/g, '')) : '';
  if (!/通行止|閉鎖/.test(t)) return { s: 'none', c: [] };
  const left = t.split(/[。\n]/).filter(s => /通行止|閉鎖/.test(s) && !/解除(し|され|いた)|おそれ|可能性|場合|予定/.test(s));
  if (!left.length) return /解除/.test(t) && !/おそれ|可能性|場合|予定/.test(t) ? { s: 'none', c: [] } : { s: 'ask', n: '要看' };
  return { s: 'shut', c: [[0, 1]] };
}

// 高山国道事務所：頁面是多層框架，往下找到「○月○日○時○分現在」那一頁
export function hida(text, now) {
  const t = text.normalize('NFKC').replace(/\s+/g, ''), m = t.match(/(\d{1,2})月(\d{1,2})日(\d{1,2})時(\d{1,2})分現在/);
  if (!m || !/通行規制情報/.test(t)) return null;
  const at = Date.UTC(new Date(now + 324e5).getUTCFullYear(), m[1] - 1, +m[2], m[3] - 9, +m[4]);
  if (Math.abs(now - at) > 54e5) return null;
  const n = `${m[1].padStart(2, 0)}/${m[2].padStart(2, 0)} ${m[3].padStart(2, 0)}:${m[4].padStart(2, 0)}`;
  if (/通行止めとなっている区間はありません/.test(t)) return { s: 'none', c: [], n };
  return /縦貫|158号|清見/.test(t) ? { s: 'shut', c: [[0, 1]], n } : /41号/.test(t) ? { s: 'none', c: [], n } : null;
}
async function takayama(get, now) {
  const q = ['https://www.cbr.mlit.go.jp/takayama/hidamichi/douro/index_kisei.html'], done = new Set();
  while (q.length && done.size < 10) {
    const u = q.shift(); if (done.has(u)) continue; done.add(u);
    let h; try { const b = await get(u); h = new TextDecoder('utf-8').decode(b); if (h.includes('\ufffd')) h = new TextDecoder(/euc-jp/i.test(h) ? 'euc-jp' : 'shift_jis').decode(b); } catch (e) { continue; }
    const r = hida(h.replace(/<script[\s\S]*?<\/script>/gi, '').replace(/<[^>]*>/g, ' '), now); if (r) return r;
    for (const m of h.matchAll(/<i?frame[^>]+src\s*=\s*["']?([^"'\s>]+)/gi)) { const v = new URL(m[1], u).href; if (v.startsWith('https://www.cbr.mlit.go.jp/takayama/')) q.push(v); }
  }
  return { s: 'ask' };
}

export async function highways() {
  const get = async u => { const r = await fetch(u, { signal: AbortSignal.timeout(20000) }); if (!r.ok) throw 0; return r.arrayBuffer(); };
  const now = Date.now(), no = () => ({ s: 'ask' });
  const [a, b, c] = await Promise.all([nexco(get).catch(() => all(no)), takayama(get, now).catch(no),
    get('https://www.nagoya-expressway.or.jp/').then(x => nagoya(new TextDecoder().decode(x))).catch(no)]);
  return { t: now, ...a, E67: b, NE: c };
}
