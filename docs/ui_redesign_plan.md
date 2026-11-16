# Kế hoạch làm lại giao diện: FastAPI + React

Trạng thái: **đã triển khai trên nhánh `ui-react`** (mục 8 ghi các chỗ làm khác kế hoạch ban đầu). Bản phác giao diện: [design/draft_dashboard.html](../design/draft_dashboard.html), dùng số liệu thật phiên 16/11/2026.

## 1. Mục tiêu và phạm vi

- **Mục tiêu:** giao diện trông như một công cụ chuyên nghiệp, đọc nhanh, demo tốt trong video.
- **Giữ nguyên toàn bộ phần lõi:** bộ thu, `src/data/store.py`, `src/finance/indicators.py`, các công thức, ngưỡng cảnh báo và số liệu trong báo cáo. Đổi giao diện không được làm đổi con số nào.
- **Streamlit (`src/app/dashboard.py`) giữ lại** đến khi bản React chạy ổn, để luôn có bản dự phòng khi demo.
- **Không làm:** đăng nhập, gửi lệnh, WebSocket stream (vẫn là hướng phát triển).

## 2. Kiến trúc

```
NEO REST ──► collector.py ──► data/neo.db (SQLite)
                                   │ chỉ đọc
                         backend/  ▼
              FastAPI ── radar.py (module sâu, gọi indicators.py)
                │  JSON /api/*
                ▼
   frontend/ (Vite + React + TypeScript) ── build ra frontend/dist
                └─ FastAPI phục vụ luôn dist/  → demo chỉ cần 1 lệnh
```

| Phần | Lựa chọn | Lý do |
|---|---|---|
| API | FastAPI + Uvicorn | Cùng Python với phần lõi, tự sinh tài liệu `/docs` (đẹp để đưa vào báo cáo), có `TestClient` cho pytest |
| Frontend | Vite + React 18 + TypeScript | Dựng nhanh, kiểu dữ liệu khớp với JSON của API |
| Kiểu dáng | Tailwind CSS + biến màu theo skill `dataviz` | Màu đã kiểm định cho người mù màu, có chế độ sáng và tối |
| Biểu đồ | Apache ECharts (`echarts-for-react`) | Một thư viện có đủ heatmap, đường có crosshair, thanh; chỉnh màu theo bảng màu được |
| Lấy dữ liệu | TanStack Query, `refetchInterval: 5000` | Khớp nhịp 5 giây của bộ thu, tự cache, tự thử lại |

Không dùng SSE hay WebSocket cho giao diện: bộ thu chỉ ghi mỗi 5 giây, nên hỏi lại mỗi 5 giây là đủ và đơn giản hơn.

## 3. Cấu trúc thư mục mới

```
backend/
  main.py            # FastAPI: định tuyến, phục vụ frontend/dist
  radar.py           # module sâu: build_radar(df, day, window, z, k) -> Radar
  cache.py           # nạp và tính lại khi mtime của neo.db đổi
frontend/
  src/api.ts         # kiểu dữ liệu và hàm gọi /api
  src/theme.css      # biến màu sáng/tối (bảng màu dataviz)
  src/components/    # StatusBar, KpiTile, Heatmap, RankingTable, AlertList,
                     # ObiBars, SlippageTable, RoomBars, SymbolCharts, Methodology
  src/App.tsx        # 4 tab: Tổng quan, Chi phí giao dịch, Theo mã, Phương pháp
src/ ...             # giữ nguyên (collector, store, indicators, dashboard.py)
tests/test_radar.py, tests/test_api.py   # mới
```

**Module sâu `radar.py`.** Hiện `dashboard.py` có một phần logic nghiệp vụ không có kiểm thử: chọn "dòng LO cuối của mỗi mã", trạng thái dữ liệu, cách xếp hạng dự phòng khi chưa đủ lịch sử, chi phí trượt giá theo triệu đồng, lọc room. Phần này chuyển vào `radar.py` với một giao diện nhỏ: `data_status()`, `snapshot()`, `heatmap()`, `series(symbol)`, `slippage(notional, side)`, `room()`. FastAPI chỉ chuyển kết quả thành JSON; Streamlit cũng gọi lại `radar.py` để hai giao diện luôn ra cùng số.

## 4. API

