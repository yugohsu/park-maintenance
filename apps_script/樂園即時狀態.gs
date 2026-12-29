/**
 * 樂園即時狀態（給 GitHub Pages 手機網頁「即時狀態」分頁使用）
 *
 * 安裝方式：
 * 1. 到 https://script.google.com 新增一個專案，取名「樂園即時狀態」
 * 2. 把預設的程式碼全部刪掉，貼上這個檔案全部內容，按儲存
 * 3. 右上角「部署」→「新增部署作業」→ 類型選「網頁應用程式」
 *    執行身分：我　／　誰可以存取：所有人 → 部署
 * 4. 複製「網頁應用程式網址」(結尾是 /exec)，貼到 docs/index.html 的 LIVE_API
 *    （或直接打開網頁「即時狀態」分頁，把網址貼進去按儲存）
 *
 * 測試：部署後在瀏覽器打開「網址?park=nagashima」就能看到資料
 */

var TZ = "Asia/Tokyo";
var CACHE_SECONDS = 60;          // 同一個樂園 60 秒內不重抓
var UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1";

var PARKS = [
  { id: "nagashima", name: "長島溫泉樂園", url: "https://www.nagashima-onsen.co.jp/spaland/attraction/status.html" },
  { id: "legoland",  name: "樂高樂園",     url: "https://www.legoland.jp/zh-hant/" },
  { id: "suzuka",    name: "鈴鹿賽道樂園", url: "https://apps.mobilityland.co.jp/suzuka/norimono/" },
  { id: "hirakata",  name: "枚方公園",     url: "https://www.hirakatapark.co.jp/situation/" },
  { id: "usj",       name: "日本環球影城", url: "https://www.usj.co.jp/web/ja/jp/attractions" }
];

