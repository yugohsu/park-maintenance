/**
 * 購票提醒管家（USJ 快通／鈴鹿 賽道挑戰者／天王寺動物園）＋ 樂園維修資訊
 * 前端：https://yugohsu.github.io/park-maintenance/ 的「購票提醒」分頁
 *
 * 開賣規則（開賣時間都是日本 00:00 = 台灣前一天 23:00）：
 *   USJ 快通      ：入園日往前 2 個月（2/5 入園 → 12/4 台灣 23:00 開賣）
 *   鈴鹿 賽道挑戰者：入園日往前 42 天（11/19 看到最遠可買 12/31）
 * LINE 提醒：開賣前一天台灣時間 21:00，由芊芊助手推播
 * USJ 快通另外多一則「團員通知」：開賣前 10 天的隔天早上 8:00（台灣），附上日期已改好的購買教學連結
 *
 * 天王寺動物園：網路票（asoview）不指定日期，買了 1 個月內有效，不用搶開賣
 *   入園日是平日         → 入園前 14 天 台灣 21:00 提醒
 *   入園日是週六日／日本假日 → 入園前 30 天 台灣 21:00 提醒
 *   （提醒日不會早於「入園日往前 1 個月＋1 天」，避免買了票到入園日已過期）
 *
 * 指令碼屬性（專案設定 → 指令碼屬性）：
 *   LINE_TOKEN = 芊芊助手 Channel access token
 *   LINE_TO    = （舊設定）你自己的 LINE userId，第一次會自動變成收件人「我自己」
 *   APP_KEY    = 網頁通行碼（自己取，例如 4 位數字）
 * 第一次使用：執行 setup() 一次
 *
 * 收件人：在網頁「設定 → 收件人」新增（名字＋LINE ID）
 *   個人 ID：U 開頭 33 碼（對方要先加芊芊助手好友）
 *   群組 ID：C 開頭 33 碼（芊芊助手要在群組裡）
 *   每筆提醒可以勾選要傳給誰；每多一個人，就多用 1 則免費訊息額度
 */

var TW_OFFSET = 8 * 3600 * 1000;
var JP_OFFSET = 9 * 3600 * 1000;
var NOTIFY_HOUR_TW = 21;
var EARLY_HOUR_TW = 8;
var GUIDE_URL = 'https://yugohsu.github.io/park-maintenance/usj-guide.html?visit=';
var DATA_URL = 'https://yugohsu.github.io/park-maintenance/data.json';
var HOLIDAY_URL = 'https://holidays-jp.github.io/api/v1/date.json';

var ITEMS = {
  usj: { name: 'USJ 快速通關', park: '日本環球影城', monthsBefore: 2, earlyDays: 10 },
  suzuka: { name: '賽道挑戰者', park: '鈴鹿賽道樂園', daysBefore: 42, maintenanceId: 'suzuka' },
  tennoji: { name: '天王寺動物園 門票', park: '天王寺動物園', anytime: true, weekdayDays: 14, holidayDays: 30 },
};

// ---------- 網頁 API ----------
function doGet(e) {
  var p = (e && e.parameter) || {};
  if (!p.action) {
    return ContentService.createTextOutput('購票提醒管家運作中');
  }
  var out;
  try {
    var key = PropertiesService.getScriptProperties().getProperty('APP_KEY');
    if (key && p.key !== key) throw new Error('通行碼錯誤');
    if (p.action === 'list') out = { ok: true, list: getReminders() };
    else if (p.action === 'preview') out = { ok: true, preview: preview(p.item, p.visit) };
    else if (p.action === 'add') out = { ok: true, list: addReminder(p.item, p.visit, p.note, p.to) };
    else if (p.action === 'delete') out = { ok: true, list: deleteReminder(p.id) };
    else if (p.action === 'test') out = { ok: true, message: sendTest(p.rid) };
    else if (p.action === 'sendNow') out = { ok: true, message: sendNow(p.id, p.kind), list: getReminders() };
    else if (p.action === 'addRecipient') { addRecipient(p.name, p.lineId); out = { ok: true }; }
    else if (p.action === 'delRecipient') { delRecipient(p.rid); out = { ok: true }; }
    else throw new Error('未知的動作');
    if (p.action !== 'preview') {
      if (!out.list) out.list = getReminders();
      out.recipients = getRecipients();
    }
  } catch (err) {
    out = { ok: false, error: err.message || String(err) };
  }
  return ContentService.createTextOutput(JSON.stringify(out)).setMimeType(ContentService.MimeType.JSON);
}

