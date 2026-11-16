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
from src.finance.indicators import (ALERT_K, ALERT_Z, add_microstructure, alerts, est_slippage,  # noqa: E402
                                    liquidity_risk, obi_predictive_test)

DB = os.getenv("NEO_DB", "data/neo.db")
st.set_page_config(page_title="Ra-đa Thanh khoản VN30", page_icon="📡", layout="wide")

GREEN, RED, AMBER, CYAN, VIOLET, BLUE = "#22c55e", "#ef4444", "#f59e0b", "#22d3ee", "#a78bfa", "#3b82f6"
st.markdown("""
<style>
.hero {background: linear-gradient(120deg,#1e3a8a 0%,#0e7490 55%,#047857 100%); border-radius:16px;
       padding:22px 28px; margin-bottom:14px; box-shadow:0 6px 24px rgba(0,0,0,.35);}
.hero h1 {color:#fff; font-size:2.0rem; margin:0 0 4px 0; padding:0;}
.hero p {color:#dbeafe; margin:0; font-size:.95rem;}
.hero .badge {display:inline-block; background:rgba(255,255,255,.18); color:#fff; border-radius:999px;
              padding:2px 10px; font-size:.78rem; margin-top:8px;}
.card {border-radius:14px; padding:14px 16px; border-left:6px solid var(--c);
       background:linear-gradient(135deg, color-mix(in srgb, var(--c) 22%, #131c31) 0%, #131c31 85%);
       box-shadow:0 2px 10px rgba(0,0,0,.25); height:100%;}
.card .lb {color:#9fb0c8; font-size:.8rem; text-transform:uppercase; letter-spacing:.04em;}
.card .vl {color:#fff; font-size:1.55rem; font-weight:700; margin-top:2px;}
.card .sb {color:var(--c); font-size:.82rem; margin-top:2px;}
.chip {display:block; border-radius:10px; padding:8px 12px; margin:6px 0; color:#fff; font-size:.9rem;
       background:color-mix(in srgb, var(--c) 30%, #131c31); border-left:5px solid var(--c);}
h3 {color:#7dd3fc !important;}
[data-testid="stSidebar"] {background:linear-gradient(180deg,#132447 0%,#0b1220 100%);}
</style>
<div class="hero"><h1>📡 Ra-đa Thanh khoản &amp; Áp lực Cung–Cầu VN30</h1>
<p>Dành cho nhà đầu tư cá nhân: mã nào lúc này dễ/khó giao dịch, và áp lực đang nghiêng về phía mua hay bán.
Nguồn dữ liệu: NEO API (VPBankS).</p>
<span class="badge">⚠️ Công cụ phân tích học thuật — không phải khuyến nghị đầu tư · không gửi lệnh</span></div>
""", unsafe_allow_html=True)


def card(col, label, value, sub="", color=CYAN):
    col.markdown(f'<div class="card" style="--c:{color}"><div class="lb">{label}</div>'
                 f'<div class="vl">{value}</div><div class="sb">{sub}</div></div>', unsafe_allow_html=True)


def sign_color(x, eps=0.0):
    return GREEN if x > eps else RED if x < -eps else AMBER


@st.cache_data(ttl=30)
def get_data(path):
    if not os.path.exists(path):
        return None, None
    try:
        return load(path), load(path, "index_snap")
    except (sqlite3.Error, pd.errors.DatabaseError) as e:
        st.error(f"Không đọc được cơ sở dữ liệu: {e}")
        return None, None


@st.cache_data(ttl=30, show_spinner="Đang tính chỉ báo...")
def get_risk(path, window, mtime):
    """z-score trên toàn lịch sử (đúng thứ tự thời gian). Khóa cache gồm mtime của CSDL -> chỉ tính lại khi có dữ liệu
    mới hoặc đổi cửa sổ, không tính lại ~300 nghìn dòng mỗi lần người dùng bấm."""
    return liquidity_risk(add_microstructure(get_data(path)[0]), window)


