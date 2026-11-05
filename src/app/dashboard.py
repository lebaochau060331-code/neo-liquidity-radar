"""Dashboard Streamlit. Chạy: streamlit run src/app/dashboard.py
Chỉ đọc dữ liệu đã lưu (data/neo.db) -> chạy ở đâu cũng được, không cần IP whitelist.
"""
import os
import sqlite3
import sys
from datetime import datetime

import altair as alt
import pandas as pd
import streamlit as st

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..")))
from src.data.store import VN_TZ, load, load_status  # noqa: E402
from src.finance.indicators import add_microstructure, alerts, liquidity_risk, obi_predictive_test  # noqa: E402

DB = os.getenv("NEO_DB", "data/neo.db")
st.set_page_config(page_title="Ra-đa Thanh khoản VN30", layout="wide")
st.title("Ra-đa Thanh khoản & Áp lực Cung–Cầu VN30")
st.caption("Dành cho nhà đầu tư cá nhân: mã nào lúc này dễ/khó giao dịch, và áp lực đang nghiêng về phía mua hay bán. "
           "Nguồn: NEO API (VPBankS). **Công cụ phân tích học thuật, không phải khuyến nghị đầu tư.**")


@st.cache_data(ttl=30)
def get_data(path):
    if not os.path.exists(path):
        return None, None
    try:
        return load(path), load(path, "index_snap")
    except (sqlite3.Error, pd.errors.DatabaseError) as e:
        st.error(f"Không đọc được cơ sở dữ liệu: {e}")
        return None, None


raw, idx = get_data(DB)
if raw is None or raw.empty:
    st.warning(f"Chưa có dữ liệu ở `{DB}`. Chạy bộ thu: `python -m src.data.collector`")
    st.stop()

# ---- Trạng thái dữ liệu ----
last_ts = raw["ts"].max()
age_min = (datetime.now(VN_TZ) - last_ts.to_pydatetime()).total_seconds() / 60
c1, c2, c3, c4 = st.columns(4)
c1.metric("Cập nhật gần nhất (giờ VN)", last_ts.strftime("%d/%m/%Y %H:%M:%S"))
last_session = raw.loc[raw["ts"] == last_ts, "session"].iloc[0] or "?"
c2.metric("Phiên lúc cập nhật", last_session)
status = "⚪ Thị trường đóng cửa" if last_session == "C" and age_min < 24 * 60 else \
    "🟢 Đang cập nhật" if age_min < 2 else ("🟡 Dữ liệu cũ (ngoài giờ/bộ thu dừng)" if age_min < 24 * 60
                                                 else "🔴 Không có dữ liệu mới > 1 ngày")
c3.metric("Trạng thái dữ liệu", status, f"{age_min:.0f} phút trước", delta_color="off")
cs = load_status(DB)
c4.metric("Kết nối NEO API (bộ thu)", "—" if not cs else ("🟢 OK" if cs[1] else "🔴 Lỗi"),
          None if not cs else f"lúc {cs[0][11:19]}", delta_color="off")
if cs and not cs[1]:
    st.error(f"Lần gọi gần nhất của bộ thu thất bại: {cs[2]}. Số liệu bên dưới là dữ liệu cũ đã lưu.")

# ---- Bộ lọc ----
with st.sidebar:
    st.header("Bộ lọc")
    days = sorted(raw["ts"].dt.date.unique(), reverse=True)
    day = st.selectbox("Phiên giao dịch", days)
    window = st.slider("Cửa sổ z-score (số quan sát trước)", 20, 240, 60, 10)
    zthr = st.slider("Ngưỡng cảnh báo |z|", 1.5, 4.0, 2.0, 0.5)
    t0, t1 = st.slider("Khung giờ", value=(datetime(2000, 1, 1, 0, 0).time(), datetime(2000, 1, 1, 23, 59).time()),
                       format="HH:mm")

