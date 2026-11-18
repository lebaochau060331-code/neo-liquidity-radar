// Văn bản phương pháp & giới hạn (giữ nhất quán với README và báo cáo).
export default function MethodTab() {
  return <section><div className="card method"><h2>Phương pháp &amp; giới hạn</h2><dl>
    <dt>Spread (bps)</dt><dd>(Ask1 − Bid1) / Mid × 10.000: chi phí giao dịch tức thời.</dd>
    <dt>Spread (bước giá)</dt><dd>(Ask1 − Bid1) / bước giá HOSE (10/50/100đ). Mã giá thấp có bps cao chỉ vì bước giá lớn so với giá, nên so sánh giữa các mã cần xem cả hai cột; điểm rủi ro dùng z-score theo lịch sử từng mã nên không bị lệch.</dd>
    <dt>Độ sâu</dt><dd>Σ giá × khối lượng ở 3 mức mua + 3 mức bán: khả năng hấp thụ lệnh lớn.</dd>
    <dt>Trượt giá ước tính</dt><dd>(giá khớp TB khi quét sổ lệnh / giá giữa − 1) × 10.000 cho lệnh X tỷ đồng; giả định sổ lệnh đứng yên, bỏ qua lô 100 cp, phí, thuế. Nếu lệnh lớn hơn 3 mức hiển thị thì chỉ là cận dưới.</dd>
    <dt>Chia lệnh</dt><dd>Mỗi phần quét sổ lệnh thật tại thời điểm của nó; giả định các phần trước không làm thay đổi sổ lệnh (bỏ qua tác động thị trường), nên là ước tính lạc quan với lệnh lớn.</dd>
    <dt>Room ngoại đã dùng</dt><dd>1 − room còn lại / tổng room (dữ liệu room âm/thiếu → để trống).</dd>
    <dt>OBI</dt><dd>(ΣKL mua − ΣKL bán) / (ΣKL mua + ΣKL bán) ∈ [−1, 1]: áp lực cung–cầu trên sổ lệnh.</dd>
    <dt>z-score</dt><dd>So với N quan sát <i>trước đó</i> của cùng mã (không dùng dữ liệu tương lai). Mỗi quan sát là một lần sổ lệnh thay đổi, nên 60 quan sát ≈ 6 phút (trung vị), dài hơn với mã ít giao dịch.</dd>
    <dt>Cảnh báo</dt><dd>|z| &gt; 3 kéo dài ≥ 3 quan sát liên tiếp (mặc định). Ngưỡng chọn trên 70% dữ liệu đầu của 5 phiên để mỗi loại ~1% quan sát; trên 30% sau: 2,5% quan sát có ít nhất 1 cảnh báo (|z| &gt; 2 đơn lẻ: 17,1% → quá dày). z của spread tính theo số bước giá, sàn độ lệch chuẩn 0,5 bước: spread nhích 1 → 2 bước cho z = 2 (không cảnh báo), 1 → 3 bước cho z = 4. Cảnh báo cho biết chi phí đang cao, không dự báo chi phí tăng thêm (báo cáo mục 7.6). z chỉ tính trên phiên LO; chuỗi "kéo dài" không nối qua nghỉ trưa.</dd>
    <dt>Điểm rủi ro</dt><dd>z(spread theo bước giá) − z(độ sâu): mức <i>bất thường hiện tại</i> so với chính mã đó. Trên dữ liệu ngoài mẫu, điểm cao đi kèm chi phí ~1 phút sau cao hơn (nhóm 20% điểm cao nhất: trượt giá ×1,19 mức thường, thấp nhất ×1,02), nhưng quan hệ yếu, mất sau ~6 phút: chỉ báo trạng thái, không phải dự báo.</dd>
    <dt>Spread / mức thường</dt><dd>Cột xếp hạng mặc định. Spread hiện tại / trung vị spread LO các ngày trước của chính mã (chỉ tính trong phiên LO). So cùng mục tiêu ~1 phút sau, tương quan hạng: spread 0,75 (điểm rủi ro 0,04); trượt giá 1 tỷ 0,37 (điểm rủi ro 0,13). Khả năng báo trước chủ yếu do spread rất bền, không phải thông tin mới.</dd>
    <dt>Phát lại phiên</dt><dd>Trạng thái tại thời điểm T = quan sát LO cuối cùng của mỗi mã trước hoặc đúng T (gộp theo phút). Cờ cảnh báo tính ở backend cho mọi quan sát theo cửa sổ, |z| và k đang chọn, nên phát lại cho đúng cảnh báo tại từng thời điểm.</dd>
    <dt>Ngành</dt><dd>Nhóm ngành gán thủ công cho 30 mã VN30 (ngân hàng, chứng khoán, bất động sản…); bản đồ theo ngành lấy trung vị các mã trong ngành.</dd>
    <dt>Giới hạn</dt><dd>Chỉ thấy 3 mức giá; snapshot REST mỗi ~5 giây nên bỏ sót biến động nhanh hơn; lệnh trên sổ có thể bị hủy (spoofing); phiên ATO/ATC sổ lệnh không liên tục (spread có thể vọt hàng trăm bps); dữ liệu ít phiên.</dd>
    <dt>Không gửi lệnh</dt><dd>Không dùng để tự động mua/bán. Ứng dụng không gửi lệnh giao dịch.</dd>
  </dl></div></section>;
}
