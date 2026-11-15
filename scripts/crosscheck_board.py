"""Đối chiếu snapshot trong data/neo.db với bảng giá NEO Invest đã chép (mục 7.3 báo cáo).
Chạy: python scripts/crosscheck_board.py [csv] [--ts 2026-11-05T19:27:25+07:00]
Mặc định lấy snapshot cuối cùng của NGÀY ghi trong tên tệp CSV (..._YYYYMMDD.csv), không phải snapshot mới nhất của CSDL.
CSV lấy từ bảng giá web (giá theo nghìn đồng), các cột như tệp mẫu."""
import os, sys
sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
sys.stdout.reconfigure(encoding="utf-8")
import pandas as pd
from src.data.store import load

import argparse, re
ap = argparse.ArgumentParser()
ap.add_argument("csv", nargs="?", default="report/assets/board_neoinvest_20261105.csv")
ap.add_argument("--ts", help="mốc thời gian snapshot (ISO); mặc định: cuối ngày trong tên tệp CSV")
a = ap.parse_args()
b = pd.read_csv(a.csv).set_index("symbol")
m = {"closePrice": "close", "bidPrice1": "bid1", "bidVol1": "bidv1", "askPrice1": "ask1", "askVol1": "askv1",
     "bidPrice2": "bid2", "bidVol2": "bidv2", "askPrice3": "ask3", "askVol3": "askv3", "totalTradingVolume": "total_vol"}
for c in ["closePrice", "bidPrice1", "askPrice1", "bidPrice2", "askPrice3"]:
    b[c] = (b[c] * 1000).round()
d = load().sort_values("ts")
if a.ts:
    d = d[d["ts"] <= pd.Timestamp(a.ts)]
elif m8 := re.search(r"(\d{8})", os.path.basename(a.csv)):
    d = d[d["ts"].dt.strftime("%Y%m%d") == m8.group(1)]
d = d.groupby("symbol").tail(1).set_index("symbol")
print("Snapshot:", d["ts"].max())
bad = [(s, bc, b.at[s, bc], d.at[s, dc]) for s in b.index for bc, dc in m.items() if abs(b.at[s, bc] - d.at[s, dc]) > 1e-6]
n = len(b) * len(m)
print(f"Đối chiếu {len(b)} mã x {len(m)} trường = {n} ô; khớp {n - len(bad)}/{n}; lệch {len(bad)}")
for x in bad:
    print("  lệch:", x)
