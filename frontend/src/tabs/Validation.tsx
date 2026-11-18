import { useState } from "react";
import type { Validation } from "../api";
import { nf, vnDate } from "../lib";
import { Seg } from "../ui";
import { Loading, useApi } from "./Hours";

export default function ValidationTab({ version }: { version: number }) {
  const [v, err] = useApi<Validation>("/api/validation", version);
  const [p, setP] = useState<"test" | "fwd">("test");
  const [h, setH] = useState("12");
  if (!v) return <Loading err={err} />;
  const fwd = vnDate(v.fwd_from), E = v.ev[p], Er = v.ev_rel[p], base = E["Không cảnh báo"]?.mean;
  const hasFwd = v.per_day.some(d => d.forward);
  const T = v.obi_test[h];
  return <section>
    <div className="banner" style={{ margin: "0 0 12px" }}><span className="ic" style={{ "--c": "var(--warning)", color: "#0b0b0b" } as React.CSSProperties}>!</span>
      <span>Tính trực tiếp từ <code>neo.db</code> ở <code>backend/radar.py</code> (báo cáo mục 7.6). Phương pháp chốt ngày 15/11, nên các phiên từ {fwd} là phép thử tiến cho OBI. Riêng cảnh báo spread (z theo bước giá) và cột "Sau / lúc t" sửa ngày 17/11, sau khi đã thấy phiên 16/11: với hai phần này phép thử tiến thật bắt đầu từ 18/11.</span></div>
    <div className="g2e">
      <div className="card"><h2>Cảnh báo có đi trước chi phí cao hơn không?</h2>
        <p className="desc">Chi phí khớp ngay 1 tỷ đồng sau 12 quan sát (~1 phút), chia cho mức thường của mã (trung vị phần train). 1,00 = bằng mức thường. Cột cuối: chi phí sau chia cho chi phí ngay lúc t (kiểm soát mức hiện tại). Cảnh báo |z| &gt; 3 kéo dài ≥ 3, cửa sổ 60.</p>
        <div style={{ marginBottom: 10 }}><Seg value={p} options={[["test", "Test (30% sau, trước " + fwd + ")"], ["fwd", `Từ ${fwd}`]]} onChange={setP} /></div>
        {p === "fwd" && !hasFwd ? <p className="desc">Chưa có phiên nào sau {fwd}.</p> :
          <table><thead><tr><th className="l">Nhóm quan sát</th><th>Số quan sát</th><th>Chi phí sau / mức thường (TB)</th><th>Trung vị</th><th>So với không cảnh báo</th><th>Sau / lúc t (TB)</th></tr></thead>
            <tbody>{Object.entries(E).map(([k, s]) => <tr key={k} className={k === "Có ít nhất 1" ? "hl" : ""}><td className="l">{k}</td><td className="num">{nf(s.n)}</td>
              <td className="num">×{nf(s.mean, 3)}</td><td className="num">×{nf(s.median, 3)}</td>
              <td className="num">{k === "Không cảnh báo" || s.mean == null || base == null ? "—" : nf((s.mean / base - 1) * 100, 1, true) + "%"}</td>
              <td className="num">{Er[k]?.mean == null ? "—" : "×" + nf(Er[k].mean, 3)}</td></tr>)}</tbody></table>}
      </div>
      <div className="card"><h2>Lưới ngưỡng |z| (kéo dài ≥ 3)</h2>
        <p className="desc">Tần suất quan sát có ít nhất 1 cảnh báo, và chi phí sau đó khi có / không có cảnh báo. Ngưỡng 3 được chọn trên train theo quy tắc ≤ 1,5% mỗi loại, ≤ 4% tổng.</p>
        <table><thead><tr><th className="l">|z| &gt;</th><th>Tần suất train</th><th>Tần suất test</th><th>Tần suất tiến</th><th>Chi phí sau: có / không (test)</th><th>Tiến</th></tr></thead>
          <tbody>{v.grid.map(g => <tr key={g.z} className={g.z === 3 ? "hl" : ""}><td className="l num">{nf(g.z, 1)}{g.z === 3 ? " (đang dùng)" : ""}</td>
            <td className="num">{nf(g.train_rate, 2)}%</td><td className="num">{nf(g.test_rate, 2)}%</td><td className="num">{g.fwd_rate == null ? "—" : nf(g.fwd_rate, 2) + "%"}</td>
            <td className="num">×{nf(g.test_alert, 2)} / ×{nf(g.test_none, 2)}</td><td className="num">{g.fwd_alert == null ? "—" : `×${nf(g.fwd_alert, 2)} / ×${nf(g.fwd_none, 2)}`}</td></tr>)}</tbody></table>
      </div>
    </div>
    <div className="g2e">
      <div className="card"><h2>Từng phiên: tần suất cảnh báo và OBI</h2>
        <p className="desc">OBI: tương quan với lợi suất 12 quan sát sau và tỷ lệ đúng hướng. Dòng tô màu là phiên thu sau khi đã chốt phương pháp.</p>
        <table><thead><tr><th className="l">Phiên</th><th className="l">Vai trò</th><th>Quan sát LO</th><th>Có cảnh báo</th><th>Tương quan OBI</th><th>Đúng hướng</th></tr></thead>
          <tbody>{[...v.per_day].reverse().map(d => <tr key={d.day} className={d.forward ? "hl" : ""}><td className="l num">{vnDate(d.day)}</td>
            <td className="l"><span className="tag">{d.forward ? "Phép thử tiến" : "Train/test"}</span></td><td className="num">{nf(d.n)}</td>
            <td className="num">{nf(d.alert, 2)}%</td><td className="num">{nf(d.corr, 3)}</td><td className="num">{nf(d.hit, 1)}%</td></tr>)}</tbody></table>
      </div>
      <div className="card"><div className="ch"><div><h2>Kiểm định OBI ngoài mẫu</h2><p className="desc">OBI có báo trước lợi suất? 70% đầu train, 30% sau test (các phiên trước {fwd}).</p></div>
        <label className="sub">Tầm dự báo <select className="ctl" value={h} onChange={e => setH(e.target.value)}>{Object.keys(v.obi_test).map(x => <option key={x}>{x}</option>)}</select> qs</label></div>
        {!T || T.test.n < 100 ? <p className="desc">Chưa đủ dữ liệu (cần nhiều phiên) để kiểm chứng có ý nghĩa.</p> :
          <table><thead><tr><th className="l">Tập</th><th>Số quan sát</th><th>Tương quan OBI–lợi suất</th><th>Tỷ lệ đúng hướng</th></tr></thead>
            <tbody>{(["train", "test"] as const).map(k => <tr key={k}><td className="l">{k === "train" ? "Train (70% đầu)" : "Test (30% sau)"}</td><td className="num">{nf(T[k].n)}</td>
              <td className="num">{nf(T[k].corr, 3)}</td><td className="num">{T[k].hit_rate == null ? "—" : nf((T[k].hit_rate as number) * 100, 1) + "%"}</td></tr>)}</tbody></table>}
        <p className="desc" style={{ marginTop: 12 }}>Tỷ lệ đúng hướng ~0,5 nghĩa là không có khả năng dự báo. Tương quan trong mẫu nhỏ không chứng minh quan hệ nhân quả.</p></div>
    </div>
  </section>;
}
