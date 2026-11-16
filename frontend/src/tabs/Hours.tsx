import { useEffect, useState } from "react";
import { get, Hours } from "../api";
import { VBars } from "../charts";
import { hm, median, nf, vnDate } from "../lib";
import { Kpi } from "../ui";

// Dữ liệu tính trên mọi phiên; tải khi mở tab và khi CSDL có phiên bản mới
export function useApi<T>(path: string, version: number) {
  const [d, setD] = useState<T | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => { get<T>(path).then(x => { setD(x); setErr(null); }).catch(e => setErr(String(e.message || e))); }, [path, version]);
  return [d, err] as const;
}
export const Loading = ({ err }: { err: string | null }) => <div className="card loading">{err ? `Lỗi: ${err}` : "Đang tính…"}</div>;

export default function HoursTab({ version }: { version: number }) {
  const [h, err] = useApi<Hours>("/api/hours", version);
  const [sym, setSym] = useState("VN30");
  if (!h) return <Loading err={err} />;
  const src = sym === "VN30" ? h.basket : h.sym[sym];
  const pick = (k: "cost" | "depth" | "spread") => h.buckets.map((b, i) => ({ b, v: src[k][i] }));
  const cost = pick("cost"), valid = cost.filter((d): d is { b: number; v: number } => d.v != null);
  if (!valid.length) return <div className="card loading">Chưa có dữ liệu phiên LO.</div>;
  const best = valid.reduce((a, x) => x.v < a.v ? x : a), worst = valid.reduce((a, x) => x.v > a.v ? x : a);
  const am = median(valid.filter(d => d.b < 690).map(d => d.v)), pm = median(valid.filter(d => d.b >= 780).map(d => d.v));
  return <section>
    <div className="card" style={{ marginBottom: 12 }}>
      <div className="ch"><div><h2>Giờ nào giao dịch rẻ nhất?</h2>
        <p className="desc">Trung vị qua {h.days.length} phiên LO ({h.days.map(vnDate).reverse().join(", ")}), {sym === "VN30" ? "cả rổ VN30" : "mã " + sym}. Mẫu còn ít phiên: xem như xu hướng, không phải quy luật.</p></div>
        <label className="sub">Xem cho <select className="ctl" value={sym} onChange={e => setSym(e.target.value)}>
          <option value="VN30">Cả rổ VN30</option>{Object.keys(h.sym).map(s => <option key={s}>{s}</option>)}</select></label></div>
      <div className="stats">
        <Kpi small label="Khung rẻ nhất" value={`${hm(best.b)}–${hm(best.b + 15)}`} sub={`${nf(best.v, 1)} bps cho lệnh 1 tỷ`} />
        <Kpi small label="Khung đắt nhất" value={`${hm(worst.b)}–${hm(worst.b + 15)}`} sub={`${nf(worst.v, 1)} bps · gấp ${nf(worst.v / best.v, 1)} lần`} />
        <Kpi small label="Buổi sáng" value={`${nf(am, 1)} bps`} sub="trung vị 9:15–11:30" />
        <Kpi small label="Buổi chiều" value={`${nf(pm, 1)} bps`} sub="trung vị 13:00–14:30" />
      </div>
    </div>
    <div className="g2e">
      <div className="card"><h2>Chi phí khớp ngay 1 tỷ đồng (bps)</h2><p className="desc">Trung bình trượt giá mua và bán, trung vị theo khung 15 phút. Thấp hơn = rẻ hơn.</p>
        <VBars items={cost.map(d => ({ k: hm(d.b), v: d.v, c: "--s1" }))} H={240} rot={false} label="Chi phí" unit=" bps" dec={1} hl={cost.indexOf(best)} /></div>
      <div className="card"><h2>Độ sâu sổ lệnh 3 mức (tỷ đ)</h2><p className="desc">Trung vị theo khung 15 phút. Cao hơn = hấp thụ lệnh lớn tốt hơn.</p>
        <VBars items={pick("depth").map(d => ({ k: hm(d.b), v: d.v, c: "--s3" }))} H={240} rot={false} label="Độ sâu" unit=" tỷ đ" dec={1} /></div>
    </div>
    <div className="card"><h2>Spread (bps) theo khung giờ</h2><p className="desc">Trung vị spread; đầu phiên sáng sổ lệnh còn mỏng nên spread và chi phí cao hơn.</p>
      <VBars items={pick("spread").map(d => ({ k: hm(d.b), v: d.v, c: "--s2" }))} H={200} rot={false} label="Spread" unit=" bps" dec={1} /></div>
  </section>;
}