// 設施中文名稱（依導遊用的中文地圖），沒有的會自動用 Google 翻譯
var RIDE_NAMES = {
  nagashima: {
    "スチールドラゴン2000": "鐵龍2000", "アクロバット": "特技飛行", "白鯨": "白鯨",
    "スターフライヤー": "星際飛行", "ジャイアントフリスビー": "超級飛盤", "スペースショット": "太空梭",
    "フライングカーペット": "飛天魔毯", "パラトルーパー": "五彩降落傘", "ジャンボバイキング": "巨無霸海盜船",
    "ジェットコースター": "雲霄飛車", "ダブルワイルドマウス": "飛天滑鼠", "ワイルドマウス": "飛天滑鼠",
    "シュートザシュート": "激流湧進", "フリーフォール": "自由落體", "ジェットスキー": "摩托艇",
    "ロックンロール": "旋轉搖滾", "ウェーブスウィンガー": "旋轉鞦韆", "テレコンバット": "空中戰機",
    "大観覧車オーロラ": "極光大摩天輪", "ピーターラビットコースター": "彼得兔滑車", "マジックバイク": "魔術輕騎",
    "スピンボート": "旋轉船", "くるくるヘリコプター": "迴旋直升機", "ダックス": "臘腸狗",
    "ウォーターショット": "水槍戰士", "あしかさんのサーカス": "海獅先生的馬戲團", "チルドレンコースター": "小小飛車",
    "メリーゴーランド": "旋轉木馬", "バイキング": "海盜船", "ケロヨンジャンプ": "青蛙跳",
    "バルーンレース": "熱氣球", "そらとぶぞうさん": "飛天大象先生", "レッドバロン": "紅色戰士機",
    "モトクロス": "摩托車越野賽", "ティーカップ": "快樂轉杯", "サーキット2000": "環道2000",
    "ブランブラン": "盪盪鞦韆", "汽車": "蒸氣火車", "嵐": "暴風", "コークスクリュー": "開瓶器",
    "シャトルループ": "穿梭循環", "ルーピングスター": "旋轉星星", "お化け屋敷": "鬼屋"
  },
  legoland: {
    "Lloyd's Spinjitzu Spinners": "Lloyd旋轉柔術旋轉器", "Anchors Away!": "拋錨"
  },
  suzuka: {
    "コチラドライビングスクール": "酷奇拉駕駛學校", "テストフライト": "測試飛行員", "プッチパトロール": "小小巡邏隊",
    "ルンルンバルーン": "飄飄熱氣球", "チララのフラワーワゴン": "綺拉拉的花車", "でんでんむし": "點點蝸牛車",
    "ene-1（エネワン）": "節能競賽", "ene-1": "節能競賽", "ロッキーコースター": "搖滾雲霄飛車", "モトファイター": "摩托戰士"
  },
  hirakata: {
    "クレージーマウス": "急轉過山車 瘋狂老鼠", "レッドファルコン": "紅色獵鷹", "ドルフィンパラダイス": "海豚樂園",
    "エルフ": "木製過山車 ELF", "パチャンガ": "激流勇進 PACHANGA", "スカイウォーカー": "摩天輪 天空行者",
    "ウィザードのまじかるジャンピン": "法師的魔幻跳躍", "カイトフライヤー": "風箏飛人",
    "サーキット2000": "環形飛車2000", "メリーゴーランド": "旋轉木馬"
  },
  usj: {
    "Despicable Me Minion Mayhem": "小小兵乘車遊", "Freeze Ray Sliders": "小小兵冰凍雷射光乘車遊",
    "Illumination's Villain-con Minion Blast": "小小兵壞蛋大會射擊",
    "Flight of the Hippogriff": "鷹馬的飛行", "Harry Potter and the Forbidden Journey": "哈利波特禁忌之旅",
    "Ollivanders": "奧利凡德商店", "Hello Kitty's Cupcake Dream": "Hello Kitty 夢幻蛋糕杯",
    "Hello Kitty's Ribbon Collection": "Hello Kitty 蝴蝶結大收藏",
    "Hollywood Dream -The Ride - Backdrop-": "好萊塢美夢乘車遊 逆轉世界", "Backdrop": "好萊塢美夢乘車遊 逆轉世界",
    "Hollywood Dream - The Ride": "好萊塢美夢乘車遊",
    "JAWS": "大白鯊", "ジョーズ": "大白鯊", "Jurassic Park": "侏羅紀公園乘船遊", "The Flying Dinosaur": "飛天翼龍",
    "Mario Kart": "瑪利歐賽車", "Mine Cart Madness": "咚奇剛的瘋狂礦車", "Yoshi's Adventure": "耀西冒險",
    "Playing with Curious George": "和好奇猴喬治一起玩", "Sesame Street 4-D": "芝麻街 4-D 電影魔術",
    "Shrek": "史瑞克 4-D 歷險記", "SING ON TOUR": "歡唱人生巡迴演出", "Space Fantasy": "太空幻想列車",
    "The Flying Snoopy": "飛天史努比", "Snoopy's Flying Ace Adventure": "史努比王牌飛行員大冒險",
    "Detective Conan": "名偵探柯南 世界", "Sadako": "貞子的詛咒 恐怖乘車遊", "葬送のフリーレン": "葬送的芙莉蓮 故事乘車遊"
  }
};

// ============================================================================
// 網頁入口：?park=nagashima（或 all）
// ============================================================================
function doGet(e) {
  var want = (e && e.parameter && e.parameter.park) || "all";
  var list = want === "all" ? PARKS : PARKS.filter(function (p) { return p.id === want; });
  var out = {
    ok: true,
    updated: Utilities.formatDate(new Date(), "Asia/Taipei", "MM/dd HH:mm"),
    parks: list.map(getParkCached)
  };
  return ContentService.createTextOutput(JSON.stringify(out)).setMimeType(ContentService.MimeType.JSON);
}

function getParkCached(p) {
  var cache = CacheService.getScriptCache();
  var key = "live2_" + p.id;
  var hit = cache.get(key);
  if (hit) return JSON.parse(hit);
  var res;
  try {
    res = ({ nagashima: liveNagashima, legoland: liveLegoland, suzuka: liveSuzuka, hirakata: liveHirakata, usj: liveUsj })[p.id](p);
    res.ok = true;
  } catch (err) {
    res = { ok: false, error: String(err && err.message || err) };
  }
  res.id = p.id; res.name = p.name; res.url = res.url || p.url;
  res.checked = Utilities.formatDate(new Date(), "Asia/Taipei", "HH:mm");
  finish(res);
  try { cache.put(key, JSON.stringify(res), CACHE_SECONDS); } catch (e) {}
  return res;
}