// ---------- 資料存取 ----------
function loadList_() {
  var raw = PropertiesService.getScriptProperties().getProperty('REMINDERS');
  try { return raw ? JSON.parse(raw) : []; } catch (e) { return []; }
}

function saveList_(list) {
  PropertiesService.getScriptProperties().setProperty('REMINDERS', JSON.stringify(list));
}

// ---------- 收件人 ----------
function loadRecipients_() {
  var props = PropertiesService.getScriptProperties();
  var raw = props.getProperty('RECIPIENTS');
  var list = [];
  try { list = raw ? JSON.parse(raw) : []; } catch (e) { list = []; }
  // 第一次：把舊的 LINE_TO 變成「我自己」
  if (!raw) {
    var old = props.getProperty('LINE_TO');
    if (old) {
      list = [{ id: 'me', name: '我自己', to: old }];
      saveRecipients_(list);
    }
  }
  return list;
}

function saveRecipients_(list) {
  PropertiesService.getScriptProperties().setProperty('RECIPIENTS', JSON.stringify(list));
}

function getRecipients() {
  return loadRecipients_().map(function (x) {
    return { id: x.id, name: x.name, tail: x.to.slice(-4) };
  });
}

function addRecipient(name, lineId) {
  name = String(name || '').trim().slice(0, 20);
  lineId = String(lineId || '').replace(/\s/g, '');
  if (!name) throw new Error('請輸入名字');
  if (!/^[UCR][0-9a-f]{32}$/.test(lineId)) throw new Error('LINE ID 格式不對（U 或 C 開頭，共 33 碼）');
  var list = loadRecipients_();
  if (list.some(function (x) { return x.to === lineId; })) throw new Error('這個 ID 已經在收件人裡了');
  list.push({ id: Utilities.getUuid().slice(0, 8), name: name, to: lineId });
  saveRecipients_(list);
}

function delRecipient(rid) {
  saveRecipients_(loadRecipients_().filter(function (x) { return x.id !== rid; }));
}

/** 提醒的收件人：有勾選就用勾選的，沒勾（舊資料）就全部 */
function targetsOf_(r) {
  var all = loadRecipients_();
  if (!r.to || !r.to.length) return all;
  var picked = all.filter(function (x) { return r.to.indexOf(x.id) >= 0; });
  return picked.length ? picked : all;
}

// ---------- 日本假日 ----------
/** 日本國定假日表 { 'yyyy-mm-dd': '名稱' }，快取 6 小時 */
function holidays_() {
  var cache = CacheService.getScriptCache();
  var hit = cache.get('jpHolidays');
  if (hit) { try { return JSON.parse(hit); } catch (e) {} }
  try {
    var res = UrlFetchApp.fetch(HOLIDAY_URL, { muteHttpExceptions: true });
    if (res.getResponseCode() === 200) {
      var txt = res.getContentText();
      cache.put('jpHolidays', txt, 21600);
      return JSON.parse(txt);
    }
  } catch (e) {}
  return {};
}

/** 入園日是不是假日：週六日、日本國定假日、年初 1/2～1/3 */
function dayType_(visit) {
  var p = visit.split('-').map(Number);
  var wd = new Date(Date.UTC(p[0], p[1] - 1, p[2])).getUTCDay();
  var name = holidays_()[visit];
  if (name) return { holiday: true, label: '日本假日（' + name + '）' };
  if (p[1] === 1 && (p[2] === 2 || p[2] === 3)) return { holiday: true, label: '日本新年連假' };
  if (wd === 0 || wd === 6) return { holiday: true, label: '週末' };
  return { holiday: false, label: '平日' };
}

