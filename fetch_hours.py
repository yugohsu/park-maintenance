"""
抓取四個樂園官網的「營業時間日曆」，存成 docs/hours.json 給手機網頁的「營業時間」分頁查詢。

    python fetch_hours.py docs/hours.json

資料來源（都是官網公開的營業日曆）：
  長島溫泉樂園  https://www.nagashima-onsen.co.jp/spaland/fee/calendar/index.html?ym=YYYYMM
  樂高樂園      https://www.legoland.jp/api/openinghours/getcalendar?lang=ja-JP&locationIds=1716
  鈴鹿賽道樂園  https://www.suzukacircuit.jp/park/fee/  （頁面裡的營業時間・票價日曆）
  枚方公園      https://www.hirakatapark.co.jp/wp-json/wp/v2/sales_calendar

某個樂園這次抓不到時，會保留上一次抓到的資料，不會把它清空。
"""
import json
import re
import sys
from datetime import date, datetime, timedelta, timezone

import requests
from bs4 import BeautifulSoup

JST = timezone(timedelta(hours=9))
UA = ("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
      "(KHTML, like Gecko) Chrome/124.0 Safari/537.36")
SESSION = requests.Session()
SESSION.headers.update({"User-Agent": UA, "Accept-Language": "ja,zh-TW;q=0.8"})

TIME_RE = re.compile(r"(\d{1,2})[:：](\d{2})\s*[～~〜\-－]\s*(\d{1,2})[:：](\d{2})")


def get(url, **kw):
    r = SESSION.get(url, timeout=30, **kw)
    r.raise_for_status()
    r.encoding = r.apparent_encoding if not r.encoding or r.encoding.lower() == "iso-8859-1" else r.encoding
    return r


def hm(h, m):
    return "%d:%02d" % (int(h), int(m))


def day_entry(text, closed_words=("休園", "休業")):
    """從一段文字取出營業時間；沒有時間但寫休園的算休園。"""
    text = re.sub(r"\s+", " ", text or "").strip()
    m = TIME_RE.search(text)
    if m:
        return {"open": hm(m.group(1), m.group(2)), "close": hm(m.group(3), m.group(4))}
    if any(w in text for w in closed_words):
        return {"closed": True}
    return None


# ---------------------------------------------------------------- 長島
def nagashima():
    days = {}
    today = datetime.now(JST).date()
    y, m = today.year, today.month
    empty = 0
    for _ in range(8):  # 這個月起往後最多 8 個月
        url = "https://www.nagashima-onsen.co.jp/spaland/fee/calendar/index.html?ym=%04d%02d" % (y, m)
        soup = BeautifulSoup(get(url).text, "html.parser")
        found = 0
        for a in soup.find_all("a", href=re.compile(r"(\d{8})\.html$")):
            key = re.search(r"(\d{8})\.html$", a["href"]).group(1)
            if key[:6] != "%04d%02d" % (y, m):
                continue
            p = a.find("p")
            txt = p.get_text(" ", strip=True) if p else ""
            e = day_entry(txt)
            if e is None:
                continue
            note = re.sub(TIME_RE, "", txt).strip(" 　")
            if note and not e.get("closed"):
                e["note"] = note
            days[key[:4] + "-" + key[4:6] + "-" + key[6:]] = e
            found += 1
        empty = empty + 1 if not found else 0
        if empty >= 2:
            break
        m += 1
        if m > 12:
            y, m = y + 1, 1
    return {"url": "https://www.nagashima-onsen.co.jp/spaland/fee/calendar/index.html", "days": days}


# ---------------------------------------------------------------- 樂高
def legoland():
    j = get("https://www.legoland.jp/api/openinghours/getcalendar?lang=ja-JP&locationIds=1716").json()
    closed_text = j.get("closedText") or "休園"
    days = {}
    for loc in j.get("locations", []):
        for d in loc.get("days", []):
            k = d.get("key", "")
            if not re.match(r"^\d{8}$", k):
                continue
            hrs = d.get("openingHours") or ""
            e = day_entry(hrs, closed_words=(closed_text, "休園", "Closed"))
            if e is None:
                continue
            notes = []
            if d.get("lastEntryTime"):
                notes.append("最終入園 " + d["lastEntryTime"])
            if d.get("message"):
                notes.append(re.sub(r"<[^>]+>", "", d["message"]).strip())
            if notes and not e.get("closed"):
                e["note"] = "　".join(n for n in notes if n)
            days[k[:4] + "-" + k[4:6] + "-" + k[6:]] = e
    # 官網日曆裡「沒列出來的日子」就是休園日
    try:
        d0 = date.fromisoformat(j["startDate"][:10])
        d1 = date.fromisoformat(j["endDate"][:10])
        while d0 <= d1:
            days.setdefault(d0.isoformat(), {"closed": True})
            d0 += timedelta(days=1)
    except Exception:
        pass
    return {"url": "https://www.legoland.jp/operation/info/opening-hours/operation-hours-legoland-japan/", "days": days}