// 依營業時間判斷「營業中／尚未開園／已閉園／今日休園」
function finish(res) {
  if (!res.ok) { res.status = "unknown"; return; }
  if (res.closedToday) { res.status = "closed"; return; }
  var m = /(\d{1,2}):(\d{2})\s*[～~〜\-－]\s*(\d{1,2}):(\d{2})/.exec(res.hours || "");
  if (!m) { res.status = res.status || "unknown"; return; }
  var now = nowMinutes();
  var open = +m[1] * 60 + +m[2], close = +m[3] * 60 + +m[4];
  res.status = now < open ? "before" : now >= close ? "after" : "open";
}

// ============================================================================
// 長島溫泉樂園：官網「本日のパーク」+ 數位地圖的即時運行資料
// ============================================================================
function liveNagashima(p) {
  var res = { rides: [], notes: [] };

  // (1) 今日營業時間（官網不接受 Google 主機連線時就略過，改用設施狀態判斷）
  var txt = "";
  try { txt = stripTags(fetchText(p.url)); } catch (e) { res.notes.push("今日營業時間請看官網"); }
  var seg = /日付\s*(\d{1,2})\/(\d{1,2})[\s\S]{0,40}?遊園地([\s\S]{0,300}?)(湯あみの島|なばなの里)/.exec(txt);
  if (seg) {
    var t = today();
    if (+seg[1] === t.m && +seg[2] === t.d) {
      var body = seg[3];
      var hm = /(\d{1,2}:\d{2})\s*[～~〜]\s*(\d{1,2}:\d{2})/.exec(body);
      if (hm) res.hours = hm[1] + "～" + hm[2];
      else if (/休園|休業/.test(body)) res.closedToday = true;
      var last = /入場受付終了\s*(\d{1,2}:\d{2})/.exec(body);
      if (last) res.notes.push("入場受付到 " + last[1]);
    } else {
      res.notes.push("官網還沒更新今天的營業時間");
    }
  }

  // (2) 各設施即時狀態（數位地圖）
  var data = JSON.parse(fetchText("https://platinumaps.jp/map/api/maps/827/waitingtime"));
  var names = nagashimaSpotNames(data);
  var todayStr = today().str;
  data.forEach(function (w) {
    var raw = names[w.spotId];
    if (!raw || w.statusType === 0) return;
    if (/[｜|【]|ショップ|料理|ゲーム|ギャラリー|ひろば/.test(raw)) return;   // 餐廳、商店、優先券、遊戲區
    var upd = w.waitingTimeUpdatedAt ? new Date(w.waitingTimeUpdatedAt) : null;
    var updToday = upd && Utilities.formatDate(upd, TZ, "yyyy-MM-dd") === todayStr;
    var r = { ja: cleanNagashima(raw) };
    if (w.isTemporallyClosed) r.state = "stop";
    else if (!updToday) r.state = "nodata";
    else if (w.isTemporallyPaused) r.state = "pause";
    else {
      r.state = "run";
      if (w.waitingTimeVisible) r.wait = w.waitingTime;
    }
    if (updToday) r.time = Utilities.formatDate(upd, "Asia/Taipei", "HH:mm");
    res.rides.push(r);
  });
  addChinese(res.rides, "nagashima");
  if (!res.hours && !res.closedToday) res.status = rideStatus(res.rides);
  res.source = "官網數位地圖";
  return res;
}

