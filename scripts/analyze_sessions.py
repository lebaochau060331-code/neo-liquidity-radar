"""Phân tích nhiều phiên cho báo cáo: kiểm chứng OBI và điểm rủi ro ngoài mẫu; hiệu chỉnh ngưỡng cảnh báo.
Chạy: python scripts/analyze_sessions.py [đường_dẫn_db] [--until YYYY-MM-DD]
Số liệu báo cáo mục 7.6 (5 phiên): python scripts/analyze_sessions.py --until 2026-11-13
"""
import argparse
import sys
from datetime import date

import numpy as np
import pandas as pd

sys.path.insert(0, ".")
from src.data.store import load  # noqa: E402
from src.finance.indicators import (ALERT_RULES, add_microstructure, alert_flags, est_slippage,  # noqa: E402
                                    forward_return, liquidity_risk, obi_predictive_test)

H, Z = 12, 2.0
ap = argparse.ArgumentParser()
ap.add_argument("db", nargs="?", default="data/neo.db")
ap.add_argument("--until", help="chỉ dùng dữ liệu đến hết ngày này (YYYY-MM-DD)")
a = ap.parse_args()
raw = load(a.db)
if a.until:
    raw = raw[raw["ts"].dt.date <= date.fromisoformat(a.until)]
d = liquidity_risk(add_microstructure(raw), 60)
lo = d[d["session"] == "LO"].copy()
lo["day"] = lo["ts"].dt.date
CUT = lo["ts"].quantile(0.7)  # cùng mốc 70/30 theo thời gian với obi_predictive_test
train, test = lo["ts"] <= CUT, lo["ts"] > CUT
print("Phiên LO:", lo.groupby("day").size().to_dict())


def stats(part):
    moved = part[part["fwd_ret"] != 0]
    return pd.Series({"n": len(part), "corr": part["obi"].corr(part["fwd_ret"]),
                      "hit": (np.sign(moved["obi"]) == np.sign(moved["fwd_ret"])).mean(), "n_moved": len(moved)})


# 1) Kiểm chứng OBI: tách train/test theo thời gian (giống dashboard) + từng ngày + mẫu không chồng lấn
print(f"\n== OBI -> lợi suất mid sau {H} quan sát ==")
fr = forward_return(d, H).dropna(subset=["obi", "fwd_ret"])
fr["day"] = fr["ts"].dt.date
el = (fr.groupby(["symbol", "day"])["ts"].shift(-H) - fr["ts"]).dt.total_seconds()
print(f"Thời gian thực của {H} quan sát: trung vị {el.median():.0f}s")
w60 = (lo["ts"] - lo.groupby(["symbol", "day"])["ts"].shift(60)).dt.total_seconds()
print(f"Cửa sổ z-score 60 quan sát LO: trung vị {w60.median():.0f}s, trung bình {w60.mean():.0f}s")
mv = fr["fwd_ret"] != 0
print(f"Tỷ lệ quan sát có giá giữa thay đổi sau {H} qs: {mv.mean():.1%} (test {mv[fr['ts'] > fr['ts'].quantile(0.7)].mean():.1%})")
print(pd.DataFrame(obi_predictive_test(d, H)).T.round(4))
print("\nTheo ngày:")
print(fr.groupby("day")[["obi", "fwd_ret"]].apply(stats).round(4))
# Mẫu không chồng lấn: mỗi mã-ngày lấy 1 quan sát mỗi H dòng -> các cửa sổ lợi suất không dùng chung dữ liệu
nov = fr[fr.groupby(["symbol", "day"]).cumcount() % H == 0]
print("\nKhông chồng lấn (mỗi", H, "quan sát lấy 1):")
print(stats(nov).round(4).to_dict())
# Khoảng tin cậy 95% bằng bootstrap theo CỤM mã–ngày (các cửa sổ 12 qs chồng lấn trong cùng mã–ngày nên
# bootstrap từng dòng sẽ cho khoảng quá hẹp). Hạt giống cố định -> tái lập được.
tst = fr[fr["ts"] > fr["ts"].quantile(0.7)].assign(mv=lambda x: x["fwd_ret"] != 0)
tst = tst.assign(x=tst["obi"], y=tst["fwd_ret"], xy=tst["obi"] * tst["fwd_ret"], xx=tst["obi"] ** 2,
                 yy=tst["fwd_ret"] ** 2, hit=tst["mv"] & (np.sign(tst["obi"]) == np.sign(tst["fwd_ret"])))
C = tst.groupby(["symbol", "day"]).agg(n=("x", "size"), x=("x", "sum"), y=("y", "sum"), xy=("xy", "sum"),
                                       xx=("xx", "sum"), yy=("yy", "sum"), hit=("hit", "sum"), mv=("mv", "sum"))
W = np.random.default_rng(0).multinomial(len(C), np.full(len(C), 1 / len(C)), size=2000) @ C.to_numpy(float)
n, sx, sy, sxy, sxx, syy, hit, mvn = W.T
corr = (n * sxy - sx * sy) / np.sqrt((n * sxx - sx ** 2) * (n * syy - sy ** 2))
m = tst[tst["mv"]]
base = (m["obi"] > 0).mean() * (m["fwd_ret"] > 0).mean() + (m["obi"] < 0).mean() * (m["fwd_ret"] < 0).mean()
print(f"Test, bootstrap theo {len(C)} cụm mã–ngày: corr CI95 [{np.percentile(corr, 2.5):.3f}, {np.percentile(corr, 97.5):.3f}],"
      f" đúng hướng CI95 [{np.percentile(hit / mvn, 2.5):.1%}, {np.percentile(hit / mvn, 97.5):.1%}]"
      f" · mức ngẫu nhiên từ tần suất dấu {base:.1%}")