// ---------- 時間計算 ----------
function daysInMonth_(y, m) {
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

/** 入園日 yyyy-mm-dd → 開賣時間（UTC 毫秒，日本 00:00）；隨時可買的項目回傳入園日 */
function calcSaleTime_(visit, cfg) {
  var p = visit.split('-').map(Number);
  var y = p[0], m = p[1], d = p[2];
  if (cfg.anytime) {
    return Date.UTC(y, m - 1, d) - JP_OFFSET;
  }
  if (cfg.daysBefore) {
    return Date.UTC(y, m - 1, d - cfg.daysBefore) - JP_OFFSET;
  }
  m -= cfg.monthsBefore;
  while (m < 1) { m += 12; y -= 1; }
  d = Math.min(d, daysInMonth_(y, m));
  return Date.UTC(y, m - 1, d) - JP_OFFSET;
}

/** 提醒時間（UTC 毫秒）：一般是開賣前一天台灣 21:00；天王寺依平日／假日往前算 */
function calcNotifyTime_(saleMs, cfg, visit) {
  if (cfg && cfg.anytime) {
    var p = visit.split('-').map(Number);
    var days = dayType_(visit).holiday ? cfg.holidayDays : cfg.weekdayDays;
    var day = Date.UTC(p[0], p[1] - 1, p[2] - days);
    // 不早於「入園日往前 1 個月＋1 天」，買的票才會在入園日還有效
    var y = p[0], m = p[1] - 1;
    if (m < 1) { m += 12; y -= 1; }
    var earliest = Date.UTC(y, m - 1, Math.min(p[2], daysInMonth_(y, m)) + 1);
    if (day < earliest) day = earliest;
    return day + NOTIFY_HOUR_TW * 3600000 - TW_OFFSET;
  }
  var tw = new Date(saleMs + TW_OFFSET);
  return Date.UTC(tw.getUTCFullYear(), tw.getUTCMonth(), tw.getUTCDate() - 1, NOTIFY_HOUR_TW) - TW_OFFSET;
}

/** 團員通知時間（UTC 毫秒）：開賣日（台灣）往前 earlyDays 天的「隔天早上 8:00」；沒有就回傳 0 */
function calcEarlyTime_(saleMs, cfg) {
  if (!cfg || !cfg.earlyDays) return 0;
  var tw = new Date(saleMs + TW_OFFSET);
  return Date.UTC(tw.getUTCFullYear(), tw.getUTCMonth(), tw.getUTCDate() - cfg.earlyDays + 1, EARLY_HOUR_TW) - TW_OFFSET;
}

function fmtTw_(ms) {
  var t = new Date(ms + TW_OFFSET);
  var w = ['日', '一', '二', '三', '四', '五', '六'][t.getUTCDay()];
  return (t.getUTCMonth() + 1) + '/' + t.getUTCDate() + '（週' + w + '）' +
    ('0' + t.getUTCHours()).slice(-2) + ':' + ('0' + t.getUTCMinutes()).slice(-2);
}

function fmtVisit_(visit) {
  var p = visit.split('-').map(Number);
  var w = ['日', '一', '二', '三', '四', '五', '六'][new Date(Date.UTC(p[0], p[1] - 1, p[2])).getUTCDay()];
  return p[0] + '/' + p[1] + '/' + p[2] + '（週' + w + '）';
}

// ---------- 功能 ----------
function getReminders() {
  var now = Date.now();
  return loadList_()
    .sort(function (a, b) { return a.notifyMs - b.notifyMs; })
    .map(function (r) {
      var cfg = ITEMS[r.item];
      return {
        id: r.id, item: r.item, visitRaw: r.visit,
        itemName: cfg.name, park: cfg.park,
        visit: fmtVisit_(r.visit), note: r.note || '',
        sale: cfg.anytime ? '隨時可買' : fmtTw_(r.saleMs), notify: fmtTw_(r.notifyMs),
        dayType: cfg.anytime ? (r.dayLabel || '') : '',
        early: cfg.earlyDays ? fmtTw_(calcEarlyTime_(r.saleMs, cfg)) : '',
        earlySent: !!r.earlySent,
        sent: !!r.sent, past: r.saleMs < now,
        toNames: targetsOf_(r).map(function (x) { return x.name; }).join('、'),
        fail: r.fail || '',
      };
    });
}

function preview(item, visit) {
  var cfg = ITEMS[item];
  if (!cfg || !/^\d{4}-\d{2}-\d{2}$/.test(visit || '')) return null;
  var sale = calcSaleTime_(visit, cfg);
  var notify = calcNotifyTime_(sale, cfg, visit);
  return {
    sale: cfg.anytime ? '隨時可買' : fmtTw_(sale), notify: fmtTw_(notify),
    early: cfg.earlyDays ? fmtTw_(calcEarlyTime_(sale, cfg)) : '',
    dayType: cfg.anytime ? dayType_(visit).label : '',
    notifyPast: notify < Date.now(), salePast: sale < Date.now(),
  };
}

function addReminder(item, visit, note, to) {
  var cfg = ITEMS[item];
  if (!cfg) throw new Error('請選擇項目');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(visit || '')) throw new Error('請選擇入園日期');
  var sale = calcSaleTime_(visit, cfg);
  if (sale < Date.now()) throw new Error(cfg.anytime ? '入園日已經過了' : '這個日期已經開賣了，請直接去購買');
  var all = loadRecipients_();
  if (!all.length) throw new Error('請先到「設定」新增收件人');
  var ids = String(to || '').split(',').filter(function (x) {
    return all.some(function (y) { return y.id === x; });
  });
  if (!ids.length) throw new Error('請選擇要傳給誰');
  var list = loadList_();
  list.push({
    id: Utilities.getUuid(), item: item, visit: visit,
    note: String(note || '').slice(0, 40), to: ids,
    saleMs: sale, notifyMs: calcNotifyTime_(sale, cfg, visit), sent: false,
    earlySent: !cfg.earlyDays || calcEarlyTime_(sale, cfg) + 3 * 86400000 < Date.now(), // 太晚加入就不補發團員通知
    dayLabel: cfg.anytime ? dayType_(visit).label : '',
  });
  saveList_(list);
  checkAndNotify(); // 提醒時間已過但還沒開賣的，立刻補發
  return getReminders();
}

