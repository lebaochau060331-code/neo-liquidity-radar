"""In kết quả kiểm chứng của tab Kiểm chứng (event study cảnh báo -> chi phí, phép thử tiến) ra văn bản cho báo cáo.
Dùng đúng mã của backend (backend/radar.py), nên số liệu trùng với giao diện.
Chạy: python scripts/validate_alerts.py [đường_dẫn_db] > report/assets/validation_alerts.txt
"""
import sys

sys.path.insert(0, ".")
from backend.radar import Radar  # noqa: E402

v = Radar(sys.argv[1] if len(sys.argv) > 1 else "data/neo.db").validation()
print(f"Mốc train/test: {v['cut']} · phiên từ {v['fwd_from']} là phép thử tiến (phương pháp chốt 15/11)")
print("Lưu ý: z_spread (theo bước giá, sàn std 0,5 bước) và bảng cost(t+12)/cost(t) sửa ngày 17/11, sau khi đã thấy 16/11")
print("-> với hai phần này phiên 16/11 KHÔNG còn là phép thử tiến; phép thử tiến thật bắt đầu từ phiên 18/11.")
print("   (mục 'Từng phiên' cuối file có số riêng từng phiên; fut/rel = chi phí sau / mức thường, / lúc t)")
for key, what in (("ev", "chi phí 1 tỷ sau 12 qs / mức thường của mã"), ("ev_rel", "chi phí 1 tỷ sau 12 qs / chi phí lúc t")):
    for p, name in (("test", "Tập test (30% sau, trước 14/11)"), ("fwd", "Phiên từ 14/11")):
        print(f"\n== Event study, {name}: {what} ==")
        base = v[key][p]["Không cảnh báo"]["mean"]
        for k, s in v[key][p].items():
            rel = "" if k == "Không cảnh báo" or s["mean"] is None or not base else f"  ({(s['mean'] / base - 1) * 100:+.1f}% so với không cảnh báo)"
            print(f"{k:<28} n={s['n']:>7}  TB={s['mean']}  trung vị={s['median']}{rel}")
print("\n== Lưới ngưỡng |z| (kéo dài >= 3): tần suất % và chi phí sau / mức thường, có/không cảnh báo ==")
for g in v["grid"]:
    print(g)
print("\n== Từng phiên ==")
for d in v["per_day"]:
    print(d)