// 設施編號 → 名稱（地圖資料很大，只留有即時狀態的設施，記 6 小時）
function nagashimaSpotNames(data) {
  var cache = CacheService.getScriptCache();
  var hit = cache.get("nagashima_spots");
  var map = hit ? JSON.parse(hit) : null;
  var missing = !map || data.some(function (w) { return w.statusType && !(w.spotId in map); });
  if (!missing) return map;
  var want = {};
  data.forEach(function (w) { if (w.statusType) want[w.spotId] = true; });
  var j = JSON.parse(fetchText("https://platinumaps.jp/map/maps/827/spots?culture=ja"));
  map = {};
  (j.spots || []).forEach(function (s) { if (want[s.id]) map[s.id] = s.title; });
  data.forEach(function (w) { if (w.statusType && !(w.spotId in map)) map[w.spotId] = ""; });
  try { cache.put("nagashima_spots", JSON.stringify(map), 21600); } catch (e) {}
  return map;
}

function cleanNagashima(t) {
  return String(t).replace(/^[★☆\s]+/, "").replace(/[（(][A-Za-z\s]+[）)]$/, "").trim();
}

// ============================================================================
// 樂高樂園：Queue-Times.com 公開資料
// ============================================================================
function liveLegoland(p) {
  var res = { rides: [], notes: [], source: "Queue-Times.com" };
  var j = JSON.parse(fetchText("https://queue-times.com/parks/285/queue_times.json"));
  var rides = [];
  (j.lands || []).forEach(function (l) { rides = rides.concat(l.rides || []); });
  rides = rides.concat(j.rides || []);
  var todayStr = today().str, anyToday = false, openCount = 0;
  rides.forEach(function (x) {
    var upd = x.last_updated ? new Date(x.last_updated) : null;
    var updToday = upd && Utilities.formatDate(upd, TZ, "yyyy-MM-dd") === todayStr;
    if (updToday) anyToday = true;
    var r = { en: x.name };
    if (!updToday) r.state = "nodata";
    else if (x.is_open) {
      r.state = "run";
      if (LEGO_MAIN.test(x.name)) openCount++;   // 展示區、商店類整天顯示開放，不算
      if (x.wait_time > 0) r.wait = x.wait_time;
    }
    else r.state = "stop";
    if (updToday) r.time = Utilities.formatDate(upd, "Asia/Taipei", "HH:mm");
    res.rides.push(r);
  });
  addChinese(res.rides, "legoland");
  // 樂高官網沒有公開營業時間資料，用主要設施有沒有運行來判斷
  if (!anyToday) res.status = "unknown";
  else res.status = openCount > 0 ? "open" : "allstop";
  res.notes.push("樂高沒有公開今日營業時間，請以官網營業日曆為準");
  try { res.shows = legoShows(); } catch (e) { res.showsError = "表演時刻暫時讀不到，請看官網"; }
  return res;
}

// ============================================================================
// 日本環球影城：Queue-Times.com（等候時間、運行中／停止）
// ============================================================================
function liveUsj(p) {
  var res = { rides: [], notes: [], source: "Queue-Times.com" };
  var j = JSON.parse(fetchText("https://queue-times.com/parks/284/queue_times.json"));
  var rides = [];
  (j.lands || []).forEach(function (l) { rides = rides.concat(l.rides || []); });
  rides = rides.concat(j.rides || []);
  var todayStr = today().str, anyToday = false, openCount = 0;
  rides.forEach(function (x) {
    var upd = x.last_updated ? new Date(x.last_updated) : null;
    var updToday = upd && Utilities.formatDate(upd, TZ, "yyyy-MM-dd") === todayStr;
    if (updToday) anyToday = true;
    var name = String(x.name || "").replace(/[™®]/g, "").replace(/\s+/g, " ").trim();
    var r = /[\u3040-\u30ff\u4e00-\u9fff]/.test(name) ? { ja: name } : { en: name };
    if (!updToday) r.state = "nodata";
    else if (x.is_open) { r.state = "run"; openCount++; if (x.wait_time > 0) r.wait = x.wait_time; }
    else r.state = "stop";
    if (updToday) r.time = Utilities.formatDate(upd, "Asia/Taipei", "HH:mm");
    res.rides.push(r);
  });
  addChinese(res.rides, "usj");
  if (!anyToday) res.status = "unknown";
  else res.status = openCount > 0 ? "open" : "allstop";
  res.notes.push("任天堂世界可能需要整理券才能入場，請看官方 App");
  return res;
}

