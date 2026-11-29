// Tạo báo cáo cuối kỳ (.docx). Chạy: node report/build_report.js [out.docx] [số trang mục lục .json]
// Mục lục và danh mục bảng/hình là tĩnh, số trang đọc từ report/assets/toc_pages.json.
const fs = require("fs");
const path = require("path");
const {
  Document, Packer, Paragraph, TextRun, HeadingLevel, AlignmentType, Table, TableRow, TableCell,
  WidthType, ShadingType, ImageRun, PageBreak, LevelFormat, Header, PageNumber, BorderStyle,
  TabStopType, Tab, NumberFormat, HorizontalPositionRelativeFrom, VerticalPositionRelativeFrom,
  TextWrappingType, ExternalHyperlink, FrameAnchorType, VerticalAlign,
} = require("docx");

const IMG_DIR = path.join(__dirname, "assets");
const FONT = "Times New Roman";
const W = 9071; // A4, lề trái 3 cm, phải 2 cm
const OUT = process.argv[2] || path.join(__dirname, "K244141660_LeBaoChau_BaoCao.docx");
const PAGES_FILE = process.argv[3] || path.join(__dirname, "assets", "toc_pages.json");
const PAGES = fs.existsSync(PAGES_FILE) ? JSON.parse(fs.readFileSync(PAGES_FILE, "utf8")) : {};
const GITHUB = "https://github.com/lebaochau060331-code/neo-liquidity-radar";
const BODY = 26; // 13 pt
const LINE = 276; // 1,15

function runs(text, opts = {}) {
  return text.split(/(\*\*[^*]+\*\*|\*[^*]+\*)/).filter(Boolean).map((t) => {
    if (t.startsWith("**")) return new TextRun({ text: t.slice(2, -2), bold: true, ...opts });
    if (t.startsWith("*") && t.length > 2) return new TextRun({ text: t.slice(1, -1), italics: true, ...opts });
    return new TextRun({ text: t, ...opts });
  });
}
const P = (t, o = {}) => new Paragraph({ children: runs(t), alignment: AlignmentType.JUSTIFIED,
  indent: { firstLine: 567 }, spacing: { after: 80, line: LINE }, ...o });
const PN = (t, o = {}) => P(t, { indent: { firstLine: 0 }, ...o });
const B = (t) => new Paragraph({ numbering: { reference: "bul", level: 0 }, children: runs(t),
  alignment: AlignmentType.JUSTIFIED, spacing: { after: 40, line: LINE } });

// ---- tiêu đề + danh mục ----
const headings = []; // {level, text}
const H1 = (t) => { headings.push({ level: 1, text: t }); return new Paragraph({ heading: HeadingLevel.HEADING_1, children: [new TextRun(t)] }); };
const H2 = (t) => { headings.push({ level: 2, text: t }); return new Paragraph({ heading: HeadingLevel.HEADING_2, children: [new TextRun(t)] }); };
const captions = []; // {kind, text}
let lastSec = 0; const cnt = { "Bảng": {}, "Hình": {} };
function capLabel(kind) { const c = cnt[kind]; c[lastSec] = (c[lastSec] || 0) + 1; return `${kind} ${lastSec}.${c[lastSec]}`; }
function SEC(n) { lastSec = n; }

const CAP_TAB = (t) => { const lab = capLabel("Bảng"); captions.push({ kind: "Bảng", text: `${lab}: ${t}` });
  return new Paragraph({ alignment: AlignmentType.CENTER, keepNext: true, spacing: { before: 120, after: 60 },
    children: [new TextRun({ text: `${lab}: ${t}`, bold: true, size: 24 })] }); };
const NOTE = (t) => new Paragraph({ children: runs(t, { italics: true, size: 22 }), spacing: { before: 40, after: 100 } });

const IMG_SIZE = {};
function imgSize(file) {
  if (IMG_SIZE[file]) return IMG_SIZE[file];
  const buf = fs.readFileSync(path.join(IMG_DIR, file));
  let w, h;
  if (file.endsWith(".png")) { w = buf.readUInt32BE(16); h = buf.readUInt32BE(20); }
  else { let i = 2; while (i < buf.length) { const m = buf[i + 1]; const len = buf.readUInt16BE(i + 2);
    if (m >= 0xc0 && m <= 0xc3) { h = buf.readUInt16BE(i + 5); w = buf.readUInt16BE(i + 7); break; } i += 2 + len; } }
  return (IMG_SIZE[file] = [w, h]);
}
function IMG(file, cm, caption) {
  const [w0, h0] = imgSize(file);
  const wpx = Math.round(cm / 2.54 * 96), hpx = Math.round(wpx * h0 / w0);
  const lab = capLabel("Hình"); captions.push({ kind: "Hình", text: `${lab}: ${caption}` });
  return [new Paragraph({ alignment: AlignmentType.CENTER, spacing: { before: 100, after: 40 }, keepNext: true,
    children: [new ImageRun({ type: file.endsWith(".png") ? "png" : "jpg", data: fs.readFileSync(path.join(IMG_DIR, file)),
      transformation: { width: wpx, height: hpx }, altText: { title: caption, description: caption, name: file } })] }),
  new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 140 },
    children: [new TextRun({ text: `${lab}: `, bold: true, size: 24 }), new TextRun({ text: caption, italics: true, size: 24 })] })];
}

// Bảng kiểu bài mẫu: đường kẻ ngang trên/dưới, không kẻ dọc
const thick = { style: BorderStyle.SINGLE, size: 12, color: "000000" };
const thin = { style: BorderStyle.SINGLE, size: 4, color: "000000" };
const hair = { style: BorderStyle.SINGLE, size: 2, color: "BFBFBF" };
const none = { style: BorderStyle.NONE, size: 0, color: "FFFFFF" };
function TABLE(head, rows, widths, opt = {}) {
  const total = widths.reduce((a, b) => a + b, 0);
  const n = rows.length;
  const cell = (t, i, r) => {
    const hd = r === -1;
    return new TableCell({
      width: { size: widths[i], type: WidthType.DXA }, verticalAlign: VerticalAlign.CENTER,
      borders: { left: none, right: none, top: hd ? thick : (r === 0 ? thin : hair), bottom: hd ? thin : (r === n - 1 ? thick : hair) },
      shading: hd ? { type: ShadingType.CLEAR, fill: "F2F2F2" } : undefined,
      margins: { top: 40, bottom: 40, left: 80, right: 80 },
      children: [new Paragraph({ alignment: (opt.right || []).includes(i) && !hd ? AlignmentType.RIGHT : AlignmentType.LEFT,
        children: runs(String(t), { size: 22, bold: hd || undefined }), spacing: { after: 0, line: 252 } })],
    });
  };
  return new Table({ width: { size: total, type: WidthType.DXA }, columnWidths: widths, alignment: AlignmentType.CENTER,
    rows: [new TableRow({ tableHeader: true, children: head.map((h, i) => cell(h, i, -1)) }),
      ...rows.map((r, ri) => new TableRow({ cantSplit: true, children: r.map((c, i) => cell(c, i, ri)) }))] });
}
const SP = (a = 80) => new Paragraph({ children: [], spacing: { after: a } });
const CODE = (t) => new Paragraph({ children: [new TextRun({ text: t, font: "Consolas", size: 19 })],
  shading: { type: ShadingType.CLEAR, fill: "F2F2F2" }, spacing: { after: 0, line: 252 }, indent: { left: 284 } });
