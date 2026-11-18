"""Kiểm thử các hàm tính toán chính. Chạy: python -m pytest -q"""
import numpy as np
import pandas as pd

from src.data.store import to_num
from src.finance.indicators import hose_tick, add_microstructure, alerts, liquidity_risk, obi_predictive_test, rolling_z, forward_return


def book(**kw):
    base = dict(symbol="AAA", ts=pd.Timestamp("2026-11-05 10:00"),
                bid1=100.0, bid2=99.0, bid3=98.0, bidv1=300, bidv2=0, bidv3=0,
                ask1=101.0, ask2=102.0, ask3=103.0, askv1=100, askv2=0, askv3=0,
                f_buy_val=5e9, f_sell_val=2e9)
    base.update(kw)
    return pd.DataFrame([base])


def test_to_num_handles_strings_and_session_codes():
    assert to_num("20550.0") == 20550.0
    assert to_num("ATO") is None and to_num("") is None and to_num(None) is None


def test_basic_formulas():
    r = add_microstructure(book()).iloc[0]
    assert r.mid == 100.5
    assert abs(r.spread_bps - 1 / 100.5 * 1e4) < 1e-9
    assert r.obi == (300 - 100) / 400  # 0.5: nghiêng về phía mua
    assert abs(r.depth_bn - (100 * 300 + 101 * 100) / 1e9) < 1e-15
    assert r.foreign_net_bn == 3.0


def test_invalid_book_gives_nan_not_garbage():
    for bad in (dict(bid1=np.nan), dict(ask1=np.nan), dict(ask1=100.0)):  # thiếu giá ATO/ATC, giá chéo
        r = add_microstructure(book(**bad)).iloc[0]
        assert np.isnan(r.spread_bps) and np.isnan(r.obi)


def test_zero_volume_obi_is_nan():
    r = add_microstructure(book(bidv1=0, askv1=0)).iloc[0]
    assert np.isnan(r.obi)


def test_rolling_z_has_no_lookahead():
    df = pd.DataFrame({"symbol": "AAA", "x": [1.0, 2, 1, 2, 1, 2, 1, 2, 1, 100]})
    z = rolling_z(df, "x", window=8, min_periods=5)
    assert z.iloc[:5].isna().all()  # chưa đủ lịch sử
    assert z.iloc[-1] == 10  # cú nhảy cuối (z bị chặn ở 10) được phát hiện, không bị chính nó làm loãng
    z_cut = rolling_z(df.iloc[:-1], "x", window=8, min_periods=5)
    assert np.allclose(z.iloc[:-1].fillna(0), z_cut.fillna(0))  # thêm dữ liệu tương lai không đổi quá khứ


def _spiky(n, spike_from, ticks=3):
    """Giá 100.000đ (bước 100đ), spread đứng yên 1 bước rồi giãn lên `ticks` bước từ quan sát spike_from."""
    rng = np.random.default_rng(0)
    return pd.concat([book(ts=pd.Timestamp("2026-11-05 09:15") + pd.Timedelta(seconds=5 * i),
                           bid1=100_000.0, ask1=100_100.0 + (100 * (ticks - 1) if i >= spike_from else 0),
                           bidv1=int(rng.integers(100, 500)), askv1=int(rng.integers(100, 500)))
                      for i in range(n)], ignore_index=True)


def test_alerts_and_validation_run_end_to_end():
    n = 200
    d = liquidity_risk(add_microstructure(_spiky(n, n - 3)))  # spread giãn kéo dài 3 quan sát cuối
    a = alerts(d, z=3, k=3)
    assert "Spread giãn bất thường" in set(a["alert"])
    one = liquidity_risk(add_microstructure(_spiky(n, n - 1)))  # chỉ 1 snapshot giãn: nhiễu
    assert "Spread giãn bất thường" not in set(alerts(one, z=3, k=3)["alert"])
    assert "Spread giãn bất thường" in set(alerts(one, z=3, k=1)["alert"])
    # 1 -> 2 bước giá kéo dài: nhích 1 bước là bình thường, không phải "giãn bất thường" (sàn std 0,5 bước -> z = 2)
    two = liquidity_risk(add_microstructure(_spiky(n, n - 5, ticks=2)))
    assert two["z_spread"].iloc[n - 5] == 2 and "Spread giãn bất thường" not in set(alerts(two, z=3, k=3)["alert"])
    res = obi_predictive_test(d, horizon=3)
    assert set(res) == {"train", "test"} and res["test"]["n"] > 0


def test_forward_return_stays_inside_one_continuous_session():
    ts = pd.to_datetime(["2026-11-10 11:29:00", "2026-11-10 11:29:30", "2026-11-10 13:00:00",
                         "2026-11-10 14:29:00", "2026-11-11 09:15:00", "2026-11-11 09:15:30"])
    df = pd.DataFrame({"symbol": "AAA", "ts": ts, "mid": [100.0, 101, 102, 103, 110, 111],
                       "session": ["LO", "LO", "LO", "LO", "LO", "ATC"]})
    r = forward_return(df, horizon=1)["fwd_ret"].tolist()
    assert abs(r[0] - 0.01) < 1e-12  # 11:29 -> 11:29:30: cùng phiên, cách 30 giây
    assert np.isnan(r[1])  # qua nghỉ trưa
    assert np.isnan(r[3])  # 14:29 -> sáng hôm sau: không ghép qua đêm
    assert len(r) == 5 and np.isnan(r[4])  # dòng ATC bị loại, dòng cuối không có t+1


