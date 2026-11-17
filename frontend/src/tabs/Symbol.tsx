import type { Ctx } from "../App";
import { LineChart } from "../charts";
import { hm, nf, Row, SECTOR, vnDate } from "../lib";
import { Info } from "../ui";

const LINES: [string, number, number, string][] = [["OBI", 4, 2, "--s7"], ["Spread (bps)", 2, 1, "--s2"], ["Độ sâu (tỷ đ)", 3, 1, "--s3"]];

export default function SymbolTab({ b, rows, T, isEnd, noLO, watch, toggleWatch, sym, setSym, t0, t1 }: Ctx) {
  const syms = Object.keys(b.series).sort();
  const cur = sym && syms.includes(sym) ? sym : [...rows].sort((x, y) => (y.risk ?? -9) - (x.risk ?? -9))[0]?.sym || syms[0];
  if (!cur) return <div className="card"><Info>Chưa có dữ liệu mã nào trong phiên.</Info></div>;
  const r = rows.find(x => x.sym === cur);
  const ser = b.series[cur] || [];
  const pts = (col: number) => ser.filter(p => p[col] != null && p[0] >= t0 && p[0] <= t1).map(p => [p[0], p[col]] as [number, number]);
  const sessAt = (col: number) => { const s = ser.filter(p => p[col] != null && p[0] >= t0 && p[0] <= t1); return (i: number) => ` · phiên ${s[i][5]}`; };
  const marker = isEnd ? null : T;
  return <section>
    <div className="card" style={{ marginBottom: 12 }}>
      <div className="ch"><div><h2>{cur} · {SECTOR[cur] || ""} · phiên {vnDate(b.day)}</h2>
        <p className="desc">{r ? <>Lúc {isEnd ? "cuối phiên LO" : hm(T)}: giá khớp <b className="num">{nf(r.price)}</b> · độ sâu <b className="num">{nf(r.depth, 1)} tỷ đ</b> · điểm rủi ro <b className="num">{nf(r.risk, 2, true)}</b> · NN ròng <b className="num">{nf(r.fnet, 1, true)} tỷ đ</b>. </> : null}
          Biểu đồ: khung giờ {hm(t0)}–{hm(t1)}, gộp theo phút; vùng xám là ngoài phiên khớp lệnh liên tục.</p></div>
        <button className="ctl" onClick={() => toggleWatch(cur)}>{watch.has(cur) ? "★ Đang theo dõi" : "☆ Theo dõi"}</button></div>
      <div className="chips">{syms.map(s => <button key={s} className={watch.has(s) ? "w" : ""} aria-pressed={s === cur} onClick={() => setSym(s)}>{s}</button>)}</div>
    </div>
    <div className="g2" style={{ gridTemplateColumns: "minmax(0,1fr) minmax(0,2fr)" }}>
      <div className="card"><h2>Sổ lệnh 3 mức</h2><Book r={noLO ? undefined : r} T={T} isEnd={isEnd} /></div>
      <div className="card"><h2>{cur} – Giá giữa (đ)</h2><LineChart pts={pts(1)} x0={t0} x1={t1} color="--s1" dec={0} label="Giá giữa" H={240} marker={marker} tipExtra={sessAt(1)} /></div>
    </div>
    <div className="g2e" style={{ gridTemplateColumns: "repeat(auto-fit,minmax(300px,1fr))" }}>
      {LINES.map(([t, col, dec, c]) => <div key={t} className="card"><h2>{cur} – {t}</h2>
        <LineChart pts={pts(col)} x0={t0} x1={t1} color={c} dec={dec} zero={col === 4} label={t} H={200} marker={marker} tipExtra={sessAt(col)} /></div>)}
    </div>
  </section>;
}

function Book({ r, T, isEnd }: { r?: Row; T: number; isEnd: boolean }) {
  if (!r) return <Info>Chưa vào phiên LO.</Info>;
  const maxV = Math.max(...r.bid.map(x => x[1] || 0), ...r.ask.map(x => x[1] || 0)) || 1;
  return <>
    <p className="desc">Lúc {isEnd ? "cuối phiên LO" : hm(T)} · giá giữa <b className="num">{nf(r.mid)}</b> · spread <b className="num">{nf(r.spread_bps, 1)} bps</b> ({nf(r.ticks)} bước giá) · OBI <b className="num">{nf(r.obi, 2, true)}</b></p>
    <div className="book num">
      <div className="hd">Chờ mua (KL)</div><div className="hd" style={{ textAlign: "center" }}>Giá</div><div className="hd" style={{ textAlign: "right" }}>Chờ bán (KL)</div>
      {[2, 1, 0].map(i => { const [p, v] = r.ask[i]; return [<div key={"a" + i} />, <div key={"ap" + i} className="px down">{nf(p)}</div>,
        <div key={"av" + i} className="lv ask"><i style={{ width: `${(v || 0) / maxV * 100}%` }} /><span>{nf(v)}</span></div>]; })}
      <div style={{ gridColumn: "1/-1", borderTop: "1px dashed var(--axis)", margin: "2px 0" }} />
      {[0, 1, 2].map(i => { const [p, v] = r.bid[i]; return [<div key={"bv" + i} className="lv bid"><i style={{ width: `${(v || 0) / maxV * 100}%` }} /><span>{nf(v)}</span></div>,
        <div key={"bp" + i} className="px up">{nf(p)}</div>, <div key={"b" + i} />]; })}
    </div>
  </>;
}
