"""Kiểm thử lớp chuẩn hóa/lưu trữ: bỏ bản ghi lặp, bỏ thông điệp thiếu mã, ép kiểu chuỗi giá."""
from src.data.store import Store, load, load_status


def raw(sym="AAA", bid="20550.0", vol=100):
    return {"symbol": sym, "bidPrice1": bid, "bidVol1": vol, "askPrice1": "20600.0", "askVol1": 50}


def test_dedup_malformed_and_types(tmp_path):
    db = str(tmp_path / "t.db")
    s = Store(db)
    assert s.save_stocks("2026-11-05T09:15:00+07:00", "LO", [raw(), {"bidPrice1": 1}]) == 1  # dòng thiếu mã bị bỏ
    assert s.save_stocks("2026-11-05T09:15:05+07:00", "LO", [raw()]) == 0  # không đổi -> không lưu lặp
    assert s.save_stocks("2026-11-05T09:15:10+07:00", "LO", [raw(vol=200)]) == 1  # đổi KL -> lưu
    assert s.save_stocks("2026-11-05T09:15:10+07:00", "ATC", [raw(bid="ATC")]) == 0  # trùng khóa ts -> IGNORE, không lỗi
    df = load(db)
    assert len(df) == 2 and df["bid1"].iloc[0] == 20550.0
    assert str(df["ts"].dt.tz) == "UTC+07:00"
    # khởi động lại bộ thu (Store mới trên cùng CSDL): bản ghi không đổi vẫn không bị lưu lặp
    assert Store(db).save_stocks("2026-11-05T09:20:00+07:00", "LO", [raw(vol=200)]) == 0


def test_status_roundtrip(tmp_path):
    db = str(tmp_path / "t.db")
    s = Store(db)
    s.set_status(False, "Lỗi NEO API (NEOINP000401)")
    s.set_status(True, "OK")
    ts, ok, msg = load_status(db)
    assert ok == 1 and msg == "OK"  # chỉ giữ trạng thái mới nhất
