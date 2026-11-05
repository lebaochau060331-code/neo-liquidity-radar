"""Kiểm thử các hàm tính toán chính. Chạy: python -m pytest -q"""
import numpy as np
import pandas as pd

from src.data.store import to_num
from src.finance.indicators import hose_tick, add_microstructure, alerts, liquidity_risk, obi_predictive_test, rolling_z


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


def test_alerts_and_validation_run_end_to_end():
    rng = np.random.default_rng(0)
    n = 200
    df = pd.concat([book(ts=pd.Timestamp("2026-11-05 09:15") + pd.Timedelta(seconds=5 * i),
                         bid1=100.0, ask1=101.0 + (5 if i == n - 1 else 0),
                         bidv1=int(rng.integers(100, 500)), askv1=int(rng.integers(100, 500)))
                    for i in range(n)], ignore_index=True)
    d = liquidity_risk(add_microstructure(df))
    a = alerts(d.groupby("symbol").tail(1))
    assert "Spread giãn bất thường" in set(a["alert"])
    res = obi_predictive_test(d, horizon=3)
    assert set(res) == {"train", "test"} and res["test"]["n"] > 0


def test_spread_in_ticks_separates_tick_effect():
    # SHB 05/11/2026: bid 10.650, ask 10.700 -> 1 bước giá (50đ) nhưng ~47 bps
    r = add_microstructure(book(bid1=10650.0, ask1=10700.0)).iloc[0]
    assert r.spread_ticks == 1 and r.spread_bps > 46
    assert list(hose_tick(__import__("numpy").array([9990, 10000, 49950, 50000]))) == [10, 50, 50, 100]