raw, idx = get_data(DB)
if raw is None or raw.empty:
    st.warning(f"Chưa có dữ liệu ở `{DB}`. Chạy bộ thu: `python -m src.data.collector`")
    st.stop()

# ---- Trạng thái dữ liệu ----
last_ts = raw["ts"].max()
age_min = (datetime.now(VN_TZ) - last_ts.to_pydatetime()).total_seconds() / 60
c1, c2, c3, c4 = st.columns(4)
last_session = raw.loc[raw["ts"] == last_ts, "session"].iloc[0] or "?"
cs = load_status(DB)
# Chỉ dòng THAY ĐỔI mới được lưu -> nghỉ trưa không có dòng mới dù bộ thu vẫn gọi API đều.
# Nên xét thêm nhịp của bộ thu (collector_status ghi mỗi vòng) để không báo "cũ" sai.
alive = bool(cs and cs[1] and (datetime.now(VN_TZ) - datetime.fromisoformat(cs[0])).total_seconds() < 120)
if last_session == "C" and age_min < 4 * 24 * 60:  # snapshot đóng cửa còn hiệu lực qua cuối tuần/ngày nghỉ
    status, scol = "⚪ Đóng cửa", VIOLET
elif age_min < 2 or alive:
    status, scol = "🟢 Đang cập nhật", GREEN
elif age_min < 24 * 60:
    status, scol = "🟡 Dữ liệu cũ", AMBER
else:
    status, scol = "🔴 Không có dữ liệu mới", RED
card(c1, "Cập nhật gần nhất (giờ VN)", last_ts.strftime("%H:%M:%S"), last_ts.strftime("%d/%m/%Y"), BLUE)
card(c2, "Phiên lúc cập nhật", last_session, "PRE · ATO · LO · ATC · C", CYAN)
card(c3, "Trạng thái dữ liệu", status, f"{age_min:.0f} phút trước", scol)
card(c4, "Kết nối NEO API (bộ thu)", "—" if not cs else ("🟢 OK" if cs[1] else "🔴 Lỗi"),
     "" if not cs else f"lúc {cs[0][11:19]}", GREEN if cs and cs[1] else RED)
st.write("")
if cs and not cs[1]:
    st.error(f"Bộ thu báo lỗi ở lần gọi gần nhất: {cs[2]}. Số liệu bên dưới có thể là dữ liệu cũ.")

# ---- Bộ lọc ----
with st.sidebar:
    st.header("🎛️ Bộ lọc")
    days = sorted(raw["ts"].dt.date.unique(), reverse=True)
    day = st.selectbox("Phiên giao dịch", days)
    window = st.slider("Cửa sổ z-score (số quan sát trước)", 20, 240, 60, 10)
    zthr = st.slider("Ngưỡng cảnh báo |z|", 1.5, 4.0, ALERT_Z, 0.5)
    kpers = st.slider("Cảnh báo khi kéo dài ≥ (quan sát liên tiếp)", 1, 10, ALERT_K, 1,
                      help="Mặc định |z| > 3 kéo dài ≥ 3 quan sát: chọn trên dữ liệu 5 phiên để mỗi loại cảnh báo ~1% "
                           "quan sát. |z| > 2 đơn lẻ gắn cờ ~20% quan sát -> quá dày.")
    t0, t1 = st.slider("Khung giờ", value=(datetime(2000, 1, 1, 0, 0).time(), datetime(2000, 1, 1, 23, 59).time()),
                       format="HH:mm")

full = get_risk(DB, window, os.path.getmtime(DB))
d = full[(full["ts"].dt.date == day) & (full["ts"].dt.time.between(t0, t1))]
if d.empty:
    st.info("Không có quan sát nào trong ngày/khung giờ đã chọn.")
    st.stop()
# Trạng thái hiện tại = quan sát LO cuối của mỗi mã. Sau 14:30 các dòng ATC/thỏa thuận/đóng cửa không phải sổ lệnh
# liên tục (spread có thể vọt hàng trăm bps) -> không dùng để xếp hạng/cảnh báo. Mã chưa có dòng LO -> dòng cuối.
lo_d = d[d["session"] == "LO"]
latest = pd.concat([lo_d, d[~d["symbol"].isin(lo_d["symbol"])]]).groupby("symbol").tail(1).set_index("symbol")

