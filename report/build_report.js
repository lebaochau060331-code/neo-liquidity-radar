// Tạo báo cáo cuối kỳ (.docx). Chạy: NODE_PATH=<thư mục có docx> node report/build_report.js
const fs = require("fs");
const path = require("path");
const {
  Document, Packer, Paragraph, TextRun, HeadingLevel, AlignmentType, Table, TableRow, TableCell,
  WidthType, ShadingType, ImageRun, PageBreak, LevelFormat, Footer, PageNumber, BorderStyle,
  TableOfContents,
} = require("docx");

const A = (f) => path.join(__dirname, "assets", f);
const FONT = "Times New Roman";
const W = 9638; // vùng nội dung A4, lề 2 cm (DXA)

// "**đậm**" -> TextRun bold
function runs(text, opts = {}) {
  return text.split(/(\*\*[^*]+\*\*)/).filter(Boolean).map((t) =>
    t.startsWith("**") ? new TextRun({ text: t.slice(2, -2), bold: true, ...opts }) : new TextRun({ text: t, ...opts }));
}
const P = (t, o = {}) => new Paragraph({ children: runs(t), alignment: AlignmentType.JUSTIFIED, spacing: { after: 100, line: 300 }, ...o });
const H1 = (t) => new Paragraph({ heading: HeadingLevel.HEADING_1, children: [new TextRun(t)] });
const H2 = (t) => new Paragraph({ heading: HeadingLevel.HEADING_2, children: [new TextRun(t)] });
const B = (t, level = 0) => new Paragraph({ numbering: { reference: "bul", level }, children: runs(t), spacing: { after: 60, line: 288 } });
const N = (t) => new Paragraph({ numbering: { reference: "num", level: 0 }, children: runs(t), spacing: { after: 60, line: 288 } });
const CODE = (t) => new Paragraph({ children: [new TextRun({ text: t, font: "Consolas", size: 19 })],
  shading: { type: ShadingType.CLEAR, fill: "F2F2F2" }, spacing: { after: 0, line: 260 }, indent: { left: 200 } });
const CAP = (t) => new Paragraph({ children: [new TextRun({ text: t, italics: true, size: 20 })], alignment: AlignmentType.CENTER, spacing: { after: 200 } });

function IMG(file, widthPx, caption) {
  const [w0, h0] = { "fig_architecture.png": [2165, 1095], "fig_vn30_intraday.png": [1800, 919],
    "fig_cross_section.png": [1700, 919], "fig_dashboard_timeseries.jpg": [1568, 1240] }[file] || [1568, 764];
  const h = Math.round(widthPx * h0 / w0);
  return [new Paragraph({ alignment: AlignmentType.CENTER, spacing: { before: 80 }, keepNext: true,
    children: [new ImageRun({ type: file.endsWith(".png") ? "png" : "jpg", data: fs.readFileSync(A(file)),
      transformation: { width: widthPx, height: h }, altText: { title: caption, description: caption, name: file } })] }),
  CAP(caption)];
}

const border = { style: BorderStyle.SINGLE, size: 4, color: "999999" };
const borders = { top: border, bottom: border, left: border, right: border };
function TABLE(head, rows, widths) {
  const total = widths.reduce((a, b) => a + b, 0);
  const cell = (t, i, hd) => new TableCell({
    borders, width: { size: widths[i], type: WidthType.DXA },
    shading: hd ? { type: ShadingType.CLEAR, fill: "D9E2F3" } : undefined,
    margins: { top: 50, bottom: 50, left: 90, right: 90 },
    children: [new Paragraph({ children: runs(String(t), { size: 20, bold: hd || undefined }), spacing: { after: 0 } })],
  });
  return new Table({
    width: { size: total, type: WidthType.DXA }, columnWidths: widths,
    rows: [new TableRow({ tableHeader: true, children: head.map((h, i) => cell(h, i, true)) }),
      ...rows.map((r) => new TableRow({ children: r.map((c, i) => cell(c, i, false)) }))],
  });
}
const SP = () => new Paragraph({ children: [], spacing: { after: 60 } });

// ---------------- NỘI DUNG ----------------
const cover = [
  new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: "TRƯỜNG ĐẠI HỌC KINH TẾ – LUẬT", bold: true })] }),
  new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: "KHOA TÀI CHÍNH – NGÂN HÀNG", bold: true })], spacing: { after: 1200 } }),
  new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: "BÁO CÁO ĐỒ ÁN CÁ NHÂN CUỐI KỲ", bold: true, size: 32 })] }),
  new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: "Học phần: Gói phần mềm ứng dụng cho tài chính 1", size: 26 })], spacing: { after: 600 } }),
  new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: "RA-ĐA THANH KHOẢN & ÁP LỰC CUNG–CẦU VN30", bold: true, size: 40, color: "1F3864" })] }),
  new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: "Sản phẩm FinTech khai thác NEO API (VPBankS)", italics: true, size: 26 })], spacing: { after: 1400 } }),
  ...[["Sinh viên", "Lê Bảo Châu"], ["MSSV", "K244141660"], ["Mã lớp học phần", "261BFF401101 / 261BFF401102"],
    ["Mã nguồn", "github.com/lebaochau060331-code/neo-liquidity-radar (private, cấp quyền cho giảng viên khi nộp)"],
    ["Video demo", "[điền đường dẫn video]"], ["Ngày", "13/11/2026"]].map(([k, v]) =>
    new Paragraph({ indent: { left: 1600 }, spacing: { after: 80 }, children: [new TextRun({ text: `${k}: `, bold: true }), new TextRun(v)] })),
  new Paragraph({ children: [new PageBreak()] }),
  new Paragraph({ children: [new TextRun({ text: "MỤC LỤC", bold: true, size: 28 })], alignment: AlignmentType.CENTER }),
  new TableOfContents("Mục lục", { hyperlink: true, headingStyleRange: "1-2" }),
  new Paragraph({ children: [new PageBreak()] }),
];

