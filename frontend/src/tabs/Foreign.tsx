import { useMemo } from "react";
import type { Ctx } from "../App";
import { LineChart, useWidth, VBars } from "../charts";
import { hm, nf } from "../lib";
import { foreignSeries } from "../model";
import { cv, Info } from "../ui";

export default function ForeignTab({ b, T, rows, noLO }: Ctx) {
  const pts = useMemo(() => foreignSeries(b, T), [b, T]);
  if (noLO) return <div className="card"><Info>Chưa vào phiên LO.</Info></div>;
  const last = pts.length ? pts[pts.length - 1][1] : 0;
  const top = rows.filter(r => r.fnet != null && r.fnet !== 0).sort((x, y) => (y.fnet as number) - (x.fnet as number));
  return <section>
    <div className="g2e">
      <div className="card"><h2>Khối ngoại ròng cả rổ trong phiên (tỷ đ)</h2>
        <p className="desc">Giá trị mua − bán lũy kế từ đầu phiên, tổng các mã VN30. Lúc {hm(T)}: {nf(last, 1, true)} tỷ đ ({last >= 0 ? "mua ròng" : "bán ròng"}).</p>
        <LineChart pts={pts} x0={555} x1={870} color={last >= 0 ? "--div-neg" : "--div-pos"} dec={0} zero label="NN ròng (tỷ đ)" H={240} /></div>
      <div className="card"><h2>Mua/bán ròng theo mã (tỷ đ)</h2>
        <p className="desc">Lũy kế đến {hm(T)}. Mua ròng mạnh nhất: {top.slice(0, 3).map(r => r.sym).join(", ") || "—"}; bán ròng mạnh nhất: {top.slice(-3).reverse().map(r => r.sym).join(", ") || "—"}.</p>
        <VBars items={top.map(r => ({ k: r.sym, v: r.fnet }))} H={240} label="NN ròng" unit=" tỷ đ" dec={1} />
        <div className="legend"><span className="pill"><span className="dot" style={cv("--div-neg")} />Mua ròng</span><span className="pill"><span className="dot" style={cv("--div-pos")} />Bán ròng</span></div></div>
    </div>
    <Room rows={rows} syms={Object.keys(b.snap)} />
  </section>;
}

function Room({ rows, syms }: { rows: Ctx["rows"]; syms: string[] }) {
  const [ref, W] = useWidth<HTMLDivElement>();
  const R = rows.filter(r => r.room != null).sort((x, y) => (y.room as number) - (x.room as number));
  const miss = syms.filter(s => !R.find(r => r.sym === s)).sort();
  const m = { l: 44, r: 44, t: 4, b: 24 }, rh = 19, H = m.t + R.length * rh + m.b;
  const x = (v: number) => m.l + v / 100 * (W - m.l - m.r);
  return <div className="card"><h2>Room ngoại đã sử dụng</h2>
    <p className="desc">Room đã dùng = 1 − room còn lại / tổng room. Gần 100% (vạch 95%): nhà đầu tư nước ngoài gần như không mua thêm được → cầu ngoại bị chặn.</p>
    <div className="chiprow">{R.filter(r => (r.room as number) >= 90).map(r => <span key={r.sym} className="chip"><span className="ic" style={cv((r.room as number) >= 95 ? "--critical" : "--serious")}>!</span><b>{r.sym}</b> room ngoại đã dùng {nf(r.room, 1)}%</span>)}</div>
    <div ref={ref} style={{ marginTop: 8 }}><svg width={W} height={H} role="img" aria-label="Room ngoại đã dùng theo mã">
      {[0, 25, 50, 75, 100].map(v => <g key={v}><line x1={x(v)} x2={x(v)} y1={m.t} y2={H - m.b} stroke="var(--grid)" /><text x={x(v)} y={H - 6} textAnchor="middle">{v}%</text></g>)}
      {R.map((r, i) => { const y = m.t + i * rh + 3, v = r.room as number;
        return <g key={r.sym}><text x={m.l - 6} y={y + 10} textAnchor="end" style={{ fill: "var(--ink-2)", fontWeight: 600 }}>{r.sym}</text>
          <rect x={m.l} y={y} width={Math.max(x(v) - m.l, 1)} height={rh - 6} rx={3} fill={v >= 95 ? "var(--critical)" : v >= 90 ? "var(--serious)" : "var(--s1)"} />
          <text x={x(v) + 4} y={y + 10}>{nf(v, 1)}%</text></g>; })}
      <line x1={x(95)} x2={x(95)} y1={m.t} y2={H - m.b} stroke="var(--critical)" strokeDasharray="4 4" />
      <text x={x(95)} y={m.t + 10} textAnchor="end" dx={-4} style={{ fill: "var(--critical)" }}>95%</text>
    </svg></div>
    {miss.length > 0 && <p className="desc" style={{ margin: "6px 0 0" }}>Không có/bất thường dữ liệu room: {miss.join(", ")}.</p>}
  </div>;
}
