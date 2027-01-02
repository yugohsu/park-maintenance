// 岐阜路況：抓國土交通省「道路情報提供システム」，加密後寫成 road-out/data.json
// 官方資料只允許私人使用，所以公開的檔案是加密的，只有私人連結能打開。
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { highways } from './hw.mjs';
const HWK = ['E41', 'E67', 'E1', 'E1A', 'E23', 'NE'];

const PUBLIC_KEY = {"kty":"EC","crv":"P-256","x":"Q-0hyOALB30Kooqc_LrTqqCMlCF594JYthFJbibribU","y":"xfPDhHRoNwAA5bP7H3-Wt8Ixbk4pPW3QpWh47fVQ25w"};

var BASE = 'https://www.road-info-prvs.mlit.go.jp/roadinfo/fp/';

// 要抓的清單：85 = 中部（岐阜），84 = 北陸（富山）
var LISTS = [
  { file: 'fp111TsukodomeList_NA_saigai_85.html', winter: false },
  { file: 'fp111TsukodomeList_NA_koji_85.html', winter: false },
  { file: 'fp111TsukodomeList_NA_toki_85.html', winter: true },
  { file: 'fp111TsukodomeList_PR_saigai_85.html', winter: false },
  { file: 'fp111TsukodomeList_NA_saigai_84.html', winter: false },
  { file: 'fp111TsukodomeList_NA_koji_84.html', winter: false },
  { file: 'fp111TsukodomeList_NA_toki_84.html', winter: true }
];

// 每條路沿線的地名順序。同一個地名比對時，由上往下先符合的優先（細的寫前面）
var PLACES = {
  '156': [[/高鷲|ひるがの/, 5], [/荘川|牧戸/, 6], [/白川/, 7], [/上平|下梨|相倉|菅沼|南砺市/, 8], [/庄川|小牧|利賀/, 9], [/砺波/, 10],
          [/白鳥/, 4], [/大和/, 3], [/八幡/, 2], [/美並/, 1], [/美濃市/, 0], [/関市/, -.5], [/岐阜市|岐南/, -1]],
  '22':  [[/岐阜市|岐南|笠松/, 1], [/一宮/, .5], [/清須|北名古屋/, .2], [/名古屋/, 0]],
  '41':  [[/美濃加茂|坂祝/, 0], [/川辺/, 1], [/七宗/, 2], [/白川町/, 3], [/金山/, 4], [/萩原/, 6], [/小坂/, 7],
          [/久々野/, 8], [/一之宮/, 9], [/国府/, 11], [/古川/, 12], [/東茂住/, 13.6], [/細入|猪谷|片掛/, 14], [/神岡/, 13], [/富山/, 15], [/下呂/, 5], [/高山/, 10],
          [/名古屋|小牧|犬山|可児/, -1]],
  '158': [[/荘川|牧戸/, 1], [/清見|三日町/, 2], [/丹生川/, 4], [/平湯|奥飛騨/, 5], [/白鳥|油坂/, 0], [/高山/, 3]],
  '471': [[/平湯/, 3], [/奥飛騨|栃尾/, 2], [/上宝/, 1], [/神岡/, 0]],
  // 以下是替代道路
  // 472 號和縣道高山清見線合稱せせらぎ街道
  '472': [[/八幡|小野/, 0], [/明宝/, 1], [/大原|坂本/, 2], [/清見|三日町|高山/, 3]],
  '256': [[/東白川|中津川|恵那|飯田|岐阜市|山県|関市/, null], [/八幡/, 0], [/和良/, 1], [/下呂|金山|保井戸/, 2]],
  '359': [[/金沢|小矢部/, null], [/砺波/, 1], [/富山/, 0]],
  '1':   [[/緑区|南区|瑞穂区|亀山|鈴鹿/, null], [/四日市|朝日町|川越町/, 3], [/長島|桑名/, 2], [/弥富|蟹江/, 1], [/名古屋/, 0]],
  // 緑区、南区在名古屋東側，不會經過，所以不算
  '23':  [[/緑区|南区/, null], [/津市|松阪|伊勢市|明和/, 6], [/鈴鹿/, 5], [/四日市|川越町/, 4], [/長島|桑名/, 3], [/弥富|木曽岬/, 2], [/飛島|港区/, 1], [/名古屋/, 0]]
};