for h in (6, 60):
    r = obi_predictive_test(d, h)
    print(f"h={h}: test corr={r['test']['corr']:.3f}, hit={r['test']['hit_rate']:.3f}")

# 2) Điểm rủi ro có báo trước chi phí giao dịch không? Mục tiêu = chi phí tại t+h so với mức THƯỜNG của chính mã
#    (trung vị trên phần train). Chi phí = trung bình trượt giá ước tính mua & bán 1 tỷ đồng (bps).
print("\n== Điểm rủi ro -> chi phí giao dịch về sau (tập test) ==")
lo["cost"] = (est_slippage(lo, 1.0, "buy")["slip_bps"] + est_slippage(lo, 1.0, "sell")["slip_bps"]) / 2
g = lo.groupby(["symbol", "day"])
for h in (12, 60):
    ok = (g["ts"].shift(-h) - lo["ts"]) <= pd.Timedelta("30min")
    for tgt in ("spread_bps", "cost"):
        norm = lo.loc[train].groupby("symbol")[tgt].median()
        x = lo.assign(fut=g[tgt].shift(-h).where(ok) / lo["symbol"].map(norm),
                      now=lo[tgt] / lo["symbol"].map(norm))[test].dropna(subset=["risk_score", "fut"])
        sp = lambda a: x[a].rank().corr(x["fut"].rank())  # noqa: E731  tương quan hạng Spearman
        q = pd.qcut(x["risk_score"], 5, labels=False, duplicates="drop")
        one = x[x["spread_ticks"] == 1]
        q1 = pd.qcut(one["risk_score"], 5, labels=False, duplicates="drop")
        print(f"h={h:2d} {tgt:10s} Spearman: điểm rủi ro {sp('risk_score'):.3f} | spread bước giá {sp('spread_ticks'):.3f}"
              f" | chi phí hiện tại/mức thường {sp('now'):.3f} | spread_rel (cột dashboard) {sp('spread_rel'):.3f}"
              f"  (n={len(x):,})")
        print(f"      ngũ phân vị điểm rủi ro -> chi phí sau/mức thường: {x.groupby(q)['fut'].mean().round(3).tolist()}")
        print(f"      chỉ lúc spread = 1 bước giá: {one.groupby(q1)['fut'].mean().round(3).tolist()}  (n={len(one):,})")

# 3) Tần suất cảnh báo (z_spread theo bước giá, sàn std 0,5 bước — sửa 17/11). Quy tắc chọn ngưỡng (đặt TRƯỚC khi xem số, chỉ dùng phần train):
#    k nhỏ nhất, rồi ngưỡng z thấp nhất, sao cho mỗi loại <= 1,5% và "ít nhất 1 cảnh báo" <= 4% quan sát.
print("\n== Tần suất cảnh báo trên các dòng LO (train = 70% đầu, test = 30% sau) ==")
has = lo[["z_spread", "z_depth", "z_obi"]].notna().all(axis=1)
grid = {}
for k in (1, 3, 5):
    for z in (2.0, 2.5, 3.0):
        f = alert_flags(lo, z, k)
        f["Ít nhất 1"] = f.any(axis=1)
        grid[(z, k)] = f
        tr, te = f[has & train].mean(), f[has & test].mean()
        print(f"|z|>{z} kéo dài {k} qs: train " + " ".join(f"{v:6.2%}" for v in tr) + "  | test " +
              " ".join(f"{v:6.2%}" for v in te))
print("(cột: " + ", ".join([r[2] for r in ALERT_RULES] + ["Ít nhất 1"]) + ")")
pick = next((z, k) for k in (1, 3, 5) for z in (2.0, 2.5, 3.0)
            if grid[(z, k)][has & train].iloc[:, :4].mean().max() <= 0.015
            and grid[(z, k)][has & train]["Ít nhất 1"].mean() <= 0.04)
f = grid[pick]
print(f"Chọn trên train: |z| > {pick[0]}, kéo dài >= {pick[1]} quan sát -> test: "
      + ", ".join(f"{c} {v:.2%}" for c, v in f[has & test].mean().items()))
print("Theo ngày (ít nhất 1, ngưỡng đã chọn):", f[has]["Ít nhất 1"].groupby(lo.loc[has, "day"]).mean().round(4).to_dict())
old = grid[(2.0, 1)]
sp = old[has]["Spread giãn bất thường"].groupby(lo.loc[has, "symbol"]).mean().sort_values(ascending=False)
print("|z|>2 đơn lẻ, mã hay giãn spread nhất:", sp.head(3).round(4).to_dict(), "ít nhất:", sp.tail(2).round(4).to_dict())
print("Tỷ lệ z_spread bị chặn ở 10:", f"{(lo['z_spread'][has] >= 10).mean():.2%}")
sa = f[has & test]["Spread giãn bất thường"]
print("Cảnh báo spread giãn (test) theo số bước giá lúc cảnh báo:", lo.loc[sa[sa].index, "spread_ticks"].round().value_counts().sort_index().to_dict())
print("Tỷ lệ dòng spread đúng 1 bước giá:", f"{(lo['spread_ticks'] == 1).mean():.2%}")
