# VPBankS NeoAPI: ghi chú kỹ thuật (cho dự án radar thanh khoản & mất cân bằng sổ lệnh VN30)

Đọc từ tài liệu chính thức ngày 04/11/2026 (Docs v1.0.0). Tên trường/endpoint chép nguyên văn từ docs. Mục nào docs không nói rõ thì ghi **CHƯA RÕ**.

> ⚠️ **CẢNH BÁO:** Bài công bố của VPBankS nói NEO API **chưa có môi trường thử nghiệm riêng** và **lệnh đặt qua API là lệnh thật trên thị trường**. Dự án này KHÔNG được gọi bất kỳ endpoint nào trong nhóm `5. LỆNH` (`/trading/...`). Chỉ dùng xác thực, nhóm `4. THỊ TRƯỜNG` và `stock-stream`.

Docs gốc: https://neoinvest.vpbanks.com.vn/neo-openapi/docs/ (SPA, cần trình duyệt chạy JS mới đọc được nội dung).

---

## 1. Đăng ký quyền truy cập

Nguồn: https://www.vpbanks.com.vn/post/neo-invest-neo-api (12/10/2026) · https://neoinvest.vpbanks.com.vn/neo-openapi/docs/getting-started/introduction · https://neoinvest.vpbanks.com.vn/neo-openapi/docs/getting-started/flow-diagrams

**Chuẩn bị trước khi đăng ký:**
- Tài khoản chứng khoán VPBankS đang hoạt động (cá nhân hoặc tổ chức).
- Đã kích hoạt **Smart OTP** trên app NEO Invest.
- **IP công khai, cố định** của máy chạy hệ thống. Khai báo tối đa **5 IP**, server chỉ nhận kết nối từ các IP đã đăng ký.
- Docs ghi NeoAPI "hướng đến ... nhà đầu tư chuyên nghiệp". Bảng mã lỗi có `NEOINP000171`: "Yêu cầu khách hàng là nhà đầu tư chuyên nghiệp". Docs **CHƯA RÕ** mã này chặn cả API thị trường hay chỉ chặn đặt lệnh.

**Các bước (đăng ký online, không cần hồ sơ giấy):**
1. Đăng nhập NEO Invest bản **Web**, chọn **NEO API** trong danh mục **Cơ sở** hoặc **Phái sinh**.
2. Chọn **Đăng ký**, kiểm tra thông tin khách hàng và khai báo địa chỉ IP kết nối.
3. Đọc, đồng ý điều khoản, rồi xác nhận bằng Smart OTP trên app NEO Invest.
4. Theo dõi trạng thái hồ sơ tại mục NEO API.
5. Khi trạng thái chuyển sang **Đang hoạt động**, kết nối theo API Docs.

- Phí: miễn phí dịch vụ NEO API.
- Liên hệ: cskh@vpbanks.com.vn
- Không cần đăng ký "app" hay "API key" riêng: xác thực bằng chính username/password tài khoản chứng khoán (xem mục 2).

**IP whitelist (FAQ trang NEO API, đọc 04/11/2026):**
- Tối đa 05 IP đơn, không nhận dải CIDR. **Bắt buộc IP tĩnh**: IP động sẽ bị từ chối khi đổi; VPBankS khuyên chạy trên máy chủ IP tĩnh.
- Đổi/thêm IP: gửi yêu cầu ngay trên trang NEO API; bộ phận Vận hành cấu hình lại trong giờ làm việc rồi kích hoạt. Trong thời gian chờ, IP cũ vẫn hoạt động.
- IP nội bộ (10.x, 192.168.x, 172.16–31.x) vô nghĩa với whitelist — phải khai IP công khai.

## 2. Xác thực (JWT)

Nguồn: https://neoinvest.vpbanks.com.vn/neo-openapi/docs/auth/token · https://neoinvest.vpbanks.com.vn/neo-openapi/docs/getting-started/authentication