# ---- Chỉ số tổng hợp ----
m1, m2, m3, m4 = st.columns(4)
obi_m, fn = latest["obi"].mean(), latest["foreign_net_bn"].sum()
card(m1, "Spread trung vị VN30", f"{latest['spread_bps'].median():.1f} bps",
     f"{(latest['spread_ticks'] == 1).sum()}/{len(latest)} mã chặt 1 bước giá", AMBER)
card(m2, "Độ sâu sổ lệnh (3 mức)", f"{latest['depth_bn'].sum():,.0f} tỷ đ", "tổng chờ mua + chờ bán", BLUE)
card(m3, "OBI trung bình rổ", f"{obi_m:+.2f}",
     f"{(latest['obi'] > 0).sum()} mã nghiêng mua · {(latest['obi'] < 0).sum()} nghiêng bán", sign_color(obi_m, .05))
card(m4, "Khối ngoại ròng", f"{fn:+,.1f} tỷ đ", "mua ròng" if fn > 0 else "bán ròng", sign_color(fn))
if idx is not None and not idx.empty:
    i = idx.sort_values("ts").iloc[-1]
    st.markdown(f'<div style="margin:12px 0 4px 0;font-size:.95rem">📈 <b>VN30</b> '
                f'<span style="color:{sign_color(i["change_pct"])};font-weight:700">'
                f'{i["value"]:,.2f} ({i["change_pct"]:+.2f}%)</span> · '
                f'<span style="color:{GREEN}">▲ {i["advances"]:.0f}</span> / '
                f'<span style="color:{RED}">▼ {i["declines"]:.0f}</span> / '
                f'<span style="color:{AMBER}">■ {i["nochange"]:.0f}</span> · chỉ số lúc {i["index_time"]}</div>',
                unsafe_allow_html=True)

