# Ra-đa Thanh khoản & Áp lực Cung–Cầu VN30 (NEO API)

Đồ án cá nhân học phần *Gói phần mềm ứng dụng cho tài chính 1* (UEL). Sản phẩm giúp **nhà đầu tư cá nhân** biết
mã nào trong rổ VN30 *lúc này* dễ hay khó giao dịch (spread, độ sâu sổ lệnh) và áp lực đang nghiêng về phía mua hay
bán (Order Book Imbalance), kèm cảnh báo khi trạng thái bất thường so với lịch sử của chính mã đó.

> Công cụ phân tích học thuật, **không phải khuyến nghị đầu tư**. Ứng dụng chỉ đọc dữ liệu, không gửi lệnh giao dịch.

## Kiến trúc

```
NEO API (REST) ─► src/neo_api/client.py   đăng nhập JWT, giới hạn 4 req/s, thử lại, báo lỗi IP whitelist
               ─► src/data/collector.py   mỗi 5s: sổ lệnh 30 mã VN30 + chỉ số VN30 + trạng thái phiên
               ─► src/data/store.py       chuẩn hóa kiểu, giờ VN (UTC+7), bỏ bản ghi lặp ─► data/neo.db (SQLite)
               ─► src/finance/indicators.py  spread (bps, bước giá), độ sâu, OBI, trượt giá ước tính, room ngoại,
                                             z-score trượt, điểm rủi ro, cảnh báo, kiểm chứng
               ─► backend/radar.py + main.py  FastAPI chỉ đọc data/neo.db: gói số liệu theo phút, kiểm chứng
                                             ─► frontend/ (React + TypeScript, Vite) giao diện
```

## Cài đặt

```bash
python -m pip install -r requirements.txt
copy .env.example .env      # rồi điền NEO_USERNAME / NEO_PASSWORD (tài khoản đã đăng ký NEO API)
```

NEO API chỉ nhận kết nối từ **IP công khai đã khai** trên trang NEO API (kiểm tra IP: `curl https://api.ipify.org`).

## Chạy

| Việc | Lệnh |
|---|---|
| Kiểm tra kết nối | `python scripts/test_neo_login.py` |
| Thu dữ liệu (tự chạy trong 8:55–15:05, T2–T6) | `python -m src.data.collector` |
| Thu 1 lần để thử | `python -m src.data.collector --once` |
| Giao diện | `uvicorn backend.main:app --host 127.0.0.1 --port 8000` rồi mở http://127.0.0.1:8000 (tài liệu API: `/docs`) |
| Sửa giao diện (cần Node.js 20+) | `cd frontend; npm install; npm run dev` (mở :5173, gọi API ở :8000); `npm run build` để cập nhật `frontend/dist` |
| Kiểm thử (25 kiểm thử, không gọi mạng) | `python -m pytest -q` |
| Tái lập số liệu 5 phiên trong báo cáo (mục 7.6) | `python scripts/analyze_sessions.py --until 2026-11-13` → so với `report/assets/analysis_5sessions.txt` (bỏ `--until` để chạy trên toàn bộ dữ liệu) |
| Tái lập event study cảnh báo và phép thử tiến 16, 18/11 (mục 7.6) | `python scripts/validate_alerts.py > report/assets/validation_alerts.txt` (dùng chung mã với tab Kiểm chứng). Kết quả của quy tắc chốt 15/11 (thử tiến thật): `report/assets/validation_alerts_rule_1511.txt`, tái lập bằng `git checkout 58f72d7` |
| Tái lập mặt cắt LO cuối phiên 13/11 (mục 5.3, 7.4, 7.5, Hình 2) | `python scripts/snapshot_stats.py --day 2026-11-13 --fig report/assets/fig_cross_section.png` → so với `report/assets/snapshot_20261113.txt` |
| Tái lập đối chiếu 300 ô với bảng giá (mục 7.3) | `python scripts/crosscheck_board.py` |
| Kịch bản lỗi với API thật (mục 7.2, cần tài khoản) | `python scripts/error_scenarios.py` |
| Thử WebSocket (cần tài khoản, chạy trong giờ giao dịch) | `python scripts/test_neo_ws.py` |
| Đăng ký Task Scheduler tự bật bộ thu lúc 8:45 T2–T6 (bộ thu tự chờ đến 8:55) (Windows) | `powershell -File scripts/register_collector_task.ps1` |
| Dựng lại báo cáo .docx | `node report/build_report.js` (cần gói npm `docx`) |

`frontend/dist` đã build sẵn trong repo nên chỉ cần `pip install` là chạy được giao diện, không cần Node.js.
Dashboard chỉ đọc `data/neo.db` (mở chế độ read-only, đọc lại tối đa 30 giây/lần) nên chạy được ở máy bất kỳ (không cần tài khoản/IP). Repo **đã kèm** `data/neo.db`
(~82 MB): 7 phiên thật 06, 09, 10, 11, 13, 16, 18/11/2026 (thiếu 12/11 do máy tắt, 17/11 do lỡ lịch), 422.015 snapshot của 30 mã
(thêm 60 dòng thử kết nối 05/11). Báo cáo dùng 5 phiên đầu (đến 13/11); phiên 16 và 18/11 thu sau khi chốt phương pháp (phép thử tiến).
`report/assets/err_demo.db` là CSDL nhỏ có trạng thái lỗi do chính bộ thu ghi khi chạy với host không tồn tại
(`NEO_BASE_URL`/`NEO_AUTH_URL` trỏ tới `*.invalid`, `--once`), để xem giao diện khi bộ thu lỗi (như Hình 5):
`$env:NEO_DB="report/assets/err_demo.db"; uvicorn backend.main:app --port 8000`.