- **Endpoint:** `POST https://external.vpbanks.com.vn/auth/token`. Lưu ý host này khác base URL `/neo-api/`.
- **Header:** `Content-Type: application/json`
- **Body:** `username` (string, bắt buộc, "Tên đăng nhập (số lưu ký)", ví dụ `116C000001`), `password` (string, bắt buộc).
- **Response `data`:**
  - `access_token`: JWT, gửi kèm dạng `Authorization: Bearer <token>`.
  - `token_type`: `Bearer`.
  - `refresh_token`: token để làm mới `access_token`.
  - `expires_in`: docs ghi **10800** giây (3 giờ), nhưng **thực tế (04/11/2026) trả 28800 giây (8 giờ)**. Code nên đọc `expires_in` thay vì hard-code.
  - Header `x-devicetype` **bắt buộc** thuộc `[ios, android, chrome, opera, firefox, edge]` (đã kiểm chứng: giá trị khác bị 400 NEOINP000003). Cloudflare chặn User-Agent mặc định của Python (error 1010), nên phải tự đặt UA.
  - `scope`: ví dụ `"profile email"`.
  - Các trường khác: `flex_token`, `is_first_login`, `onboarded`, `custType`, `investorType`.
- **Thành công:** `{"status":1,"code":"IABNOT000","message":"Thành công","data":{...}}`
- **Sai tài khoản/mật khẩu (400):** `{"status":0,"code":"IABNOT001","message":"Sai tên đăng nhập hoặc mật khẩu"}`
- **Refresh:** sơ đồ chỉ vẽ "POST /auth/token (refresh)" trả về `{new access_token}`. Body của request refresh (tên trường, grant type) **CHƯA RÕ**. Cách an toàn: đăng nhập lại trước khi hết 3 giờ.
- Bắt buộc dùng **IP whitelist**: chỉ gọi được từ IP đã đăng ký, và tài khoản phải được gán quyền NeoAPI.
- MFA (headers `method`, `value`, `keep_sesion`) chỉ áp dụng khi đặt, sửa, hủy lệnh, nên dự án này không cần.
- Endpoint token trên UAT: **CHƯA RÕ**.

## 3. Base URL, rate limit, quy ước, mã lỗi

Nguồn: https://neoinvest.vpbanks.com.vn/neo-openapi/docs/overview · https://neoinvest.vpbanks.com.vn/neo-openapi/docs/getting-started/conventions · https://neoinvest.vpbanks.com.vn/neo-openapi/docs/appendix/error-codes

| Môi trường | Base URL |
|---|---|
| UAT | `https://neopro-uat.vpbanks.com.vn/neo-api/` |
| Production | `https://neoapi.vpbanks.com.vn/neo-api/` |

> Docs có liệt kê UAT, nhưng bài công bố 12/10/2026 nói "chưa có môi trường thử nghiệm riêng". UAT có mở cho khách hàng hay không: **CHƯA RÕ**.

- **Rate limit:** tối đa **5 request/giây (5 RPS)** mỗi client, có thể thay đổi sau này. Gọi REST cho từng mã trong VN30 sẽ vượt giới hạn, nên lấy cả rổ bằng một lệnh gọi `stockDetailByIndex` hoặc `stockDetail?symbols=a,b,c`, còn dữ liệu realtime thì lấy qua WebSocket.
- **Header bắt buộc cho mọi API:** `Authorization: Bearer <token>`, `x-device` (định danh thiết bị, ví dụ `my-trading-bot`), `x-devicetype` (ví dụ `chrome`). Thêm `Content-Type: application/json` cho POST/PUT.
- **Response chuẩn:** `{"status":1|0,"code":"NEOINP000000","message":"...","timestamp":"2025-09-15 14:22:02","data":{...}}`
- **Phân trang:** gửi `pageNo` (bắt đầu từ 1, mặc định 1) và `pageSize` (mặc định 1000). Response có `data.content[]`, `pageable{pageNumber (bắt đầu từ 0), pageSize}`, `totalPages`, `totalElements`, `first`, `last`, `empty`, `numberOfElements`.
- Param nhận nhiều giá trị thì phân cách bằng dấu phẩy. Field null có thể là `null` hoặc không xuất hiện trong response.
- **HTTP status:** 200 thành công; 3XX chuyển hướng; 400 BAD_REQUEST; 404 NOT_FOUND; 5XX lỗi server.
- **Mã NeoAPI chính:**
  - `NEOINP000000` RESPONSE_SUCCESS
  - `NEOINP000400` RESPONSE_BAD_REQUEST
  - `NEOINP000401` RESPONSE_UNAUTHORIZED
  - `NEOINP000403` RESPONSE_FORBIDDEN
  - `NEOINP000404` RESPONSE_NOT_FOUND
  - `NEOINP000500` RESPONSE_SERVER_ERROR
  - `NEOINP000501` RESPONSE_ERROR
  - `NEOINP000111` RESPONSE_TIMEOUT
  - `NEOINP000003` RESPONSE_VALIDATION_ERROR
  - `NEOINP000004` RESPONSE_SERVER_EMPTY (không có bản ghi)
  - `NEOINP000021` "Nhập tối đa mười mã cổ phiếu". Docs **CHƯA RÕ** mã này áp dụng cho API nào; có thể `symbols=` bị giới hạn 10 mã mỗi lần gọi, nên khi gọi VN30 theo danh sách mã hãy chia lô 10 mã.
  - `NEOINP000033` "Tham số sai định dạng"
  - `NEOINP000134` "Không tồn tại mã thị trường (marketCode)"

