import { useState } from "react";
import type { Ctx } from "../App";
import { downloadCSV, hm, nf, slippage } from "../lib";
import { snapshot } from "../model";
import { Info, Kpi, Seg, Warn } from "../ui";

export default function CostTab(c: Ctx) {
  const [notional, setNotional] = useState(1);
  const [side, setSide] = useState<"buy" | "sell">("buy");
  const [input, setInput] = useState("1");
  const { rows, noLO, isEnd, T, b, watch, openSym } = c;
  const tbl = rows.map(r => ({ ...r, ...slippage(r, notional, side) })).sort((x, y) => (x.fill - y.fill) || (y.slip - x.slip));
  const part = tbl.filter(r => r.fill < 100).length;
  const csv = () => downloadCSV(`truot_gia_${side}_${notional}ty_${b.day}_${hm(T).replace(":", "")}.csv`,
    ["Mã", "Giá giữa", "Giá TB ước tính", "Trượt giá (bps)", "Chi phí (triệu đ)", "% khớp trong 3 mức"],
    tbl.map(r => [r.sym, r.mid, Math.round(r.avg), +r.slip.toFixed(2), +(r.slip / 1e4 * notional * 1e3).toFixed(2), +r.fill.toFixed(1)]));
  return <section>
    <div className="card" style={{ marginBottom: 12 }}>
      <div className="ch"><div><h2>Trượt giá ước tính khi khớp ngay</h2>
        <p className="desc">{side === "buy" ? "Mua quét Ask1→Ask3" : "Bán quét Bid1→Bid3"}; trượt giá so với giá giữa (đã gồm nửa spread), chưa gồm phí/thuế. Sổ lệnh lúc {isEnd ? "cuối phiên LO" : hm(T)}.</p></div>
        <div className="hctl">
          <label className="sub">Giá trị lệnh <input className="ctl num" type="number" min={0.1} max={50} step={0.5} style={{ width: 80 }} value={input}
            onChange={e => { setInput(e.target.value); const v = +e.target.value; if (v >= 0.1 && v <= 50) setNotional(v); }} /> tỷ đ</label>
          <Seg value={side} options={[["buy", "Mua"], ["sell", "Bán"]]} onChange={setSide} />
          <button className="ctl" onClick={csv} disabled={noLO}>⤓ CSV</button></div></div>
      {noLO ? <Info>Chưa vào phiên LO: sổ lệnh ATO chưa khớp liên tục nên chưa ước tính trượt giá.</Info> : <>
        <div className="tw" style={{ maxHeight: 420 }}><table>
          <thead><tr><th className="l">Mã</th><th>Giá giữa</th><th>Giá TB ước tính</th><th>Trượt giá (bps)</th><th>Chi phí (triệu đ)</th><th>% khớp trong 3 mức</th></tr></thead>
          <tbody>{tbl.map(r => <tr key={r.sym} data-sym={r.sym} onClick={() => openSym(r.sym)}>
            <td className="sym l">{watch.has(r.sym) ? "★ " : ""}{r.sym}</td><td className="num">{nf(r.mid)}</td><td className="num">{nf(r.avg)}</td>
            <td className="num">{nf(r.slip, 1)}</td><td className="num">{nf(r.slip / 1e4 * notional * 1e3, 1)}</td>
            <td className="num">{r.fill < 100 ? <Warn>⚠ {nf(r.fill)}%</Warn> : "100%"}</td></tr>)}</tbody></table></div>
        <p className="desc" style={{ margin: "10px 0 0" }}><b>{part} mã</b> không đủ độ sâu 3 mức cho lệnh {nf(notional, notional % 1 ? 1 : 0)} tỷ (⚠): trượt giá thực tế còn <b>lớn hơn</b> số hiển thị.</p></>}
    </div>
    <Split {...c} notional={notional} side={side} />
  </section>;
}