const LINK = (url, text) => new ExternalHyperlink({ link: url, children: [new TextRun({ text: text || url, style: "Hyperlink" })] });
const VIDEO = () => new TextRun({ text: "[Chèn đường dẫn video demo tại đây]", shading: { type: ShadingType.CLEAR, fill: "FFFF00" }, bold: true });

// ================= NỘI DUNG CHÍNH =================
const body = [];
const add = (...x) => x.forEach((e) => (Array.isArray(e) ? body.push(...e) : body.push(e)));

SEC(1);
add(H1("1. TÓM TẮT ĐIỀU HÀNH"),
  P("**Vấn đề và người dùng.** Nhà đầu tư cá nhân giao dịch cổ phiếu VN30 thường đặt lệnh chỉ dựa vào giá, không thấy chi phí ẩn (chênh lệch mua–bán), độ sâu sổ lệnh và phía đang chiếm ưu thế, nên dễ bị trượt giá hoặc vào lệnh ngược áp lực ngắn hạn."),
  P("**Giải pháp.** *Ra-đa Thanh khoản & Áp lực Cung–Cầu VN30* gồm bộ thu dữ liệu gọi NEO API (nhóm Cổ phiếu và Thị trường) mỗi 5 giây, lưu sổ lệnh 3 mức giá của 30 mã, chỉ số VN30 và trạng thái phiên vào SQLite; lớp tài chính tính spread (bps và số bước giá), độ sâu, mất cân bằng sổ lệnh (OBI), khối ngoại ròng, trượt giá ước tính và room ngoại; mỗi chỉ báo được chuẩn hóa bằng **z-score trượt theo lịch sử của chính mã đó** để xếp hạng rủi ro thanh khoản và cảnh báo. Giao diện web (FastAPI chỉ đọc + React) có 8 tab, bộ lọc và chức năng phát lại phiên theo từng phút."),
  P("**Kết quả chính.** Đã thu 7 phiên thật (5 phiên 06–13/11/2026 dùng để xây và kiểm chứng phương pháp, 2 phiên 16 và 18/11 làm phép thử tiến), 422.075 snapshot, không có khoảng trống quá 7 giây trong phiên. Dữ liệu khớp **300/300 ô** khi đối chiếu với bảng giá NEO Invest; **25/25 kiểm thử tự động** và 7 kịch bản lỗi với API thật đều đạt. 87,6% quan sát có spread đúng 1 bước giá, nên sản phẩm so sánh mỗi mã với chính nó thay vì so spread bps giữa các mã. Ngoài mẫu, OBI đúng hướng với biến động giá giữa ~1 phút sau ở **58,6%** số lần (tương quan 0,18), trên 50% ở cả 5/5 phiên. Ngưỡng cảnh báo hiệu chỉnh trên dữ liệu (|z| > 3 kéo dài ≥ 3 quan sát) gắn cờ **2,5%** quan sát thay vì 17,1%. Cảnh báo phản ánh chi phí **đang** cao, không dự báo chi phí sẽ tăng; đây là công cụ phân tích học thuật, không phải khuyến nghị đầu tư."),
  new Paragraph({ spacing: { after: 40, line: LINE }, children: [new TextRun({ text: "Mã nguồn: ", bold: true }), LINK(GITHUB)] }),
  new Paragraph({ spacing: { after: 80, line: LINE }, children: [new TextRun({ text: "Video demo: ", bold: true }), VIDEO()] }),
);

SEC(2);
add(H1("2. VẤN ĐỀ VÀ NHU CẦU NGƯỜI DÙNG"),
  P("**Bối cảnh.** Thanh khoản cổ phiếu Việt Nam phân hóa mạnh giữa các mã và thay đổi trong ngày. Bảng giá truyền thống có hàng chục cột số nhưng không trả lời trực tiếp hai câu hỏi trước khi đặt lệnh: (1) vào/ra lệnh **lúc này** có tốn kém không và (2) áp lực ngắn hạn đang nghiêng về phía nào."),
  P("**Khó khăn hiện tại.** Nhà đầu tư phải tự nhẩm chênh lệch giá và so khối lượng các mức giá, gần như không thể làm cùng lúc cho 30 mã, và không biết mức spread hay độ sâu \"bình thường\" của từng mã. Ví dụ, spread 46 bps là bình thường với SHB (giá ~10.900 đ, đúng 1 bước giá) nhưng rất bất thường với VCB."),
  P("**Đối tượng và giá trị kỳ vọng.** Người dùng chính là nhà đầu tư cá nhân giao dịch VN30. Sản phẩm tự tổng hợp sổ lệnh cả rổ thành chỉ báo có ý nghĩa kinh tế, xếp hạng mã theo rủi ro thanh khoản, cảnh báo khi trạng thái lệch khỏi lịch sử của chính mã đó và giải thích phương pháp cùng giới hạn; không đưa khuyến nghị mua/bán và không gửi lệnh (Bảng 2.1)."),
  CAP_TAB("Nhu cầu người dùng và chức năng đáp ứng"),
  TABLE(["Nhu cầu người dùng", "Đáp ứng trong sản phẩm"], [
    ["Biết chi phí giao dịch tức thời", "Spread (bps) và spread (số bước giá) từng mã, trung vị toàn rổ"],
    ["Biết lệnh lớn có bị trượt giá không", "Độ sâu 3 mức (tỷ đ); trượt giá ước tính cho lệnh X tỷ đ và % khớp được"],
    ["Biết áp lực mua/bán ngắn hạn", "OBI ∈ [−1; 1] theo mã và diễn biến trong phiên"],
    ["Phát hiện trạng thái bất thường", "z-score trượt, điểm rủi ro, bảng cảnh báo, thông báo cho mã theo dõi ★"],
    ["Biết khối ngoại còn mua thêm được không", "Khối ngoại ròng, room ngoại đã dùng (%), cảnh báo mã gần hết room"],
    ["Tin được số liệu", "Giờ cập nhật, trạng thái dữ liệu và kết nối NEO API, tab Dữ liệu, tab Phương pháp"],
  ], [3500, 5571]),
);