## 4. REST thị trường (tất cả đều GET, path tính từ base URL)

### 4.6 `GET /stock/stockDetail`: chi tiết cổ phiếu (sổ lệnh 3 bước giá + khối ngoại)
Nguồn: https://neoinvest.vpbanks.com.vn/neo-openapi/docs/market/stock-detail
- **Params (đều không bắt buộc):**
  - `marketCode`: HOSE, HNX, UPCOM, ALL; nhận nhiều giá trị.
  - `symbols`: danh sách mã, phân cách bằng dấu phẩy.
  - `stockType`: ST, CW, EF, BO, OF, MF.
  - `issuerName`, `pageNo`, `pageSize`.
- **Trường response quan trọng** (nằm trong `data.content[]`):
  - Định danh: `symbol`, `stockId`, `stockName`, `tradingDate` (dd/MM/yyyy), `marketCode`, `exchangeCode`, `stockType`.
  - Giá tham chiếu: `ceilingPrice`, `floorPrice`, `refPrice`.
  - **Sổ lệnh:** `bidPrice1..3`, `bidVol1..3`, `askPrice1..3`, `askVol1..3`. **`bidPrice1` và `askPrice1` là STRING** (ví dụ `"31250.0"`), vì có thể chứa ký tự ATO/ATC trong phiên định kỳ. Cần ép kiểu cẩn thận.
  - Khớp lệnh: `closePrice` (giá khớp gần nhất), `closeVol`, `priceChange`, `percentPriceChange`, `openPrice`, `highPrice`, `lowPrice`, `averagePrice`, `totalTradingVolume`, `totalTradingValue`.
  - **Khối ngoại:** `foreignBuyVolume`, `foreignSellVolume`, `foreignBuyValue`, `foreignSellValue`, `foreignRemain` (room còn lại), `foreignRoom` (tổng room).
  - Thỏa thuận: `ptTotalTradedQTTY`, `ptTotalTradedValue`.
  - Tổng chào mua/bán: `totalBidQTTY`, `totalAskQTTY`. Trong ví dụ của docs hai trường này là `null` với cổ phiếu cơ sở.
  - Khác: `tradingStatus` (NORMAL, RESTRICTED, SUSPENDED, SUSPENDED_PT), `stockStatus`, `listedShare`, `events[]`. Có thêm các trường cho CW và phái sinh.
- Ví dụ: `GET /stock/stockDetail?marketCode=HOSE&symbols=VPB&stockType=ST`

### 4.7 `GET /stock/stockDetailByIndex`: chi tiết toàn bộ mã trong một chỉ số (lấy rổ VN30)
Nguồn: https://neoinvest.vpbanks.com.vn/neo-openapi/docs/market/stock-detail-by-index
- **Params:** `indexCode` (VNINDEX, HNX30, VN30, ALL; mặc định ALL), `pageNo`, `pageSize`.
- **Response:** cùng schema với 4.6. Ví dụ `indexCode=VN30` trả về `totalElements: 30`.
- Đây là cách **lấy danh sách thành phần VN30 và snapshot sổ lệnh của cả rổ trong 1 request**. Docs không có endpoint riêng chỉ trả danh sách thành phần chỉ số.