## Dữ liệu (bảng `stock_snap`, mỗi dòng = 1 mã tại 1 thời điểm)

| Cột | Trường NEO API | Ý nghĩa |
|---|---|---|
| ts | (giờ nhận tại client) | ISO 8601, +07:00 |
| session | marketStatus | mã phiên đã gặp: PRE, ATO, LO (khớp liên tục), L (nghỉ trưa), ATC, PT (thỏa thuận), C (đóng cửa) |
| bid1..3, bidv1..3 / ask1..3, askv1..3 | bidPrice*, bidVol* / askPrice*, askVol* | sổ lệnh 3 mức (bid1/ask1 gốc là chuỗi, có thể "ATO") |
| close, total_vol, total_val | closePrice, totalTradingVolume, totalTradingValue | khớp lệnh |
| f_buy_val, f_sell_val, f_remain, f_room | foreign* | khối ngoại |

Bảng `index_snap`: giá trị VN30, % thay đổi, tổng KL/GT, số mã tăng/giảm/đứng/trần/sàn.
Mẫu phản hồi API thật: `data_sample/`. Ghi chú kỹ thuật NEO API: `docs/neo_api_notes.md`.

## Chức năng chính

- Xếp hạng rủi ro thanh khoản 30 mã VN30 (spread theo bps và theo bước giá, độ sâu 3 mức, OBI, khối ngoại ròng).
- Cảnh báo bất thường theo z-score so với lịch sử của chính từng mã: mặc định |z| > 3 kéo dài ≥ 3 quan sát
  (chọn trên 70% dữ liệu đầu; trên 30% sau, 2,5% quan sát có cảnh báo). z-score chỉ tính trên phiên LO;
  z của spread tính theo số bước giá, sàn độ lệch chuẩn 0,5 bước (spread nhích 1 → 2 bước không bị coi là bất thường).
- Bộ thu báo lỗi (không ghi "OK") khi API trả thiếu mã hoặc khi phiên LO đứng yên ~2 phút (nghi dữ liệu treo).
- **Trượt giá ước tính** cho lệnh X tỷ đồng (mua quét Ask1→3, bán quét Bid1→3) và % khớp được trong 3 mức.
- **Room ngoại đã sử dụng** (%) và cảnh báo mã gần hết room.
- Kiểm chứng ngoài mẫu: OBI so với biến động giá giữa ~1 phút sau; điểm rủi ro so với chi phí giao dịch về sau.
- Giao diện React: **phát lại phiên** theo từng phút (mọi bảng, biểu đồ, cảnh báo hiện đúng trạng thái lúc đó);
  **giờ nào giao dịch rẻ nhất** (chi phí, độ sâu, spread theo khung 15 phút qua mọi phiên); **kiểm chứng cảnh báo**
  (event study, lưới ngưỡng z, phép thử tiến các phiên sau 13/11); **chất lượng dữ liệu** theo phiên; sổ lệnh 3 mức;
  **ước tính chia lệnh**; danh sách theo dõi ★ và thông báo khi mã theo dõi có cảnh báo mới; khối ngoại trong phiên;
  bản đồ spread theo ngành; xuất CSV; giao diện sáng/tối.

## Giới hạn đã biết

- Trượt giá ước tính giả định sổ lệnh đứng yên, bỏ qua lô 100 cp, phí, thuế; lệnh lớn hơn 3 mức hiển thị → chỉ là cận dưới.
- Snapshot REST ~5 giây/lần. WebSocket (`wss://…/stock-stream/broker`) đã thử trong phiên LO 16/11: máy chủ không trả
  thông điệp xác thực nhưng vẫn đẩy dữ liệu sau khi sub (marketSession, marketInfo ~5 s, stockInfo ~1–3 s/mã).
  Dữ liệu là khung nhị phân (dạng Avro), không phải JSON như docs, nên chưa dùng làm kênh chính. Log: `docs/ws_test_20261116.log`.
- Chỉ thấy 3 mức giá; lệnh trên sổ có thể bị hủy trước khi khớp.
- Phiên ATO/ATC sổ lệnh không liên tục (spread có thể vọt hàng trăm bps) → kiểm chứng và thống kê chỉ dùng phiên LO.
- Chỉ lưu dòng có thay đổi, nên "quan sát" là một lần sổ lệnh đổi: cửa sổ 60 quan sát ≈ 6 phút (trung vị), dài hơn
  với mã ít giao dịch. z-score cần ≥ 20 quan sát trước đó; 5 phiên là cùng một giai đoạn thị trường.
- Điểm rủi ro mô tả mức bất thường hiện tại; khả năng báo trước chi phí của nó yếu (mục 7.6 báo cáo).
- IP nhà là IP động: khi đổi IP, API trả 401 và bộ thu ghi log kèm IP hiện tại.
