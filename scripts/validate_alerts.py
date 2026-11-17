"""In kết quả kiểm chứng của tab Kiểm chứng (event study cảnh báo -> chi phí, phép thử tiến) ra văn bản cho báo cáo.
Dùng đúng mã của backend (backend/radar.py), nên số liệu trùng với giao diện.
Chạy: python scripts/validate_alerts.py [đường_dẫn_db] > report/assets/validation_alerts.txt
"""
import sys

sys.path.insert(0, ".")
from backend.radar import Radar  # noqa: E402

v = Radar(sys.argv[1] if len(sys.argv) > 1 else "data/neo.db").validation()
print(f"Mốc train/test: {v['cut']} · phép thử tiến từ {v['fwd_from']} (phương pháp chốt 13/11)")
for p, name in (("test", "Tập test (30% sau, trước phép thử tiến)"), ("fwd", "Phép thử tiến")):
    print(f"\n== Event study, {name}: chi phí 1 tỷ sau 12 qs / mức thường ==")
    base = v["ev"][p]["Không cảnh báo"]["mean"]
    for k, s in v["ev"][p].items():
        rel = "" if k == "Không cảnh báo" or s["mean"] is None or not base else f"  ({(s['mean'] / base - 1) * 100:+.1f}% so với không cảnh báo)"
        print(f"{k:<28} n={s['n']:>7}  TB={s['mean']}  trung vị={s['median']}{rel}")
print("\n== Lưới ngưỡng |z| (kéo dài >= 3): tần suất % và chi phí sau có/không cảnh báo ==")
for g in v["grid"]:
    print(g)
print("\n== Từng phiên ==")
for d in v["per_day"]:
    print(d)