SEC(3);
add(H1("3. THIẾT KẾ SẢN PHẨM"),
  H2("3.1. Kiến trúc và luồng dữ liệu"),
  P("Kiến trúc bám đúng chuỗi xử lý tối thiểu của đề: NEO API → Thu thập → Chuẩn hóa/Lưu trữ → Logic tài chính → Phân tích → Giao diện → Người dùng (Hình 3.1). Backend FastAPI mở cơ sở dữ liệu ở **chế độ chỉ đọc** và trả số liệu qua 6 API JSON; frontend React đã build sẵn và được backend phục vụ luôn. Vì giao diện không gọi NEO API, người chấm chạy được trên máy bất kỳ mà không cần tài khoản hay IP đã đăng ký, và giao diện không tranh chấp với bộ thu đang ghi dữ liệu."),
  IMG("fig_architecture.png", 15.5, "Sơ đồ kiến trúc và vai trò từng thành phần"),
  H2("3.2. Chức năng chính và lựa chọn công nghệ"),
  CAP_TAB("Thành phần, nhiệm vụ và lý do lựa chọn công nghệ"),
  TABLE(["Thành phần", "Nhiệm vụ", "Công nghệ và lý do"], [
    ["src/neo_api/client.py", "Đăng nhập JWT, tự làm mới token, giới hạn tần suất, thử lại, báo lỗi IP", "requests: đơn giản, ổn định; không dùng SDK không chính thức"],
    ["src/data/collector.py", "Vòng thu 5 giây/lần trong 8:55–15:05 (T2–T6), ghi log, báo lỗi khi thiếu mã hoặc dữ liệu đứng yên", "REST: 1 request lấy cả 30 mã (WebSocket trả nhị phân chưa giải mã, mục 4.1)"],
    ["src/data/store.py", "Ép kiểu, gắn giờ VN, loại bản ghi lặp/bất thường, lưu SQLite", "SQLite: một tệp, không cần server, dễ nộp và tái lập"],
    ["src/finance/indicators.py", "Công thức tài chính, z-score, điểm rủi ro, cảnh báo, kiểm chứng", "pandas vector hóa, kiểm thử bằng pytest"],
    ["backend/ (radar.py, main.py)", "Gói số liệu cả phiên theo phút, tính lại cảnh báo theo tham số người dùng; 6 API chỉ đọc", "FastAPI: nhẹ, tự sinh tài liệu /docs, dễ kiểm thử"],
    ["frontend/src/", "8 tab, bộ lọc, phát lại phiên, theo dõi mã, xuất CSV, sáng/tối", "React + TypeScript + Vite; biểu đồ SVG tự vẽ"],
  ], [2450, 3600, 3021]),
  P("**Luồng sử dụng.** Người dùng mở giao diện, xem trạng thái dữ liệu/kết nối, các chỉ số tổng hợp, bản đồ spread so với mức thường, bảng xếp hạng và cảnh báo; trước khi đặt lệnh xem trượt giá ước tính và so sánh khớp một lần với chia lệnh; sau đó chọn một mã để xem sổ lệnh 3 mức và diễn biến trong phiên. Thanh phát lại cho xem toàn bộ trạng thái tại một phút bất kỳ.", { spacing: { before: 100, after: 80, line: LINE } }),
);

SEC(4);
add(H1("4. DỮ LIỆU NEO API"),
  H2("4.1. Endpoint, tần suất và giới hạn"),
  CAP_TAB("Các endpoint NEO API được sử dụng"),
  TABLE(["Nhóm", "Endpoint", "Dùng để", "Tần suất"], [
    ["Xác thực", "POST /auth/token", "Lấy JWT (thực tế hết hạn sau 8 giờ)", "Khi khởi động / gặp 401"],
    ["Cổ phiếu", "GET /stock/stockDetailByIndex?indexCode=VN30", "Sổ lệnh 3 mức, khớp lệnh, khối ngoại 30 mã", "5 giây"],
    ["Thị trường", "GET /market/marketIndexDetail?indexCode=VN30", "Giá trị chỉ số, độ rộng thị trường", "5 giây"],
    ["Thị trường", "GET /market/marketStatus?marketCode=HOSE", "Trạng thái phiên (ATO/LO/ATC/C)", "5 giây"],
    ["Thị trường", "GET /market/intradayMarketIndex?indexCode=VN30", "Chuỗi chỉ số trong phiên (Hình 7.1)", "Theo yêu cầu"],
  ], [1150, 3550, 2771, 1600]),
  P("Sản phẩm dùng **hai nhóm API có quan hệ trực tiếp với bài toán**, đáp ứng mức sử dụng tối thiểu của đề. Mỗi vòng gọi 3 request trong 5 giây (~0,6 req/s), thấp hơn nhiều giới hạn 5 req/s; client còn có khóa 0,25 giây giữa hai request (đo được 4,02 req/s khi gọi dồn).", { spacing: { before: 100, after: 80, line: LINE } }),
  P("**WebSocket.** Tài liệu ghi địa chỉ ws://, nhưng thực tế phải dùng wss://. Thử trong phiên LO ngày 16/11/2026: máy chủ không trả thông điệp xác thực, nhưng sau khi đăng ký kênh thì marketSession, marketInfo (~5 giây) và stockInfo (~1–3 giây/mã) đều đẩy dữ liệu. Dữ liệu là **khung nhị phân** (dạng Avro) chứ không phải JSON như tài liệu, nên REST vẫn là kênh chính (log: docs/ws_test_20261116.log)."),
  P("**Sai khác giữa tài liệu và thực tế (đã kiểm chứng):** header x-devicetype bắt buộc thuộc {ios, android, chrome, opera, firefox, edge}, sai sẽ lỗi 400; Cloudflare chặn User-Agent mặc định của Python (error 1010); token hết hạn sau 28.800 giây chứ không phải 10.800 giây, nên code đọc expires_in; token hỏng trả HTTP 401 không kèm mã lỗi, còn IP chưa đăng ký trả NEOINP000401; IP whitelist chỉ nhận IP công khai."),
  H2("4.2. Lưu trữ và làm sạch dữ liệu"),
  P("Mỗi snapshot được gắn **giờ nhận tại client theo Asia/Ho_Chi_Minh (UTC+7, ISO 8601)** vì dữ liệu cổ phiếu không kèm dấu thời gian. Quy tắc làm sạch:"),
  B("Giá Bid1/Ask1 trả về dạng chuỗi (\"20550.0\") hoặc \"ATO\"/\"ATC\": hàm to_num ép sang số, giá trị không hợp lệ thành NaN, không đoán giá trị."),
  B("Sổ lệnh thiếu Bid1/Ask1 hoặc giá chéo (Ask1 ≤ Bid1) cho chỉ báo = NaN; thông điệp thiếu mã chứng khoán bị bỏ qua."),
  B("Bản ghi không đổi so với lần trước của cùng mã (ví dụ giờ nghỉ trưa) không lưu lặp; khóa chính (symbol, ts) chặn trùng lặp."),
  B("Room ngoại bất thường để trống: ngày 05/11, GVR có room còn lại âm (−21.803.296 cp), MWG thiếu room; chỉ tính khi 0 ≤ room còn lại ≤ tổng room."),
  B("Lỗi mạng thử lại theo backoff 2–4–8 giây; lỗi ghi vào collector.log và bảng collector_status để giao diện hiển thị."),
  H2("4.3. Từ điển dữ liệu"),
  CAP_TAB("Từ điển dữ liệu bảng stock_snap"),
  TABLE(["Cột", "Trường NEO API", "Ý nghĩa / đơn vị"], [
    ["ts", "(giờ nhận)", "Thời điểm snapshot, +07:00"],
    ["session", "marketStatus", "PRE / ATO / LO / L (nghỉ trưa) / ATC / PT / C"],
    ["bid1..3, bidv1..3", "bidPrice1..3, bidVol1..3", "Giá (đ) và khối lượng (cp) 3 mức mua"],
    ["ask1..3, askv1..3", "askPrice1..3, askVol1..3", "Giá (đ) và khối lượng (cp) 3 mức bán"],
    ["ref, ceil, floor, close", "refPrice, ceilingPrice, floorPrice, closePrice", "Giá tham chiếu, trần, sàn, khớp gần nhất (đ)"],
    ["total_vol, total_val", "totalTradingVolume, totalTradingValue", "Tổng KL (cp), GT (đ) khớp trong phiên"],
    ["f_buy_val, f_sell_val", "foreignBuyValue, foreignSellValue", "Giá trị mua/bán của khối ngoại (đ)"],
    ["f_remain, f_room", "foreignRemain, foreignRoom", "Room ngoại còn lại / tổng room (cp)"],
  ], [2400, 3650, 3021]),
  NOTE("Bảng index_snap lưu giá trị VN30, % thay đổi, tổng KL/GT, số mã tăng/giảm/đứng/trần/sàn; bảng collector_status lưu trạng thái kết nối gần nhất; mẫu phản hồi API thật nằm trong data_sample/."),
);