function deleteReminder(id) {
  saveList_(loadList_().filter(function (r) { return r.id !== id; }));
  return getReminders();
}

function sendTest(rid) {
  var x = loadRecipients_().filter(function (y) { return y.id === rid; })[0];
  if (!x) throw new Error('找不到這個收件人');
  pushLine_(x.to, '【測試】' + x.name + ' 你好，這是芊芊助手的購票提醒，之後會在開賣前一天 ' + NOTIFY_HOUR_TW + ':00 通知你。');
  return '已傳測試訊息給 ' + x.name;
}

/** 手動立即發送：kind = early（團員通知）或 main（開賣提醒）。發送後標記已發，到時候不會重複發 */
function sendNow(id, kind) {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) throw new Error('系統忙碌中，請再按一次');
  try {
    var list = loadList_();
    var r = list.filter(function (x) { return x.id === id; })[0];
    if (!r) throw new Error('找不到這筆提醒');
    var cfg = ITEMS[r.item];
    if (kind === 'early' && !cfg.earlyDays) throw new Error('這個項目沒有團員通知');
    var targets = targetsOf_(r);
    if (!targets.length) throw new Error('這筆提醒沒有收件人');
    var msg = kind === 'early' ? buildEarlyMessage_(r, cfg) : buildMessage_(r, cfg);
    var ok = [], fails = [];
    targets.forEach(function (x) {
      try { pushLine_(x.to, msg); ok.push(x.name); } catch (e) { fails.push(x.name); }
    });
    if (kind === 'early') r.earlySent = true; else { r.sent = true; r.earlySent = true; }
    r.fail = fails.length ? fails.join('、') + ' 沒收到' : '';
    saveList_(list);
    if (!ok.length) throw new Error('發送失敗：' + fails.join('、') + ' 沒收到');
    return '已傳給 ' + ok.join('、') + (fails.length ? '（' + fails.join('、') + ' 沒收到）' : '');
  } finally {
    lock.releaseLock();
  }
}