const body = [
  H1("1. Tóm tắt điều hành"),
  P("**Vấn đề.** Nhà đầu tư cá nhân thường đặt lệnh chỉ dựa vào giá. Họ không thấy được chi phí ẩn (chênh lệch mua–bán), độ sâu sổ lệnh và phía nào đang chiếm ưu thế, nên dễ bị trượt giá hoặc vào lệnh ngược áp lực ngắn hạn. **Người dùng** là nhà đầu tư cá nhân giao dịch cổ phiếu VN30."),
  P("**Giải pháp.** \"Ra-đa Thanh khoản & Áp lực Cung–Cầu VN30\" là một hệ thống ba lớp. Bộ thu dữ liệu gọi NEO API mỗi 5 giây để lấy sổ lệnh 3 mức giá của cả 30 mã, chỉ số VN30 và trạng thái phiên, rồi lưu vào SQLite. Lớp tài chính tính spread (theo bps và theo **bước giá**), độ sâu sổ lệnh, mất cân bằng sổ lệnh (OBI) và khối ngoại ròng. Mỗi chỉ báo được chuẩn hóa bằng **z-score trượt so với lịch sử của chính mã đó** để xếp hạng rủi ro thanh khoản và cảnh báo khi |z| vượt ngưỡng kéo dài nhiều quan sát. Dashboard Streamlit hiển thị chỉ số, bảng xếp hạng, cảnh báo, biểu đồ, trạng thái dữ liệu và kết nối. Sản phẩm còn có hai công cụ hỗ trợ trước khi đặt lệnh: **trượt giá ước tính** cho lệnh X tỷ đồng (quét 3 mức giá của sổ lệnh) và **mức sử dụng room ngoại** của từng mã."),
  P("**Kết quả đến 13/11/2026.** Bộ thu đã chạy **5 phiên đầy đủ** (06, 09, 10, 11 và 13/11/2026; 08:55–15:00, không lỗi), được **305.219 snapshot** của 30 mã. Phiên 12/11 bị thiếu vì máy tính tắt. Snapshot cuối phiên 05/11 **khớp 300/300 ô dữ liệu** khi đối chiếu với bảng giá NEO Invest. 19 kiểm thử tự động (không gọi mạng) và 7 kịch bản lỗi với API thật đều đạt; kiểm thử và rà soát đã phát hiện và sửa 4 lỗi thật. **87,6%** quan sát trong phiên khớp lệnh liên tục có spread đúng 1 bước giá, nên spread theo bps chủ yếu phản ánh bước giá chứ không phản ánh thanh khoản. Đây là lý do sản phẩm so sánh mỗi mã với lịch sử của chính nó. **Kiểm chứng ngoài mẫu:** OBI có tương quan dương với lợi suất giá giữa ~1 phút sau (0,18 trên tập kiểm tra), đúng hướng **58,6%** số lần giá thay đổi, và đạt trên 50% ở **cả 5/5 phiên**; đây là thông tin về **trạng thái** sổ lệnh, không phải tín hiệu giao dịch có lời. Điểm rủi ro chỉ báo trước chi phí ~1 phút sau ở mức **yếu**, nên được trình bày là chỉ báo mức bất thường hiện tại. Ngưỡng cảnh báo được hiệu chỉnh trên dữ liệu (|z| > 3 kéo dài ≥ 3 quan sát), giảm tỷ lệ quan sát bị gắn cờ từ 19,8% xuống **3,2%** ngoài mẫu. Mọi z-score chỉ tính trên phiên khớp lệnh liên tục (LO)."),

  H1("2. Vấn đề và nhu cầu người dùng"),
  P("**Bối cảnh.** Thanh khoản thị trường cơ sở Việt Nam phân hóa mạnh giữa các mã và thay đổi trong ngày. Bảng giá truyền thống trình bày hàng chục cột số (3 mức giá mua/bán, khối lượng, khối ngoại), nhưng không trả lời trực tiếp hai câu hỏi mà nhà đầu tư cần trước khi đặt lệnh: (1) **vào/ra lệnh lúc này có tốn kém không** và (2) **áp lực ngắn hạn đang nghiêng về phía nào**."),
  P("**Khó khăn hiện tại.** Nhà đầu tư cá nhân phải tự nhẩm chênh lệch giá và so khối lượng các mức giá, gần như không thể làm cùng lúc cho 30 mã. Họ cũng không biết một mức spread hay độ sâu \"bình thường\" với từng mã là bao nhiêu. Ví dụ, spread 47 bps là bình thường với SHB (giá 10.700đ, 1 bước giá) nhưng rất bất thường với VCB."),
  P("**Giá trị kỳ vọng.** Sản phẩm tự động tổng hợp sổ lệnh của cả rổ VN30, chuyển thành một số chỉ báo có ý nghĩa kinh tế, xếp hạng mã theo rủi ro thanh khoản, cảnh báo khi trạng thái lệch khỏi lịch sử của chính mã đó, và giải thích phương pháp cùng giới hạn. Sản phẩm **không** đưa khuyến nghị mua/bán và **không** gửi lệnh."),
  TABLE(["Nhu cầu người dùng", "Đáp ứng trong sản phẩm"], [
    ["Biết chi phí giao dịch tức thời", "Spread (bps) và spread (số bước giá) cho từng mã, trung vị toàn rổ"],
    ["Biết lệnh lớn có bị trượt giá không", "Độ sâu sổ lệnh 3 mức (tỷ đồng)"],
    ["Biết áp lực mua/bán ngắn hạn", "OBI ∈ [−1, 1], biểu đồ OBI theo mã, diễn biến trong phiên"],
    ["Phát hiện trạng thái bất thường", "z-score trượt, điểm rủi ro, bảng cảnh báo |z| > ngưỡng"],
    ["Biết lệnh X tỷ đồng sẽ khớp ở giá nào", "Trượt giá ước tính (bps, triệu đồng) và % khớp được trong 3 mức giá"],
    ["Biết khối ngoại còn mua thêm được không", "Room ngoại đã sử dụng (%), cảnh báo mã gần hết room"],
    ["Tin được số liệu", "Giờ cập nhật, trạng thái dữ liệu, trạng thái kết nối NEO API, phương pháp và giới hạn"],
  ], [3600, 6038]),

  H1("3. Thiết kế sản phẩm"),
  P("Kiến trúc theo đúng chuỗi xử lý tối thiểu của đề bài: NEO API → Thu thập → Chuẩn hóa/Lưu trữ → Logic tài chính → Phân tích → Giao diện → Người dùng (Hình 1). Các lớp được tách thành các mô-đun riêng. Dashboard **chỉ đọc cơ sở dữ liệu**, nên chạy được trên máy bất kỳ mà không cần tài khoản hay IP đã đăng ký. Điều này giúp người chấm tái hiện kết quả dễ dàng."),
  ...IMG("fig_architecture.png", 620, "Hình 1. Sơ đồ kiến trúc và vai trò từng thành phần"),
  TABLE(["Thành phần", "Nhiệm vụ", "Lựa chọn công nghệ và lý do"], [
    ["src/neo_api/client.py", "Đăng nhập JWT, tự làm mới token, giới hạn tần suất, thử lại, báo lỗi IP", "requests: đơn giản, ổn định; không dùng SDK không chính thức"],
    ["src/data/collector.py", "Vòng thu 5 giây/lần trong 8:55–15:05 (T2–T6), ghi log; báo lỗi khi API trả thiếu mã hoặc dữ liệu đứng yên", "REST: 1 request lấy cả 30 mã; WebSocket chạy được nhưng trả dữ liệu nhị phân chưa giải mã (mục 4)"],
    ["src/data/store.py", "Ép kiểu, gắn giờ VN, loại bản ghi lặp/bất thường, lưu SQLite", "SQLite: một tệp, không cần server, dễ nộp và tái lập"],
    ["src/finance/indicators.py", "Công thức tài chính, z-score, điểm rủi ro, cảnh báo, kiểm chứng", "pandas vector hóa, kiểm thử bằng pytest"],
    ["src/app/dashboard.py", "Giao diện, bộ lọc, trạng thái, phương pháp", "Streamlit + Altair: nhanh, đủ tương tác"],
  ], [2500, 3700, 3438]),
  P("**Luồng sử dụng:** nhà đầu tư mở dashboard, xem trạng thái dữ liệu và kết nối, xem 4 chỉ số tổng hợp của rổ, rồi xem bảng xếp hạng rủi ro và cảnh báo. Sau đó chọn một mã để xem diễn biến giá giữa, OBI, spread và độ sâu trong phiên, và điều chỉnh cửa sổ z-score, ngưỡng cảnh báo, ngày và khung giờ ở thanh bên.", { spacing: { before: 120, after: 100, line: 300 } }),

  H1("4. Dữ liệu NEO API"),
  H2("4.1. Endpoint, tần suất và giới hạn"),
  TABLE(["Nhóm API", "Endpoint", "Dùng để", "Tần suất"], [
    ["Xác thực", "POST external.vpbanks.com.vn/auth/token", "Lấy JWT (thực tế hết hạn sau 8 giờ)", "Khi khởi động / token hết hạn / gặp 401"],
    ["Cổ phiếu", "GET /stock/stockDetailByIndex?indexCode=VN30", "Sổ lệnh 3 mức, khớp lệnh, khối ngoại của 30 mã", "5 giây"],
    ["Thị trường", "GET /market/marketIndexDetail?indexCode=VN30", "Giá trị chỉ số, độ rộng (tăng/giảm/đứng, trần/sàn)", "5 giây"],
    ["Thị trường", "GET /market/marketStatus?marketCode=HOSE", "Trạng thái phiên (ATO/LO/ATC/C)", "5 giây"],
    ["Thị trường", "GET /market/intradayMarketIndex?indexCode=VN30", "Chuỗi chỉ số trong phiên (Hình 4)", "Theo yêu cầu"],
  ], [1300, 3500, 3138, 1700]),
  P("Sản phẩm dùng **hai nhóm API (Cổ phiếu và Thị trường)** có quan hệ trực tiếp với bài toán, đáp ứng mức sử dụng tối thiểu của đề. Mỗi vòng thu gọi 3 request trong 5 giây (~0,6 req/s), thấp hơn nhiều giới hạn 5 req/s. Client còn có khóa giới hạn 0,25 s giữa hai request (đo được 4,02 req/s khi gọi dồn, mục 7). Phương án này rẻ hơn gọi từng mã (30 request/vòng).", { spacing: { before: 120, after: 100, line: 300 } }),
  P("**WebSocket.** Tài liệu ghi địa chỉ ws://neoapi.vpbanks.com.vn/stock-stream/broker, nhưng thực tế ws:// bị chuyển hướng sang https, nên phải dùng wss://. Thử lại trong phiên LO ngày 16/11/2026: máy chủ **không bao giờ trả thông điệp xác thực** (lần thử 05/11 tưởng là lỗi vì script chờ phản hồi này rồi dừng), nhưng sau khi gửi sub thì cả ba kênh marketSession, marketInfo (VN30, ~5 giây/lần) và stockInfo (~1–3 giây/lần/mã) đều trả dữ liệu. Dữ liệu là **khung nhị phân** (dạng Avro, byte đầu là mã loại), không phải JSON như tài liệu mô tả, nên cần viết bộ giải mã. Vì vậy sản phẩm vẫn dùng REST làm kênh chính; log ở docs/ws_test_20261116.log."),
  H2("4.2. Các điểm sai khác giữa tài liệu và thực tế (đã kiểm chứng)"),
  B("Header x-devicetype bắt buộc thuộc {ios, android, chrome, opera, firefox, edge}; giá trị khác bị lỗi 400 NEOINP000003."),
  B("Cloudflare chặn User-Agent mặc định của Python (error 1010), nên client tự đặt User-Agent riêng."),
  B("Token hết hạn sau 28.800 s (8 giờ), không phải 10.800 s như tài liệu. Code đọc expires_in thay vì gán cứng."),
  B("Token hỏng trả HTTP 401 với thân {\"message\":\"Unauthorized\"} không có mã lỗi; IP chưa đăng ký trả mã NEOINP000401. Client nhận diện cả hai trường hợp."),
  B("IP whitelist chỉ nhận IP công khai và tĩnh. IP nội bộ (10.x) khai ban đầu không có hiệu lực; sinh viên đã khai lại IP công khai."),
  H2("4.3. Lưu trữ, làm sạch và từ điển dữ liệu"),
  P("Mỗi snapshot được gắn **giờ nhận tại client theo Asia/Ho_Chi_Minh (UTC+7, ISO 8601)**, vì dữ liệu cổ phiếu không kèm dấu thời gian. Việt Nam không có giờ mùa hè nên dùng độ lệch +07:00 cố định, không phụ thuộc gói tzdata trên Windows. Quy tắc làm sạch:"),
  B("bidPrice1/askPrice1 trả về dạng **chuỗi** (\"20550.0\") và có thể là \"ATO\"/\"ATC\"; hàm to_num ép sang số, giá trị không hợp lệ thành rỗng (NaN). Không đoán giá trị."),
  B("Sổ lệnh không hợp lệ (thiếu Bid1/Ask1 hoặc giá chéo Ask1 ≤ Bid1) cho chỉ báo = NaN."),
  B("Bản ghi không đổi so với lần trước của cùng mã (ví dụ giờ nghỉ trưa) không được lưu lặp; khóa chính (symbol, ts) chặn trùng lặp."),
  B("Dữ liệu room ngoại bất thường được để trống thay vì đoán: ngày 05/11/2026, GVR có room còn lại **âm** (−21.803.296 cp) và thiếu tổng room, MWG thiếu room còn lại; chỉ tính khi 0 ≤ room còn lại ≤ tổng room."),
  B("Thông điệp thiếu mã chứng khoán bị bỏ qua; lỗi mạng được thử lại theo backoff (2, 4, 8 s); lỗi được ghi vào collector.log và bảng collector_status để dashboard hiển thị."),
  TABLE(["Cột (bảng stock_snap)", "Trường NEO API", "Ý nghĩa / đơn vị"], [
    ["ts", "(giờ nhận)", "Thời điểm snapshot, +07:00"],
    ["session", "marketStatus", "PRE/ATO/LO/ATC/PLO/C"],
    ["bid1..3, bidv1..3", "bidPrice1..3, bidVol1..3", "Giá (đ) và khối lượng (cp) 3 mức mua"],
    ["ask1..3, askv1..3", "askPrice1..3, askVol1..3", "Giá (đ) và khối lượng (cp) 3 mức bán"],
    ["ref, ceil, floor, close", "refPrice, ceilingPrice, floorPrice, closePrice", "Giá tham chiếu, trần, sàn, khớp gần nhất (đ)"],
    ["total_vol, total_val", "totalTradingVolume, totalTradingValue", "Tổng KL (cp) và GT (đ) khớp trong phiên"],
    ["f_buy_val, f_sell_val", "foreignBuyValue, foreignSellValue", "Giá trị mua/bán của khối ngoại (đ)"],
    ["f_remain, f_room", "foreignRemain, foreignRoom", "Room ngoại còn lại / tổng room (cp)"],
  ], [2700, 3700, 3238]),
  P("Bảng index_snap lưu giá trị VN30, % thay đổi, tổng KL/GT, số mã tăng/giảm/đứng/trần/sàn. Bảng collector_status lưu trạng thái kết nối gần nhất. Mẫu phản hồi API thật nằm trong data_sample/.", { spacing: { before: 120, after: 100, line: 300 } }),

  H1("5. Phương pháp tài chính và phân tích"),
  H2("5.1. Chỉ báo vi cấu trúc"),
  TABLE(["Chỉ báo", "Công thức", "Ý nghĩa tài chính"], [
    ["Giá giữa", "Mid = (Bid1 + Ask1) / 2", "Ước lượng giá \"công bằng\" tức thời"],
    ["Spread (bps)", "(Ask1 − Bid1) / Mid × 10.000", "Chi phí vòng mua–bán ngay lập tức (Roll, 1984; Amihud & Mendelson, 1986)"],
    ["Spread (bước giá)", "(Ask1 − Bid1) / bước giá HOSE (10/50/100đ)", "1 = sổ lệnh chặt nhất có thể; > 1 = giãn thật sự"],
    ["Độ sâu", "Σ giá × KL tại 3 mức mua + 3 mức bán (tỷ đ)", "Khả năng hấp thụ lệnh lớn mà không trượt giá (Kyle, 1985)"],
    ["OBI", "(ΣKL mua − ΣKL bán) / (ΣKL mua + ΣKL bán)", "Áp lực cung–cầu trên sổ lệnh; liên hệ với biến động giá ngắn hạn (Cont, Kukanov & Stoikov, 2014)"],
    ["Khối ngoại ròng", "GT mua NN − GT bán NN (tỷ đ)", "Dòng tiền nhà đầu tư nước ngoài"],
    ["Trượt giá ước tính", "Quét Ask1→Ask3 (mua) hoặc Bid1→Bid3 (bán) cho lệnh X tỷ; (giá TB / Mid − 1) × 10.000", "Chi phí tác động giá của một lệnh cụ thể; % khớp < 100% nghĩa là lệnh vượt độ sâu hiển thị (giá trị là cận dưới)"],
    ["Room ngoại đã dùng", "1 − room còn lại / tổng room (%)", "Gần 100%: nhà đầu tư nước ngoài gần như không mua thêm được, cầu ngoại bị chặn"],
  ], [1700, 3700, 4238]),
  H2("5.2. Chuẩn hóa, điểm rủi ro và ngưỡng cảnh báo"),
  P("Mỗi chỉ báo x của mã i được chuẩn hóa **theo lịch sử của chính mã đó**: z = (x_t − trung bình) / độ lệch chuẩn, tính trên N quan sát **trước thời điểm t** (mặc định N = 60, tối thiểu 20), **chỉ trên các dòng phiên LO**: sổ lệnh ATO/ATC/thỏa thuận/đóng cửa không liên tục nên bị loại khỏi cả cửa sổ lẫn cảnh báo; sau giờ đóng cửa, sản phẩm hiển thị trạng thái LO cuối cùng. Vì chỉ lưu dòng có thay đổi, mỗi quan sát là một lần sổ lệnh đổi: 60 quan sát LO kéo dài trung vị **6,4 phút** (trung bình 10,3 phút, dài hơn với mã ít giao dịch). Việc dịch cửa sổ một bước (shift(1)) bảo đảm **không nhìn trước dữ liệu tương lai**; điều này được kiểm thử tự động (mục 7). **Điểm rủi ro thanh khoản** = z(spread) − z(độ sâu): điểm cao nghĩa là spread giãn và/hoặc sổ lệnh mỏng hơn bình thường của chính mã đó."),
  P("**Ngưỡng cảnh báo.** Có 4 loại: spread giãn (z_spread > c), sổ lệnh mỏng (z_depth < −c), áp lực mua hoặc bán (z_OBI > c hoặc < −c). Với phân phối chuẩn, mỗi loại là một phía nên |z| > 2 chỉ ứng với ≈ 2,3% quan sát (hai phía ≈ 4,6%); thực tế mỗi loại 6–7% (đuôi dày) và gộp lại **19,8%** quan sát bị gắn cờ, quá dày để dùng. Vì vậy ngưỡng được **hiệu chỉnh trên dữ liệu**: chỉ cảnh báo khi |z| > c **kéo dài ≥ k quan sát liên tiếp** trong cùng buổi (chuỗi không nối qua nghỉ trưa), chọn (c, k) trên 70% dữ liệu đầu theo quy tắc đặt trước (k nhỏ nhất rồi c thấp nhất sao cho mỗi loại ≤ 1,5% và gộp ≤ 4%), được **c = 3, k = 3**. Kết quả trên 30% dữ liệu sau ở mục 7.6. Người dùng chỉnh được cả c và k. Cảnh báo là tín hiệu **trạng thái thanh khoản**, không phải tín hiệu mua/bán."),
  P("**Xử lý trường hợp biên.** Spread của cổ phiếu Việt Nam thường đứng yên đúng 1 bước giá, nên độ lệch chuẩn bằng 0. Nếu để z = NaN thì một cú giãn spread sẽ không bao giờ được cảnh báo; kiểm thử đã phát hiện đúng lỗi này. Vì vậy độ lệch chuẩn được đặt sàn rất nhỏ và z được chặn trong [−10, 10]."),
  H2("5.3. Vì sao so sánh theo lịch sử từng mã — bằng chứng từ dữ liệu"),
  P("Mặt cắt VN30 cuối phiên 05/11/2026 (Hình 2) cho thấy **25/30 mã có spread đúng 1 bước giá**. Spread tính theo bps vì vậy chủ yếu do tỷ lệ bước giá/giá quyết định. SHB (giá 10.700đ) có spread 46,8 bps dù sổ lệnh **sâu nhất rổ (109,5 tỷ đ)**, còn VJC (135.900đ) chỉ 7,4 bps. Hệ quả là tương quan giữa spread (bps) và độ sâu là **+0,23** (ngược trực giác), nhưng giữa spread (bước giá) và độ sâu là **−0,21** (đúng trực giác: sổ lệnh mỏng thì spread giãn). Những mã thực sự giãn spread là VIC (9 bước), GAS (4), SAB (3), MCH và VPL (2). Kết luận phương pháp: **không xếp hạng thanh khoản giữa các mã bằng spread bps thô**; sản phẩm dùng z-score theo lịch sử từng mã và hiển thị thêm cột bước giá."),
  ...IMG("fig_cross_section.png", 410, "Hình 2. OBI và spread của 30 mã VN30 cuối phiên 05/11/2026 (kích thước = độ sâu)"),
  H2("5.4. Thiết kế kiểm chứng khả năng dự báo của OBI"),
  P("Giả thuyết kiểm định: OBI tại t có cùng dấu với lợi suất giá giữa từ t đến t + h (h = 12 snapshot có thay đổi của cùng mã, trung vị **73 giây** trên dữ liệu thật). Chỉ dùng phiên khớp lệnh liên tục (LO); cặp (t, t + h) cách nhau quá 30 phút (qua nghỉ trưa, qua đêm) bị loại để không ghép hai thời điểm xa nhau. Dữ liệu được **chia theo thời gian**: 70% đầu là tập huấn luyện, 30% sau là tập kiểm tra; không xáo trộn. Thước đo trên tập kiểm tra gồm tương quan OBI–lợi suất và **tỷ lệ đúng hướng** (bỏ các quan sát giá không đổi), so với mức cơ sở 0,5. Không có tham số nào được tối ưu trên tập kiểm tra, nên nguy cơ quá khớp thấp. Dù vậy kết quả vẫn có thể thay đổi theo giai đoạn thị trường, và tương quan không chứng minh quan hệ nhân quả."),

  H1("6. Triển khai sản phẩm"),
  P("Dashboard được chạy thử trên Google Chrome tại http://localhost:8501 (Hình 3, 5, 6, 7). Giao diện đáp ứng đủ yêu cầu ở mục 6 của đề:"),
  P("**Thiết kế trực quan.** Giao diện dùng theme tối với một mã màu nhất quán để người dùng đọc nhanh: **xanh lá** = nghiêng mua / mua ròng / kết nối tốt, **đỏ** = nghiêng bán / bán ròng / lỗi hoặc spread giãn, **vàng–cam** = chi phí giao dịch, **xanh dương** = độ sâu sổ lệnh. Các thẻ chỉ số có viền màu theo ý nghĩa của giá trị. Trong bảng xếp hạng, spread được tô dải vàng → đỏ, độ sâu tô dải xanh dương, spread lớn hơn 1 bước giá tô đỏ đậm, còn OBI và khối ngoại tô xanh/đỏ đậm nhạt theo độ lớn. Biểu đồ OBI dùng thang màu đỏ → vàng → xanh, và mỗi chỉ báo trong phần diễn biến có một màu riêng."),
  TABLE(["Yêu cầu đề bài", "Thể hiện trên dashboard"], [
    ["Tên, mục tiêu, người dùng", "Tiêu đề và dòng mô tả; ghi rõ \"không phải khuyến nghị đầu tư\""],
    ["Thời điểm cập nhật, trạng thái kết nối", "Giờ cập nhật (giờ VN), phiên, trạng thái dữ liệu (đang cập nhật/cũ/đóng cửa), trạng thái kết nối NEO API của bộ thu"],
    ["≥ 3 chỉ số tổng hợp", "Spread trung vị, độ sâu tổng, OBI trung bình, khối ngoại ròng, dòng VN30 và độ rộng thị trường"],
    ["≥ 2 dạng trực quan", "Bảng xếp hạng có thanh OBI, biểu đồ cột OBI xếp theo giá trị, 4 đồ thị thời gian theo mã"],
    ["Bộ lọc", "Phiên giao dịch, khung giờ, mã, cửa sổ z-score, ngưỡng cảnh báo |z| và số quan sát liên tiếp, tầm dự báo"],
    ["Khu vực phân tích/cảnh báo", "Xếp hạng rủi ro, bảng cảnh báo, mục kiểm chứng ngoài mẫu"],
    ["Công cụ hỗ trợ đặt lệnh", "Trượt giá ước tính cho lệnh X tỷ đồng (chọn mua/bán), room ngoại đã dùng (Hình 6)"],
    ["Phương pháp và giới hạn", "Mục \"Phương pháp & giới hạn\" (công thức, ngưỡng, hạn chế)"],
    ["Xử lý không có dữ liệu/lỗi", "Thông báo khi chưa có CSDL hoặc không có quan sát; khung đỏ khi bộ thu gặp lỗi API (Hình 5); dữ liệu cũ được ghi rõ là cũ"],
  ], [3200, 6438]),
  ...IMG("fig_dashboard_top.jpg", 450, "Hình 3. Dashboard (13/11/2026, trạng thái LO cuối lúc 14:29:59): trạng thái, chỉ số tổng hợp, xếp hạng và cảnh báo"),
  P("**Cài đặt và chạy** (chi tiết trong README.md): cài thư viện bằng pip install -r requirements.txt, sao chép .env.example thành .env và điền tài khoản; thu dữ liệu bằng python -m src.data.collector; mở giao diện bằng streamlit run src/app/dashboard.py; kiểm thử bằng python -m pytest."),

  H1("7. Kiểm thử và kết quả"),
  H2("7.1. Kiểm thử tự động (pytest): 19/19 đạt, không gọi mạng"),
  TABLE(["Kiểm thử", "Nội dung kiểm tra"], [
    ["test_to_num…", "Chuỗi giá \"20550.0\" → số; \"ATO\", \"\", None → rỗng"],
    ["test_basic_formulas", "Mid, spread, OBI, độ sâu, khối ngoại ròng đúng công thức trên ví dụ tính tay"],
    ["test_invalid_book…, test_zero_volume…", "Thiếu giá, giá chéo, KL = 0 → NaN, không sinh số rác"],
    ["test_rolling_z_has_no_lookahead", "Thêm dữ liệu tương lai không làm thay đổi z quá khứ; cú nhảy được phát hiện"],
    ["test_alerts_and_validation…", "Cú giãn spread sinh cảnh báo; kiểm chứng train/test chạy đầu-cuối"],
    ["test_spread_in_ticks…", "Bước giá HOSE (10/50/100đ) ở các ngưỡng giá; SHB = 1 bước dù > 46 bps"],
    ["test_dedup_malformed_and_types", "Bỏ bản ghi lặp, bỏ dòng thiếu mã, trùng khóa không gây lỗi, múi giờ +07:00"],
    ["test_status_roundtrip", "Bảng trạng thái chỉ giữ trạng thái kết nối mới nhất"],
    ["test_slippage_walks_the_book", "Giá TB khi quét 2 mức khớp với tính tay; lệnh nhỏ khớp ở Ask1; lệnh vượt độ sâu cho % khớp đúng; chiều bán quét Bid"],
    ["test_room_used_and_bad_room_data", "Room đã dùng 75% đúng công thức; room âm hoặc thiếu → để trống"],
    ["test_forward_return_stays_inside…", "Lợi suất tương lai không ghép qua nghỉ trưa, qua đêm hay phiên ATC"],
    ["test_lo_only_z_lunch_split…", "z chỉ tính trên phiên LO; chuỗi cảnh báo không nối qua nghỉ trưa; cảnh báo lấy dòng LO cuối; mức thường chỉ dùng ngày trước"],
    ["test_relogin…, test_ip_not_whitelisted…, test_server_error…, test_network_error…", "NeoClient với phiên HTTP giả: 401 → đăng nhập lại 1 lần; NEOINP000401 → báo lỗi kèm IP; 5xx và mất mạng → thử lại rồi dừng"],
    ["test_short_or_empty_response…, test_frozen_data…", "Bộ thu báo lỗi khi API trả thiếu mã; nghi dữ liệu treo khi phiên LO đứng yên ~2 phút (nghỉ trưa thì không)"],
  ], [3400, 6238]),
  H2("7.2. Kịch bản lỗi với API thật (05/11/2026)"),
  TABLE(["Mã", "Tình huống", "Kết quả quan sát"], [
    ["TC1", "Sai mật khẩu", "Báo lỗi rõ ràng (IABERR202), không treo (0,4 s)"],
    ["TC2", "Mất kết nối (host không tồn tại)", "Thử lại 3 lần với backoff, rồi báo lỗi (14,3 s); bộ thu vẫn chạy"],
    ["TC3", "Token hỏng giữa chừng", "Tự đăng nhập lại và lấy đủ 30 mã (0,5 s)"],
    ["TC4", "Tham số sai (mã chỉ số không tồn tại)", "API trả danh sách rỗng; lưu 0 dòng, không treo. Sau rà soát, trạng thái nay báo lỗi \"0/30 mã\" thay vì OK"],
    ["TC5", "Thu 2 lần liên tiếp khi dữ liệu không đổi", "Lần 1 lưu 30 mã + 1 chỉ số; lần 2 lưu 0 (không lặp)"],
    ["TC6", "Ghi trạng thái cho dashboard", "Bảng collector_status cập nhật; dashboard hiện 🟢 OK / 🔴 Lỗi"],
    ["TC7", "Gọi dồn 10 request", "4,02 req/s < giới hạn 5 req/s"],
  ], [800, 3600, 5238]),
  P("**Bốn lỗi thật được phát hiện và đã sửa:** (1) z-score bằng NaN khi spread đứng yên, làm mất cảnh báo giãn spread; (2) client không tự đăng nhập lại khi HTTP 401 không kèm mã lỗi (TC3 thất bại trước khi sửa); (3) khi có nhiều phiên, lợi suất \"12 quan sát sau\" của snapshot cuối ngày bị ghép với sáng hôm sau, nay chỉ tính trong cùng phiên liên tục; (4) API trả rỗng vẫn được ghi trạng thái \"OK\". Ngoài ra, khi chạy thử trên Chrome đã phát hiện và sửa trục thời gian hiển thị theo định dạng 12 giờ (19:23 hiện thành 07:23).", { spacing: { before: 120, after: 100, line: 300 } }),
  H2("7.3. Đối chiếu dữ liệu với bảng giá NEO Invest"),
  P("Snapshot của bộ thu lúc 19:27:25 ngày 05/11/2026 được đối chiếu với bảng giá trên nền tảng NEO Invest (web, đọc trên Chrome) cho 30 mã × 10 trường (giá khớp, Bid1/Ask1 và khối lượng, Bid2, Ask3 và khối lượng, tổng khối lượng): **khớp 300/300 ô, lệch 0** (tái lập bằng scripts/crosscheck_board.py). Bảng giá này cùng nhà cung cấp với NEO API nên chỉ kiểm tra khâu thu và lưu, chưa phải nguồn độc lập; đối chiếu trong phiên với SSI FastConnect là hướng bổ sung (mục 9). Các chỉ báo được tính tay cho ACB: Bid1 = 20.550, Ask1 = 20.600 nên spread = 50 / 20.575 × 10⁴ = 24,30 bps, trùng giá trị hiển thị. Chỉ số VN30 do API trả (1.865,23; +0,17%; tăng 14/giảm 12/đứng 4) cũng khớp với chuỗi intraday (Hình 4, 348 điểm từ 09:00:55 đến 15:05:05)."),
  ...IMG("fig_vn30_intraday.png", 370, "Hình 4. VN30 trong phiên 05/11/2026 lấy từ NEO API (intradayMarketIndex)"),
  H2("7.4. Kết quả định lượng ban đầu (phiên 05/11/2026, cuối phiên)"),
  TABLE(["Chỉ báo (30 mã)", "Trung bình", "Trung vị", "Nhỏ nhất", "Lớn nhất"], [
    ["Spread (bps)", "22,76", "19,80", "7,36 (VJC)", "53,48 (GAS)"],
    ["Spread (bước giá)", "1,5", "1", "1 (25 mã)", "9 (VIC)"],
    ["Độ sâu 3 mức (tỷ đ)", "24,30", "14,64", "1,03", "109,50 (SHB)"],
    ["OBI", "+0,14", "+0,23", "−1,00 (TCX)", "+0,93 (SAB)"],
    ["Khối ngoại ròng (tỷ đ)", "−11,49", "−8,88", "−88,24", "+101,55"],
  ], [2638, 1750, 1750, 1750, 1750]),
  P("Kết quả cho phép đọc nhanh trạng thái cuối phiên: tổng độ sâu 3 mức của rổ là 729 tỷ đồng; khối ngoại bán ròng 344,8 tỷ đồng trên rổ; 18/30 mã nghiêng về phía mua trên sổ lệnh. Các giá trị OBI cực đoan (TCX = −1,00) xảy ra khi một phía gần như trống, và cần được đọc cùng độ sâu. Kết quả nhiều phiên được trình bày ở mục 7.6.", { spacing: { before: 120, after: 100, line: 300 } }),
  ...IMG("fig_dashboard_error.jpg", 400, "Hình 5. Trạng thái lỗi: bộ thu không gọi được NEO API → khung đỏ, chỉ báo đánh dấu dữ liệu cũ (thử trên bản sao CSDL)"),
  H2("7.5. Trượt giá ước tính và room ngoại (số liệu cuối phiên 05/11/2026)"),
  TABLE(["Kịch bản lệnh", "Trượt giá trung vị", "Cao nhất", "Số mã không khớp hết trong 3 mức"], [
    ["Mua 1 tỷ đồng", "20,1 bps (~2,0 triệu đ)", "47,8 bps (GAS)", "5/30: SAB 12%, LPB 37%, MCH 44%, GAS 48%, BID 58%"],
    ["Bán 1 tỷ đồng", "11,7 bps (~1,2 triệu đ)", "68,3 bps (SSB)", "4/30: TCX 1%, SSB 33%, MCH 59%, VRE 98%"],
    ["Mua 5 tỷ đồng", "29,9 bps (~15 triệu đ)", "72,2 bps (VIB)", "16/30"],
  ], [1900, 2300, 1700, 3738]),
  P("Kết quả cho thấy độ sâu **hiển thị** của sổ lệnh VN30 cuối phiên khá mỏng so với một lệnh vài tỷ đồng: với lệnh mua 5 tỷ, hơn nửa rổ không khớp hết trong 3 mức giá, nên trượt giá thực tế còn lớn hơn số ước tính. Hai phía sổ lệnh cũng **bất đối xứng**: TCX chỉ khớp được 1% lệnh bán 1 tỷ, nhất quán với OBI = −1,00 ở mục 7.4. Về room ngoại, 28/30 mã có dữ liệu hợp lệ, trung vị 32,0% đã dùng. **MBB (95,4%) và TCB (92,1%) gần chạm trần**, VIB và CTG khoảng 82%; thấp nhất là SSB (2,9%) và BSR (3,1%). Với các mã gần hết room, giao dịch mua ròng của khối ngoại bị giới hạn, nên chỉ báo khối ngoại ròng cần được đọc cùng room.", { spacing: { before: 120, after: 100, line: 300 } }),
  ...IMG("fig_dashboard_slippage_room.jpg", 410, "Hình 6. Trượt giá ước tính cho lệnh mua 1 tỷ đồng (ô đỏ: không khớp hết trong 3 mức) và room ngoại đã dùng (vạch đỏ 95%), trạng thái LO cuối ngày 13/11/2026"),
  H2("7.6. Kiểm chứng OBI và tần suất cảnh báo trên 5 phiên (06–13/11/2026)"),
  P("Dữ liệu: 278.863 quan sát phiên LO của 30 mã. Kiểm chứng chạy bằng scripts/analyze_sessions.py (kết quả lưu ở report/assets/analysis_5sessions.txt) và bằng chính mục kiểm chứng trên dashboard (Hình 7); hai nơi cho cùng số liệu."),
  TABLE(["Mẫu", "Số quan sát", "Tương quan OBI–lợi suất", "Tỷ lệ đúng hướng"], [
    ["Train (70% đầu theo thời gian)", "192.685", "0,137", "57,2%"],
    ["**Test (30% sau, ngoài mẫu)**", "**82.578**", "**0,181**", "**58,6%**"],
    ["Từng phiên: 06 / 09 / 10 / 11 / 13", "51.952–58.728", "0,136 / 0,153 / 0,168 / 0,188 / 0,186", "58,4 / 52,2 / 59,8 / 59,9 / 57,7%"],
    ["Mẫu không chồng lấn (1/12 quan sát)", "23.002", "0,151", "57,7%"],
    ["Test, tầm h = 6 / h = 60 quan sát", "—", "0,164 / 0,197", "59,4% / 58,4%"],
  ], [3100, 1500, 2600, 2438]),
  P("**Đọc kết quả.** Quan hệ cùng chiều giữa OBI và lợi suất giá giữa ngắn hạn **ổn định**: tương quan dương ở cả 5 phiên (0,14–0,19), tỷ lệ đúng hướng trên 50% ở 5/5 phiên (thấp nhất 52,2% ngày 09/11), và tập test không kém tập train. Các cửa sổ 12 quan sát chồng lên nhau nên báo cáo **không** tính p-value trên số quan sát thô; mẫu không chồng lấn cho kết quả gần như cũ (57,7%). **Giới hạn:** (1) tỷ lệ đúng hướng chỉ tính trên 35,5% quan sát có giá giữa thay đổi (32,4% ở tập test), so với mức ngẫu nhiên 49,7% tính từ tần suất dấu; (2) một phần quan hệ mang tính cơ học, vì phía sổ lệnh mỏng dễ bị khớp hết làm giá giữa dịch về phía đó; (3) 5 phiên cùng một giai đoạn thị trường; (4) spread trung vị ~20 bps lớn hơn biến động 1 phút, nên đây là thông tin về **áp lực tức thời** chứ không phải chiến lược có lời.", { spacing: { before: 120, after: 100, line: 300 } }),
  TABLE(["Điểm rủi ro tại t → chi phí sau h quan sát (tập test)", "Spearman", "Nhóm 20% điểm thấp nhất → cao nhất"], [
    ["Spread sau 12 qs (~1 phút) / mức thường của mã", "0,053", "×1,05 → 1,07 → 1,10 → 1,11 → ×1,15"],
    ["   chỉ lúc spread hiện tại = 1 bước giá", "—", "×1,03 → 1,04 → 1,05 → 1,03 → ×1,03 (phẳng)"],
    ["Trượt giá mua+bán 1 tỷ sau 12 qs / mức thường", "0,120", "×1,02 → 1,07 → 1,12 → 1,14 → ×1,18"],
    ["   chỉ lúc spread hiện tại = 1 bước giá", "—", "×1,02 → 1,05 → 1,10 → 1,11 → ×1,14"],
    ["Trượt giá sau 60 qs (~6 phút) / mức thường", "0,035", "×1,06 → 1,08 → 1,12 → 1,11 → ×1,11"],
    ["Mốc 1: spread hiện tại tính bằng bước giá (spread / trượt giá sau 12 qs)", "0,152 / 0,135", "—"],
    ["Mốc 2: chi phí hiện tại / mức thường (spread / trượt giá sau 12 qs)", "**0,763 / 0,754**", "—"],
    ["Cột \"Spread / mức thường\" trên dashboard (spread / trượt giá sau 12 qs)", "0,747 / 0,371", "—"],
  ], [4000, 1500, 4138]),
  P("**Điểm rủi ro có báo trước chi phí giao dịch không?** Mức thường là trung vị của chính mã trên 70% dữ liệu đầu. Điểm rủi ro cao đi kèm trượt giá ~1 phút sau cao hơn, tăng gần đơn điệu theo nhóm, kể cả khi spread hiện tại đang chặt 1 bước giá (thành phần độ sâu có đóng góp); riêng với spread thì nhóm này gần như phẳng. Quan hệ **yếu** (Spearman 0,05–0,12), gần như mất sau ~6 phút, và **thua cả hai mốc đơn giản**: spread tính bằng bước giá (0,135–0,152) và nhất là chi phí hiện tại so với mức thường (0,75–0,76) vì chi phí rất bền. Lý do: điểm rủi ro đo độ **lệch so với 60 quan sát gần nhất**, không đo **mức** chi phí; nó là chỉ báo *mức bất thường hiện tại*, không phải dự báo (công thức giữ nguyên, không sửa sau khi xem tập test). Dashboard thêm lựa chọn xếp hạng **Spread / mức thường** (mức thường = trung vị LO các ngày trước): so cùng mục tiêu, cột này hơn điểm rủi ro nhưng kém mốc 2 về trượt giá vì không dùng độ sâu; khả năng báo trước chủ yếu do spread rất bền.", { spacing: { before: 120, after: 100, line: 300 } }),
  TABLE(["Ngưỡng cảnh báo (tập test, 30% sau)", "Spread giãn", "Sổ lệnh mỏng", "Áp lực mua / bán", "Ít nhất 1"], [
    ["|z| > 2, đơn lẻ (ban đầu)", "5,7%", "5,9%", "6,6% / 7,0%", "**19,8%**"],
    ["|z| > 3, đơn lẻ", "2,8%", "1,8%", "2,1% / 2,3%", "7,3%"],
    ["|z| > 2, kéo dài ≥ 3 qs", "3,2%", "3,8%", "4,3% / 4,5%", "12,6%"],
    ["**|z| > 3, kéo dài ≥ 3 qs (chọn trên train)**", "**1,1%**", "**0,8%**", "**0,9% / 1,0%**", "**3,2%**"],
  ], [3300, 1300, 1400, 1900, 1738]),
  P("Tần suất trên tập test sát với tập train (gộp 3,2% so với 3,0%) và ổn định theo ngày (2,9–3,4%): trung bình khoảng 1 trong 30 mã bị gắn cờ thay vì ~6. Ngưỡng này mới là **ngân sách tần suất**; chưa kiểm chứng cảnh báo có đi trước chi phí cao hơn hay không (hướng phát triển). Các cú giãn spread chỉ kéo dài 1 snapshot bị lọc như nhiễu.", { spacing: { before: 120, after: 100, line: 300 } }),
  ...IMG("fig_dashboard_timeseries.jpg", 300, "Hình 7. Diễn biến ACB phiên 13/11/2026 và mục kiểm chứng ngoài mẫu trên 5 phiên (đỉnh spread lúc 14:32–14:38 thuộc phiên ATC)"),

  H1("8. Hạn chế và sử dụng có trách nhiệm"),
  B("**Dữ liệu:** chỉ có 3 mức giá; snapshot 5 giây nên bỏ sót biến động nhanh hơn; lệnh trên sổ có thể bị hủy trước khi khớp (spoofing); trong ATO/ATC sổ lệnh không liên tục, spread có thể vọt lên hàng trăm bps (Hình 7), nên kiểm chứng và thống kê cảnh báo chỉ dùng phiên LO. Mới có 5 phiên (thiếu 12/11) trong cùng một giai đoạn thị trường."),
  B("**Mô hình:** z-score giả định phân phối ổn định trong cửa sổ trượt; cửa sổ nối liền qua nghỉ trưa và qua đêm; phân phối spread rời rạc (theo bước giá) và đuôi dày, nên ngưỡng theo σ chỉ là xấp xỉ; vì vậy ngưỡng được hiệu chỉnh trên dữ liệu (mục 5.2)."),
  B("**Trượt giá ước tính:** giả định sổ lệnh đứng yên trong lúc khớp, bỏ qua lô 100 cp, phí và thuế; chỉ thấy 3 mức giá nên với lệnh lớn đây là cận dưới."),
  B("**Rủi ro diễn giải:** OBI dương không có nghĩa giá sẽ tăng; điểm rủi ro cao không có nghĩa chi phí chắc chắn tăng (quan hệ yếu, mục 7.6); tương quan, nếu có, có thể không ổn định. Sản phẩm không dùng để tự động mua/bán."),
  B("**Bảo mật và quyền riêng tư:** tài khoản và mật khẩu chỉ nằm trong .env (đã thêm vào .gitignore, không có trong repo; đã quét repo không thấy thông tin xác thực); token không bao giờ được in ra; repo để private; NEO API chỉ nhận kết nối từ IP đã khai báo. Sản phẩm không đọc dữ liệu tài khoản hay danh mục cá nhân."),
  B("**Giao dịch:** dự án **không gọi** API đặt, sửa hay hủy lệnh. VPBankS cho biết NEO API chưa có môi trường thử nghiệm riêng và lệnh qua API là lệnh thật."),
  B("**Vận hành:** IP mạng nhà là IP động; khi IP đổi, API trả 401 và bộ thu ghi rõ IP hiện tại vào log. Muốn chạy ổn định nhiều phiên nên dùng máy chủ có IP tĩnh."),

  H1("9. Hướng phát triển"),
  B("Viết bộ giải mã khung nhị phân của WebSocket stockInfo để chuyển bộ thu từ REST 5 giây sang stream gần thời gian thực; thêm Kyle's lambda và so trượt giá ước tính với trượt giá thực tế."),
  B("Xếp hạng theo chi phí hiện tại so với mức thường của từng mã (dự báo chi phí tốt hơn điểm rủi ro, mục 7.6) và kiểm chứng trên dữ liệu mới; ngưỡng cảnh báo riêng theo phân vị của từng mã."),
  B("Thu thêm đến ≥ 10 phiên rồi chạy lại scripts/analyze_sessions.py; kiểm định hoán vị cho OBI; đối chiếu trong phiên với SSI FastConnect."),

  H1("10. Kết luận"),
  P("Sản phẩm biến dữ liệu sổ lệnh thô từ NEO API thành câu trả lời trực tiếp cho nhà đầu tư cá nhân: mã nào lúc này đắt hay rẻ để giao dịch, sổ lệnh dày hay mỏng, và áp lực đang nghiêng về phía nào, với mức bình thường được đo theo lịch sử của chính từng mã. NEO API là nguồn dữ liệu cốt lõi, chuỗi xử lý có thể tái lập, và chất lượng dữ liệu được kiểm chứng (khớp 300/300 ô với bảng giá). Trên 5 phiên, OBI liên hệ ổn định với biến động giá giữa ~1 phút sau (đúng hướng 58,6% ngoài mẫu, > 50% ở cả 5 phiên); điểm rủi ro báo trước chi phí yếu; ngưỡng cảnh báo hiệu chỉnh giảm tỷ lệ gắn cờ từ ~20% xuống 3,2%. **Bài học tài chính:** spread theo bps không so sánh được giữa các mã vì bước giá; phải chuẩn hóa theo bước giá hoặc theo lịch sử của từng mã. **Bài học kỹ thuật:** tài liệu API có thể khác thực tế, nên mọi giả định cần được kiểm thử với API thật."),

  new Paragraph({ heading: HeadingLevel.HEADING_1, pageBreakBefore: true, children: [new TextRun("Phụ lục")] }),
  H2("A. Cấu trúc mã nguồn"),
  ...["neo-liquidity-radar/", "├── README.md, requirements.txt, .env.example, .gitignore", "├── src/neo_api/client.py      kết nối, xác thực, giới hạn tần suất",
    "├── src/data/collector.py      vòng thu dữ liệu", "├── src/data/store.py          chuẩn hóa, SQLite, trạng thái", "├── src/finance/indicators.py  chỉ báo, z-score, cảnh báo, kiểm chứng",
    "├── src/app/dashboard.py       giao diện Streamlit", "├── tests/                     19 kiểm thử pytest (không gọi mạng)", "├── scripts/                   kiểm tra kết nối, phân tích 5 phiên",
    "├── data_sample/               phản hồi API thật (JSON)", "├── docs/neo_api_notes.md     ghi chú kỹ thuật NEO API", "└── report/                    báo cáo, hình, dữ liệu đối chiếu"].map(CODE),
  SP(),
  H2("B. Lệnh chạy nhanh"),
  ...["python -m pip install -r requirements.txt", "python scripts/test_neo_login.py        # kiểm tra kết nối",
    "python -m src.data.collector            # thu dữ liệu (8:55–15:05, T2–T6)", "streamlit run src/app/dashboard.py      # giao diện",
    "python -m pytest -q                     # kiểm thử"].map(CODE),
  SP(),
  H2("C. Tài liệu tham khảo"),
  B("VPBankS. NEO API Docs (Introduction, Overview, Authentication, Stock detail, Market stream). neoinvest.vpbanks.com.vn/neo-openapi/docs, truy cập 04–05/11/2026."),
  B("VPBankS. Thông báo ra mắt NEO API, 12/10/2026. vpbanks.com.vn/post/neo-invest-neo-api."),
  B("Roll, R. (1984). A simple implicit measure of the effective bid-ask spread. Journal of Finance, 39(4)."),
  B("Kyle, A. S. (1985). Continuous auctions and insider trading. Econometrica, 53(6)."),
  B("Amihud, Y., & Mendelson, H. (1986). Asset pricing and the bid-ask spread. Journal of Financial Economics, 17(2)."),
  B("Cont, R., Kukanov, A., & Stoikov, S. (2014). The price impact of order book events. Journal of Financial Econometrics, 12(1)."),
  H2("D. Liêm chính học thuật và sử dụng công cụ AI"),
  P("Sinh viên sử dụng trợ lý AI (Claude, Anthropic) để hỗ trợ đọc tài liệu API, lập trình, kiểm thử và biên tập báo cáo. Mọi số liệu trong báo cáo được lấy từ dữ liệu thật của NEO API do chương trình thu thập, kèm tệp đối chiếu (report/assets/board_neoinvest_20261105.csv, crosscheck.txt) và log kiểm thử. Sinh viên chịu trách nhiệm toàn bộ nội dung và có thể giải thích mã nguồn, công thức và các quyết định thiết kế. Sản phẩm không dùng mô hình ngôn ngữ để sinh nhận định thị trường."),
];

