# Phiếu chấm đồ án cá nhân cuối kỳ – GPMUD1 (261BFF401101/02)

**Đề tài:** Ra-đa Thanh khoản & Áp lực Cung–Cầu VN30 (NEO API) · **SV:** Lê Bảo Châu · **MSSV:** *(chưa điền)*
**Ngày chấm:** 05/11/2026 · **Phạm vi chấm:** đề thi (mục 4–12), báo cáo PDF 12 trang, mã nguồn `src/`, `tests/`, `scripts/`, README, `data/neo.db`, `report/assets/`.

**Những gì người chấm đã tự kiểm chứng (không gọi NEO API, không đọc `.env`):**
- `python -m pytest -q` cho kết quả **9 passed** (2 cảnh báo numpy vô hại).
- Chạy dashboard không giao diện bằng `streamlit.testing.AppTest`, cả ba trường hợp đều không có ngoại lệ:
  - với `data/neo.db`: hiển thị 8 metric;
  - với đường dẫn CSDL không tồn tại: hiện cảnh báo "Chưa có dữ liệu";
  - với `err_demo.db`: hiện khung lỗi đỏ.
- Tính lại đối chiếu 300/300 ô (CSV bảng giá ×1000 so với snapshot 19:27:25): **khớp 300/300**.
- Tính lại mọi số ở mục 7.4 và 5.3 của báo cáo, tất cả **khớp**:
  - spread trung bình/trung vị: 22,76/19,80 bps;
  - tổng độ sâu: 729 tỷ;
  - khối ngoại ròng: −344,8 tỷ;
  - 18/30 mã có OBI > 0;
  - 25/30 mã có spread 1 bước giá;
  - tương quan: +0,23 (bps–độ sâu) và −0,21 (bước giá–độ sâu).
- Nội dung `data/neo.db`:
  - 60 dòng `stock_snap` và 2 dòng `index_snap`, ở **2 thời điểm 19:22:03 và 19:27:25 ngày 05/11/2026**;
  - cả hai thời điểm đều thuộc phiên `C` (đã đóng cửa);
  - **30/30 mã có giá trị giống hệt nhau** giữa hai thời điểm.

---

## 1. Bảng điểm theo tiêu chí

