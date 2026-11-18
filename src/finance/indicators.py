"""Chỉ báo vi cấu trúc thị trường từ sổ lệnh 3 mức giá (vector hóa bằng pandas).

Đầu vào: DataFrame từ bảng stock_snap (cột ts, symbol, bid1..3, bidv1..3, ask1..3, askv1..3, ...).
"""
import numpy as np
import pandas as pd

BIDS = [("bid1", "bidv1"), ("bid2", "bidv2"), ("bid3", "bidv3")]
ASKS = [("ask1", "askv1"), ("ask2", "askv2"), ("ask3", "askv3")]


def hose_tick(price):
    """Bước giá HOSE cho cổ phiếu: <10.000đ: 10đ; 10.000–49.950đ: 50đ; >=50.000đ: 100đ (VN30 đều niêm yết HOSE)."""
    return np.select([price < 10_000, price < 50_000], [10, 50], 100)


def add_microstructure(df):
    """Thêm các cột:
    mid        = (bid1 + ask1) / 2
    spread_bps = (ask1 - bid1) / mid * 10_000      chi phí giao dịch tức thời (điểm cơ bản)
    spread_ticks = (ask1 - bid1) / bước giá         1 = sổ lệnh "chặt" nhất có thể; >1 = giãn thật sự
                   (cổ phiếu giá thấp có spread_bps cao chỉ vì bước giá lớn so với giá -> cần cột này)
    depth_bn   = Σ giá×KL ở 3 mức mua + 3 mức bán   khả năng hấp thụ lệnh (tỷ đồng)
    obi        = (ΣKL mua - ΣKL bán) / (ΣKL mua + ΣKL bán) ∈ [-1, 1]   áp lực cung–cầu
    foreign_net_bn = (GT mua - GT bán) khối ngoại (tỷ đồng)
    Sổ lệnh không hợp lệ (thiếu giá ATO/ATC, giá chéo ask <= bid) -> NaN, không đoán giá trị.
    """
    d = df.copy()
    valid = d["bid1"].notna() & d["ask1"].notna() & (d["ask1"] > d["bid1"])
    d["mid"] = ((d["bid1"] + d["ask1"]) / 2).where(valid)
    d["spread_bps"] = ((d["ask1"] - d["bid1"]) / d["mid"] * 1e4).where(valid)
    d["spread_ticks"] = ((d["ask1"] - d["bid1"]) / hose_tick(d["bid1"].fillna(0))).where(valid).round(2)
    bid_vol = d[[v for _, v in BIDS]].fillna(0).sum(axis=1)
    ask_vol = d[[v for _, v in ASKS]].fillna(0).sum(axis=1)
    depth = sum((d[p] * d[v]).fillna(0) for p, v in BIDS + ASKS)
    d["depth_bn"] = (depth / 1e9).where(valid)
    tot = bid_vol + ask_vol
    d["obi"] = ((bid_vol - ask_vol) / tot.replace(0, np.nan)).where(valid)
    d["foreign_net_bn"] = (d["f_buy_val"] - d["f_sell_val"]) / 1e9
    if {"f_remain", "f_room"} <= set(d.columns):
        # Room ngoại đã dùng = 1 - room còn lại / tổng room (%). Gần 100% -> NĐT nước ngoài khó mua thêm
        # Dữ liệu thật có bất thường (05/11/2026: GVR room còn lại ÂM và thiếu tổng room; MWG thiếu room còn lại)
        # -> chỉ tính khi 0 <= còn lại <= tổng room > 0, còn lại để NaN, không đoán.
        ok = (d["f_room"] > 0) & (d["f_remain"] >= 0) & (d["f_remain"] <= d["f_room"])
        d["room_used_pct"] = ((1 - d["f_remain"] / d["f_room"]) * 100).where(ok)
    return d