d = liquidity_risk(add_microstructure(raw), window)  # z tính trên toàn lịch sử (đúng thứ tự thời gian)
d = d[(d["ts"].dt.date == day) & (d["ts"].dt.time.between(t0, t1))]
if d.empty:
    st.info("Không có quan sát nào trong ngày/khung giờ đã chọn.")
    st.stop()
latest = d.groupby("symbol").tail(1).set_index("symbol")

# ---- Chỉ số tổng hợp ----
m1, m2, m3, m4 = st.columns(4)
m1.metric("Spread trung vị VN30", f"{latest['spread_bps'].median():.1f} bps")
m2.metric("Độ sâu sổ lệnh (tổng 3 mức)", f"{latest['depth_bn'].sum():,.0f} tỷ đ")
m3.metric("OBI trung bình rổ", f"{latest['obi'].mean():+.2f}", help="> 0: nghiêng mua, < 0: nghiêng bán")
m4.metric("Khối ngoại ròng", f"{latest['foreign_net_bn'].sum():+,.1f} tỷ đ")
if idx is not None and not idx.empty:
    i = idx.sort_values("ts").iloc[-1]
    st.caption(f"VN30 {i['value']:,.2f} ({i['change_pct']:+.2f}%) · Tăng {i['advances']:.0f} / Giảm {i['declines']:.0f} "
               f"/ Đứng {i['nochange']:.0f} · Chỉ số lúc {i['index_time']}")

# ---- Xếp hạng & cảnh báo ----
left, right = st.columns([3, 2])
with left:
    st.subheader("Xếp hạng rủi ro thanh khoản")
    rank = latest[["close", "spread_bps", "spread_ticks", "depth_bn", "obi", "foreign_net_bn", "risk_score"]]
    no_score = rank["risk_score"].isna().all()
    # Chưa đủ lịch sử để tính z -> tạm xếp theo spread tính bằng BƯỚC GIÁ (so sánh được giữa các mã),
    # cùng số bước thì mã sổ lệnh mỏng hơn xếp trên. Không dùng spread bps thô (bị lệch theo bước giá/giá).
    rank = (rank.sort_values(["spread_ticks", "depth_bn"], ascending=[False, True], na_position="last") if no_score
            else rank.sort_values("risk_score", ascending=False, na_position="last"))
    num = st.column_config.NumberColumn
    st.dataframe(rank.rename_axis("Mã"), width="stretch", height=420, column_config={
        "close": num("Giá khớp", format="%,.0f"), "spread_bps": num("Spread (bps)", format="%.1f"),
        "spread_ticks": num("Spread (bước giá)", format="%.0f", help="1 = chặt nhất có thể"),
        "depth_bn": num("Độ sâu (tỷ đ)", format="%.1f"), "foreign_net_bn": num("NN ròng (tỷ đ)", format="%+.1f"),
        "obi": st.column_config.ProgressColumn("OBI", min_value=-1, max_value=1, format="%+.2f"),
        "risk_score": num("Điểm rủi ro", format="%+.2f")})
    if no_score:
        st.caption(f"Đang xếp theo spread (bước giá), rồi độ sâu tăng dần. Điểm rủi ro cần ≥ 20 quan sát trước đó cho mỗi mã; "
                   f"hiện có {d.groupby('symbol').size().max()}.")
with right:
    st.subheader("Cảnh báo")
    al = alerts(latest.reset_index(), zthr)
    if al.empty:
        st.success("Không có trạng thái bất thường theo ngưỡng đã chọn.")
    else:
        st.dataframe(al, hide_index=True, width="stretch")
    st.subheader("OBI hiện tại theo mã")
    ob = latest["obi"].dropna().rename("OBI").reset_index()
    st.altair_chart(alt.Chart(ob).mark_bar().encode(
        x=alt.X("symbol:N", sort="-y", title=None), y=alt.Y("OBI:Q", scale=alt.Scale(domain=[-1, 1])),
        color=alt.condition("datum.OBI > 0", alt.value("#2e9e5b"), alt.value("#d64545")),
        tooltip=["symbol", alt.Tooltip("OBI:Q", format="+.2f")]), width="stretch")
    st.caption("Xanh: khối lượng chờ mua > chờ bán (nghiêng mua). Đỏ: nghiêng bán.")