SEC(5);
add(H1("5. PHƯƠNG PHÁP TÀI CHÍNH VÀ PHÂN TÍCH"),
  H2("5.1. Chỉ báo vi cấu trúc"),
  CAP_TAB("Công thức và ý nghĩa các chỉ báo"),
  TABLE(["Chỉ báo", "Công thức", "Ý nghĩa tài chính"], [
    ["Giá giữa", "Mid = (Bid1 + Ask1) / 2", "Ước lượng giá \"công bằng\" tức thời"],
    ["Spread (bps)", "(Ask1 − Bid1) / Mid × 10.000", "Chi phí vòng mua–bán tức thời (Roll, 1984; Amihud & Mendelson, 1986)"],
    ["Spread (bước giá)", "(Ask1 − Bid1) / bước giá HOSE (10/50/100 đ)", "1 = chặt nhất có thể; > 1 = giãn thật sự"],
    ["Độ sâu", "Σ giá × KL tại 3 mức mua và 3 mức bán (tỷ đ)", "Khả năng hấp thụ lệnh lớn (Kyle, 1985)"],
    ["OBI", "(ΣKL mua − ΣKL bán) / (ΣKL mua + ΣKL bán)", "Áp lực cung–cầu trên sổ lệnh (Cont và cộng sự, 2014)"],
    ["Khối ngoại ròng", "GT mua NN − GT bán NN (tỷ đ)", "Dòng tiền nhà đầu tư nước ngoài"],
    ["Trượt giá ước tính", "Quét Ask1→Ask3 (mua) hoặc Bid1→Bid3 (bán) cho lệnh X tỷ đ; (giá TB / Mid − 1) × 10.000", "Chi phí tác động giá của một lệnh cụ thể; khớp < 100% nghĩa là vượt độ sâu hiển thị (cận dưới)"],
    ["Room ngoại đã dùng", "1 − room còn lại / tổng room", "Gần 100%: khối ngoại gần như không mua thêm được"],
  ], [1800, 3600, 3671]),
  H2("5.2. Chuẩn hóa, điểm rủi ro và ngưỡng cảnh báo"),
  P("Mỗi chỉ báo được chuẩn hóa **theo lịch sử của chính mã đó**: z = (x_t − trung bình) / độ lệch chuẩn, tính trên N quan sát **trước thời điểm t** (mặc định N = 60, tối thiểu 20) và **chỉ trên phiên khớp lệnh liên tục (LO)**, vì sổ lệnh ATO/ATC không liên tục. Vì chỉ lưu dòng có thay đổi, 60 quan sát kéo dài trung vị 6,4 phút. Cửa sổ được dịch một bước (shift(1)) để **không nhìn trước dữ liệu tương lai**, có kiểm thử tự động. **Điểm rủi ro thanh khoản** = z(spread theo bước giá) − z(độ sâu): điểm cao nghĩa là spread giãn và/hoặc sổ lệnh mỏng hơn bình thường của chính mã."),
  P("**Ngưỡng cảnh báo có cơ sở thống kê.** Có 4 loại cảnh báo: spread giãn (z > c), sổ lệnh mỏng (z < −c), áp lực mua (z_OBI > c) và áp lực bán (z_OBI < −c). Với phân phối chuẩn, |z| > 2 một phía chỉ ứng với ~2,3% quan sát, nhưng dữ liệu thật có đuôi dày nên gộp lại 17,1% quan sát bị gắn cờ, quá dày để dùng. Vì vậy (c, k) được chọn trên 70% dữ liệu đầu theo quy tắc đặt trước (k nhỏ nhất rồi c thấp nhất sao cho mỗi loại ≤ 1,5% và gộp ≤ 4%), được **c = 3, k = 3**: chỉ cảnh báo khi |z| > 3 kéo dài ≥ 3 quan sát liên tiếp, không nối qua nghỉ trưa. Người dùng chỉnh được cả c và k."),
  P("**Trường hợp biên.** Spread thường đứng yên 1 bước giá nên độ lệch chuẩn bằng 0. Để z = NaN thì không bao giờ cảnh báo được cú giãn spread, còn sàn quá nhỏ thì 1 → 2 bước đã cho z = 10. Do đó z_spread tính trên số bước giá với sàn độ lệch chuẩn 0,5 bước (1 → 2 bước cho z = 2, không cảnh báo; 1 → 3 bước cho z = 4), z chặn trong [−10; 10]."),
  H2("5.3. Vì sao so sánh theo lịch sử từng mã"),
  P("Mặt cắt VN30 cuối phiên LO 13/11/2026 (Hình 5.1) cho thấy 23/30 mã có spread đúng 1 bước giá, nên spread bps chủ yếu do tỷ lệ bước giá/giá quyết định: SHB có spread 46,0 bps dù sổ lệnh sâu nhất rổ (104,4 tỷ đ), còn VIC chỉ 4,1 bps với độ sâu 3,5 tỷ đ. Spread bps gần như không tương quan với độ sâu (+0,02), trong khi spread theo bước giá tương quan −0,28 (sổ lệnh mỏng thì spread giãn). Trên toàn bộ quan sát LO của 5 phiên, 87,6% có spread đúng 1 bước giá. Vì vậy sản phẩm không xếp hạng bằng spread bps thô mà dùng z-score theo từng mã và cột bước giá."),
  IMG("fig_cross_section.png", 13, "OBI và spread của 30 mã VN30, cuối phiên LO 13/11/2026 (kích thước điểm = độ sâu)"),
  H2("5.4. Thiết kế kiểm chứng"),
  P("Giả thuyết: OBI tại t cùng dấu với lợi suất giá giữa từ t đến t + h (h = 12 quan sát, trung vị 73 giây). Chỉ dùng phiên LO, loại cặp cách nhau quá 30 phút (qua nghỉ trưa, qua đêm). Dữ liệu được **chia theo thời gian**: 70% đầu là tập huấn luyện, 30% sau là tập kiểm tra, không xáo trộn; thước đo là tương quan và tỷ lệ đúng hướng so với mức 0,5. Không có tham số nào được tối ưu trên tập kiểm tra; phương pháp được chốt ngày 15/11, các phiên 16 và 18/11 thu sau đó dùng làm **phép thử tiến**. Tương quan không chứng minh quan hệ nhân quả."),
);

