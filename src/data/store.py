"""Chuẩn hóa bản ghi NEO API và lưu SQLite (một tệp, không cần server)."""
import sqlite3
from datetime import datetime, timedelta, timezone

import pandas as pd

# Việt Nam không có giờ mùa hè -> UTC+7 cố định, không cần gói tzdata trên Windows
VN_TZ = timezone(timedelta(hours=7), "Asia/Ho_Chi_Minh")

# cột lưu trữ <- trường NEO API
STOCK_FIELDS = {
    "ref": "refPrice", "ceil": "ceilingPrice", "floor": "floorPrice",
    "close": "closePrice", "close_vol": "closeVol",
    "bid1": "bidPrice1", "bid2": "bidPrice2", "bid3": "bidPrice3",
    "bidv1": "bidVol1", "bidv2": "bidVol2", "bidv3": "bidVol3",
    "ask1": "askPrice1", "ask2": "askPrice2", "ask3": "askPrice3",
    "askv1": "askVol1", "askv2": "askVol2", "askv3": "askVol3",
    "total_vol": "totalTradingVolume", "total_val": "totalTradingValue",
    "f_buy_vol": "foreignBuyVolume", "f_sell_vol": "foreignSellVolume",
    "f_buy_val": "foreignBuyValue", "f_sell_val": "foreignSellValue",
    "f_remain": "foreignRemain", "f_room": "foreignRoom",
}
INDEX_FIELDS = {
    "value": "indexValue", "change_pct": "indexPercentChange",
    "total_vol": "totalVolume", "total_val": "totalValue",
    "advances": "advances", "declines": "declines", "nochange": "noChange",
    "n_ceil": "numberOfCe", "n_floor": "numberOfFl",
}

SCHEMA = f"""
CREATE TABLE IF NOT EXISTS stock_snap (ts TEXT, symbol TEXT, session TEXT,
  {", ".join(f"{c} REAL" for c in STOCK_FIELDS)}, PRIMARY KEY (symbol, ts));
CREATE TABLE IF NOT EXISTS index_snap (ts TEXT, index_code TEXT, session TEXT, index_time TEXT,
  {", ".join(f"{c} REAL" for c in INDEX_FIELDS)}, PRIMARY KEY (index_code, ts));
CREATE TABLE IF NOT EXISTS collector_status (id INTEGER PRIMARY KEY CHECK (id = 1), ts TEXT, ok INTEGER, message TEXT);
"""


def now_vn():
    return datetime.now(VN_TZ).isoformat(timespec="seconds")


def to_num(v):
    """Ép số an toàn: bidPrice1/askPrice1 là chuỗi ("20550.0") và có thể là "ATO"/"ATC"/"" -> None."""
    if v is None or isinstance(v, bool):
        return None
    try:
        return float(v)
    except (TypeError, ValueError):
        return None


def normalize(raw, fields):
    return {col: to_num(raw.get(src)) for col, src in fields.items()}


class Store:
    def __init__(self, path="data/neo.db"):
        self.db = sqlite3.connect(path, check_same_thread=False)
        self.db.executescript(SCHEMA)
        self._last = {}  # bản ghi gần nhất theo khóa -> bỏ bản ghi lặp
        self._warm_start()

    def _warm_start(self):
        """Nạp bản ghi gần nhất của mỗi mã từ CSDL -> khởi động lại bộ thu vẫn không lưu lặp."""
        for table, key in (("stock_snap", "symbol"), ("index_snap", "index_code")):
            cur = self.db.execute(f"SELECT * FROM {table} t WHERE ts = (SELECT MAX(ts) FROM {table} WHERE {key} = t.{key})")
            cols = [c[0] for c in cur.description]
            for row in cur:
                r = dict(zip(cols, row))
                self._last[(table, r[key])] = tuple(v for k, v in r.items() if k != "ts")

    def _insert(self, table, key, row):
        sig = tuple(v for k, v in row.items() if k != "ts")
        if self._last.get((table, key)) == sig:
            return 0  # dữ liệu không đổi (vd. giờ nghỉ trưa) -> không lưu lặp
        self._last[(table, key)] = sig
        cols = ", ".join(row)
        cur = self.db.execute(f"INSERT OR IGNORE INTO {table} ({cols}) VALUES ({', '.join('?' * len(row))})",
                              list(row.values()))
        return cur.rowcount  # 0 nếu trùng khóa (symbol, ts)

    def save_stocks(self, ts, session, rows):
        n = 0
        for r in rows:
            if not r.get("symbol"):
                continue  # thông điệp bất thường: thiếu mã
            n += self._insert("stock_snap", r["symbol"],
                              {"ts": ts, "symbol": r["symbol"], "session": session, **normalize(r, STOCK_FIELDS)})
        self.db.commit()
        return n

    def save_index(self, ts, session, rows):
        n = 0
        for r in rows:
            n += self._insert("index_snap", r.get("indexCode"),
                              {"ts": ts, "index_code": r.get("indexCode"), "session": session,
                               "index_time": r.get("indexTime"), **normalize(r, INDEX_FIELDS)})
        self.db.commit()
        return n

    def set_status(self, ok, message):
        """Trạng thái kết nối mới nhất của bộ thu (1 dòng) -> dashboard hiển thị cho người dùng."""
        self.db.execute("INSERT OR REPLACE INTO collector_status VALUES (1, ?, ?, ?)", (now_vn(), int(ok), message))
        self.db.commit()


def load_status(path="data/neo.db"):
    with sqlite3.connect(path) as db:
        try:
            return db.execute("SELECT ts, ok, message FROM collector_status WHERE id = 1").fetchone()
        except sqlite3.OperationalError:
            return None


def load(path="data/neo.db", table="stock_snap"):
    with sqlite3.connect(path) as db:
        df = pd.read_sql(f"SELECT * FROM {table}", db)
    df["ts"] = pd.to_datetime(df["ts"])
    return df