# ---- Diễn biến theo thời gian ----
st.subheader("Diễn biến trong phiên")
sym = st.selectbox("Mã", sorted(latest.index))
s = d[d["symbol"] == sym].copy()
s["ts"] = s["ts"].dt.tz_localize(None)  # giữ nguyên giờ VN khi vẽ (tránh trình duyệt đổi múi giờ)


def line(col, title):
    return alt.Chart(s).mark_line(point=True).encode(
        x=alt.X("ts:T", axis=alt.Axis(format="%H:%M", title="Giờ (VN)")),
        y=alt.Y(f"{col}:Q", title=title, scale=alt.Scale(zero=False), axis=alt.Axis(format=",.2~f")),
        tooltip=[alt.Tooltip("ts:T", format="%H:%M:%S", title="Giờ"), alt.Tooltip(f"{col}:Q", format=",.2f")],
    ).properties(title=f"{sym} – {title}", height=240)


a, b = st.columns(2)
a.altair_chart(line("mid", "Giá giữa (đ)"), width="stretch")
b.altair_chart(line("obi", "OBI"), width="stretch")
a.altair_chart(line("spread_bps", "Spread (bps)"), width="stretch")
b.altair_chart(line("depth_bn", "Độ sâu (tỷ đ)"), width="stretch")

# ---- Kiểm chứng ----
with st.expander("Kiểm chứng: OBI có báo trước biến động giá không? (ngoài mẫu)"):
    h = st.number_input("Tầm dự báo (số quan sát phía trước)", 1, 120, 12)
    res = obi_predictive_test(liquidity_risk(add_microstructure(raw), window), horizon=int(h))
    if not res or res["test"]["n"] < 100:
        st.info("Chưa đủ dữ liệu (cần nhiều phiên) để kiểm chứng có ý nghĩa.")
    else:
        st.table(pd.DataFrame(res).T.rename(columns={"n": "Số quan sát", "corr": "Tương quan OBI–lợi suất",
                                                     "hit_rate": "Tỷ lệ đúng hướng"}))
        st.caption("Chia theo thời gian: 70% đầu = train, 30% sau = test. Tỷ lệ đúng hướng ~0.5 nghĩa là không có "
                   "khả năng dự báo. Tương quan trong mẫu nhỏ không chứng minh quan hệ nhân quả.")

with st.expander("Phương pháp & giới hạn"):
    st.markdown("""
- **Spread (bps)** = (Ask1 − Bid1) / Mid × 10.000 — chi phí giao dịch tức thời.
  **Spread (bước giá)** = (Ask1 − Bid1) / bước giá HOSE (10/50/100đ): mã giá thấp có bps cao chỉ vì bước giá lớn
  so với giá, nên so sánh giữa các mã cần xem cả hai cột; điểm rủi ro dùng z-score theo lịch sử *từng mã* nên không bị lệch.
- **Độ sâu** = Σ giá × khối lượng ở 3 mức mua + 3 mức bán — khả năng hấp thụ lệnh lớn.
- **OBI** = (ΣKL mua − ΣKL bán) / (ΣKL mua + ΣKL bán) ∈ [−1, 1] — áp lực cung–cầu trên sổ lệnh.
- **z-score** so với N quan sát *trước đó* của cùng mã (không dùng dữ liệu tương lai). Cảnh báo khi |z| > ngưỡng
  (mặc định 2 ≈ 5% quan sát nếu phân phối gần chuẩn). **Điểm rủi ro** = z(spread) − z(độ sâu).
- **Giới hạn:** chỉ thấy 3 mức giá; snapshot REST mỗi ~5 giây nên bỏ sót biến động nhanh hơn; lệnh trên sổ có thể bị
  hủy (spoofing); phiên ATO/ATC không có giá Bid/Ask liên tục nên bị loại; dữ liệu ít phiên → z-score kém ổn định.
- Không dùng để tự động mua/bán. Ứng dụng không gửi lệnh giao dịch.
""")