| Endpoint | Trả về |
|---|---|
| `GET /api/status` | thời điểm cập nhật, phiên, trạng thái bộ thu, chỉ số VN30 |
| `GET /api/days` | các ngày có dữ liệu |
| `GET /api/snapshot?day&window&z&k&t` | 4 KPI, bảng xếp hạng, cảnh báo, OBI theo mã; `t` = phát lại tại phút đó (mặc định cuối phiên) |
| `GET /api/heatmap?day&metric=spread_rel` | ma trận mã × khung 15 phút |
| `GET /api/series/{symbol}?day` | chuỗi 1 phút: giá giữa, spread, độ sâu, OBI |
| `GET /api/slippage?day&notional&side` | trượt giá, chi phí, % khớp trong 3 mức |
| `GET /api/room?day` | room ngoại đã dùng |
| `GET /api/validation/obi?h` | kiểm định OBI ngoài mẫu |
| `GET /api/book/{symbol}?day&t` | sổ lệnh 3 mức tại thời điểm `t` |
| `GET /api/split?day&symbol&notional&side&n&gap&t` | ước tính chia lệnh: từng phần quét sổ lệnh thật tại thời điểm của nó |
| `GET /api/hours?symbol` | chi phí, độ sâu, spread trung vị theo khung 15 phút qua mọi phiên |
| `GET /api/foreign?day&t` | khối ngoại ròng theo phút (cả rổ) và theo mã |
| `GET /api/validation/alerts` | event study cảnh báo (test và phép thử tiến), lưới ngưỡng z, bảng từng phiên |
| `GET /api/quality` | chất lượng dữ liệu theo phiên |
| `GET /api/export/{table}.csv?day&t` | xuất CSV bảng xếp hạng hoặc trượt giá |

Mọi endpoint chỉ đọc. Không có endpoint nào gọi NEO API hay gửi lệnh.

## 5. Các bước (mỗi bước một commit, chạy `pytest` sau mỗi bước)

| Bước | Việc | Kiểm tra xong khi | Ước lượng |
|---|---|---|---|
| 0 | Tạo nhánh `ui-react`, chốt bản draft HTML với bạn | Bạn duyệt bố cục và màu | 0,5 ngày |
| 1 | Tách logic từ `dashboard.py` sang `backend/radar.py`; Streamlit gọi lại radar | Ảnh chụp Streamlit trước/sau giống nhau, 19 test cũ đạt, thêm `test_radar.py` | 1 ngày |
| 2 | FastAPI + cache theo mtime + `test_api.py` | `/docs` mở được, test đạt, đo thời gian `/api/snapshot` (mục tiêu < 300 ms khi đã cache) | 0,5–1 ngày |
| 3 | Khung Vite + React + Tailwind, `theme.css`, `StatusBar`, KPI | Chạy `npm run dev` thấy số khớp Streamlit | 0,5 ngày |
| 4 | Tab Tổng quan: heatmap, xếp hạng, cảnh báo, OBI | So số với Streamlit cùng ngày và cùng giờ | 1 ngày |
| 5 | Tab Chi phí, Theo mã, Phương pháp | Đủ chức năng như Streamlit | 1 ngày |
| 6 | FastAPI phục vụ `frontend/dist`; 1 lệnh chạy; chế độ tối; điện thoại | `uvicorn backend.main:app` mở được toàn bộ | 0,5 ngày |
| 5b | Nhóm 1: phát lại phiên, tab Giờ giao dịch, Kiểm chứng (event study + phép thử tiến), Dữ liệu | Số ở cuối phiên khớp bước 4; event study khớp `analyze_sessions.py` (cần đưa vào script trước) | 1–1,5 ngày |
| 5c | Nhóm 2: sổ lệnh 3 mức, chia lệnh, danh sách theo dõi (localStorage), thông báo trình duyệt, khối ngoại trong phiên, theo ngành, xuất CSV | Mỗi tính năng có 1 test API; thông báo chạy được khi bật quyền | 1–1,5 ngày |
| 7 | Chụp lại 4 ảnh `fig_dashboard_*`, sửa README, sơ đồ kiến trúc, báo cáo §3/§6/§7, dựng lại PDF | Thân báo cáo vẫn ≤ 12 trang | 0,5–1 ngày |

**Tổng: khoảng 7–9 ngày** (5–6 ngày phần cũ + 2–3 ngày nhóm 1 và 2). Nếu thiếu thời gian: dừng sau bước 5 (đủ như Streamlit), làm 5b trước 5c vì phát lại phiên và kiểm chứng có giá trị cho báo cáo hơn.

## 6. Rủi ro