/** 取得某樂園在入園日的維修設施（中文） */
function maintenanceOn_(parkId, visit) {
  try {
    var data = JSON.parse(UrlFetchApp.fetch(DATA_URL + '?t=' + Date.now(), { muteHttpExceptions: true }).getContentText());
    var park = (data.parks || []).filter(function (p) { return p.id === parkId; })[0];
    if (!park || park.status !== 'ok') return null;
    return park.items.filter(function (it) {
      return it.periods.some(function (q) { return q[0] <= visit && (q[1] === null || q[1] >= visit); });
    }).map(function (it) { return it.text_zh || it.text; });
  } catch (e) {
    return null;
  }
}

/** 組團員通知訊息（開賣前 10 天） */
function buildEarlyMessage_(r, cfg) {
  var tw = new Date(r.saleMs + TW_OFFSET);
  var w = ['日', '一', '二', '三', '四', '五', '六'][tw.getUTCDay()];
  var left = Math.round((r.saleMs - Date.now()) / 86400000);
  return '【' + cfg.name + ' 購買通知】\n' +
    '入園日：' + fmtVisit_(r.visit) +
    (r.note ? '\n行程：' + r.note : '') + '\n\n' +
    '快速通關將在 ' + (tw.getUTCMonth() + 1) + '/' + tw.getUTCDate() + '（週' + w + '）台灣時間 23:00 開賣' +
    (left > 0 ? '（還有 ' + left + ' 天）' : '') + '\n' +
    '快通數量有限，熱門設施很快就會賣完，要買的家庭請在開賣當晚準時購買。\n\n' +
    '請大家先準備：\n' +
    '・登入 Klook 帳號（可以用臉書登入）\n' +
    '・準備好信用卡\n' +
    '・先決定要買哪一種快通、幾張\n\n' +
    '購買教學（日期已經改好）：\n' + GUIDE_URL + r.visit + '\n\n' +
    '開賣前一天會再提醒一次。';
}

/** 組 LINE 訊息 */
function buildMessage_(r, cfg) {
  if (cfg.anytime) {
    var label = r.dayLabel || dayType_(r.visit).label;
    var isHoliday = label !== '平日';
    return '【' + cfg.name + ' 購買提醒】\n' +
      '樂園：' + cfg.park + '\n' +
      '入園日：' + fmtVisit_(r.visit) + '（' + label + '）' +
      (r.note ? '\n備註：' + r.note : '') + '\n\n' +
      (isHoliday
        ? '入園日是假日，官網寫週六日、假日先買先贏，今晚就去買。'
        : '入園日是平日，不會賣完，現場窗口也買得到，有空再買就好。') +
      '\n網路票在 asoview 購買，買了以後 1 個月內有效，不用指定日期。';
  }
  var tw = new Date(r.saleMs + TW_OFFSET);
  var nowTw = new Date(Date.now() + TW_OFFSET);
  var dayDiff = Math.round((Date.UTC(tw.getUTCFullYear(), tw.getUTCMonth(), tw.getUTCDate()) -
    Date.UTC(nowTw.getUTCFullYear(), nowTw.getUTCMonth(), nowTw.getUTCDate())) / 86400000);
  var wd = ['日', '一', '二', '三', '四', '五', '六'][tw.getUTCDay()];
  var when = (dayDiff === 0 ? '今天 ' : dayDiff === 1 ? '明天 ' : '') + (tw.getUTCMonth() + 1) + '/' + tw.getUTCDate() + '（週' + wd + '）';
  var msg =
    '【' + cfg.name + ' 購買提醒】\n' +
    when + ' 台灣時間 23:00 開賣\n' +
    '樂園：' + cfg.park + '\n' +
    '入園日：' + fmtVisit_(r.visit) +
    (r.note ? '\n備註：' + r.note : '');
  if (cfg.maintenanceId) {
    var m = maintenanceOn_(cfg.maintenanceId, r.visit);
    if (m === null) msg += '\n\n入園日維修資訊：暫時查不到，請看官網';
    else if (!m.length) msg += '\n\n入園日維修設施：目前沒有';
    else msg += '\n\n入園日維修設施（' + m.length + ' 筆）：\n・' + m.slice(0, 10).join('\n・');
  }
  if (r.item === 'usj') msg += '\n\n購買教學（日期已經改好）：\n' + GUIDE_URL + r.visit;
  return msg + '\n\n請先登入帳號、準備好付款方式。';
}

