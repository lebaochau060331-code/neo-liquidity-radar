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
               ─► src/app/dashboard.py    Streamlit (chỉ đọc data/neo.db)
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
| Dashboard | `streamlit run src/app/dashboard.py` |
| Kiểm thử | `python -m pytest -q` |

Dashboard chỉ đọc `data/neo.db` nên chạy được ở máy bất kỳ (không cần tài khoản/IP) khi có tệp dữ liệu.

## Dữ liệu (bảng `stock_snap`, mỗi dòng = 1 mã tại 1 thời điểm)

| Cột | Trường NEO API | Ý nghĩa |
|---|---|---|
| ts | (giờ nhận tại client) | ISO 8601, +07:00 |
| session | marketStatus | PRE/ATO/LO/ATC/C… |
| bid1..3, bidv1..3 / ask1..3, askv1..3 | bidPrice*, bidVol* / askPrice*, askVol* | sổ lệnh 3 mức (bid1/ask1 gốc là chuỗi, có thể "ATO") |
| close, total_vol, total_val | closePrice, totalTradingVolume, totalTradingValue | khớp lệnh |
| f_buy_val, f_sell_val, f_remain, f_room | foreign* | khối ngoại |

Bảng `index_snap`: giá trị VN30, % thay đổi, tổng KL/GT, số mã tăng/giảm/đứng/trần/sàn.
Mẫu phản hồi API thật: `data_sample/`. Ghi chú kỹ thuật NEO API: `docs/neo_api_notes.md`.

## Chức năng chính

- Xếp hạng rủi ro thanh khoản 30 mã VN30 (spread theo bps và theo bước giá, độ sâu 3 mức, OBI, khối ngoại ròng).
- Cảnh báo bất thường theo z-score so với lịch sử của chính từng mã.
- **Trượt giá ước tính** cho lệnh X tỷ đồng (mua quét Ask1→3, bán quét Bid1→3) và % khớp được trong 3 mức.
- **Room ngoại đã sử dụng** (%) và cảnh báo mã gần hết room.
- Kiểm chứng ngoài mẫu khả năng báo trước giá của OBI (cần ≥ 5 phiên dữ liệu).

## Giới hạn đã biết

- Trượt giá ước tính giả định sổ lệnh đứng yên, bỏ qua lô 100 cp, phí, thuế; lệnh lớn hơn 3 mức hiển thị → chỉ là cận dưới.
- Snapshot REST ~5 giây/lần; WebSocket theo tài liệu chưa phản hồi xác thực (đang kiểm tra), nên chưa dùng.
- Chỉ thấy 3 mức giá; lệnh trên sổ có thể bị hủy trước khi khớp.
- Phiên ATO/ATC không có Bid/Ask liên tục → các chỉ báo bị bỏ trống (NaN) thay vì đoán.
- z-score cần ≥ 20 quan sát trước đó mỗi mã; kết luận chỉ đáng tin khi có nhiều phiên dữ liệu.
- IP nhà là IP động: khi đổi IP, API trả 401 và bộ thu ghi log kèm IP hiện tại.