// ============================================================================
// 樂高樂園：今日表演／4D 電影時刻（官網「ショースケジュール」月曆表）
// ============================================================================
var SHOW_SCHEDULE_URL = "https://www.legoland.jp/operation/info/show-schedule/";
var SHOW_NAMES = [
  [/ニンジャゴー/, "樂高旋風忍者 現場秀"],
  [/パレス.?シネマ/, "殿堂影院 4D 電影"],
  [/ホプシー/, "和霍普西一起玩！"],
  [/またきてマーチ/, "歡送遊行「再來玩進行曲」"],
  [/トナカイ/, "馴鹿送來的溫馨聖誕禮物"]
];

function legoShows() {
  var t = today();
  var cache = CacheService.getScriptCache();
  var key = "lego_shows_" + t.str;
  var hit = cache.get(key);
  if (hit) return JSON.parse(hit);
  var list = parseLegoShows(fetchText(SHOW_SCHEDULE_URL), t.y, t.m, t.d);
  var out = { url: SHOW_SCHEDULE_URL, found: !!list, items: [] };
  if (list) {
    var need = [];
    list.forEach(function (s) {
      for (var i = 0; i < SHOW_NAMES.length; i++) if (SHOW_NAMES[i][0].test(s.ja)) { s.zh = SHOW_NAMES[i][1]; break; }
      if (!s.zh) need.push(s);
      if (/パレス.?シネマ/.test(s.ja)) s.films = palaceFilms();
    });
    need.forEach(function (s) { try { s.zh = LanguageApp.translate(s.ja, "ja", "zh-TW"); } catch (e) {} });
    out.items = list;
  }
  try { cache.put(key, JSON.stringify(out), 3 * 3600); } catch (e) {}
  return out;
}

// 解析月曆表：表頭是代號（N、P…），說明列是「N：表演名稱」，每一天一列
function parseLegoShows(html, y, m, d) {
  var parts = html.split(/class="accordion-item"/).slice(1);
  for (var k = 0; k < parts.length; k++) {
    var part = parts[k];
    var ym = /(\d{4})年(\d{1,2})月/.exec(part);
    if (!ym || +ym[1] !== y || +ym[2] !== m) continue;
    var cols = [], names = {}, rows = part.match(/<tr[\s\S]*?<\/tr>/g) || [];
    for (var i = 0; i < rows.length; i++) {
      var cells = [], cm, re = /<td[^>]*>([\s\S]*?)<\/td>/g;
      while ((cm = re.exec(rows[i]))) cells.push(stripTags(cm[1]).trim());
      if (!cells.length) continue;
      if (!cols.length && cells.length > 1 && cells.slice(1).every(function (c) { return /^[A-Z]$/.test(c); })) { cols = cells.slice(1); continue; }
      var lg = cells.join("\n").match(/^[A-Z]\s*[：:]\s*.+$/gm);
      if (lg && !/^\d/.test(cells[0])) {
        lg.forEach(function (l) { var mm = /^([A-Z])\s*[：:]\s*(.+)$/.exec(l); names[mm[1]] = mm[2].trim(); });
        continue;
      }
      var dm = /^(\d{1,2})(?:\D|$)/.exec(cells[0]);
      if (!dm || +dm[1] !== d) continue;
      return cols.map(function (c, j) {
        return { key: c, ja: names[c] || c, times: (cells[j + 1] || "").match(/\d{1,2}:\d{2}/g) || [] };
      });
    }
  }
  return null;
}

// 殿堂影院目前上映的 4D 片單（官網中文介紹頁）
function palaceFilms() {
  var cache = CacheService.getScriptCache();
  var hit = cache.get("lego_films");
  if (hit) return JSON.parse(hit);
  var films = [];
  try {
    var txt = stripTags(fetchText("https://www.legoland.jp/zh-hant/resort-guide/legoland/attractions/palace-cinema/"));
    var m = /上演影片\n([\s\S]*?)\n查看/.exec(txt);
    if (m) films = m[1].split("\n").map(function (x) { return x.trim(); }).filter(function (x) { return x && x.length < 40; });
  } catch (e) {}
  try { cache.put("lego_films", JSON.stringify(films), 12 * 3600); } catch (e) {}
  return films;
}