# ---- Xếp hạng & cảnh báo ----
left, right = st.columns([3, 2])
with left:
    st.subheader("🏆 Xếp hạng rủi ro thanh khoản")
    by = st.radio("Xếp theo", ["Điểm rủi ro (mức bất thường)", "Spread so với mức thường"], horizontal=True,
                  help="Điểm rủi ro = z(spread) − z(độ sâu): lệch so với ~6 phút gần nhất. Spread so với mức thường = "
                       "spread hiện tại / trung vị LO các ngày trước của chính mã: trên 5 phiên, cách này báo trước "
                       "spread ~1 phút sau tốt hơn điểm rủi ro (tương quan hạng 0,75 so với 0,05; với trượt giá "
                       "0,37 so với 0,12), chủ yếu vì spread rất bền (báo cáo mục 7.6).")
    if lo_d.empty:
        st.info("Chưa vào phiên khớp lệnh liên tục (LO): sổ lệnh ATO/đấu giá không so được nên chưa xếp hạng. "
                "Phiên LO của HOSE bắt đầu lúc 9:15.")
    else:
        # Cột căn cứ xếp hạng đặt đầu để luôn thấy, không phải cuộn ngang
        rank = latest[["risk_score", "spread_rel", "close", "spread_bps", "spread_ticks", "depth_bn", "obi", "foreign_net_bn"]]
        key = "risk_score" if by.startswith("Điểm") else "spread_rel"
        no_score = rank[key].isna().all()
        # Chưa đủ lịch sử -> tạm xếp theo spread tính bằng BƯỚC GIÁ (so sánh được giữa các mã),
        # cùng số bước thì mã sổ lệnh mỏng hơn xếp trên. Không dùng spread bps thô (bị lệch theo bước giá/giá).
        rank = (rank.sort_values(["spread_ticks", "depth_bn"], ascending=[False, True], na_position="last") if no_score
                else rank.sort_values(key, ascending=False, na_position="last"))
        view = rank.astype(float).rename_axis("Mã").rename(columns={
            "close": "Giá khớp", "spread_bps": "Spread (bps)", "spread_ticks": "Spread (bước giá)",
            "depth_bn": "Độ sâu (tỷ đ)", "obi": "OBI", "foreign_net_bn": "NN ròng (tỷ đ)", "risk_score": "Điểm rủi ro",
            "spread_rel": "Spread / mức thường"})
        fmt = {"Giá khớp": "{:,.0f}", "Spread (bps)": "{:.1f}", "Spread (bước giá)": "{:.0f}",
               "Độ sâu (tỷ đ)": "{:.1f}", "OBI": "{:+.2f}", "NN ròng (tỷ đ)": "{:+.1f}", "Điểm rủi ro": "{:+.2f}",
               "Spread / mức thường": "×{:.2f}"}
        for c, raw_c in (("Điểm rủi ro", "risk_score"), ("Spread / mức thường", "spread_rel")):
            if rank[raw_c].isna().all():  # Streamlit hiện NaN thành "None" -> đổi cả cột thành chữ
                view[c] = "chưa đủ dữ liệu"
                fmt.pop(c)
        sty = (view.style
               .format(fmt, na_rep="—")
               .background_gradient(subset=["Spread (bps)"], cmap="YlOrRd")
               .background_gradient(subset=["Độ sâu (tỷ đ)"], cmap="Blues")
               .map(lambda v: f"background-color:{RED}66;font-weight:700" if v > 1 else "", subset=["Spread (bước giá)"])
               # st.dataframe không vẽ Styler.bar -> tô nền xanh/đỏ, đậm nhạt theo độ lớn
               .map(lambda v: "" if pd.isna(v) else
                    f"background-color:{GREEN if v > 0 else RED}{int(40 + 180 * min(abs(v), 1)):02x};color:#fff",
                    subset=["OBI"])
               .map(lambda v: "" if pd.isna(v) else
                    f"background-color:{GREEN if v > 0 else RED}{int(40 + 180 * min(abs(v) / 50, 1)):02x};color:#fff",
                    subset=["NN ròng (tỷ đ)"]))
        if not rank["risk_score"].isna().all():
            sty = sty.background_gradient(subset=["Điểm rủi ro"], cmap="RdYlGn_r", vmin=-3, vmax=3)
        if not rank["spread_rel"].isna().all():
            sty = sty.background_gradient(subset=["Spread / mức thường"], cmap="RdYlGn_r", vmin=0.5, vmax=1.5)
        st.dataframe(sty, width="stretch", height=420)
        t_lo = lo_d["ts"].max()
        st.caption((f"Trạng thái cuối phiên khớp lệnh liên tục (LO) lúc {t_lo:%H:%M:%S}; sổ lệnh ATC/đóng cửa không dùng để "
                    "xếp hạng. " if pd.notna(t_lo) else "") +
                   ("Chưa đủ lịch sử: tạm xếp theo spread (bước giá), rồi độ sâu tăng dần. Điểm rủi ro cần ≥ 20 quan sát LO "
                    "trước đó; mức thường cần ít nhất 1 ngày trước." if no_score else ""))