- **Số lệch giữa hai giao diện:** chặn bằng việc cả hai cùng gọi `radar.py`, có `test_radar.py` và so số ở bước 4.
- **Tốc độ:** `load()` đọc khoảng 360 nghìn dòng. Backend chỉ tính lại khi mtime của `neo.db` đổi, và chỉ trả về số liệu đã gộp (không gửi dòng thô xuống trình duyệt).
- **Thêm Node.js vào dự án:** người chấm phải cài Node để build. Cách giảm: commit sẵn `frontend/dist`, để người chấm chỉ cần `pip install` và chạy `uvicorn`.
- **Báo cáo:** đổi kiến trúc phải sửa §3, sơ đồ, 4 ảnh và README. Giữ nguyên tên file ảnh để `build_report.js` không phải đổi đường dẫn.
- **Thời gian:** việc còn lại khác (video, kiểm chứng cảnh báo, forward test 16/11) cũng cần làm. Nên quay video sau bước 6 để quay giao diện mới.

- **Số kiểm chứng mới chưa có trong báo cáo:** event study và phép thử tiến 16/11 hiện chỉ tính trong script xuất bản nháp. Phải đưa vào `analyze_sessions.py` và báo cáo trước khi trích.
- **Phát lại với z/k tuỳ chọn:** cần tính lại cảnh báo theo từng phút; backend cache theo (ngày, cửa sổ, z, k).

## 7. Cập nhật kèm theo

- `requirements.txt`: thêm `fastapi`, `uvicorn` (ghim phiên bản).
- `frontend/package.json` với phiên bản ghim; `.gitignore` bỏ `node_modules`.
- README: lệnh chạy mới (`uvicorn backend.main:app`), lệnh dev (`npm run dev`), Streamlit vẫn ghi là phương án dự phòng.
- Sơ đồ `architecture.drawio`: thêm khối FastAPI và React.
- Báo cáo: §3 bảng thành phần, §6 sản phẩm (ảnh mới), §7.1 số kiểm thử mới.

## 8. Đã triển khai: khác kế hoạch ở đâu

Làm gọn hơn kế hoạch vì bản nháp HTML đã duyệt chứa sẵn gần hết logic giao diện:

- **API gọn còn 6 endpoint** thay cho danh sách ở mục 4:
  - `GET /api/status`: thời điểm cập nhật, phiên, bộ thu, VN30, `version` (mtime CSDL).
  - `GET /api/days`.
  - `GET /api/day/{day}?window&z&k`: gói số liệu của một phiên. Gồm:
    - ảnh chụp theo phút trong LO (chỉ báo, cờ cảnh báo đã tính theo `window/z/k`, sổ lệnh 3 mức);
    - chuỗi theo phút cho biểu đồ theo mã, bản đồ nhiệt, VN30.
  - `GET /api/hours`.
  - `GET /api/validation`: event study, lưới z, từng phiên, OBI ngoài mẫu.
  - `GET /api/quality`.
- **Phát lại, xếp hạng, trượt giá, chia lệnh và CSV tính ở trình duyệt** từ gói theo phút. Kéo thanh thời gian không gọi API; chỉ đổi phiên, cửa sổ, |z| hay k mới gọi lại.
- **Không có `cache.py` riêng.** Bộ đệm nằm trong `radar.py`:
  - đọc lại CSDL tối đa 30 giây/lần (mở read-only);
  - giữ 3 cửa sổ z gần nhất;
  - kiểm chứng và giờ giao dịch tính lại tối đa 10 phút/lần.
- **Không dùng Tailwind, ECharts, TanStack Query:** giữ CSS và biểu đồ SVG của bản nháp đã duyệt, ít phụ thuộc hơn. Hỏi `/api/status` mỗi 5 giây bằng `setInterval`. Phụ thuộc frontend chỉ còn React, Vite, TypeScript (ghim phiên bản).
- **Streamlit giữ nguyên, không sửa:** cả hai giao diện cùng gọi `src/finance/indicators.py` nên công thức không lệch nhau.
- **Kiểm thử:** `tests/test_backend.py` (6 kiểm thử trên CSDL tổng hợp). Đã so trong trình duyệt với bản nháp phiên 16/11:
  - KPI: 18,3 bps · 479 tỷ · +0,24 · −102,2 tỷ;
  - cảnh báo BID z = +3,3; điểm rủi ro BID +6,17;
  - trượt giá mua 1 tỷ BID 22,4 bps.
- **Chưa làm:** cập nhật báo cáo (§3, sơ đồ, ảnh) và đưa event study vào `scripts/analyze_sessions.py`.