var LEGO_MAIN = /The Dragon|Lost Kingdom|Observation Tower|Submarine|Splash Battle|Driving School|Merlin's Flying|Flying NINJAGO|Kai's Sky|Cargo Ace|S\.Q\.U\.I\.D|Coast Guard|Beetle Bounce|DUPLO® Express/i;

// 沒有營業時間時，用設施狀態判斷：今天有設施在運行 → 營業中
function rideStatus(rides) {
  var today = rides.filter(function (r) { return r.state !== "nodata"; });
  if (!today.length) return "unknown";
  return today.some(function (r) { return r.state === "run"; }) ? "open" : "allstop";
}

// ============================================================================
// 鈴鹿賽道樂園：官方「本日のアトラクション営業案内」
// ============================================================================
function liveSuzuka(p) {
  var res = { rides: [], notes: [] };

  // (1) 今日營業時間
  try {
    var top = stripTags(fetchText("https://www.suzukacircuit.jp/park/"));
    var h = /(\d{4})年(\d{1,2})月(\d{1,2})日[^\n]{0,8}?の営業時間\s*([^\n]+)/.exec(top);
    var t = today();
    if (h && +h[2] === t.m && +h[3] === t.d) {
      var v = h[4].trim();
      var hm = /(\d{1,2}:\d{2})\s*[～~〜]\s*(\d{1,2}:\d{2})/.exec(v);
      if (hm) res.hours = hm[1] + "～" + hm[2];
      else if (/休園|休業/.test(v)) res.closedToday = true;
    }
  } catch (e) {}
  if (!res.hours && !res.closedToday) res.notes.push("今日營業時間請看官網（開園前等候時間也會顯示）");

  // (2) 各設施狀態
  var html = fetchText(p.url);
  var date = /<h1>[\s\S]*?<p>\s*(\d{1,2})月(\d{1,2})日/.exec(html);
  var t2 = today();
  var isToday = !date || (+date[1] === t2.m && +date[2] === t2.d);
  if (!isToday) res.notes.push("官方頁面還沒更新今天的資料");

  var stopped = {};
  var sus = /<div id="suspend">([\s\S]*?)<\/div>/.exec(html);
  if (sus) {
    stripTags(sus[1]).split(/\n|・/).forEach(function (line) {
      var n = suzukaName(line);
      if (n && !/運休アトラクション/.test(line)) stopped[n] = true;
    });
  }
  var cm = /<div class="comment">([\s\S]*?)<\/div>/.exec(html);
  if (cm) {
    stripTags(cm[1]).split("\n").forEach(function (line) {
      line = line.trim();
      if (line && /運休|営業終了|休止|中止|遅れ|開始/.test(line) && !/^※/.test(line)) res.notes.push(line);
    });
  }

  var re = /<tr class="attraction\d+">([\s\S]*?)<\/tr>/g, m;
  while ((m = re.exec(html))) {
    var th = /<th>([\s\S]*?)<\/th>/.exec(m[1]);
    var td = /<td>([\s\S]*?)<\/td>/.exec(m[1]);
    if (!th) continue;
    var name = suzukaName(stripTags(th[1]).replace(/^[\s\S]*?(?=[^\s])/, ""));
    if (!name) continue;
    var cell = td ? stripTags(td[1]).replace(/\s+/g, " ").trim() : "";
    var r = { ja: name };
    var wm = /(\d+)\s*分/.exec(cell);
    if (!isToday) r.state = "nodata";
    else if (stopped[name] || /運休|休止|中止|終了/.test(cell)) { r.state = "stop"; if (cell && !wm) r.text = cell; }
    else if (wm) { r.state = "run"; r.wait = +wm[1]; r.within = /以内/.test(cell); }
    else { r.state = cell ? "info" : "run"; if (cell) r.text = cell; }
    res.rides.push(r);
    delete stopped[name];
  }
  Object.keys(stopped).forEach(function (n) { res.rides.push({ ja: n, state: isToday ? "stop" : "nodata" }); });
  addChinese(res.rides, "suzuka");
  res.rides.forEach(function (r) { if (r.text) r.text = translateNotes([r.text], "suzuka")[0]; });
  res.notes = translateNotes(res.notes, "suzuka");
  res.source = "官方營業案內";
  return res;
}