SEC(6);
add(H1("6. TRIỂN KHAI SẢN PHẨM"),
  P("Sản phẩm được chạy bằng lệnh uvicorn backend.main:app và mở trên trình duyệt tại http://localhost:8000 (không cần Node.js vì frontend đã build sẵn). Phần đầu trang luôn hiển thị tên sản phẩm, mục tiêu, người dùng, thời điểm cập nhật, trạng thái dữ liệu và kết nối NEO API, chỉ số VN30 cùng thanh bộ lọc và phát lại (Hình 6.1). Nội dung chia thành 8 tab: Tổng quan, Giờ giao dịch, Chi phí giao dịch, Khối ngoại, Theo mã, Kiểm chứng, Dữ liệu, Phương pháp."),
  IMG("fig_web_header.jpg", 16, "Đầu trang: trạng thái dữ liệu, kết nối NEO API, bộ lọc và thanh phát lại phiên"),
  CAP_TAB("Đối chiếu yêu cầu giao diện của đề với sản phẩm"),
  TABLE(["Yêu cầu đề bài", "Thể hiện trên giao diện"], [
    ["Tên, mục tiêu, người dùng", "Tiêu đề, dòng mô tả; chân trang ghi \"không phải khuyến nghị đầu tư\""],
    ["Thời điểm cập nhật, trạng thái kết nối", "Giờ cập nhật (giờ VN), phiên, trạng thái dữ liệu (mới/cũ/đóng cửa), trạng thái bộ thu"],
    ["≥ 3 chỉ số tổng hợp", "Spread trung vị, độ sâu tổng, OBI trung bình, khối ngoại ròng, VN30 và độ rộng"],
    ["≥ 2 dạng trực quan", "Bản đồ nhiệt spread, biểu đồ cột OBI/khối ngoại, sổ lệnh 3 mức, đồ thị thời gian, biểu đồ theo giờ"],
    ["Bộ lọc", "Phiên, khung giờ, mã, cửa sổ z-score, ngưỡng |z|, số quan sát liên tiếp; phát lại theo phút"],
    ["Phân tích, cảnh báo, xếp hạng", "Xếp hạng rủi ro, bảng cảnh báo, trượt giá ước tính, chia lệnh, room ngoại, kiểm chứng"],
    ["Phương pháp và giới hạn", "Tab Phương pháp (công thức, ngưỡng, hạn chế)"],
    ["Xử lý không có dữ liệu / lỗi", "Thông báo NO_DATA khi chưa có CSDL; khung đỏ khi bộ thu lỗi (Hình 6.5); dữ liệu cũ ghi rõ là cũ"],
  ], [3100, 5971]),
  P("**Tab Tổng quan** (Hình 6.2) gồm 4 chỉ số tổng hợp, bản đồ nhiệt spread theo khung 15 phút so với mức thường của từng mã (đỏ = đắt hơn thường), bảng cảnh báo và biểu đồ OBI; phía dưới là bảng xếp hạng rủi ro thanh khoản (Phụ lục C). Màu được dùng nhất quán: xanh ↔ đỏ cho hướng (nghiêng mua/bán, rẻ/đắt), còn màu trạng thái luôn đi kèm biểu tượng và chữ.", { spacing: { before: 120, after: 80, line: LINE } }),
  IMG("fig_web_overview.jpg", 16, "Tab Tổng quan phiên 18/11/2026: chỉ số tổng hợp, bản đồ spread, cảnh báo và OBI"),
  P("**Tab Chi phí giao dịch** (Hình 6.3) ước tính trượt giá khi khớp ngay lệnh X tỷ đồng (chọn mua/bán), đánh dấu ⚠ các mã không đủ độ sâu 3 mức, và so sánh khớp một lần với chia lệnh dựa trên sổ lệnh thật của phiên. **Tab Theo mã** (Hình 6.4) hiển thị sổ lệnh 3 mức và diễn biến giá giữa, OBI, spread, độ sâu của mã được chọn; vùng xám là ngoài phiên LO."),
  IMG("fig_web_cost.jpg", 14.5, "Tab Chi phí giao dịch: trượt giá ước tính lệnh mua 1 tỷ đồng và ước tính chia lệnh VJC"),
  IMG("fig_web_symbol.jpg", 16, "Tab Theo mã (SAB, phiên 18/11/2026): sổ lệnh 3 mức và diễn biến trong phiên"),
  P("**Xử lý lỗi và trạng thái dữ liệu.** Khi bộ thu không gọi được NEO API, giao diện hiện khung đỏ với thông điệp lỗi do chính bộ thu ghi (Hình 6.5); khi chưa có CSDL, API trả mã NO_DATA và giao diện hiện thông báo thay vì treo; sau giờ đóng cửa, dữ liệu được ghi rõ là cũ kèm số ngày."),
  IMG("fig_web_error.jpg", 16, "Thanh trạng thái khi bộ thu không gọi được NEO API (tái lập bằng report/assets/err_demo.db)"),
);