// Chia lệnh: mỗi phần quét sổ lệnh thật tại thời điểm của nó (bỏ qua tác động của chính lệnh lên sổ lệnh)
function Split({ b, T, isEnd, noLO, notional, side }: Ctx & { notional: number; side: "buy" | "sell" }) {
  const syms = Object.keys(b.snap).sort();
  const [sym, setSym] = useState(syms.includes("VJC") ? "VJC" : syms[0]);
  const [n, setN] = useState(5), [gap, setGap] = useState(3);
  const head = <div className="ch"><div><h2>Ước tính chia lệnh</h2><p className="desc">Khớp một lần, hay chia thành nhiều phần cách nhau vài phút? Dùng sổ lệnh thật của phiên tại từng thời điểm; giả định lệnh của bạn không làm thay đổi sổ lệnh. Chỉ ước tính, không gửi lệnh.</p></div>
    <div className="hctl"><label className="sub">Mã <select className="ctl" value={sym} onChange={e => setSym(e.target.value)}>{syms.map(s => <option key={s}>{s}</option>)}</select></label>
      <label className="sub">Số phần <input className="ctl num" type="number" min={1} max={20} style={{ width: 64 }} value={n} onChange={e => { const v = +e.target.value; if (v >= 1 && v <= 20) setN(v); }} /></label>
      <label className="sub">Cách nhau <input className="ctl num" type="number" min={1} max={30} style={{ width: 64 }} value={gap} onChange={e => { const v = +e.target.value; if (v >= 1 && v <= 30) setGap(v); }} /> phút</label></div></div>;
  if (noLO || !sym) return <div className="card">{head}<Info>Chưa vào phiên LO.</Info></div>;
  const mins = b.minutes, END = mins[mins.length - 1];
  const at = (t: number) => snapshot(b, t).find(r => r.sym === sym);
  const t0 = isEnd ? mins[0] : T;
  const first = at(t0);
  if (!first) return <div className="card">{head}<Info>{sym} chưa có quan sát LO lúc {hm(t0)}.</Info></div>;
  const one = slippage(first, notional, side);
  const slices: { t: number; mid: number; avg: number; slip: number; fill: number }[] = [];
  let t: number | undefined = t0;
  for (let i = 0; i < n && t != null; i++) {
    const r = at(t)!;
    slices.push({ t, mid: r.mid, ...slippage(r, notional / n, side) });
    let next = t + gap;
    if (next >= 690 && next < 780) next = 780 + (next - 690);   // nhảy qua nghỉ trưa
    t = next > END ? undefined : mins.find(m => m >= next);
  }
  const done = slices.length, value = notional / n * done;
  const avgSlip = slices.reduce((a, s) => a + s.slip, 0) / done;
  const fillAll = slices.reduce((a, s) => a + s.fill, 0) / done;
  const save = one.slip - avgSlip;
  return <div className="card">{head}
    <div className="stats">
      <Kpi small label="Khớp một lần" value={`${nf(one.slip, 1)} bps`} sub={`lúc ${hm(t0)} · khớp ${nf(one.fill)}% trong 3 mức`} />
      <Kpi small label={`Chia ${done} phần`} value={`${nf(avgSlip, 1)} bps`} sub={`${hm(slices[0].t)}–${hm(slices[done - 1].t)} · khớp ${nf(fillAll)}%`} />
      <Kpi small label="Chênh lệch" value={`${nf(save, 1, true)} bps`} sub={`≈ ${nf(save / 1e4 * value * 1e3, 1, true)} triệu đ cho ${nf(value, 1)} tỷ`} />
      {done < n && <div style={{ gridColumn: "1/-1" }}><Info c="--warning" ic="!">Chỉ xếp được {done}/{n} phần trước khi hết phiên LO (14:30).</Info></div>}
      {one.fill < 100 && <div style={{ gridColumn: "1/-1" }}><Info c="--critical" ic="!">Khớp một lần không đủ độ sâu 3 mức ({nf(one.fill)}%): chi phí thật của phương án này còn cao hơn số hiển thị, nên mức tiết kiệm thật lớn hơn.</Info></div>}
    </div>
    <p className="desc">{isEnd ? "Bắt đầu từ đầu phiên LO; kéo thanh phát lại để chọn thời điểm bắt đầu khác." : `Bắt đầu lúc ${hm(T)} (thời điểm đang phát lại).`}</p>
    <div className="tw" style={{ maxHeight: 320 }}><table>
      <thead><tr><th className="l">Phần</th><th>Thời điểm</th><th>Giá trị (tỷ đ)</th><th>Giá giữa</th><th>Giá TB ước tính</th><th>Trượt giá (bps)</th><th>% khớp</th></tr></thead>
      <tbody>{slices.map((s, i) => <tr key={i}><td className="l">{i + 1}</td><td className="num">{hm(s.t)}</td><td className="num">{nf(notional / n, 2)}</td><td className="num">{nf(s.mid)}</td>
        <td className="num">{nf(s.avg)}</td><td className="num">{nf(s.slip, 1)}</td><td className="num">{s.fill < 100 ? <Warn>⚠ {nf(s.fill)}%</Warn> : "100%"}</td></tr>)}</tbody></table></div>
  </div>;
}