/** 讀清單頁。看不到時間或標題就回傳 null（當成沒讀到）。 */
function parseList_(html) {
  if (!html || html.indexOf('通行止') < 0) return null;
  var t = html.match(/(\d{4})年(\d{2})月(\d{2})日(\d{2})時(\d{2})分/);
  if (!t) return null;
  var items = [], road = '', m;
  var re = /\[([^\]<>]{2,40})\]|<a[^>]*href\s*=\s*["']?([^"'\s>]*fp112[^"'\s>]*)["']?[^>]*>([\s\S]*?)<\/a>/gi;
  while ((m = re.exec(html))) {
    if (m[1]) { road = m[1]; continue; }
    items.push({ road: road, section: text_(m[3]), url: BASE + m[2].replace(/^.*\//, '') });
  }
  return { time: t[1] + '-' + t[2] + '-' + t[3] + 'T' + t[4] + ':' + t[5], items: items };
}

function parseDetail_(html) {
  if (!html) return null;
  var lines = html.replace(/<[^>]*>/g, '\n').replace(/&nbsp;/g, ' ').split('\n')
    .map(function (s) { return s.trim(); }).filter(String);
  function after(label) {
    var i = lines.indexOf('[' + label + ']');
    var v = i >= 0 ? lines[i + 1] : '';
    return v && v.charAt(0) !== '[' && v !== '-' ? v : '';
  }
  return { kind: after('規制内容'), cause: after('規制原因'), period: after('規制期間') };
}

function text_(s) {
  return s.replace(/<[^>]*>/g, '').replace(/&nbsp;/g, ' ').replace(/[\s　]+/g, ' ').trim();
}

/** 把官方的「A～B」換成地圖上的起點、終點號碼。跟行程無關的回傳 null。 */
function locate_(e, winter) {
  if (/槍ヶ岳公園|槍ケ岳公園|新穂高/.test(e.road + e.section)) {
    return { road: 'shin', a: 0, b: 1, section: e.section, url: e.url };
  }
  const name = /高山清見線/.test(e.road) ? '国道472号' : e.road;
  var m = name.match(/^国道(156|22|41|158|471|23|472|256|359|1)号$/);
  if (!m) return null;
  // 158 號的冬季封閉是舊山路，不是行程會走的路
  if (winter && m[1] === '158') return null;
  var pts = e.section.split(/[～〜~]/).map(function (s) { return place_(m[1], s); })
    .filter(function (n) { return n !== null; });
  if (!pts.length) return null;
  return { road: m[1], a: Math.min.apply(null, pts), b: Math.max.apply(null, pts), section: e.section, url: e.url };
}

function place_(road, s) {
  var list = PLACES[road];
  for (var i = 0; i < list.length; i++) if (list[i][0].test(s)) return list[i][1];
  return null;
}


async function getPage(url) {
  for (let i = 0; i < 2; i++) {
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(20000) });
      if (!r.ok) continue;
      const buf = await r.arrayBuffer();
      const t = new TextDecoder('utf-8').decode(buf);
      return t.includes('通行止') ? t : new TextDecoder('shift_jis').decode(buf);
    } catch (e) { /* 再試一次 */ }
  }
  return '';
}

// 近鐵名古屋線（往長島）。官方允許私人使用；只存自己判斷的結果，不存原文。
// JR 東海、あおなみ線禁止轉用，所以不抓，網頁上只放官方連結。
function kintetsuState(html) {
  const t = (html || '').replace(/<script[\s\S]*?<\/script>/gi, '').replace(/<[^>]*>/g, '').replace(/\s+/g, '').normalize('NFKC');
  const end = t.indexOf('近鉄列車運行情報について');
  if (end < 0) return null;
  const s = t.slice(0, end);
  if (/遅れはございません|平常/.test(s)) return 'ok';
  if (!/見合わせ|遅れ|運休/.test(s)) return null;
  if (!/名古屋線/.test(s)) return 'ok';
  return /見合わせ/.test(s) ? 'stop' : 'delay';
}
async function kintetsu() {
  try {
    const r = await fetch('https://www.kintetsu.jp/unkou/unkou.html', { signal: AbortSignal.timeout(20000) });
    return r.ok ? kintetsuState(new TextDecoder('shift_jis').decode(await r.arrayBuffer())) : null;
  } catch (e) { return null; }
}