SEC(7);
add(H1("7. KIỂM THỬ VÀ KẾT QUẢ"),
  H2("7.1. Kiểm thử tự động và kịch bản lỗi"),
  P("Bộ kiểm thử pytest gồm **25 kiểm thử, không gọi mạng, đạt 25/25** (chạy lại trên Python 3.13: \"25 passed in 1,54 s\"). Các nhóm chính: chuyển đổi kiểu (\"20550.0\" → số; \"ATO\" → rỗng); công thức Mid, spread, OBI, độ sâu tính tay; sổ lệnh lỗi → NaN; **z-score không nhìn trước** (thêm dữ liệu tương lai không đổi z quá khứ); cảnh báo và kiểm chứng chạy đầu–cuối; bước giá HOSE; loại bản ghi lặp và múi giờ +07:00; trượt giá quét sổ lệnh; room ngoại bất thường; lợi suất tương lai không ghép qua nghỉ trưa; client tự đăng nhập lại khi 401, báo lỗi IP, thử lại khi 5xx/mất mạng; bộ thu báo lỗi khi thiếu mã hoặc dữ liệu đứng yên; 6 kiểm thử backend (503 NO_DATA, 422, 404). Các kịch bản lỗi với API thật được tóm tắt ở Bảng 7.1."),
  CAP_TAB("Kịch bản lỗi chạy với NEO API thật (05/11/2026)"),
  TABLE(["Mã", "Tình huống", "Kết quả quan sát"], [
    ["TC1", "Sai mật khẩu", "Báo lỗi rõ ràng (IABERR202), không treo (0,4 s)"],
    ["TC2", "Mất kết nối (host không tồn tại)", "Thử lại 3 lần theo backoff rồi báo lỗi (14,3 s); bộ thu vẫn chạy"],
    ["TC3", "Token hỏng giữa chừng", "Tự đăng nhập lại, lấy đủ 30 mã (0,5 s)"],
    ["TC4", "Tham số sai (mã chỉ số không tồn tại)", "API trả rỗng; lưu 0 dòng, trạng thái báo lỗi \"0/30 mã\""],
    ["TC5", "Thu 2 lần khi dữ liệu không đổi", "Lần 1 lưu 30 mã + 1 chỉ số; lần 2 lưu 0 (không lặp)"],
    ["TC6", "Ghi trạng thái cho giao diện", "Bảng collector_status cập nhật; giao diện hiện OK / Lỗi"],
    ["TC7", "Gọi dồn 10 request", "4,02 req/s < giới hạn 5 req/s"],
  ], [800, 3300, 4971]),
  P("Quá trình kiểm thử đã phát hiện và sửa **4 lỗi thật**: (1) z-score bằng NaN khi spread đứng yên làm mất cảnh báo giãn spread; (2) client không tự đăng nhập lại khi 401 không kèm mã lỗi; (3) lợi suất của snapshot cuối ngày bị ghép với sáng hôm sau; (4) API trả rỗng vẫn ghi trạng thái \"OK\".", { spacing: { before: 120, after: 80, line: LINE } }),
  H2("7.2. Đối chiếu và chất lượng dữ liệu"),
  P("Snapshot lúc 19:27:25 ngày 05/11/2026 (sau giờ đóng cửa, sổ lệnh đứng yên) được đối chiếu với bảng giá NEO Invest cho 30 mã × 10 trường: **khớp 300/300 ô** (tái lập bằng scripts/crosscheck_board.py). Tính tay cho ACB: Bid1 = 20.550, Ask1 = 20.600 nên spread = 50 / 20.575 × 10⁴ = 24,30 bps, trùng giá trị hiển thị. Chỉ số VN30 do API trả (1.865,23; +0,17%) khớp với chuỗi intraday (Hình 7.1). Vì bảng giá cùng nhà cung cấp, đây là kiểm tra khâu thu và lưu, chưa phải nguồn độc lập. Tab Dữ liệu (Hình 7.2) cho thấy cả 7 phiên đều đầy đủ 30 mã, khoảng trống lớn nhất 6–7 giây và 0,00% sổ lệnh lỗi trong phiên LO."),
  IMG("fig_vn30_intraday.png", 12.5, "VN30 trong phiên 05/11/2026 lấy từ NEO API (intradayMarketIndex)"),
  IMG("fig_web_data.jpg", 16, "Tab Dữ liệu: chất lượng dữ liệu theo từng phiên thu thập"),
  H2("7.3. Kết quả định lượng"),
  P("Mặt cắt cuối phiên LO 13/11/2026: spread trung vị 22,94 bps (lớn nhất VJC 93,63 bps, 13 bước giá); tổng độ sâu 3 mức của rổ 589 tỷ đ; 20/30 mã nghiêng mua; khối ngoại bán ròng 147,6 tỷ đ, tập trung ở FPT (−220 tỷ đ). Trượt giá ước tính lệnh mua 1 tỷ đ có trung vị 18,7 bps (~1,9 triệu đ), 5/30 mã không khớp hết trong 3 mức; với lệnh 5 tỷ đ là 17/30 mã. MBB (94,5%) và TCB (92,2%) gần hết room ngoại."),
  CAP_TAB("Kiểm chứng OBI ngoài mẫu (5 phiên 06–13/11/2026, 278.863 quan sát LO)"),
  TABLE(["Mẫu", "Số quan sát", "Tương quan OBI–lợi suất", "Tỷ lệ đúng hướng"], [
    ["Train (70% đầu)", "192.685", "0,137", "57,2%"],
    ["Test (30% sau, ngoài mẫu)", "82.578", "0,181", "58,6%"],
    ["Từng phiên 06/09/10/11/13", "51.952–58.728", "0,136–0,187", "52,2–59,9%"],
    ["Mẫu không chồng lấn", "23.002", "0,151", "57,7%"],
    ["Thử tiến 16/11 / 18/11", "52.730 / 54.021", "0,126 / 0,184", "59,5% / 55,2%"],
  ], [3000, 1900, 2171, 2000], { right: [1, 2, 3] }),
  P("Quan hệ cùng chiều giữa OBI và lợi suất giá giữa ~1 phút sau ổn định: dương ở cả 5 phiên, tập test không kém tập train; khoảng tin cậy 95% bootstrap theo 60 cụm mã–ngày là [0,149; 0,216] cho tương quan và [56,2%; 61,1%] cho tỷ lệ đúng hướng. Tuy vậy, tỷ lệ đúng hướng chỉ tính trên ~35% quan sát có giá thay đổi, và spread trung vị ~20 bps lớn hơn biến động 1 phút, nên OBI là **thông tin về áp lực tức thời**, không phải chiến lược có lời.", { spacing: { before: 120, after: 80, line: LINE } }),
  CAP_TAB("Tần suất cảnh báo và chi phí sau cảnh báo (tập test)"),
  TABLE(["Quy tắc / mẫu", "Tỷ lệ quan sát có cảnh báo", "Chi phí ~1 phút sau / mức thường: có / không cảnh báo"], [
    ["|z| > 2 đơn lẻ (ban đầu)", "17,1%", "—"],
    ["|z| > 3 đơn lẻ", "5,6%", "—"],
    ["|z| > 3 kéo dài ≥ 3 qs (chọn trên train)", "2,5%", "×1,188 / ×1,103 (+7,7%)"],
    ["Thử tiến 16/11 (quy tắc chốt 15/11)", "3,1%", "×1,200 / ×1,075"],
    ["Thử tiến 18/11 (quy tắc hiện tại)", "2,3%", "×1,266 / ×1,129"],
  ], [3700, 2271, 3100], { right: [1, 2] }),
  P("Khoảng 1 phút sau cảnh báo, chi phí vẫn cao hơn mức thường (+7,7% ở tập test), nhưng so với chi phí ngay lúc cảnh báo thì không tăng thêm (×1,007), và sau cảnh báo spread giãn chi phí còn giảm ~24% vì spread bất thường thường tự hẹp lại. Điểm rủi ro chỉ báo trước chi phí ở mức yếu (Spearman 0,04–0,13), thua mốc đơn giản \"chi phí hiện tại / mức thường\" (0,75), nên giao diện xếp hạng mặc định theo Spread / mức thường. Kết luận: cảnh báo là **thông tin trạng thái hiện tại** (không gấp thì nên chờ), không phải dự báo. Hình 7.3 là tab Kiểm chứng tính trực tiếp các số liệu này trên giao diện; kết quả trùng với scripts/analyze_sessions.py.", { spacing: { before: 120, after: 80, line: LINE } }),
  IMG("fig_web_validation.jpg", 16, "Tab Kiểm chứng: event study cảnh báo, lưới ngưỡng |z|, kết quả từng phiên và kiểm định OBI ngoài mẫu"),
);

SEC(8);
add(H1("8. HẠN CHẾ VÀ SỬ DỤNG CÓ TRÁCH NHIỆM"),
  B("**Dữ liệu:** chỉ có 3 mức giá; snapshot 5 giây bỏ sót biến động nhanh hơn; lệnh trên sổ có thể bị hủy (spoofing); 7 phiên trong cùng một giai đoạn thị trường (thiếu 12/11 và 17/11)."),
  B("**Mô hình:** z-score giả định phân phối ổn định trong cửa sổ trượt; spread rời rạc và đuôi dày nên ngưỡng theo độ lệch chuẩn chỉ là xấp xỉ, đã được hiệu chỉnh trên dữ liệu."),
  B("**Trượt giá ước tính:** giả định sổ lệnh đứng yên khi khớp, bỏ qua lô 100 cp, phí và thuế; với lệnh lớn chỉ là cận dưới."),
  B("**Rủi ro diễn giải:** OBI dương không có nghĩa giá sẽ tăng; cảnh báo không có nghĩa chi phí sẽ tăng. Không dùng sản phẩm để tự động mua/bán."),
  B("**Bảo mật:** tài khoản, mật khẩu chỉ nằm trong .env (đã đưa vào .gitignore, có .env.example); token không in ra log; sản phẩm không đọc tài khoản hay danh mục cá nhân."),
  B("**Giao dịch:** dự án không gọi API đặt, sửa hay hủy lệnh, vì lệnh qua NEO API là lệnh thật trên thị trường."),
  B("**Vận hành:** IP nhà là IP động, khi đổi IP API trả 401 và bộ thu ghi IP mới vào log; chạy ổn định lâu dài cần máy chủ IP tĩnh."),
);