def est_slippage(df, notional_bn=1.0, side="buy"):
    """Trượt giá ước tính khi khớp NGAY một lệnh trị giá `notional_bn` tỷ đồng bằng cách quét sổ lệnh.

    Mua quét Ask1 -> Ask3, bán quét Bid1 -> Bid3. Với mỗi mức: lấy tối đa giá×KL của mức đó cho đến khi đủ tiền.
      avg_price = tiền đã khớp / số cổ phiếu khớp
      slip_bps  = (avg_price / mid - 1) × 10.000 (mua)  hoặc  (1 - avg_price / mid) × 10.000 (bán)
                  -> chi phí so với giá giữa, đã gồm nửa spread.
      fill_pct  = % giá trị lệnh khớp được trong 3 mức hiển thị. < 100% nghĩa là lệnh lớn hơn độ sâu nhìn thấy:
                  slip_bps khi đó chỉ là CẬN DƯỚI (phần còn lại phải khớp ở giá xấu hơn mức 3).
    Giả định: sổ lệnh đứng yên trong lúc khớp, bỏ qua lô 100 cổ phiếu, phí và thuế.
    """
    levels = ASKS if side == "buy" else BIDS
    P = np.column_stack([df[p].to_numpy(float) for p, _ in levels])
    V = np.column_stack([df[v].to_numpy(float) for _, v in levels])
    P, V = np.nan_to_num(P), np.nan_to_num(V)
    remaining = np.full(len(df), notional_bn * 1e9)
    spent, shares = np.zeros(len(df)), np.zeros(len(df))
    for k in range(P.shape[1]):
        take = np.minimum(remaining, P[:, k] * V[:, k])
        spent += take
        shares += np.divide(take, P[:, k], out=np.zeros_like(take), where=P[:, k] > 0)
        remaining -= take
    avg = np.divide(spent, shares, out=np.full_like(spent, np.nan), where=shares > 0)
    mid = df["mid"].to_numpy(float) if "mid" in df else ((df["bid1"] + df["ask1"]) / 2).to_numpy(float)
    slip = (avg / mid - 1) * 1e4 if side == "buy" else (1 - avg / mid) * 1e4
    return pd.DataFrame({"avg_price": avg, "slip_bps": slip, "fill_pct": spent / (notional_bn * 1e9) * 100},
                        index=df.index)


def rolling_z(df, col, window=60, min_periods=20, floor=1e-9):
    """z-score của `col` so với `window` quan sát TRƯỚC ĐÓ của cùng mã (shift(1) -> không nhìn trước tương lai).
    `floor`: sàn của độ lệch chuẩn (cùng đơn vị với `col`)."""
    g = df.groupby("symbol")[col]
    mean = g.transform(lambda s: s.shift(1).rolling(window, min_periods=min_periods).mean())
    std = g.transform(lambda s: s.shift(1).rolling(window, min_periods=min_periods).std())
    # std = 0 (chuỗi đứng yên) -> dùng sàn thay vì NaN (không bỏ lỡ cú nhảy), chặn z trong [-10, 10].
    return ((df[col] - mean) / std.clip(lower=floor)).clip(-10, 10)


def is_lo(d):
    """Dòng thuộc phiên khớp lệnh liên tục (LO). Không có cột session (dữ liệu thử) -> coi mọi dòng là LO."""
    return d["session"].eq("LO") if "session" in d else pd.Series(True, index=d.index)


SPREAD_STD_FLOOR = 0.5  # bước giá


def liquidity_risk(df, window=60):
    """Điểm rủi ro thanh khoản = z(spread) - z(depth): spread giãn và/hoặc sổ lệnh mỏng bất thường -> điểm cao.
    z chỉ tính trên phiên LO: sổ lệnh ATO/ATC/thỏa thuận/đóng cửa không liên tục (spread có thể vọt hàng trăm bps),
    nếu trộn vào cửa sổ sẽ làm sai cả mức "bình thường" lẫn cảnh báo cuối ngày. Dòng ngoài LO -> z = NaN.
    z_spread tính theo BƯỚC GIÁ với sàn độ lệch chuẩn SPREAD_STD_FLOOR = 0,5 bước: spread thường đứng yên 1 bước
    (std = 0), nếu sàn ~0 thì nhích lên 2 bước đã cho z = 10 -> báo động giả. Với sàn 0,5 bước: 1 -> 2 bước cho z = 2
    (không cảnh báo ở |z| > 3), 1 -> 3 bước cho z = 4. Nửa bước giá là thay đổi nhỏ nhất có nghĩa, chọn theo lập luận,
    không dò trên dữ liệu.
    Thêm spread_rel = spread / mức thường của mã (trung vị các ngày TRƯỚC, phiên LO) -> không nhìn trước."""
    d = df.sort_values("ts").copy()
    lo = d[is_lo(d)]
    for col, src, floor in (("z_spread", "spread_ticks", SPREAD_STD_FLOOR), ("z_depth", "depth_bn", 1e-9),
                            ("z_obi", "obi", 1e-9)):
        d[col] = rolling_z(lo, src, window, floor=floor).reindex(d.index)
    d["risk_score"] = d["z_spread"] - d["z_depth"]
    day = d["ts"].dt.date
    daily = lo.groupby(["symbol", lo["ts"].dt.date])["spread_bps"].median()
    norm = daily.groupby(level=0).transform(lambda s: s.shift(1).expanding().median())  # chỉ các ngày trước
    d["spread_norm"] = pd.Series(list(zip(d["symbol"], day)), index=d.index).map(norm)
    d["spread_rel"] = (d["spread_bps"] / d["spread_norm"]).where(is_lo(d))  # sổ ATO/ATC/đóng cửa không so được
    return d