### 4.5 `GET /stock/stockList`: danh sách mã
Nguồn: https://neoinvest.vpbanks.com.vn/neo-openapi/docs/market/stock-list
- **Params:** `marketCode` (HOSE, HNX, UPCOM, FU, ALL; mặc định ALL), `pageNo`, `pageSize`.
- **Response:** `symbol`, `stockName`, `orgShortName`, `marketCode`, `exchangeCode`, `otherName`, `stockType`.
- (Sơ đồ ở trang Xác thực ghi `/market/stockList`, còn trang endpoint ghi `/stock/stockList`. Nên dùng `/stock/stockList`.)

### 4.1 `GET /market/indexList`: danh sách chỉ số
Nguồn: https://neoinvest.vpbanks.com.vn/neo-openapi/docs/market/index-list
- **Params:** `exchangeCode` (ALL, HOSE, HNX; mặc định ALL), `pageNo`, `pageSize`.
- **Response:** `indexCode`, `exchangeCode`, `indexName`.

### 4.3 `GET /market/marketIndexDetail`: chi tiết chỉ số trong phiên
Nguồn: https://neoinvest.vpbanks.com.vn/neo-openapi/docs/market/market-index-detail
- **Params:** `indexCode` (**bắt buộc**): ALL, VNINDEX, VN30, ...
- **Response:** `data` là mảng. Các trường:
  - `indexCode`, `indexValue`, `prevIndexValue`.
  - `indexColor`: docs mô tả Up/Down/Nochange nhưng ví dụ trả `"green"`.
  - `indexChange`, `indexPercentChange`.
  - `sumVolume`, `sumValue`: khối lượng và giá trị trong chỉ số.
  - `totalTrading`, `totalVolume`, `totalValue`.
  - `marketStatus`.
  - `advances`, `declines`, `noChange`, `numberOfCe`, `numberOfFl`.
  - `indexTime`.
  - `oddLotTotalValue`, `oddLotTotalVolume`.

### 4.2 `GET /market/intradayMarketIndex`: chuỗi chỉ số intraday
Nguồn: https://neoinvest.vpbanks.com.vn/neo-openapi/docs/market/intraday-market-index
- **Params:** `indexCode` (bắt buộc).
- **Response:** có các trường như 4.3, cộng thêm `index[]`. Mỗi phần tử gồm `indexValue`, `indexTime` (ví dụ `"10:44:50"`), `totalVolume` (lũy kế), `volume`.

### 4.4 `GET /market/marketStatus`: phiên hiện tại
Nguồn: https://neoinvest.vpbanks.com.vn/neo-openapi/docs/market/market-status
- **Params:** `marketCode` (ALL, HOSE, HNX, UPCOM, FU).
- **Response:** `marketCode`, `indexCode`, `marketStatus` (PRE, ATO, LO, ATC, PLO, C).

### Không dùng (ghi lại để biết)
- `4.8` Chi tiết CP lô lẻ và `4.9` Chi tiết hợp đồng tương lai: chưa đọc hai trang này, nên path API **CHƯA RÕ**. Trang docs tương ứng: `docs/market/odd-lot-stock-detail` và `docs/market/fu-stock-detail`.
- `2.x` tài khoản, `3.x` tài sản: không cần cho dự án.
- **`5.1 POST Đặt lệnh`, `5.2 PUT Sửa lệnh`, `5.3 DELETE Hủy lệnh`: ĐẶT/SỬA/HỦY LỆNH THẬT. TUYỆT ĐỐI KHÔNG GỌI.**

**Dữ liệu khối ngoại:** không có endpoint riêng. Lấy qua các trường `foreign*` trong 4.6/4.7 và trong channel `stockInfo` (channel này có thêm `foreignNetValue`).

## 5. WebSocket Market Stream

Nguồn: https://neoinvest.vpbanks.com.vn/neo-openapi/docs/streaming/websocket-connection · https://neoinvest.vpbanks.com.vn/neo-openapi/docs/streaming/market-stream