with right:
    st.subheader("🚨 Cảnh báo")
    al = alerts(d, zthr, kpers)
    if al.empty:
        if lo_d.empty:
            st.info("Chưa vào phiên LO: cảnh báo chỉ tính trên sổ lệnh khớp liên tục (từ 9:15).")
        elif latest[["z_spread", "z_depth", "z_obi"]].isna().all().all():
            st.info("Chưa đủ lịch sử phiên LO để tính z-score, nên chưa đánh giá được trạng thái bất thường.")
        else:
            st.success(f"Không có trạng thái bất thường (|z| > {zthr:g} kéo dài ≥ {kpers} quan sát).")
    else:
        colors = {"Spread giãn bất thường": RED, "Sổ lệnh mỏng bất thường": AMBER,
                  "Áp lực MUA bất thường": GREEN, "Áp lực BÁN bất thường": RED}
        st.markdown("".join(f'<span class="chip" style="--c:{colors[r.alert]}"><b>{r.symbol}</b> · {r.alert} '
                            f'(z = {r.z:+.1f})</span>' for r in al.itertuples()), unsafe_allow_html=True)
    st.subheader("⚖️ OBI hiện tại theo mã")
    ob = latest["obi"].dropna().rename("OBI").reset_index()
    st.altair_chart(alt.Chart(ob).mark_bar(cornerRadius=3).encode(
        x=alt.X("symbol:N", sort="-y", title=None), y=alt.Y("OBI:Q", scale=alt.Scale(domain=[-1, 1])),
        color=alt.Color("OBI:Q", scale=alt.Scale(scheme="redyellowgreen", domain=[-1, 1]), legend=None),
        tooltip=["symbol", alt.Tooltip("OBI:Q", format="+.2f")]), width="stretch")
    st.caption("🟩 Xanh: khối lượng chờ mua > chờ bán (nghiêng mua) · 🟥 Đỏ: nghiêng bán.")

# ---- Trượt giá ước tính & room ngoại ----
sl, rm = st.columns([3, 2])
with sl:
    st.subheader("💸 Trượt giá ước tính khi khớp ngay")
    i1, i2 = st.columns([1, 1])
    notional = i1.number_input("Giá trị lệnh (tỷ đồng)", 0.1, 50.0, 1.0, 0.5)
    side = i2.radio("Chiều lệnh", ["Mua", "Bán"], horizontal=True)
    e = est_slippage(latest, notional, "buy" if side == "Mua" else "sell")
    e["cost_mn"] = e["slip_bps"] / 1e4 * notional * 1e3  # chi phí trượt giá (triệu đồng)
    tbl = pd.DataFrame({"Giá giữa": latest["mid"], "Giá TB ước tính": e["avg_price"], "Trượt giá (bps)": e["slip_bps"],
                        "Chi phí (triệu đ)": e["cost_mn"], "% khớp trong 3 mức": e["fill_pct"]}).rename_axis("Mã")
    # Mã khớp không hết trong 3 mức lên đầu (trượt giá thật còn lớn hơn số hiển thị), sau đó theo trượt giá giảm dần
    tbl = tbl.sort_values(["% khớp trong 3 mức", "Trượt giá (bps)"], ascending=[True, False])
    st.dataframe(tbl.style
                 .format({"Giá giữa": "{:,.0f}", "Giá TB ước tính": "{:,.0f}", "Trượt giá (bps)": "{:.1f}",
                          "Chi phí (triệu đ)": "{:,.1f}", "% khớp trong 3 mức": "{:.0f}%"}, na_rep="—")
                 .background_gradient(subset=["Trượt giá (bps)"], cmap="YlOrRd", vmin=0)
                 .background_gradient(subset=["Chi phí (triệu đ)"], cmap="Oranges", vmin=0)
                 .map(lambda v: f"background-color:{RED}88;color:#fff;font-weight:700" if v < 100 else
                      f"background-color:{GREEN}44", subset=["% khớp trong 3 mức"]),
                 width="stretch", height=360)
    n_part = int((e["fill_pct"] < 100).sum())
    st.caption(f"Mua quét Ask1→Ask3, bán quét Bid1→Bid3; trượt giá so với giá giữa (đã gồm nửa spread), chưa gồm phí/thuế. "
               f"**{n_part} mã** không đủ độ sâu 3 mức cho lệnh {notional:g} tỷ (ô đỏ): trượt giá thực tế còn LỚN HƠN số hiển thị.")