const doc = new Document({
  creator: "Lê Bảo Châu", title: "Báo cáo đồ án NEO API - Ra-đa Thanh khoản VN30",
  styles: {
    default: { document: { run: { font: FONT, size: 24 } } },
    paragraphStyles: [
      { id: "Heading1", name: "Heading 1", basedOn: "Normal", next: "Normal", quickFormat: true,
        run: { font: FONT, size: 30, bold: true, color: "1F3864" }, paragraph: { spacing: { before: 280, after: 120 }, keepNext: true, outlineLevel: 0 } },
      { id: "Heading2", name: "Heading 2", basedOn: "Normal", next: "Normal", quickFormat: true,
        run: { font: FONT, size: 26, bold: true, color: "2F5496" }, paragraph: { spacing: { before: 200, after: 80 }, keepNext: true, outlineLevel: 1 } },
    ],
  },
  numbering: { config: [
    { reference: "bul", levels: [{ level: 0, format: LevelFormat.BULLET, text: "•", alignment: AlignmentType.LEFT,
      style: { paragraph: { indent: { left: 500, hanging: 260 } } } }] },
    { reference: "num", levels: [{ level: 0, format: LevelFormat.DECIMAL, text: "%1.", alignment: AlignmentType.LEFT,
      style: { paragraph: { indent: { left: 500, hanging: 300 } } } }] },
  ] },
  sections: [{
    properties: { page: { size: { width: 11906, height: 16838 }, margin: { top: 1134, bottom: 1134, left: 1134, right: 1134 } } },
    footers: { default: new Footer({ children: [new Paragraph({ alignment: AlignmentType.CENTER,
      children: [new TextRun({ children: [PageNumber.CURRENT], size: 20 })] })] }) },
    children: [...cover, ...body],
  }],
});

const out = process.argv[2] || path.join(__dirname, "K244141660_LeBaoChau_BaoCao.docx");
Packer.toBuffer(doc).then((buf) => { fs.writeFileSync(out, buf); console.log("Đã tạo", out); });