SEC(9);
add(H1("9. HƯỚNG PHÁT TRIỂN"),
  B("Giải mã khung nhị phân WebSocket stockInfo để chuyển từ REST 5 giây sang luồng thời gian thực; bổ sung Kyle's lambda và so trượt giá ước tính với trượt giá thực tế."),
  B("Hồi quy chi phí sau theo chi phí hiện tại và cảnh báo thay cho so sánh nhóm; thử cảnh báo theo Spread / mức thường."),
  B("Thu từ 10 phiên trở lên để kiểm định hoán vị cho OBI và cảnh báo; đối chiếu trong phiên với SSI FastConnect làm nguồn độc lập."),
);

SEC(10);
add(H1("10. KẾT LUẬN"),
  P("Sản phẩm biến sổ lệnh thô từ NEO API thành câu trả lời cho nhà đầu tư cá nhân: mã nào lúc này đắt hay rẻ để giao dịch và áp lực nghiêng về phía nào, so với mức bình thường của chính từng mã. Dữ liệu được kiểm chứng (300/300 ô, 7 phiên đầy đủ) và tái lập được bằng script trong repo. Trên dữ liệu ngoài mẫu, OBI liên hệ ổn định với biến động giá ~1 phút sau (đúng hướng 58,6%); cảnh báo (2,5% quan sát) cho biết chi phí đang cao chứ không dự báo chi phí tăng, và phép thử tiến 18/11 lặp lại kết quả này. Bài học tài chính: spread phải chuẩn hóa theo bước giá hoặc lịch sử từng mã; bài học kỹ thuật: mọi giả định về API phải được kiểm thử với API thật."),
);

// ---------- PHỤ LỤC ----------
SEC("PL");
add(new Paragraph({ children: [new PageBreak()] }), H1("PHỤ LỤC"),
  H2("A. Đường dẫn mã nguồn và video"),
  new Paragraph({ spacing: { after: 60, line: LINE }, children: [new TextRun({ text: "Mã nguồn (GitHub): ", bold: true }), LINK(GITHUB)] }),
  new Paragraph({ spacing: { after: 60, line: LINE }, children: [new TextRun({ text: "Video demo: ", bold: true }), VIDEO()] }),
  PN("Repo kèm sẵn data/neo.db (7 phiên thật) và frontend/dist đã build, nên chỉ cần cài thư viện Python là chạy được giao diện và tái lập toàn bộ số liệu trong báo cáo."),
  H2("B. Cấu trúc mã nguồn và lệnh chạy nhanh"),
  ...["neo-liquidity-radar/",
    "├── README.md, requirements.txt, .env.example, .gitignore",
    "├── src/neo_api/client.py       kết nối, xác thực, giới hạn tần suất",
    "├── src/data/collector.py       vòng thu dữ liệu",
    "├── src/data/store.py           chuẩn hóa, SQLite, trạng thái",
    "├── src/finance/indicators.py   chỉ báo, z-score, cảnh báo, kiểm chứng",
    "├── backend/                    FastAPI chỉ đọc (radar.py, main.py)",
    "├── frontend/                   React + TypeScript (src/, dist/ đã build)",
    "├── tests/                      25 kiểm thử pytest (không gọi mạng)",
    "├── scripts/                    kiểm tra kết nối, phân tích, đối chiếu",
    "├── data/neo.db, data_sample/   CSDL 7 phiên, phản hồi API mẫu",
    "└── docs/, report/              ghi chú NEO API, hình và số liệu báo cáo"].map(CODE),
  SP(),
  ...["python -m pip install -r requirements.txt",
    "python scripts/test_neo_login.py         # kiểm tra kết nối",
    "python -m src.data.collector             # thu dữ liệu",
    "uvicorn backend.main:app --port 8000     # mở giao diện",
    "python -m pytest -q                      # 25 kiểm thử",
    "python scripts/analyze_sessions.py --until 2026-11-13",
    "python scripts/crosscheck_board.py       # đối chiếu 300 ô"].map(CODE),
  SP(),
  H2("C. Ảnh chụp các tab còn lại"),
  IMG("fig_web_ranking.jpg", 15.5, "Bảng xếp hạng rủi ro thanh khoản (tab Tổng quan)"),
  IMG("fig_web_hours.jpg", 15.5, "Tab Giờ giao dịch: chi phí, độ sâu theo khung 15 phút qua 7 phiên"),
  IMG("fig_web_foreign.jpg", 14, "Tab Khối ngoại: khối ngoại ròng trong phiên và room ngoại đã sử dụng"),
);

// ---------------- TÀI LIỆU THAM KHẢO ----------------
const refs = [
  "Amihud, Y., & Mendelson, H. (1986). Asset pricing and the bid-ask spread. *Journal of Financial Economics*, 17(2), 223–249.",
  "Cont, R., Kukanov, A., & Stoikov, S. (2014). The price impact of order book events. *Journal of Financial Econometrics*, 12(1), 47–88.",
  "Kyle, A. S. (1985). Continuous auctions and insider trading. *Econometrica*, 53(6), 1315–1335.",
  "Roll, R. (1984). A simple implicit measure of the effective bid-ask spread in an efficient market. *Journal of Finance*, 39(4), 1127–1139.",
  "VPBankS. (2026). *NEO API Docs* (Introduction, Overview, Stock detail, Market stream). https://neoinvest.vpbanks.com.vn/neo-openapi/docs, truy cập 04–05/11/2026.",
  "VPBankS. (2026, 12 tháng 10). *Thông báo ra mắt NEO API*. https://www.vpbanks.com.vn/post/neo-invest-neo-api.",
];
add(H1("TÀI LIỆU THAM KHẢO"), ...refs.map((r) => new Paragraph({ children: runs(r), alignment: AlignmentType.LEFT,
  indent: { left: 567, hanging: 567 }, spacing: { after: 80, line: LINE } })));

