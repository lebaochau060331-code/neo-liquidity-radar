"""Mặt cắt VN30 tại trạng thái LO cuối của một phiên: số liệu mục 5.3, 7.4, 7.5 và Hình 2 của báo cáo.
Chạy: python scripts/snapshot_stats.py [--day 2026-11-13] [--db data/neo.db] [--fig report/assets/fig_cross_section.png]
"""
import argparse
import sys
from datetime import date

import pandas as pd

sys.path.insert(0, ".")
from src.data.store import load  # noqa: E402
from src.finance.indicators import add_microstructure, est_slippage  # noqa: E402

ap = argparse.ArgumentParser()
ap.add_argument("--day", default="2026-11-13")
ap.add_argument("--db", default="data/neo.db")
ap.add_argument("--fig", help="lưu biểu đồ OBI–spread (Hình 2)")
a = ap.parse_args()

d = add_microstructure(load(a.db))
d = d[(d["ts"].dt.date == date.fromisoformat(a.day)) & (d["session"] == "LO")]
s = d.sort_values("ts").groupby("symbol").tail(1).set_index("symbol").sort_index()
print(f"Trạng thái LO cuối phiên {a.day}: {len(s)} mã, {s['ts'].min():%H:%M:%S}–{s['ts'].max():%H:%M:%S}")

# 5.3: spread theo bps phản ánh bước giá
t = s["spread_ticks"]
print(f"\n== 5.3 ==\nSpread đúng 1 bước giá: {(t == 1).sum()}/{len(s)} mã")
print("Spread > 1 bước giá:", t[t > 1].sort_values(ascending=False).round(0).astype(int).to_dict())
print(f"corr(spread_bps, độ sâu) = {s['spread_bps'].corr(s['depth_bn']):+.2f} · corr(spread_ticks, độ sâu) = {t.corr(s['depth_bn']):+.2f}")
for sym in (s["spread_bps"].idxmax(), s["spread_bps"].idxmin(), s["depth_bn"].idxmax()):
    r = s.loc[sym]
    print(f"{sym}: giá giữa {r['mid']:,.0f}đ, spread {r['spread_bps']:.1f} bps = {r['spread_ticks']:.0f} bước, độ sâu {r['depth_bn']:.1f} tỷ")

# 7.4: thống kê mặt cắt
print("\n== 7.4 ==")
for col, name in (("spread_bps", "Spread (bps)"), ("spread_ticks", "Spread (bước giá)"), ("depth_bn", "Độ sâu 3 mức (tỷ đ)"),
                  ("obi", "OBI"), ("foreign_net_bn", "Khối ngoại ròng (tỷ đ)")):
    x = s[col]
    print(f"{name:<24} TB {x.mean():+.2f} · trung vị {x.median():+.2f} · nhỏ nhất {x.min():+.2f} ({x.idxmin()}) · lớn nhất {x.max():+.2f} ({x.idxmax()})")
print(f"Tổng độ sâu {s['depth_bn'].sum():.0f} tỷ · khối ngoại ròng rổ {s['foreign_net_bn'].sum():+.1f} tỷ · OBI > 0: {(s['obi'] > 0).sum()}/{len(s)} mã")

# 7.5: trượt giá ước tính và room ngoại
print("\n== 7.5 ==")
for bn, side, name in ((1, "buy", "Mua 1 tỷ"), (1, "sell", "Bán 1 tỷ"), (5, "buy", "Mua 5 tỷ")):
    e = est_slippage(s, bn, side)
    part = e[e["fill_pct"] < 99.95]["fill_pct"].sort_values()
    print(f"{name}: trung vị {e['slip_bps'].median():.1f} bps (~{e['slip_bps'].median() * bn / 10:.1f} triệu đ) · "
          f"cao nhất {e['slip_bps'].max():.1f} bps ({e['slip_bps'].idxmax()}) · không khớp hết {len(part)}/{len(s)}: "
          + ", ".join(f"{k} {v:.0f}%" for k, v in part.items()))
room = s["room_used_pct"].dropna()
print(f"Room hợp lệ {len(room)}/{len(s)} · trung vị {room.median():.1f}% · cao nhất "
      + ", ".join(f"{k} {v:.1f}%" for k, v in room.nlargest(4).items()) + " · thấp nhất "
      + ", ".join(f"{k} {v:.1f}%" for k, v in room.nsmallest(2).items()))

if a.fig:
    import matplotlib
    matplotlib.use("Agg")
    import matplotlib.pyplot as plt
    fig, ax = plt.subplots(figsize=(7, 3.9), dpi=220)
    c = ["#c0392b" if v < 0 else "#2e86c1" for v in s["obi"]]
    ax.scatter(s["obi"], s["spread_bps"], s=s["depth_bn"].clip(lower=1) * 10, c=c, alpha=.55, edgecolors="white", linewidths=.8)
    for sym, r in s.iterrows():
        ax.annotate(sym, (r["obi"], r["spread_bps"]), fontsize=7.5, ha="center", va="center")
    ax.axvline(0, color="#999", lw=.8)
    ax.set_xlabel("OBI (âm: nghiêng bán, dương: nghiêng mua)")
    ax.set_ylabel("Spread (bps)")
    ax.set_title(f"Mặt cắt VN30, trạng thái LO cuối phiên {date.fromisoformat(a.day):%d/%m/%Y}\n(kích thước bong bóng = độ sâu 3 mức giá)", fontsize=9)
    ax.grid(alpha=.25)
    fig.tight_layout()
    fig.savefig(a.fig)
    print("Đã lưu", a.fig)
