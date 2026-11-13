"""Phân tích nhiều phiên cho báo cáo: kiểm chứng OBI ngoài mẫu và tần suất cảnh báo thực tế.
Chạy: python scripts/analyze_sessions.py [đường_dẫn_db]
"""
import sys

import numpy as np
import pandas as pd

sys.path.insert(0, ".")
from src.data.store import load  # noqa: E402
from src.finance.indicators import add_microstructure, forward_return, liquidity_risk, obi_predictive_test  # noqa: E402

H, Z = 12, 2.0
raw = load(sys.argv[1] if len(sys.argv) > 1 else "data/neo.db")
d = liquidity_risk(add_microstructure(raw), 60)
lo = d[d["session"] == "LO"].copy()
lo["day"] = lo["ts"].dt.date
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
print(pd.DataFrame(obi_predictive_test(d, H)).T.round(4))
print("\nTheo ngày:")
print(fr.groupby("day").apply(stats).round(4))
# Mẫu không chồng lấn: mỗi mã-ngày lấy 1 quan sát mỗi H dòng -> các cửa sổ lợi suất không dùng chung dữ liệu
nov = fr[fr.groupby(["symbol", "day"]).cumcount() % H == 0]
print("\nKhông chồng lấn (mỗi", H, "quan sát lấy 1):")
print(stats(nov).round(4).to_dict())
for h in (6, 60):
    r = obi_predictive_test(d, h)
    print(f"h={h}: test corr={r['test']['corr']:.3f}, hit={r['test']['hit_rate']:.3f}")

# 2) Tần suất cảnh báo trên MỌI dòng phiên LO (không chỉ snapshot cuối), so với ~5% kỳ vọng nếu z chuẩn
print(f"\n== Tần suất cảnh báo |z| > {Z} trên các dòng LO ==")
rules = {"Spread giãn (z_spread > 2)": lo["z_spread"] > Z, "Sổ lệnh mỏng (z_depth < -2)": lo["z_depth"] < -Z,
         "Áp lực mua (z_obi > 2)": lo["z_obi"] > Z, "Áp lực bán (z_obi < -2)": lo["z_obi"] < -Z}
has = lo[["z_spread", "z_depth", "z_obi"]].notna().all(axis=1)
for k, m in rules.items():
    print(f"{k:30s} {m[has].mean():6.2%}")
any_ = pd.concat(rules.values(), axis=1).any(axis=1)
print(f"{'Ít nhất 1 cảnh báo':30s} {any_[has].mean():6.2%}   (n={has.sum():,})")
print("Theo ngày (ít nhất 1 cảnh báo):", any_[has].groupby(lo.loc[has, "day"]).mean().round(4).to_dict())
sp = (lo["z_spread"] > Z)[has].groupby(lo.loc[has, "symbol"]).mean().sort_values(ascending=False)
print("Mã hay giãn spread nhất:", sp.head(5).round(4).to_dict())
print("Mã ít nhất:", sp.tail(3).round(4).to_dict())
print("Tỷ lệ z_spread bị chặn ở 10 (spread đứng yên rồi giãn):", f"{(lo['z_spread'][has] >= 10).mean():.2%}")
print("Tỷ lệ dòng spread đúng 1 bước giá:", f"{(lo['spread_ticks'] == 1).mean():.2%}")