with rm:
    st.subheader("🌏 Room ngoại đã sử dụng")
    room = latest["room_used_pct"].rename("Đã dùng (%)").reset_index()
    missing = room.loc[room["Đã dùng (%)"].isna(), "symbol"].tolist()
    room = room.dropna()
    st.altair_chart(alt.Chart(room).mark_bar(cornerRadius=3).encode(
        y=alt.Y("symbol:N", sort="-x", title=None),
        x=alt.X("Đã dùng (%):Q", scale=alt.Scale(domain=[0, 100]), title="Room ngoại đã dùng (%)"),
        color=alt.Color("Đã dùng (%):Q", scale=alt.Scale(scheme="redyellowgreen", domain=[100, 0]), legend=None),
        tooltip=["symbol", alt.Tooltip("Đã dùng (%):Q", format=".1f")])
        + alt.Chart(pd.DataFrame({"x": [95]})).mark_rule(color=RED, strokeDash=[4, 4]).encode(x=alt.X("x:Q", title="Room ngoại đã dùng (%)")),
        width="stretch")
    near = room[room["Đã dùng (%)"] >= 90].sort_values("Đã dùng (%)", ascending=False)
    if not near.empty:
        st.markdown("".join(f'<span class="chip" style="--c:{RED if r["Đã dùng (%)"] >= 95 else AMBER}">'
                            f'<b>{r["symbol"]}</b> · room ngoại đã dùng {r["Đã dùng (%)"]:.1f}%</span>'
                            for _, r in near.iterrows()), unsafe_allow_html=True)
    st.caption("Room đã dùng = 1 − room còn lại / tổng room. Gần 100% (vạch đỏ 95%): NĐT nước ngoài gần như không mua "
               "thêm được → cầu ngoại bị chặn. " + (f"Không có/bất thường dữ liệu room: {', '.join(missing)}." if missing else ""))

# ---- Diễn biến theo thời gian ----
st.subheader("⏱️ Diễn biến trong phiên")
sym = st.selectbox("Mã", sorted(latest.index))
s = d[d["symbol"] == sym].copy()
s["ts"] = s["ts"].dt.tz_localize(None)  # giữ nguyên giờ VN khi vẽ (tránh trình duyệt đổi múi giờ)


def line(col, title, color):
    x = alt.X("ts:T", axis=alt.Axis(format="%H:%M", title="Giờ (VN)"))
    y = alt.Y(f"{col}:Q", title=title, scale=alt.Scale(zero=False), axis=alt.Axis(format=",.2~f"))
    base = alt.Chart(s).encode(x=x, y=y)
    # Chỉ vẽ chấm khi ít điểm: cả phiên có hàng nghìn quan sát, chấm sẽ che mất đường
    point = alt.OverlayMarkDef(color=color) if len(s) < 200 else False
    chart = base.mark_line(point=point, color=color, strokeWidth=2).encode(
        tooltip=[alt.Tooltip("ts:T", format="%H:%M:%S", title="Giờ"), alt.Tooltip(f"{col}:Q", format=",.2f")])
    if col == "obi":  # chỉ OBI có mốc 0 ý nghĩa -> tô vùng; các chỉ báo khác giữ trục co giãn theo dữ liệu
        chart = base.mark_area(opacity=.25, color=color) + chart + alt.Chart(s).mark_rule(
            color="#94a3b8", strokeDash=[4, 4]).encode(y=alt.datum(0))
    return chart.properties(title=f"{sym} – {title}", height=240)


a, b = st.columns(2)
a.altair_chart(line("mid", "Giá giữa (đ)", CYAN), width="stretch")
b.altair_chart(line("obi", "OBI", VIOLET), width="stretch")
a.altair_chart(line("spread_bps", "Spread (bps)", AMBER), width="stretch")
b.altair_chart(line("depth_bn", "Độ sâu (tỷ đ)", GREEN), width="stretch")

# ---- Kiểm chứng ----
with st.expander("Kiểm chứng: OBI có báo trước biến động giá không? (ngoài mẫu)"):
    h = st.number_input("Tầm dự báo (số quan sát phía trước)", 1, 120, 12)
    res = obi_predictive_test(full, horizon=int(h))
    if not res or res["test"]["n"] < 100:
        st.info("Chưa đủ dữ liệu (cần nhiều phiên) để kiểm chứng có ý nghĩa.")
    else:
        st.table(pd.DataFrame(res).T.rename(columns={"n": "Số quan sát", "corr": "Tương quan OBI–lợi suất",
                                                     "hit_rate": "Tỷ lệ đúng hướng"})
                 .style.format({"Số quan sát": "{:,.0f}", "Tương quan OBI–lợi suất": "{:.3f}",
                                "Tỷ lệ đúng hướng": "{:.1%}"}))
        st.caption("Chia theo thời gian: 70% đầu = train, 30% sau = test. Tỷ lệ đúng hướng ~0.5 nghĩa là không có "
                   "khả năng dự báo. Tương quan trong mẫu nhỏ không chứng minh quan hệ nhân quả.")