// ================= BÌA =================
const BLUE = "1F4E79";
const cover = [
  new Paragraph({ children: [new ImageRun({ type: "png", data: fs.readFileSync(path.join(IMG_DIR, "fig_cover_bg.png")),
    transformation: { width: 794, height: 1123 },
    floating: { horizontalPosition: { relative: HorizontalPositionRelativeFrom.PAGE, offset: 0 },
      verticalPosition: { relative: VerticalPositionRelativeFrom.PAGE, offset: 0 },
      behindDocument: true, allowOverlap: true, wrap: { type: TextWrappingType.NONE } } })], spacing: { after: 0 } }),
  new Paragraph({ alignment: AlignmentType.CENTER, spacing: { before: 1350, after: 0 },
    children: [new TextRun({ text: "KHOA TÀI CHÍNH – NGÂN HÀNG", bold: true, size: 28 })] }),
  new Paragraph({ alignment: AlignmentType.CENTER, spacing: { before: 3750, after: 120 },
    children: [new TextRun({ text: "BÁO CÁO ĐỒ ÁN CÁ NHÂN CUỐI KỲ", bold: true, size: 36 })] }),
  new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 560 },
    children: [new TextRun({ text: "HỌC PHẦN GÓI PHẦN MỀM ỨNG DỤNG CHO TÀI CHÍNH 1", bold: true, size: 26 })] }),
  new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 40 },
    children: [new TextRun({ text: "RA-ĐA THANH KHOẢN", bold: true, size: 44, color: BLUE })] }),
  new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 140 },
    children: [new TextRun({ text: "VÀ ÁP LỰC CUNG – CẦU VN30", bold: true, size: 44, color: BLUE })] }),
  new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 1100 },
    children: [new TextRun({ text: "Sản phẩm Công nghệ tài chính khai thác NEO API (VPBankS)", bold: true, italics: true, size: 28 })] }),
  ...[["GVHD", "................................................"], ["Sinh viên", "Lê Bảo Châu"], ["MSSV", "K244141660"],
    ["Mã lớp học phần", "261BFF401101 / 261BFF401102"]].map(([k, v]) =>
    new Paragraph({ indent: { left: 2550 }, spacing: { after: 100 }, children: [new TextRun({ text: `${k}: ${v}`, bold: true, size: 26 })] })),
  new Paragraph({ alignment: AlignmentType.CENTER,
    frame: { type: "absolute", position: { x: 0, y: 15130 }, width: 11906, height: 340,
      anchor: { horizontal: FrameAnchorType.PAGE, vertical: FrameAnchorType.PAGE }, alignment: { x: "center" } },
    children: [new TextRun({ text: "TP.HCM, THÁNG 11/2026", bold: true, size: 24, color: "FFFFFF" })] }),
];

// ================= MỤC LỤC / DANH MỤC =================
const tabs = [{ type: TabStopType.RIGHT, position: W, leader: "dot" }];
const pg = (key) => (PAGES[key] != null ? String(PAGES[key]) : "");
const TITLE = (t) => new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 160 }, children: [new TextRun({ text: t, bold: true, size: 26 })] });
const tocLine = (text, page, level, bold) => new Paragraph({ tabStops: tabs, spacing: { after: 50, line: 264 }, indent: { left: level === 2 ? 567 : 0 },
  children: [new TextRun({ text, bold, size: 26 }), new TextRun({ children: [new Tab(), page], bold, size: 26 })] });
const front = [
  TITLE("MỤC LỤC"),
  tocLine("MỤC LỤC", "i", 1, true),
  tocLine("DANH MỤC BẢNG VÀ HÌNH ẢNH", "ii", 1, true),
  tocLine("DANH MỤC TỪ VIẾT TẮT", "iii", 1, true),
  ...headings.map((h) => tocLine(h.text, pg("H:" + h.text), h.level, h.level === 1)),
  new Paragraph({ children: [new PageBreak()] }),
  TITLE("DANH MỤC BẢNG VÀ HÌNH ẢNH"),
  ...captions.map((c) => new Paragraph({ tabStops: tabs, spacing: { after: 50, line: 264 },
    children: [new TextRun({ text: c.text, size: 26 }), new TextRun({ children: [new Tab(), pg("C:" + c.text)], size: 26 })] })),
  new Paragraph({ children: [new PageBreak()] }),
  TITLE("DANH MỤC TỪ VIẾT TẮT"),
  TABLE(["Từ viết tắt", "Tiếng Anh", "Diễn giải"], [
    ["API", "Application Programming Interface", "Giao diện lập trình ứng dụng"],
    ["ATO / ATC", "At The Opening / At The Close", "Phiên khớp lệnh định kỳ mở cửa / đóng cửa"],
    ["bps", "Basis points", "Điểm cơ bản (0,01%)"],
    ["CSDL", "—", "Cơ sở dữ liệu"],
    ["GT / KL", "—", "Giá trị / Khối lượng giao dịch"],
    ["HOSE", "Ho Chi Minh Stock Exchange", "Sở Giao dịch Chứng khoán TP.HCM"],
    ["JWT", "JSON Web Token", "Mã truy cập dùng để xác thực"],
    ["LO", "Limit Order (continuous matching)", "Phiên khớp lệnh liên tục"],
    ["NN", "—", "Nhà đầu tư nước ngoài"],
    ["OBI", "Order Book Imbalance", "Mất cân bằng sổ lệnh"],
    ["REST", "Representational State Transfer", "Kiểu API yêu cầu – phản hồi qua HTTP"],
    ["VN30", "—", "Rổ 30 cổ phiếu vốn hóa và thanh khoản lớn nhất HOSE"],
    ["z-score", "Standard score", "Điểm chuẩn hóa theo trung bình và độ lệch chuẩn"],
  ], [1700, 3500, 3871]),
];

// ================= TÀI LIỆU =================
const headerNum = () => ({ default: new Header({ children: [new Paragraph({ alignment: AlignmentType.CENTER,
  children: [new TextRun({ children: [PageNumber.CURRENT], size: 24 })] })] }) });
const pageProps = (fmt) => ({ page: { size: { width: 11906, height: 16838 },
  margin: { top: 1134, bottom: 1134, left: 1701, right: 1134, header: 567 },
  pageNumbers: fmt ? { start: 1, formatType: fmt } : undefined } });

const doc = new Document({
  creator: "Lê Bảo Châu", title: "Báo cáo đồ án NEO API – Ra-đa Thanh khoản VN30",
  styles: {
    default: { document: { run: { font: FONT, size: BODY } } },
    paragraphStyles: [
      { id: "Heading1", name: "Heading 1", basedOn: "Normal", next: "Normal", quickFormat: true,
        run: { font: FONT, size: 26, bold: true, color: "000000" }, paragraph: { spacing: { before: 240, after: 120 }, keepNext: true, outlineLevel: 0 } },
      { id: "Heading2", name: "Heading 2", basedOn: "Normal", next: "Normal", quickFormat: true,
        run: { font: FONT, size: 26, bold: true, color: "000000" }, paragraph: { spacing: { before: 160, after: 80 }, keepNext: true, outlineLevel: 1, indent: { left: 284 } } },
    ],
    characterStyles: [{ id: "Hyperlink", name: "Hyperlink", run: { color: "0563C1", underline: {} } }],
  },
  numbering: { config: [
    { reference: "bul", levels: [{ level: 0, format: LevelFormat.BULLET, text: "•", alignment: AlignmentType.LEFT,
      style: { paragraph: { indent: { left: 567, hanging: 283 } } } }] },
  ] },
  sections: [
    { properties: { page: { size: { width: 11906, height: 16838 }, margin: { top: 720, bottom: 720, left: 1134, right: 1134 } } }, children: cover },
    { properties: pageProps(NumberFormat.LOWER_ROMAN), headers: headerNum(), children: front },
    { properties: pageProps(NumberFormat.DECIMAL), headers: headerNum(), children: body },
  ],
});

Packer.toBuffer(doc).then((buf) => { fs.writeFileSync(OUT, buf); console.log("Đã tạo", OUT); });