# ---------------------------------------------------------------- 鈴鹿
def suzuka():
    soup = BeautifulSoup(get("https://www.suzukacircuit.jp/park/fee/").text, "html.parser")
    today = datetime.now(JST).date()
    days = {}
    for li in soup.select("li.fcals"):
        if "slick-cloned" in (li.get("class") or []):
            continue
        for a in li.select("[data-month][data-day]"):
            mo, dy = int(a["data-month"]), int(a["data-day"])
            # 日曆是「這個月起往後幾個月」，月份比這個月小的就是明年
            yr = today.year if mo >= today.month - 1 else today.year + 1
            try:
                dt = date(yr, mo, dy)
            except ValueError:
                continue
            txt = a.get_text(" ", strip=True)
            e = day_entry(txt)
            if e is None:
                continue
            if not e.get("closed"):
                price = []
                m1 = re.search(r"入園券[：:]\s*([\d,]+円)", txt)
                m2 = re.search(r"パークパスポート[：:]\s*([\d,]+円)", txt)
                if m1:
                    price.append("入園券 " + m1.group(1))
                if m2:
                    price.append("通行護照 " + m2.group(1))
                if price:
                    e["note"] = "　".join(price)
            days[dt.isoformat()] = e
    return {"url": "https://www.suzukacircuit.jp/park/fee/#cal", "days": days}


# ---------------------------------------------------------------- 枚方
def hirakata():
    days = {}
    page = 1
    while page <= 10:
        r = SESSION.get("https://www.hirakatapark.co.jp/wp-json/wp/v2/sales_calendar",
                        params={"per_page": 100, "page": page, "_fields": "slug,acf"}, timeout=30)
        if r.status_code == 400:  # 超過最後一頁
            break
        r.raise_for_status()
        items = r.json()
        if not items:
            break
        for it in items:
            acf = it.get("acf") or {}
            k = acf.get("calendar_date") or ""
            if not re.match(r"^\d{8}$", k):
                continue
            key = k[:4] + "-" + k[4:6] + "-" + k[6:]
            if acf.get("type") == "closed":
                days[key] = {"closed": True}
                continue
            st, en = acf.get("calendar_starttime") or "", acf.get("calendar_endtime") or ""
            if not (st and en):
                continue
            e = {"open": hm(*st.split(":")[:2]), "close": hm(*en.split(":")[:2])}
            note = " ".join(x for x in (acf.get("add_text"), acf.get("area_text")) if x)
            if note:
                e["note"] = note
            days[key] = e
        total_pages = int(r.headers.get("X-WP-TotalPages") or page)
        if page >= total_pages:
            break
        page += 1
    return {"url": "https://www.hirakatapark.co.jp/information/calendar/", "days": days}


PARKS = [("nagashima", nagashima), ("legoland", legoland), ("suzuka", suzuka), ("hirakata", hirakata)]


def main(path):
    try:
        with open(path, encoding="utf-8") as f:
            old = json.load(f)
    except Exception:
        old = {"parks": {}}
    out = {"generated_at": datetime.now(JST).strftime("%Y-%m-%d %H:%M"), "parks": {}}
    keep_from = (datetime.now(JST).date() - timedelta(days=7)).isoformat()
    for pid, fn in PARKS:
        prev = (old.get("parks") or {}).get(pid) or {}
        try:
            res = fn()
            if not res["days"]:
                raise ValueError("沒有讀到任何日期")
            # 新資料為主，舊資料只補新資料沒有的日子（例如官網已經拿掉的過去幾天）
            merged = {k: v for k, v in (prev.get("days") or {}).items() if k >= keep_from}
            merged.update(res["days"])
            res["days"] = dict(sorted(merged.items()))
            res["status"] = "ok"
            res["updated"] = out["generated_at"]
            print("%s：%d 天（%s ～ %s）" % (pid, len(res["days"]), min(res["days"]), max(res["days"])))
        except Exception as e:  # 這次抓不到就沿用上次
            print("%s 失敗：%s" % (pid, e))
            res = dict(prev) if prev else {"days": {}}
            res["status"] = "stale" if prev else "error"
            res["error"] = str(e)[:200]
        out["parks"][pid] = res
    with open(path, "w", encoding="utf-8") as f:
        json.dump(out, f, ensure_ascii=False, separators=(",", ":"))


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else "docs/hours.json")