- **URL dữ liệu thị trường:** docs ghi `ws://neoapi.vpbanks.com.vn/stock-stream/broker`, nhưng **thực tế (04/11/2026) `ws://` bị chuyển hướng sang https → phải dùng `wss://neoapi.vpbanks.com.vn/stock-stream/broker`**. Kết nối wss mở được, nhưng từ IP chưa whitelist thì gửi auth không nhận được phản hồi nào (cả token thật lẫn token sai).
- **Kiểm chứng 16/11/2026 (trong phiên LO, IP đã whitelist):** máy chủ **không bao giờ trả** thông điệp `{"type":"auth",...}`; phải gửi `sub` ngay, không chờ. Cả 3 kênh marketSession / marketInfo / stockInfo đều trả dữ liệu dạng **khung nhị phân** (Avro-like: byte đầu 0x1a = marketSession, 0x02 = marketInfo, 0x03 = stockInfo; chuỗi độ dài zigzag-varint, số thực little-endian), **không phải JSON** như ví dụ bên dưới. Thứ tự trường khớp bảng channel. Log: `docs/ws_test_20261116.log`.
- URL dữ liệu lệnh: `ws://neoapi.vpbanks.com.vn/trading-stream/broker`. Dự án không cần URL này.
- URL WebSocket cho UAT: **CHƯA RÕ**.

**Bước 1: xác thực** (gửi ngay sau khi kết nối mở):
```json
{"action": "auth", "data": "<access_token>"}
```
- Thành công: `{"type":"auth","status":"success","data":{"username":"...","channels":["/order/...","/asset/...","/account/..."],"connectionId":"..."}}`
- Thất bại: `{"type":"auth","status":"error","data":"Invalid JWT token"}`

**Bước 2: subscribe / unsubscribe:**
```json
{"type": "sub",   "channel": "stockInfo", "listId": ["VPB", "HPG", "ACB"]}
{"type": "unsub", "channel": "stockInfo", "listId": ["VPB"]}
```
Mỗi channel cần một message riêng. Giới hạn số mã trong `listId` mỗi lần subscribe: **CHƯA RÕ**.

**Các channel:**

| channel | `listId` | Trường |
|---|---|---|
| `stockInfo` | mã CK (VPB, HPG...) | `symbol`, `ceilingPrice`, `floorPrice`, `refPrice`, `bidPrice1..3`/`bidVol1..3`, `askPrice1..3`/`askVol1..3`, `closePrice` (giá đóng cửa / khớp gần nhất), `closeVol`, `priceChange`, `percentPriceChange`, `openPrice`, `highPrice`, `lowPrice`, `averagePrice`, `totalTradingVolume`, `totalTradingValue`, `totalBidQTTY`, `totalAskQTTY`, `foreignBuyVolume`, `foreignSellVolume`, `foreignBuyValue`, `foreignSellValue`, `foreignNetValue`, `foreignRemain`, `foreignRoom`, `breakEvenPoint` |
| `marketInfo` | VNINDEX, VN30, HNXINDEX, UPCOMINDEX, VNXALL, HNX30 | `dateString` (yyyy-MM-dd), `indexCode`, `indexValue` (**string**), `indexChange`, `indexTime` (HH:mm:ss), `indexPercentChange`, `totalVolume`, `totalValue`, `marketStatus`, `advances`, `declines`, `noChange`, `numberOfCe`, `numberOfFl`, `marketCode`, `oddLotTotalVolume`, `oddLotTotalValue` |
| `marketSession` | HOSE, HNX, UPCOM, FU, BOND | `marketCode`, `rawMarketCode`, `marketStatus` (PRE/ATO/LO/ATC/PLO/PT/C), `rawMarketStatus`, `time` (ISO 8601) |
| `marketVolume` | như `marketInfo` | `indexCode`, `indexValue` (string), `indexTime`, `totalVolume` (lũy kế), `volume` (khối lượng khớp mới, delta) |

Ví dụ message `stockInfo` (trích từ docs):
```json
{"symbol":"HPG","ceilingPrice":31900,"floorPrice":27800,"refPrice":29850,
 "bidPrice1":"29750.0","bidVol1":293000,"bidPrice2":29700,"bidVol2":208800,"bidPrice3":29650,"bidVol3":25900,
 "askPrice1":"29800.0","askVol1":4000,"askPrice2":29850,"askVol2":342000,"askPrice3":29900,"askVol3":218800,
 "closePrice":29800,"closeVol":200,"totalTradingVolume":5736600,"totalTradingValue":171836675000,
 "totalBidQTTY":null,"totalAskQTTY":null,"foreignNetValue":-18507647600, "...": "..."}
```