ALERT_RULES = [  # (cột z, chiều, nhãn): chiều +1 -> z > ngưỡng, -1 -> z < -ngưỡng
    ("z_spread", 1, "Spread giãn bất thường"),
    ("z_depth", -1, "Sổ lệnh mỏng bất thường"),
    ("z_obi", 1, "Áp lực MUA bất thường"),
    ("z_obi", -1, "Áp lực BÁN bất thường"),
]
# Mặc định chọn trên phần TRAIN 5 phiên (scripts/analyze_sessions.py): |z| > 2 đơn lẻ gắn cờ ~20% quan sát -> quá dày.
ALERT_Z, ALERT_K = 3.0, 3


def alert_flags(d, z=ALERT_Z, k=ALERT_K):
    """Cờ cảnh báo cho MỌI dòng: |z| vượt ngưỡng liên tục >= k quan sát của cùng mã trong cùng buổi
    (sáng/chiều tách riêng -> chuỗi không nối qua nghỉ trưa). k > 1 lọc các cú nhiễu chỉ kéo dài 1 snapshot.
    `d` phải sắp theo thời gian (như đầu ra liquidity_risk)."""
    keys = [d["symbol"], d["ts"].dt.date, d["ts"].dt.hour < 12]
    out = {}
    for col, sign, label in ALERT_RULES:
        hit = (d[col] * sign > z).astype(int)
        run = hit.groupby(keys).rolling(k, min_periods=k).sum().reset_index(level=[0, 1, 2], drop=True)
        out[label] = run.reindex(d.index).eq(k)
    return pd.DataFrame(out, index=d.index)


def alerts(d, z=ALERT_Z, k=ALERT_K):
    """Cảnh báo tại quan sát LO MỚI NHẤT của mỗi mã — ngưỡng thống kê về trạng thái, không phải tín hiệu mua/bán.
    Sau giờ đóng cửa, dòng cuối là sổ lệnh đấu giá/đóng cửa -> bỏ, dùng trạng thái cuối của phiên LO."""
    d = d[is_lo(d)]
    last = d.groupby("symbol").tail(1)
    f = alert_flags(d, z, k).loc[last.index]
    out = [last.loc[f[label], ["symbol", col]].rename(columns={col: "z"}).assign(alert=label)
           for col, _, label in ALERT_RULES]
    return pd.concat(out, ignore_index=True).sort_values("z", key=abs, ascending=False)


def forward_return(df, horizon=12, max_gap="30min"):
    """Lợi suất mid từ t đến t+horizon quan sát của cùng mã, CHỈ trong phiên khớp lệnh liên tục (LO) của cùng ngày.
    Cặp (t, t+horizon) cách nhau quá `max_gap` (qua nghỉ trưa, qua đêm) -> NaN, không ghép hai thời điểm xa nhau.
    """
    d = df[df["session"] == "LO"].sort_values("ts") if "session" in df else df.sort_values("ts")
    g = d.groupby(["symbol", d["ts"].dt.date])
    ret = g["mid"].shift(-horizon) / d["mid"] - 1
    gap = g["ts"].shift(-horizon) - d["ts"]
    return d.assign(fwd_ret=ret.where(gap <= pd.Timedelta(max_gap)))


def obi_predictive_test(df, horizon=12, train_frac=0.7):
    """Kiểm chứng: OBI tại t có liên hệ với lợi suất mid từ t đến t+horizon quan sát không?
    Chia theo THỜI GIAN (train = 70% đầu, test = 30% sau). Báo cáo tương quan & tỷ lệ đúng hướng trên tập test.
    """
    d = forward_return(df, horizon).dropna(subset=["obi", "fwd_ret"])
    if d.empty:
        return None
    cut = d["ts"].quantile(train_frac)
    res = {}
    for name, part in (("train", d[d["ts"] <= cut]), ("test", d[d["ts"] > cut])):
        moved = part[part["fwd_ret"] != 0]
        res[name] = {
            "n": len(part),
            "corr": part["obi"].corr(part["fwd_ret"]) if len(part) > 2 else np.nan,
            "hit_rate": (np.sign(moved["obi"]) == np.sign(moved["fwd_ret"])).mean() if len(moved) else np.nan,
        }
    return res