// ---------- 定時檢查（每 1 分鐘） ----------
function checkAndNotify() {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) return;
  try {
    var now = Date.now();
    var list = loadList_();
    var changed = false;
    // 團員通知（開賣前 10 天）
    list.forEach(function (r) {
      var cfg = ITEMS[r.item];
      if (!cfg || !cfg.earlyDays || r.earlySent || r.sent || r.saleMs < now) return;
      var earlyMs = calcEarlyTime_(r.saleMs, cfg);
      if (earlyMs > now) return;
      if (now > earlyMs + 3 * 86400000) { r.earlySent = true; changed = true; return; } // 過太久就不補發
      var targets = targetsOf_(r);
      if (!targets.length) return;
      var msg = buildEarlyMessage_(r, cfg);
      var fails = [];
      targets.forEach(function (x) {
        try { pushLine_(x.to, msg); } catch (e) { fails.push(x.name); }
      });
      r.fail = fails.length ? '團員通知：' + fails.join('、') + ' 沒收到' : '';
      r.earlySent = true;
      changed = true;
    });
    list.forEach(function (r) {
      if (r.sent || r.notifyMs > now || r.saleMs < now) return;
      var cfg = ITEMS[r.item];
      var targets = targetsOf_(r);
      if (!targets.length) return; // 沒有收件人就先不發，等新增後再補發
      var msg = buildMessage_(r, cfg);
      var fails = [];
      targets.forEach(function (x) {
        try { pushLine_(x.to, msg); } catch (e) { fails.push(x.name); }
      });
      r.fail = fails.length ? fails.join('、') + ' 沒收到' : '';
      r.sent = true;
      changed = true;
    });
    var kept = list.filter(function (r) { return r.saleMs > now - 7 * 86400000; });
    if (changed || kept.length !== list.length) saveList_(kept);
  } finally {
    lock.releaseLock();
  }
}

function pushLine_(to, text) {
  var token = PropertiesService.getScriptProperties().getProperty('LINE_TOKEN');
  if (!token) throw new Error('尚未設定 LINE_TOKEN');
  if (!to) throw new Error('沒有收件人');
  var res = UrlFetchApp.fetch('https://api.line.me/v2/bot/message/push', {
    method: 'post',
    contentType: 'application/json',
    headers: { Authorization: 'Bearer ' + token },
    payload: JSON.stringify({ to: to, messages: [{ type: 'text', text: text }] }),
    muteHttpExceptions: true,
  });
  if (res.getResponseCode() !== 200) {
    throw new Error('LINE 發送失敗（' + res.getResponseCode() + '）：' + res.getContentText());
  }
}

/** 第一次使用（或改版後）：執行一次，建立每 1 分鐘的檢查 */
function setup() {
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === 'checkAndNotify') ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger('checkAndNotify').timeBased().everyMinutes(1).create();
  UrlFetchApp.fetch(DATA_URL); // 觸發外部連線授權
  return '設定完成';
}