async function build() {
  const rail = kintetsu(), high = highways();
  const pages = await Promise.all(LISTS.map(l => getPage(BASE + l.file)));
  let closed = [], times = [], failed = 0;
  pages.forEach((html, i) => {
    const p = parseList_(html);
    if (!p) { failed++; return; }
    times.push(p.time);
    p.items.forEach(it => { const c = locate_(it, LISTS[i].winter); if (c) closed.push(c); });
  });
  closed = closed.slice(0, 40);
  const details = await Promise.all(closed.map(c => getPage(c.url)));
  details.forEach((html, i) => { closed[i].detail = parseDetail_(html); });
  times.sort();
  // 有任何一份清單沒讀到，地圖就不會顯示成「沒封路」
  return { ok: failed === 0, time: times[0] || '', closed, kintetsu: await rail, hw: await high };
}

async function encrypt(obj) {
  const S = crypto.subtle, alg = { name: 'ECDH', namedCurve: 'P-256' }, b64 = b => Buffer.from(b).toString('base64');
  const pub = await S.importKey('jwk', PUBLIC_KEY, alg, false, []);
  const eph = await S.generateKey(alg, true, ['deriveKey']);
  const key = await S.deriveKey({ name: 'ECDH', public: pub }, eph.privateKey, { name: 'AES-GCM', length: 256 }, false, ['encrypt']);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await S.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(JSON.stringify(obj)));
  return { e: b64(await S.exportKey('raw', eph.publicKey)), i: b64(iv), c: b64(ct) };
}

const data = await build();
mkdirSync('road-out', { recursive: true });
writeFileSync('road-out/data.json', JSON.stringify(await encrypt(data)));
// 紀錄檔是公開的，只印有沒有讀到，不印路況內容
console.log(data.ok ? '官方資料讀取成功' : '官方資料沒讀完整', data.time, data.kintetsu ? '近鐵讀取成功' : '近鐵沒讀到', '高速讀到 ' + HWK.filter(k => data.hw[k].s !== 'ask').length + '/' + HWK.length);

// 每 10 分鐘比對一次，行程會走的路有變化就留下 road-out/notify，由排程寄信通知。
// 公開的 state.json 只有比對用的代碼，不含路況內容。
export function compare(data, old, now) {
  const roads = ['156', '158', '41', '471', 'shin', '22', '23', '1', '359'];
  // 高速沒讀完整時，沿用上一次的高速代碼，以免誤報
  const hw = data.hw || {}, full = HWK.every(k => hw[k] && hw[k].s !== 'ask');
  const hp = full ? createHash('sha256').update(JSON.stringify(HWK.map(k => hw[k].c))).digest('hex') : (old && old.hp) || '';
  const code = createHash('sha256').update(hp + JSON.stringify(data.closed.filter(c => roads.includes(c.road))
    .map(c => [c.road, c.section, (c.detail || {}).kind || '']).sort())).digest('hex');
  // 沒讀完整，或有一段沒讀到是哪種規制，就不比對，以免誤報
  if (!data.ok || data.closed.some(c => !c.detail || !c.detail.kind)) return { state: old, notify: '' };
  if (!old || !old.sent) return { state: { sent: code, last: code, at: now, hp }, notify: 'start' };
  if (now - old.at < 590) return { state: { ...old, last: code, hp }, notify: '' };
  // 連續兩次讀到一樣的新狀況才通知
  if (code !== old.sent && code === old.last) return { state: { sent: code, last: code, at: now, hp }, notify: 'change' };
  return { state: { ...old, last: code, at: code === old.sent ? now : old.at, hp }, notify: '' };
}
let old = null;
try { old = JSON.parse(readFileSync('road-out/state.json', 'utf8')); } catch (e) { /* 第一次 */ }
const r = compare(data, old, Math.floor(Date.now() / 1000));
writeFileSync('road-out/state.json', JSON.stringify(r.state || {}));
if (existsSync('road-out/notify')) rmSync('road-out/notify');
if (r.notify) writeFileSync('road-out/notify', r.notify);
console.log('比對結果：' + (r.notify || '沒有變化'));