def test_spread_in_ticks_separates_tick_effect():
    # SHB 05/11/2026: bid 10.650, ask 10.700 -> 1 bước giá (50đ) nhưng ~47 bps
    r = add_microstructure(book(bid1=10650.0, ask1=10700.0)).iloc[0]
    assert r.spread_ticks == 1 and r.spread_bps > 46
    assert list(hose_tick(__import__("numpy").array([9990, 10000, 49950, 50000]))) == [10, 50, 50, 100]


def test_slippage_walks_the_book():
    from src.finance.indicators import est_slippage
    # Ask1 101 x 1.000cp = 101.000đ; Ask2 102 x 1.000cp = 102.000đ; mid = 100,5
    b = add_microstructure(book(ask1=101.0, askv1=1000, ask2=102.0, askv2=1000, ask3=103.0, askv3=1000))
    e = est_slippage(b, notional_bn=150_000 / 1e9, side="buy").iloc[0]  # lệnh 150.000đ
    shares = 1000 + 49_000 / 102  # hết mức 1, thêm 49.000đ ở mức 2
    assert abs(e.avg_price - 150_000 / shares) < 1e-9
    assert abs(e.slip_bps - (e.avg_price / 100.5 - 1) * 1e4) < 1e-9 and e.fill_pct == 100
    small = est_slippage(b, notional_bn=1_000 / 1e9, side="buy").iloc[0]  # lệnh nhỏ: khớp hết ở Ask1
    assert small.avg_price == 101 and abs(small.slip_bps - (101 / 100.5 - 1) * 1e4) < 1e-9
    big = est_slippage(b, notional_bn=1.0, side="buy").iloc[0]  # 1 tỷ > độ sâu 306.000đ -> khớp một phần
    assert abs(big.fill_pct - 306_000 / 1e9 * 100) < 1e-9
    sell = est_slippage(b, notional_bn=1_000 / 1e9, side="sell").iloc[0]  # bán quét Bid1 = 100
    assert sell.avg_price == 100 and sell.slip_bps > 0


def test_room_used_and_bad_room_data():
    d = add_microstructure(pd.concat([book(f_remain=25.0, f_room=100.0), book(f_remain=-5.0, f_room=np.nan),
                                      book(f_remain=np.nan, f_room=100.0)], ignore_index=True))
    assert d["room_used_pct"].iloc[0] == 75
    assert d["room_used_pct"].iloc[1:].isna().all()  # room âm / thiếu -> NaN, không đoán


def test_lo_only_z_lunch_split_and_prior_day_norm():
    from src.finance.indicators import alert_flags
    rows = []
    for day, base in (("2026-11-10", 1.0), ("2026-11-11", 3.0)):  # giá 100.000đ (bước 100đ); ngày 2 spread rộng gấp 3
        t0 = pd.Timestamp(f"{day} 09:15")
        for i in range(40):
            rows.append(book(ts=t0 + pd.Timedelta(seconds=5 * i), bid1=1e5, ask1=1e5 + 100 * base, session="LO"))
        lunch = pd.Timestamp(f"{day} 11:29:50")  # 2 snapshot giãn trước trưa + 1 sau trưa: không liền mạch
        rows += [book(ts=lunch + pd.Timedelta(seconds=5 * i), bid1=1e5, ask1=1e5 + 500 * base, session="LO") for i in range(2)]
        rows.append(book(ts=pd.Timestamp(f"{day} 13:00:05"), bid1=1e5, ask1=1e5 + 500 * base, session="LO"))
        rows.append(book(ts=pd.Timestamp(f"{day} 14:40"), bid1=1e5, ask1=1.5e5, session="ATC"))  # sổ đấu giá
    d = liquidity_risk(add_microstructure(pd.concat(rows, ignore_index=True)))
    assert d.loc[d["session"] == "ATC", "z_spread"].isna().all()  # ngoài LO không có z
    assert d.loc[d["session"] == "ATC", "spread_rel"].isna().all()  # sổ đấu giá không xếp theo spread/mức thường
    assert d.loc[(d["session"] == "LO") & (d["ts"].dt.day == 11), "spread_rel"].notna().all()
    assert not alert_flags(d, z=3, k=3)["Spread giãn bất thường"].any()  # chuỗi 2+1 qua nghỉ trưa không đủ 3
    assert alert_flags(d, z=3, k=2)["Spread giãn bất thường"].any()
    # dòng cuối là ATC (z = NaN): nếu lấy dòng cuối sẽ không có cảnh báo nào; đúng là lấy dòng LO 13:00:05 (giãn)
    assert "Spread giãn bất thường" in set(alerts(d, z=3, k=1)["alert"])
    day1, day2 = (d["ts"].dt.day == 10), (d["ts"].dt.day == 11)
    assert d.loc[day1, "spread_norm"].isna().all()  # ngày đầu: chưa có ngày trước
    assert np.allclose(d.loc[day2, "spread_norm"], 100 / 100_050 * 1e4)  # = trung vị LO ngày 1, không dùng ngày 2