function suzukaName(s) {
  s = String(s || "").replace(/^[\s・]+/, "").replace(/^[\u2460-\u24ff\u3251-\u325f\u32b1-\u32bf]\s*/, "");
  s = s.split(/[(（]/)[0].replace(/[\s　]+$/, "").trim();
  if (/^ene-1/.test(s)) s = "ene-1";
  return s.length >= 2 ? s : "";
}

// ============================================================================
// 枚方公園：官網營業日曆 API + 休止情報
// ============================================================================
function liveHirakata(p) {
  var res = { rides: [], notes: [], source: "官網" };
  var t = today();
  var ymd = t.str.replace(/-/g, "");
  var cal = JSON.parse(fetchText("https://www.hirakatapark.co.jp/wp-json/wp/v2/sales_calendar?calendar_day=" + ymd + "&_fields=acf"));
  var acf = cal && cal[0] && cal[0].acf;
  if (acf) {
    if (acf.type === "closed") res.closedToday = true;
    else if (acf.calendar_starttime && acf.calendar_endtime) {
      res.hours = acf.calendar_starttime.slice(0, 5).replace(/^0/, "") + "～" + acf.calendar_endtime.slice(0, 5).replace(/^0/, "");
    }
    if (acf.add_text && acf.type !== "closed") res.notes.push(acf.add_text);
  }

  var html = fetchText(p.url);
  var re = /<tr>\s*<td class="situation__td">([\s\S]*?)<\/td>\s*<td class="situation__td">([\s\S]*?)<\/td>/g, m;
  while ((m = re.exec(html))) {
    var name = stripTags(m[1]).trim();
    var info = stripTags(m[2]).replace(/\s+/g, " ").trim();
    if (!name || !coversToday(info, t)) continue;
    var timeOnly = /\d{1,2}:\d{2}/.test(info);
    res.rides.push({ ja: name, state: timeOnly ? "pause" : "stop", text: info });
  }
  addChinese(res.rides, "hirakata");
  res.rides.forEach(function (r) { r.text = translateNotes([r.text], "hirakata")[0]; });
  res.notes = translateNotes(res.notes, "hirakata");
  res.notes.push("枚方公園官網沒有每個設施的即時狀態，這裡只列出今天的休止公告");
  return res;
}

// 「10月13日(火)〜16日(金)」「1月16日(土)〜2月17日(水)」「10月21日(水) 10:00〜13:00」是否包含今天
function coversToday(info, t) {
  var re = /(\d{1,2})月(\d{1,2})日(?:\s*[（(][^）)]*[）)])?(?:\s*[〜～~\-－]\s*(?:(\d{1,2})月)?(\d{1,2})日)?/g, m, any = false;
  var cur = t.m * 100 + t.d;
  while ((m = re.exec(info))) {
    any = true;
    var s = +m[1] * 100 + +m[2];
    var e = m[4] ? (+(m[3] || m[1])) * 100 + +m[4] : s;
    if (e < s) { if (cur >= s || cur <= e) return true; }   // 跨年
    else if (cur >= s && cur <= e) return true;
  }
  return !any;   // 沒寫日期（長期休止）也列出
}

// ============================================================================
// 共用工具
// ============================================================================
function fetchText(url) {
  var r = UrlFetchApp.fetch(url, {
    muteHttpExceptions: true, followRedirects: true,
    headers: { "User-Agent": UA, "Accept-Language": "ja,zh-TW;q=0.8" }
  });
  var code = r.getResponseCode();
  if (code >= 400) throw new Error("官網回應錯誤（代碼 " + code + "）");
  return r.getContentText("UTF-8");
}