with st.expander("Phương pháp & giới hạn"):
    st.markdown("""
- **Spread (bps)** = (Ask1 − Bid1) / Mid × 10.000 — chi phí giao dịch tức thời.
  **Spread (bước giá)** = (Ask1 − Bid1) / bước giá HOSE (10/50/100đ): mã giá thấp có bps cao chỉ vì bước giá lớn
  so với giá, nên so sánh giữa các mã cần xem cả hai cột; điểm rủi ro dùng z-score theo lịch sử *từng mã* nên không bị lệch.
- **Độ sâu** = Σ giá × khối lượng ở 3 mức mua + 3 mức bán — khả năng hấp thụ lệnh lớn.
- **Trượt giá ước tính** = (giá khớp TB khi quét sổ lệnh / giá giữa − 1) × 10.000 cho lệnh X tỷ đồng; giả định sổ lệnh đứng yên, bỏ qua lô 100 cp, phí, thuế. Nếu lệnh lớn hơn 3 mức hiển thị thì chỉ là cận dưới.
- **Room ngoại đã dùng** = 1 − room còn lại / tổng room (dữ liệu room âm/thiếu → để trống).
- **OBI** = (ΣKL mua − ΣKL bán) / (ΣKL mua + ΣKL bán) ∈ [−1, 1] — áp lực cung–cầu trên sổ lệnh.
- **z-score** so với N quan sát *trước đó* của cùng mã (không dùng dữ liệu tương lai). Mỗi quan sát là một lần
  sổ lệnh thay đổi, nên 60 quan sát ≈ 6 phút (trung vị), dài hơn với mã ít giao dịch.
- **Cảnh báo** khi |z| > 3 **kéo dài ≥ 3 quan sát liên tiếp** (mặc định). Ngưỡng chọn trên 70% dữ liệu đầu của 5 phiên
  để mỗi loại ~1% quan sát; trên 30% sau: 3,2% quan sát có ít nhất 1 cảnh báo (|z| > 2 đơn lẻ: 19,8% → quá dày). z chỉ tính
  trên phiên LO; chuỗi "kéo dài" không nối qua nghỉ trưa.
- **Điểm rủi ro** = z(spread) − z(độ sâu): mức *bất thường hiện tại* so với chính mã đó. Trên dữ liệu ngoài mẫu, điểm
  cao đi kèm chi phí ~1 phút sau cao hơn (nhóm 20% điểm cao nhất: trượt giá ×1,18 mức thường, thấp nhất ×1,02),
  nhưng quan hệ yếu, mất sau ~6 phút — chỉ báo trạng thái, không phải dự báo.
- **Spread / mức thường** = spread hiện tại / trung vị spread LO các ngày trước của chính mã (chỉ tính trong phiên LO).
  So cùng mục tiêu ~1 phút sau, tương quan hạng: spread 0,75 (điểm rủi ro 0,05); trượt giá 1 tỷ 0,37 (điểm rủi ro 0,12).
  Khả năng báo trước chủ yếu do spread rất bền, không phải thông tin mới.
- **Giới hạn:** chỉ thấy 3 mức giá; snapshot REST mỗi ~5 giây nên bỏ sót biến động nhanh hơn; lệnh trên sổ có thể bị
  hủy (spoofing); phiên ATO/ATC sổ lệnh không liên tục (spread có thể vọt hàng trăm bps); dữ liệu ít phiên.
- Không dùng để tự động mua/bán. Ứng dụng không gửi lệnh giao dịch.
""")
