"""Lõi tính toán cho API: đọc neo.db (CHỈ ĐỌC), tính chỉ báo bằng src.finance.indicators, trả về dict gọn
(đã gộp theo phút) để gửi xuống trình duyệt. Không gọi NEO API, không gửi lệnh.

Bộ thu ghi CSDL mỗi ~5 giây -> chỉ đọc lại tối đa mỗi RELOAD_S giây, tránh đọc
~360 nghìn dòng liên tục và giữ khóa đọc tranh với bộ thu.
"""
import os
import sqlite3
import threading
import time
from collections import OrderedDict
from contextlib import closing
from datetime import date
from pathlib import Path

import numpy as np
import pandas as pd

from src.finance.indicators import (ALERT_K, ALERT_RULES, ALERT_Z, ASKS, BIDS, add_microstructure, alert_flags,
                                    est_slippage, forward_return, liquidity_risk, obi_predictive_test)

RELOAD_S = 30
SLOW_TTL_S = 600          # kiểm chứng / giờ giao dịch: tính trên mọi phiên, đổi chậm -> tính lại tối đa 10 phút/lần
FWD_FROM = date(2026, 11, 14)  # phương pháp chốt 15/11 (T7, CN không có phiên) -> phiên từ 14/11 là phép thử tiến.
# Riêng z_spread (tính theo bước giá, sàn std 0,5 bước) và event study theo tỷ lệ cost(t+12)/cost(t) sửa ngày 17/11,
# sau khi đã thấy phiên 16/11 -> với hai phần này phép thử tiến thật bắt đầu từ phiên 18/11.
LO_MINUTES = set(range(555, 690)) | set(range(780, 870))  # 9:15–11:29, 13:00–14:29
SESSIONS = ["PRE", "ATO", "LO", "L", "ATC", "PT", "C"]
HS = [1, 6, 12, 30, 60]
SNAP_COLS = ["close", "mid", "spread_bps", "spread_ticks", "depth_bn", "obi", "foreign_net_bn", "spread_rel",
             "room_used_pct", "risk_score", "z_spread", "z_depth", "z_obi", "flags"] + [c for pv in BIDS + ASKS for c in pv]
SNAP_DEC = [0, 1, 1, 0, 1, 2, 1, 2, 1, 2, 2, 2, 2, 0] + [0] * 12


class NoData(Exception):
    pass


def _r(v, n=2):
    if v is None or pd.isna(v):
        return None
    return round(float(v), n) if n else int(round(float(v)))


def _read(path, table):
    with closing(sqlite3.connect(Path(path).resolve().as_uri() + "?mode=ro", uri=True)) as db:
        try:
            df = pd.read_sql(f"SELECT * FROM {table}", db)
        except (pd.errors.DatabaseError, sqlite3.OperationalError):
            return pd.DataFrame()
    if "ts" in df:
        df["ts"] = pd.to_datetime(df["ts"])
    return df


def _minute(ts):
    return ts.dt.hour * 60 + ts.dt.minute


def flag_bits(d, z=ALERT_Z, k=ALERT_K):
    """Cờ cảnh báo dạng bitmask: bit0 spread giãn, bit1 sổ mỏng, bit2 áp lực mua, bit3 áp lực bán."""
    f = alert_flags(d, z, k).to_numpy(int)
    return pd.Series((f * (1 << np.arange(f.shape[1]))).sum(axis=1), index=d.index)