function stripTags(html) {
  return String(html)
    .replace(/<script[\s\S]*?<\/script>/gi, "")
    .replace(/<style[\s\S]*?<\/style>/gi, "")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|tr|li|h\d|th|td)>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&#39;/g, "'").replace(/&quot;/g, '"')
    .replace(/&#x([0-9a-f]+);/gi, function (_, h) { return String.fromCharCode(parseInt(h, 16)); })
    .replace(/&#(\d+);/g, function (_, d) { return String.fromCharCode(+d); })
    .replace(/[ \t\r]+/g, " ")
    .replace(/\n\s*/g, "\n");
}

function today() {
  var s = Utilities.formatDate(new Date(), TZ, "yyyy-MM-dd");
  var p = s.split("-");
  return { str: s, y: +p[0], m: +p[1], d: +p[2] };
}

function nowMinutes() {
  var hm = Utilities.formatDate(new Date(), TZ, "HH:mm").split(":");
  return +hm[0] * 60 + +hm[1];
}

function normKey(s) {
  return String(s).replace(/[\s　・･]/g, "").replace(/[（(][^）)]*[）)]/g, "");
}

// 加上中文名稱：先查對照表，查不到用 Google 翻譯（翻過的記 6 小時）
function addChinese(rides, parkId) {
  var table = RIDE_NAMES[parkId] || {};
  var keys = Object.keys(table).sort(function (a, b) { return b.length - a.length; });
  var need = [];
  rides.forEach(function (r) {
    var orig = r.ja || r.en;
    var k = normKey(orig);
    for (var i = 0; i < keys.length; i++) {
      var nk = normKey(keys[i]);
      if (keys[i] === "嵐" ? k === "嵐" : k.indexOf(nk) >= 0) { r.zh = table[keys[i]]; break; }
    }
    if (!r.zh) need.push(r);
  });
  if (!need.length) return;
  var cache = CacheService.getScriptCache();
  var todo = [];
  need.forEach(function (r) {
    var c = cache.get("tr_" + md5(r.ja || r.en));
    if (c) r.zh = c; else todo.push(r);
  });
  if (!todo.length) return;
  var src = todo.every(function (r) { return r.ja; }) ? "ja" : todo.every(function (r) { return !r.ja; }) ? "en" : "";
  var out = [];
  try { out = LanguageApp.translate(todo.map(function (r) { return r.ja || r.en; }).join("\n"), src, "zh-TW").split("\n"); } catch (e) {}
  if (out.length !== todo.length) {   // 一次翻譯行數對不上時，改成一個一個翻
    out = todo.map(function (r) { try { return LanguageApp.translate(r.ja || r.en, src, "zh-TW"); } catch (e) { return ""; } });
  }
  todo.forEach(function (r, i) {
    var z = String(out[i] || "").trim();
    if (z) { r.zh = z; try { cache.put("tr_" + md5(r.ja || r.en), z, 21600); } catch (e) {} }
  });
}

function translateNotes(notes, parkId) {
  if (!notes.length) return notes;
  var table = RIDE_NAMES[parkId] || {};
  var cache = CacheService.getScriptCache();
  return notes.map(function (n) {
    if (!/[\u3040-\u30ff]/.test(n)) return n;
    var key = "trn_" + md5(n), c = cache.get(key);
    if (c) return c;
    var pre = n;
    Object.keys(table).forEach(function (k) { pre = pre.split(k).join(table[k]); });
    try {
      var z = LanguageApp.translate(pre, "ja", "zh-TW");
      if (z) { try { cache.put(key, z, 21600); } catch (e) {} return z; }
    } catch (e) {}
    return n;
  });
}

function md5(s) {
  return Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, s, Utilities.Charset.UTF_8)
    .map(function (b) { return ((b + 256) % 256).toString(16); }).join("");
}

// 在 Apps Script 編輯器按「執行」測試用（看「執行紀錄」）
function testAll() {
  PARKS.forEach(function (p) {
    CacheService.getScriptCache().remove("live2_" + p.id);
    var r = getParkCached(p);
    Logger.log(p.name + "：" + r.status + " " + (r.hours || "") + " 設施 " + (r.rides ? r.rides.length : 0) + " 個 " + (r.error || ""));
  });
}