**Những điểm docs chưa nói rõ:**
- Message dữ liệu có bọc trong envelope (ví dụ có field `channel`/`type`) hay chỉ là object trần như ví dụ: **CHƯA RÕ**. Khi phân loại message, hãy dựa vào các key có mặt (`symbol` → stockInfo; `rawMarketStatus` → marketSession; có `volume` mà không có `advances` → marketVolume).
- Mỗi lần push gửi đủ snapshot hay chỉ gửi các trường thay đổi: **CHƯA RÕ**. Nên merge từng message vào state đã lưu theo `symbol`.
- Trong message không có timestamp cho tick cổ phiếu, nên ghi thời điểm nhận tại client.
- Heartbeat/ping-pong: **CHƯA RÕ**, docs không đề cập.
- Hướng dẫn reconnect: **CHƯA RÕ**, docs không đề cập. Cách hợp lý: reconnect với backoff, auth lại rồi subscribe lại; JWT hết hạn sau 3 giờ thì phải lấy token mới.

## 6. Timestamp / timezone

Nguồn: https://neoinvest.vpbanks.com.vn/neo-openapi/docs/data-types · https://neoinvest.vpbanks.com.vn/neo-openapi/docs/getting-started/conventions
- Timezone mặc định **Asia/Ho_Chi_Minh (+07:00)**. Các chuỗi thời gian trong ví dụ **không kèm offset**.
- Kiểu `date`: `dd/MM/yyyy` (ví dụ `tradingDate: "15/09/2025"`).
- Kiểu `datetime`: ISO 8601, ví dụ `"2025-09-15T14:22:02"`.
- Docs không thống nhất định dạng:
  - `timestamp` của response có lúc là `"2025-09-15 13:24:15"` (dấu cách), có lúc là `"2025-08-05T10:15:00"`.
  - `events.publicDate` là `"2025-08-05T00:00:00.000+00:00"`.
  - Stream: `indexTime` là `"HH:mm:ss"`, `dateString` là `"yyyy-MM-dd"`.
  - Nên parse linh hoạt.
- Giá cơ sở tính bằng VNĐ, số nguyên (31600 = 31.600đ). Phiên giao dịch có các giá trị PRE, ATO, LO, ATC, PLO, PT, C.

## 7. SDK / code mẫu

- Docs **không** nhắc tới SDK Python chính thức (**CHƯA RÕ** có tồn tại hay không).
- Mỗi trang endpoint có tab code mẫu cURL / Node.js / Python / Java. Các trang streaming có tab Node.js / Python / Go.
- Mẫu Python cho stream dùng thư viện `websocket-client` (`import websocket`, `websocket.WebSocketApp(..., on_open=..., on_message=...)`, `ws.run_forever()`). Code: tab Python tại https://neoinvest.vpbanks.com.vn/neo-openapi/docs/streaming/market-stream

## 8. Bảng nguồn

| Mục | URL |
|---|---|
| Giới thiệu, môi trường, rate limit | https://neoinvest.vpbanks.com.vn/neo-openapi/docs/getting-started/introduction |
| Tổng quan | https://neoinvest.vpbanks.com.vn/neo-openapi/docs/overview |
| Sơ đồ luồng | https://neoinvest.vpbanks.com.vn/neo-openapi/docs/getting-started/flow-diagrams |
| Xác thực | https://neoinvest.vpbanks.com.vn/neo-openapi/docs/getting-started/authentication |
| Lấy token | https://neoinvest.vpbanks.com.vn/neo-openapi/docs/auth/token |
| Quy ước chung | https://neoinvest.vpbanks.com.vn/neo-openapi/docs/getting-started/conventions |
| Kiểu dữ liệu | https://neoinvest.vpbanks.com.vn/neo-openapi/docs/data-types |
| 4.1–4.7 thị trường | https://neoinvest.vpbanks.com.vn/neo-openapi/docs/market/{index-list, intraday-market-index, market-index-detail, market-status, stock-list, stock-detail, stock-detail-by-index} |
| WS kết nối | https://neoinvest.vpbanks.com.vn/neo-openapi/docs/streaming/websocket-connection |
| WS market stream | https://neoinvest.vpbanks.com.vn/neo-openapi/docs/streaming/market-stream |
| Định nghĩa dữ liệu (tradingStatus...) | https://neoinvest.vpbanks.com.vn/neo-openapi/docs/appendix/data-definitions |
| Mã lỗi | https://neoinvest.vpbanks.com.vn/neo-openapi/docs/appendix/error-codes |
| Bài công bố, cách đăng ký | https://www.vpbanks.com.vn/post/neo-invest-neo-api |