class Radar:
    def __init__(self, path):
        self.path = path
        self._lock = threading.RLock()  # ponytail: một khóa chung, đủ cho vài người xem cùng lúc
        self._checked = -1e9
        self.version = None
        self._memo, self._risk, self._slow = {}, OrderedDict(), {}

    # ---------- nạp dữ liệu ----------
    def _data(self):
        with self._lock:
            if not os.path.exists(self.path):
                raise NoData(f"Chưa có dữ liệu ở {self.path}")
            now = time.monotonic()
            if self.version is None or now - self._checked >= RELOAD_S:
                self._checked = now
                mt = os.path.getmtime(self.path)
                if mt != self.version:
                    raw = _read(self.path, "stock_snap")
                    if raw.empty:
                        raise NoData(f"Chưa có dữ liệu ở {self.path}")
                    self.micro = add_microstructure(raw)
                    self.idx = _read(self.path, "index_snap")
                    self.version, self._memo, self._risk = mt, {}, OrderedDict()
            return self.micro

    def _cached(self, key, fn):
        with self._lock:
            self._data()
            if key not in self._memo:
                self._memo[key] = fn()
            return self._memo[key]

    def _cached_slow(self, key, fn):
        with self._lock:
            self._data()
            t, v = self._slow.get(key, (None, None))
            if t is None or time.monotonic() - t >= SLOW_TTL_S:
                v = fn()
                self._slow[key] = (time.monotonic(), v)
            return v

    def risk(self, window=60):
        """liquidity_risk trên toàn lịch sử; giữ tối đa 3 cửa sổ (mỗi bản ~vài trăm MB khi CSDL lớn)."""
        with self._lock:
            micro = self._data()
            if window not in self._risk:
                self._risk[window] = liquidity_risk(micro, window)
                while len(self._risk) > 3:
                    self._risk.popitem(last=False)
            self._risk.move_to_end(window)
            return self._risk[window]

    # ---------- API ----------
    def status(self):
        micro = self._data()
        last = micro["ts"].max()
        cs = _status_row(self.path)
        ix = self.idx.sort_values("ts").iloc[-1] if not self.idx.empty else None
        return dict(version=self.version, day=str(last.date()), last=last.strftime("%Y-%m-%dT%H:%M:%S"),
                    last_session=micro.loc[micro["ts"] == last, "session"].iloc[0],
                    collector=None if not cs else dict(ts=cs[0], ok=bool(cs[1]), message=cs[2]),
                    index=None if ix is None else dict(value=_r(ix.value), chg=_r(ix.change_pct), adv=int(ix.advances),
                                                       dec=int(ix.declines), nc=int(ix.nochange), time=str(ix.index_time)))

    def days(self):
        return self._cached("days", lambda: sorted({str(x) for x in self._data()["ts"].dt.date}, reverse=True))

    def day(self, day, window=60, z=ALERT_Z, k=ALERT_K):
        return self._cached(("day", day, window, z, k), lambda: self._day(day, window, z, k))

    def _day(self, day, window, z, k):
        F = self.risk(window)
        d = F[F["ts"].dt.date == day]
        if d.empty:
            raise KeyError(day)
        lo = d[d["session"] == "LO"].copy()
        lo["flags"] = flag_bits(lo, z, k) if len(lo) else pd.Series(dtype=int)

        # Ảnh chụp theo phút trong phiên LO (trạng thái cuối mỗi phút, điền tiếp) -> phát lại phiên ở trình duyệt
        snap = {}
        mins = sorted(m for m in LO_MINUTES if len(lo) and m <= _minute(lo["ts"]).max())
        for s, g in lo.groupby("symbol"):
            g = g.set_index("ts")[SNAP_COLS].resample("1min").last()
            g.index = g.index.hour * 60 + g.index.minute
            g = g[~g.index.duplicated()].reindex(mins).ffill().dropna(how="all")
            snap[s] = [[int(m)] + [_r(v, n) for v, n in zip(row, SNAP_DEC)] for m, row in zip(g.index, g.to_numpy())]

        # Chuỗi theo phút mọi phiên trong ngày (biểu đồ theo mã)
        series = {}
        for s, g in d.groupby("symbol"):
            g = g.set_index("ts")[["mid", "spread_bps", "depth_bn", "obi", "session"]].resample("1min").last()
            g = g.dropna(subset=["session"])
            series[s] = [[int(t.hour * 60 + t.minute), _r(v.mid, 0), _r(v.spread_bps, 1), _r(v.depth_bn, 1), _r(v.obi), v.session]
                         for t, v in g.iterrows()]

        hb = lo.assign(b=_minute(lo["ts"]) // 15 * 15).groupby(["symbol", "b"])["spread_rel"].median()
        heat = {}
        for (s, b), v in hb.items():
            heat.setdefault(s, {})[int(b)] = _r(v)

        ix = self.idx[self.idx["ts"].dt.date == day].sort_values("ts").set_index("ts") if not self.idx.empty else pd.DataFrame()
        index = []
        if len(ix):
            ixm = ix[["value", "change_pct", "advances", "declines", "nochange", "index_time"]].resample("1min").last().dropna(subset=["value"])
            index = [[int(t.hour * 60 + t.minute), _r(v.value), _r(v.change_pct), int(v.advances), int(v.declines),
                      int(v.nochange), str(v.index_time)] for t, v in ixm.iterrows()]

        last = d["ts"].max()
        return dict(day=str(day), window=window, z=z, k=k, version=self.version, cols=SNAP_COLS,
                    alert_labels=[lab for _, _, lab in ALERT_RULES], minutes=mins,
                    last=last.strftime("%H:%M:%S"), last_session=d.loc[d["ts"] == last, "session"].iloc[0],
                    t_lo=lo["ts"].max().strftime("%H:%M:%S") if len(lo) else None,
                    snap=snap, series=series, heat=heat, index=index)

    def hours(self):
        """Giờ nào giao dịch rẻ nhất: mọi phiên LO, chi phí = TB trượt giá mua & bán lệnh 1 tỷ (trung vị theo 15 phút)."""
        return self._cached_slow("hours", self._hours)

    def _hours(self):
        lo = self._data()
        lo = lo[lo["session"] == "LO"].copy()
        lo["day"] = lo["ts"].dt.date
        lo["cost"] = (est_slippage(lo, 1.0, "buy")["slip_bps"] + est_slippage(lo, 1.0, "sell")["slip_bps"]) / 2
        lo["b"] = _minute(lo["ts"]) // 15 * 15
        per_sym = lo.groupby(["symbol", "b"])[["spread_bps", "depth_bn", "cost"]].median()
        basket = lo.groupby(["day", "b"]).agg(spread=("spread_bps", "median"), depth=("depth_bn", "median"),
                                              cost=("cost", "median")).groupby("b").median()
        buckets = [int(b) for b in basket.index if b < 870]
        basket = basket.loc[buckets]
        sym = {}
        for s in sorted(lo["symbol"].unique()):
            sym[s] = {k: [_r(per_sym.loc[(s, b), c]) if (s, b) in per_sym.index else None for b in buckets]
                      for k, c in (("spread", "spread_bps"), ("depth", "depth_bn"), ("cost", "cost"))}
        return dict(buckets=buckets, days=sorted({str(x) for x in lo["day"]}, reverse=True),
                    basket={k: [_r(v) for v in basket[k]] for k in ("spread", "depth", "cost")}, sym=sym)

    def validation(self):
        return self._cached_slow("validation", self._validation)

    def _validation(self):
        """Kiểm chứng (cửa sổ 60, ngưỡng mặc định):
        - event study: chi phí khớp ngay 1 tỷ sau 12 quan sát / mức thường của mã (trung vị phần train), khi có/không có cảnh báo;
        - lưới ngưỡng z; từng phiên; OBI ngoài mẫu. Train/test = 70/30 theo thời gian trên các phiên trước FWD_FROM."""
        F = self.risk(60)
        lo = F[F["session"] == "LO"].copy()
        lo["day"] = lo["ts"].dt.date
        flags = alert_flags(lo)
        lo["flags"] = flag_bits(lo)
        lo["cost"] = (est_slippage(lo, 1.0, "buy")["slip_bps"] + est_slippage(lo, 1.0, "sell")["slip_bps"]) / 2
        hist = lo[lo["day"] < FWD_FROM]
        cut = hist["ts"].quantile(0.7) if len(hist) else lo["ts"].min()
        lo["period"] = np.where(lo["day"] >= FWD_FROM, "fwd", np.where(lo["ts"] <= cut, "train", "test"))
        g = lo.groupby(["symbol", "day"])
        ok = (g["ts"].shift(-12) - lo["ts"]) <= pd.Timedelta("30min")
        norm = lo[lo["period"] == "train"].groupby("symbol")["cost"].median()
        lo["fut"] = g["cost"].shift(-12).where(ok) / lo["symbol"].map(norm)
        lo["rel"] = g["cost"].shift(-12).where(ok) / lo["cost"]  # so với chi phí NGAY lúc cảnh báo (kiểm soát mức hiện tại)

        def stat(v):
            return dict(n=int(len(v)), mean=_r(v.mean(), 3), median=_r(v.median(), 3))

        ev, ev_rel = {}, {}
        for p in ("test", "fwd"):
            for res, col in ((ev, "fut"), (ev_rel, "rel")):
                x = lo[(lo["period"] == p) & lo[col].notna()]
                out = {"Không cảnh báo": x.loc[x["flags"] == 0, col], "Có ít nhất 1": x.loc[x["flags"] > 0, col]}
                for i, c in enumerate(flags.columns):
                    out[c] = x.loc[(x["flags"] // (1 << i)) % 2 == 1, col]
                res[p] = {k: stat(v) for k, v in out.items()}

        grid = []
        for z in (2.0, 2.5, 3.0, 3.5, 4.0):
            fz = alert_flags(lo, z, ALERT_K).any(axis=1)
            row = dict(z=z)
            for p in ("train", "test", "fwd"):
                m = lo["period"] == p
                row[p + "_rate"] = _r(fz[m].mean() * 100) if m.any() else None
                xf = lo.loc[m & lo["fut"].notna()]
                row[p + "_alert"] = _r(xf.loc[fz[xf.index], "fut"].mean(), 3)
                row[p + "_none"] = _r(xf.loc[~fz[xf.index], "fut"].mean(), 3)
            grid.append(row)

        fr = forward_return(F, 12).dropna(subset=["obi", "fwd_ret"])
        fr["day"] = fr["ts"].dt.date
        per_day = []
        for dd, x in lo.groupby("day"):
            f = fr[fr["day"] == dd]
            mv = f[f["fwd_ret"] != 0]
            per_day.append(dict(day=str(dd), forward=dd >= FWD_FROM, n=int(len(x)), alert=_r((x["flags"] > 0).mean() * 100),
                                corr=_r(f["obi"].corr(f["fwd_ret"]), 3),
                                hit=_r((np.sign(mv["obi"]) == np.sign(mv["fwd_ret"])).mean() * 100, 1),
                                # chi phí sau 12 qs khi có / không cảnh báo: so với mức thường (fut) và so với lúc t (rel)
                                **{f"{c}_{k}": _r(x.loc[m & x[c].notna(), c].mean(), 3) for c in ("fut", "rel")
                                   for k, m in (("alert", x["flags"] > 0), ("none", x["flags"] == 0))}))

        obi = {}
        before = F[F["ts"].dt.date < FWD_FROM]
        for h in HS:
            res = obi_predictive_test(before, h)
            obi[h] = None if not res else {k: {kk: _r(vv, 3) for kk, vv in v.items()} for k, v in res.items()}
        return dict(fwd_from=str(FWD_FROM), cut=str(cut), ev=ev, ev_rel=ev_rel, grid=grid, per_day=per_day, obi_test=obi)

    def quality(self):
        return self._cached("quality", self._quality)

    def _quality(self):
        micro, idx = self._data(), self.idx
        out = []
        for dd, x in micro.groupby(micro["ts"].dt.date):
            xl = x[x["session"] == "LO"]
            il = idx[(idx["ts"].dt.date == dd) & (idx["session"] == "LO")].sort_values("ts") if not idx.empty else idx
            # khoảng trống lớn nhất giữa 2 snapshot chỉ số trong LO, tách sáng/chiều để không tính nghỉ trưa
            gap = il.groupby(il["ts"].dt.hour < 12)["ts"].diff().dt.total_seconds().max() if len(il) > 1 else None
            out.append(dict(day=str(dd), rows=int(len(x)), lo=int(len(xl)), syms=int(x["symbol"].nunique()),
                            first=x["ts"].min().strftime("%H:%M:%S"), last=x["ts"].max().strftime("%H:%M:%S"),
                            invalid=_r(xl["mid"].isna().mean() * 100) if len(xl) else None,
                            idx_rows=int((idx["ts"].dt.date == dd).sum()) if not idx.empty else 0, max_gap=_r(gap, 0),
                            sessions=" ".join(s for s in SESSIONS if (x["session"] == s).any())))
        return sorted(out, key=lambda q: q["day"], reverse=True)


def _status_row(path):
    with closing(sqlite3.connect(Path(path).resolve().as_uri() + "?mode=ro", uri=True)) as db:
        try:
            return db.execute("SELECT ts, ok, message FROM collector_status WHERE id = 1").fetchone()
        except sqlite3.OperationalError:
            return None
