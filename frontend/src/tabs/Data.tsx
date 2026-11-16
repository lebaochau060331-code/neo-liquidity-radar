import type { Quality } from "../api";
import { nf, vnDate } from "../lib";
import { Kpi, Pill } from "../ui";
import { Loading, useApi } from "./Hours";

export default function DataTab({ version }: { version: number }) {
  const [Q, err] = useApi<Quality[]>("/api/quality", version);
  if (!Q) return <Loading err={err} />;
  const full = Q.filter(q => q.lo > 0);
  return <section>
    <div className="stats">
      <Kpi small label="Phiên có phiên LO" value={full.length} sub={full.map(q => vnDate(q.day).slice(0, 5)).reverse().join(", ")} />
      <Kpi small label="Snapshot cổ phiếu" value={nf(Q.reduce((a, q) => a + q.rows, 0))} sub="chỉ lưu khi sổ lệnh thay đổi" />
      <Kpi small label="Khoảng trống lớn nhất" value={`${nf(Math.max(0, ...full.map(q => q.max_gap ?? 0)))} giây`} sub="trong phiên LO, mọi ngày" />
      <Kpi small label="Sổ lệnh lỗi trong LO" value={`${nf(Math.max(0, ...full.map(q => q.invalid ?? 0)), 2)}%`} sub="thiếu giá hoặc giá chéo" />
    </div>
    <div className="card"><h2>Chất lượng dữ liệu theo phiên</h2>
      <p className="desc">Bộ thu gọi API mỗi ~5 giây, chỉ lưu dòng có thay đổi. "Khoảng trống lớn nhất" đo trên bảng chỉ số VN30 trong phiên LO (không tính nghỉ trưa): nếu bộ thu ngừng, con số này sẽ vọt lên.</p>
      <div className="tw"><table><thead><tr><th className="l">Ngày</th><th className="l">Đánh giá</th><th>Snapshot</th><th>Dòng LO</th><th>Số mã</th><th>Dòng đầu</th><th>Dòng cuối</th><th>Khoảng trống lớn nhất (s)</th><th>Sổ lệnh lỗi (LO)</th><th>Snapshot VN30</th><th className="l">Các phiên thấy được</th></tr></thead>
        <tbody>{Q.map(q => { const ok = q.lo > 0 && q.syms === 30 && (q.max_gap ?? 0) < 30;
          return <tr key={q.day}><td className="l num">{vnDate(q.day)}</td>
            <td className="l">{q.lo === 0 ? <Pill c="--muted">Chưa có phiên LO</Pill> : ok ? <Pill c="--good">✓ Đầy đủ</Pill> : <Pill c="--warning">! Thiếu</Pill>}</td>
            <td className="num">{nf(q.rows)}</td><td className="num">{nf(q.lo)}</td><td className="num">{q.syms}</td><td className="num">{q.first}</td><td className="num">{q.last}</td>
            <td className="num">{nf(q.max_gap)}</td><td className="num">{q.invalid == null ? "—" : nf(q.invalid, 2) + "%"}</td><td className="num">{nf(q.idx_rows)}</td><td className="l sub">{q.sessions}</td></tr>; })}</tbody></table></div>
    </div>
  </section>;
}