| # | Tiêu chí | Tối đa | Đạt | Căn cứ (bằng chứng) |
|---|---|---|---|---|
| 1 | Vấn đề và giá trị FinTech | 15 | **12** | Vấn đề xuất phát từ nhu cầu thật: chi phí ẩn của spread, độ sâu và áp lực cung–cầu. Người dùng xác định rõ là NĐT cá nhân giao dịch VN30. Có bảng "nhu cầu → đáp ứng" (BC tr.3). Ví dụ SHB/VCB cho thấy "bình thường" phải đo theo từng mã, đó là điểm khác biệt hợp lý so với bảng giá. Trừ điểm vì giá trị cốt lõi (cảnh báo bất thường theo lịch sử từng mã) mới là thiết kế, chưa được chứng minh trên dữ liệu thật. Không có khảo sát hay đối chiếu với công cụ sẵn có (bảng giá, các app CTCK). |
| 2 | Khai thác NEO API và kỹ thuật dữ liệu | 20 | **13** | **Mặt tốt:** dùng 2 nhóm API là Cổ phiếu (`stockDetailByIndex`) và Thị trường (`marketIndexDetail`, `marketStatus`) (client.py:116-123). Có JWT và tự làm mới token (l.60-76), khóa giới hạn 0,25 s (đo được 4,02 req/s), backoff, nhận diện 401/IP whitelist (l.97-113). Ép kiểu chuỗi giá "ATO" (store.py:236-243) và lưu giờ +07:00 nhất quán. Mục 4.2 BC ghi rõ các điểm tài liệu khác thực tế (x-devicetype, UA bị Cloudflare chặn, token 8 h, ws:// chuyển sang wss://), rất có giá trị.<br>**Mặt yếu:**<br>• Dữ liệu thu được chỉ là **2 snapshot sau giờ đóng cửa, giống hệt nhau**, tức 0 quan sát sổ lệnh trong phiên. Đề khuyến nghị ≥ 5 phiên.<br>• Cơ chế chống lặp có lỗi: bộ nhớ đệm `self._last` (store.py:254) nằm trong RAM nên bị xóa mỗi lần khởi động. Bằng chứng: CSDL đã lưu 30 dòng trùng, collector.log ghi 2 lần "lưu 30 mã", và `collector_status` báo "30 mã thay đổi" dù không mã nào đổi. Điều này mâu thuẫn với TC5 trong BC.<br>• WebSocket chưa hoạt động.<br>• `intradayMarketIndex` (Hình 4) được lấy bằng mã không có trong repo. |
| 3 | Phương pháp tài chính và chiều sâu phân tích | 20 | **12** | **Mặt tốt:** công thức mid, spread (bps và số bước giá), độ sâu, OBI, khối ngoại ròng đều rõ và có trích dẫn (Roll, Kyle, Amihud–Mendelson, Cont–Kukanov–Stoikov; BC tr.6). Z-score dịch 1 bước nên không nhìn trước, và có test chứng minh (test_indicators.py:42-48). Phát hiện "spread bps chủ yếu phản ánh bước giá" được chứng minh bằng dữ liệu (tương quan +0,23 so với −0,21), là điểm sáng. Kiểm chứng OBI chia theo thời gian.<br>**Mặt yếu:**<br>• Toàn bộ lớp phân tích theo thời gian (z-score, điểm rủi ro, cảnh báo, kiểm chứng OBI) **chưa cho ra kết quả nào** trên dữ liệu thật: `risk_score` toàn NaN và `obi_predictive_test` trả về `None`.<br>• Sàn độ lệch chuẩn 1e-9 kèm chặn ±10 (indicators.py:50) khiến mọi thay đổi 1 bước giá đều cho z = ±10. Cảnh báo và điểm rủi ro vì thế bị bão hòa, và cơ sở "|z| > 2 ≈ 5%" không còn đúng với phân phối rời rạc.<br>• Việc bỏ dòng không đổi làm cửa sổ tính theo "số lần thay đổi" chứ không theo thời gian, nên các khẳng định "N = 60 ≈ 5 phút" và "h = 12 ≈ 1 phút" (BC tr.6-7) không đúng.<br>• Trọng số z(spread) − z(độ sâu) không được biện minh. |
| 4 | Chất lượng triển khai kỹ thuật | 20 | **15** | **Mặt tốt:** cấu trúc đúng gợi ý của đề, tách các lớp neo_api, data, finance và app. Mã gọn và vector hóa. Có xử lý lỗi và ghi log (collector.py:174-187); bộ thu không chết khi gặp lỗi. Có `.env.example`; `.env` và `/data/` nằm trong `.gitignore`. Có 9 test và tất cả đều đạt.<br>**Mặt yếu:**<br>• Lỗi chống lặp nêu ở tiêu chí 2.<br>• `_insert` trả về 1 cả khi `INSERT OR IGNORE` bỏ qua dòng (store.py:262-264), và test_store.py:15 lại khóa cứng hành vi sai này.<br>• `NeoClient()` ném `KeyError` ngoài khối try khi thiếu biến môi trường (collector.py:170).<br>• **Repo chưa có commit nào.** Các file src ở trạng thái `AM` (bản trong index đã cũ), `tests/test_store.py` và `docs/error_tests_raw.txt` chưa được track. Nếu đẩy lên GitHub từ index thì chỉ có 7 test, trong khi BC ghi 9.<br>• Các script tạo TC1–TC7, đối chiếu chéo, lấy intraday và vẽ hình không có trong repo. |
| 5 | Chất lượng sản phẩm và trải nghiệm | 10 | **7** | **Mặt tốt:** đủ các mục ở phần 6 của đề: tên, mục tiêu, người dùng, cảnh báo "không phải khuyến nghị"; giờ cập nhật, phiên, trạng thái dữ liệu và kết nối; 4 metric và dòng VN30; bảng xếp hạng, biểu đồ OBI và 4 đồ thị thời gian; bộ lọc ngày, giờ, mã, cửa sổ và ngưỡng; phần phương pháp và giới hạn; trạng thái lỗi rõ ràng (dashboard.py:130-149, đã chạy thử).<br>**Mặt yếu:**<br>• Với dữ liệu hiện có, 4 đồ thị "diễn biến trong phiên" chỉ là đường phẳng 2 điểm lúc 19:22–19:27, và cột "Điểm rủi ro" toàn `None` (Hình 3, Hình 5).<br>• Khi thiếu z-score, bảng xếp hạng **dự phòng theo spread_bps** (dashboard.py:186), trái với chính kết luận ở mục 5.3 của BC.<br>• Cột OBI dạng ProgressColumn tô cùng một màu cho cả giá trị dương lẫn âm, dễ gây hiểu nhầm. |
| 6 | Kiểm thử và kiểm chứng | 10 | **7** | **Mặt tốt:** 9 test đơn vị có ý nghĩa: không nhìn trước, NaN khi sổ lệnh hỏng, bước giá. 7 kịch bản lỗi chạy với API thật (`docs/error_tests_raw.txt`). Đối chiếu 300/300 ô tái lập được và có ví dụ tính tay. BC trung thực về giới hạn (chỉ có 1 phiên).<br>**Mặt yếu:**<br>• Nguồn đối chiếu (bảng giá NEO Invest) **cùng nhà cung cấp và cùng backend** nên không thực sự độc lập. Đó lại là snapshot tĩnh sau đóng cửa, tức trường hợp dễ nhất.<br>• Chưa thử bộ thu chạy dài trong phiên thật (đổi phiên ATO/LO/ATC, nghỉ trưa, token hết hạn).<br>• Script của TC1–TC7 không có trong repo nên không tái lập được.<br>• Hình 6 dùng IP 1.2.3.4, tức lỗi được **mô phỏng** bằng cách ghi trạng thái vào bản sao CSDL, nhưng chú thích chưa nói rõ điều này.<br>• Kiểm chứng ngoài mẫu cho OBI chưa chạy. |
| 7 | Tài liệu, báo cáo, trình bày | 5 | **3** | **Mặt tốt:** BC 12 trang, đúng khung 10 phần cộng phụ lục, có sơ đồ kiến trúc, từ điển dữ liệu, trích nguồn, và khai báo việc dùng AI (Phụ lục D). README đủ các phần cài đặt, cấu hình, chạy, dữ liệu và giới hạn. Số liệu trong BC khớp với sản phẩm.<br>**Mặt yếu:**<br>• **MSSV và link video vẫn là chỗ trống** (BC tr.1), và chưa có video demo.<br>• Tên tệp vẫn chứa chữ "MSSV".<br>• BC khẳng định "không lưu lặp" và "9 kiểm thử", nhưng repo thực tế chưa phản ánh đúng hai điều này. |
| | **TỔNG** | **100** | **69** | |

---

## 2. Kiểm tra các giới hạn điểm (mục 11)

| Giới hạn | Kết luận | Căn cứ |
|---|---|---|
| Không có sản phẩm chạy được hoặc không có bằng chứng trình diễn (tối đa 60) | **Không kích hoạt, nhưng có điều kiện** | Dashboard chạy được (AppTest không lỗi; có ảnh chụp Hình 3, 5, 6). Tuy nhiên `/data/` bị gitignore và chưa có video. Nếu nộp qua GitHub mà không kèm `data/neo.db` (hoặc CSDL mẫu) và không có video, người chấm chỉ thấy dòng "Chưa có dữ liệu" và không chạy được bộ thu nếu không có tài khoản và IP whitelist. Khi đó giới hạn 60 điểm hoàn toàn có thể bị áp dụng. |
| NEO API không phải thành phần cốt lõi (tối đa 50) | **Không kích hoạt** | Toàn bộ dữ liệu sổ lệnh, khối ngoại, chỉ số và phiên đều lấy từ NEO API. Không có nguồn dữ liệu ngoài nào ngoài ipify, dùng để chẩn đoán IP. |
| Chỉ hiển thị dữ liệu, không có lớp logic tài chính | **Không kích hoạt** | Có chỉ báo vi cấu trúc, z-score, điểm rủi ro, cảnh báo và kiểm chứng. Tuy vậy, lớp logic này chưa được thực thi trên dữ liệu thật, nên điểm tiêu chí 3 và 5 đã bị trừ theo đó. |
| Lộ thông tin xác thực thật | **Không phát hiện** | `git grep --cached` không thấy mật khẩu, token, số tài khoản thật hay IP. `.env.example` chỉ có `116Cxxxxxx`. Báo cáo và ảnh chụp không lộ tài khoản. Lưu ý: `.env` thật nằm ở thư mục gốc, **phải loại khỏi tệp zip** (gitignore không có tác dụng với zip). |
| Phát sinh lệnh giao dịch thật | **Không vi phạm** | client.py chỉ có 3 endpoint đọc dữ liệu. Không có mã nào gọi đặt, sửa hoặc hủy lệnh. BC tr.11 nêu rõ điều này. |

---

## 3. Checklist yêu cầu tối thiểu

**Mục 4 – Dữ liệu và NEO API**

| Yêu cầu | Đánh giá | Ghi chú |
|---|---|---|
| NEO API là nguồn dữ liệu cốt lõi | Đạt | |
| ≥ 1 luồng WebSocket có lưu trữ, **hoặc** ≥ 2 nhóm API | Đạt | Dùng 2 nhóm (Cổ phiếu và Thị trường); WebSocket chưa dùng được. |
| ≥ 3 trường có ý nghĩa kinh tế | Đạt | Bid/Ask 3 mức, khối lượng, khối ngoại, độ rộng thị trường… |
| Dữ liệu theo thời gian (khuyến nghị ≥ 5 phiên) | **Không đạt** | Chỉ có 1 ngày, gồm 2 snapshot sau đóng cửa giống hệt nhau, không có dữ liệu trong phiên. |
| Múi giờ Asia/Ho_Chi_Minh | Đạt | Lưu `+07:00` cố định và hiển thị theo giờ VN. |
| Chất lượng dữ liệu (thiếu, lặp, kiểu, mất kết nối, bất thường) | Một phần | Có ép kiểu, NaN, bỏ dòng thiếu mã, retry. Chống lặp bị hỏng khi khởi động lại; chưa xử lý dữ liệu đến muộn. |
| Không vượt giới hạn tần suất | Đạt | ~0,6 req/s, khóa 0,25 s, đo được 4,02 req/s. |
| Tính tái lập | Một phần | Pipeline chính rõ ràng. Thiếu script cho kiểm thử lỗi, đối chiếu, intraday và hình; không có CSDL mẫu. |

**Mục 5 – Kiến trúc**

| Yêu cầu | Đánh giá | Ghi chú |
|---|---|---|
| Đủ chuỗi API → thu → chuẩn hóa/lưu → logic → phân tích → giao diện | Đạt | |
| Sơ đồ kiến trúc riêng và mô tả từng thành phần | Đạt | Hình 1 và bảng ở BC tr.4. |

**Mục 6 – Dashboard**

| Yêu cầu | Đánh giá | Ghi chú |
|---|---|---|
| Tên, mục tiêu, người dùng | Đạt | |
| Thời điểm cập nhật và trạng thái kết nối | Đạt | |
| ≥ 3 chỉ số tổng hợp | Đạt | |
| ≥ 2 dạng trực quan | Đạt | Đồ thị thời gian hiện vô nghĩa vì thiếu dữ liệu. |
| Bộ lọc | Đạt | |
| Khu vực phân tích, cảnh báo, xếp hạng | Một phần | Có giao diện, nhưng điểm rủi ro và cảnh báo chưa từng có giá trị trên dữ liệu thật; xếp hạng dự phòng theo bps. |
| Phương pháp và giới hạn | Đạt | |
| Xử lý không có dữ liệu, mất kết nối, lỗi API | Đạt | Đã kiểm chứng bằng AppTest. |

**Mục 9 – Mã nguồn**

| Yêu cầu | Đánh giá | Ghi chú |
|---|---|---|
| Không chứa thông tin xác thực; có tệp cấu hình mẫu | Đạt | |
| Tách lớp kết nối, tài chính, giao diện | Đạt | |
| Có log và thông báo lỗi | Đạt | |
| Có kiểm thử tự động | Đạt | 9 test; `test_store.py` chưa được track. |
| README đủ cài đặt, cấu hình, chạy, cấu trúc dữ liệu, giới hạn | Đạt | |

**Mục 10 – Sản phẩm nộp**

| Yêu cầu | Đánh giá | Ghi chú |
|---|---|---|
| Mã nguồn (zip hoặc repo), không chứa khóa | Một phần | Repo chưa có commit; chưa có zip đúng tên. |
| Sản phẩm chạy được | Một phần | Chạy được tại máy SV; người chấm chỉ chạy được nếu có kèm CSDL. |
| Báo cáo 8–12 trang theo khung | Đạt | Còn chỗ trống MSSV. |
| Đặt tên tệp theo quy cách | **Không đạt** | Tên còn `MSSV_…`; chưa có `…_NEOAPI_FinTech.zip` và `…_Demo.mp4`. |
| Video demo | **Không đạt** | Chưa có. |

---

## 4. Tổng điểm: **69 / 100**

(12 + 13 + 12 + 15 + 7 + 7 + 3)

Đây là một bài có nền kỹ thuật tốt và trung thực. Điểm bị kéo xuống chủ yếu vì **chưa có dữ liệu trong phiên**: mọi tính năng định nghĩa sản phẩm (z-score theo lịch sử từng mã, điểm rủi ro, cảnh báo, kiểm chứng OBI) chưa tạo ra kết quả nào trên dữ liệu thật.

---

## 5. Năm việc cần làm, xếp theo điểm thu được trên công sức bỏ ra

1. **Hoàn thiện hồ sơ nộp (bắt buộc trước khi nộp, khoảng 1 giờ). Dự kiến +1–2 điểm ở TC7, đồng thời loại rủi ro giới hạn 60.**
   - Điền MSSV vào trang bìa và tên tệp: `MSSV_LeBaoChau_BaoCao.pdf` và `MSSV_LeBaoChau_NEOAPI_FinTech.zip`.
   - Quay video demo dài 3–5 phút, **trong giờ giao dịch**, theo trình tự: chạy bộ thu → log ghi dữ liệu → dashboard cập nhật → giải thích một cảnh báo. Ghi link video vào BC. Chú ý che IP và tài khoản.
   - Tạo zip **không chứa `.env`**.
2. **Thu dữ liệu ≥ 5 phiên (06–12/11; ưu tiên 10 phiên) rồi cập nhật mục 7.4 của BC. Dự kiến +6–9 điểm (TC2 +3, TC3 +3, TC5 +1, TC6 +1–2).**
   - Chạy `python -m src.data.collector` liên tục từ 8:55 đến 15:05, trên máy có IP tĩnh hoặc máy chủ.
   - Bổ sung vào BC: phân phối z-score thực tế, tỷ lệ cảnh báo so với mức kỳ vọng, kết quả train/test của OBI (kể cả khi kết quả là "không có khả năng dự báo"), và một ví dụ cảnh báo thật có diễn giải.
   - Thử lại WebSocket trong giờ giao dịch và ghi kết quả.
3. **Bảo đảm người chấm tái lập được (khoảng 1–2 giờ). Dự kiến +2–3 điểm (TC4, TC2, TC7).**
   - `git add` toàn bộ (gồm `tests/test_store.py`, `docs/error_tests_raw.txt`) rồi `git commit`.
   - Đưa vào repo các script: kiểm thử lỗi TC1–TC7, đối chiếu chéo, lấy `intradayMarketIndex` (thêm hàm vào `client.py`), và vẽ hình.
   - Kèm một CSDL mẫu (ví dụ `data_sample/neo_sample.db` gồm vài phiên). Cho dashboard tự dùng CSDL mẫu khi không có `data/neo.db`, và ghi hướng dẫn trong README.
4. **Sửa lỗi chống lặp và lỗi đếm (khoảng 1 giờ). Dự kiến +1–2 điểm (TC2, TC4).**
   - Khi khởi động `Store`, nạp chữ ký dòng cuối của từng mã từ CSDL, hoặc so sánh trực tiếp với dòng cuối trong DB.
   - Xóa 30 dòng trùng lúc 19:27:25.
   - `_insert` chỉ trả về 1 khi `cursor.rowcount == 1`, và sửa test tương ứng.
   - Ghi trạng thái "0 mã thay đổi" đúng thực tế.
5. **Chỉnh phương pháp cho khớp với chính phân tích của SV (khoảng 2 giờ). Dự kiến +1–2 điểm (TC3, TC5).**
   - Bỏ cách lấy sàn std = 1e-9 rồi chặn ±10. Thay bằng quy tắc theo bước giá (ví dụ cảnh báo khi `spread_ticks` lớn hơn trung vị lịch sử của mã) hoặc theo **phân vị thực nghiệm** của từng mã.
   - Dùng cửa sổ theo **thời gian** (`rolling('5min')`) thay vì theo số dòng, hoặc ngừng bỏ các dòng không đổi, để "≈ 5 phút" và "≈ 1 phút" đúng nghĩa.
   - Khi chưa có z-score, xếp hạng dự phòng theo `spread_ticks` và độ sâu thay vì `spread_bps`.
   - Biện minh hoặc thử độ nhạy cho trọng số của điểm rủi ro.
   - Sửa màu cột OBI.
   - Ghi rõ trong chú thích Hình 6 rằng lỗi được mô phỏng.
