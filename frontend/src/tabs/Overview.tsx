import { useState } from "react";
import type { Ctx } from "../App";
import { VBars } from "../charts";
import { ALERT_STYLE, diverge, downloadCSV, hideTip, hm, median, nf, Row, SECTOR, showTip } from "../lib";
import { heatValue } from "../model";
import { cv, InlineBar, Info, Kpi, Seg, Warn } from "../ui";

export default function Overview(c: Ctx) {
  return <section>
    <Kpis {...c} />
    <div className="g2">
      <Heat {...c} />
      <div className="stack">
        <Alerts {...c} />
        <div className="card"><h2>OBI hiện tại theo mã</h2><p className="desc">Mất cân bằng sổ lệnh 3 mức: dương = chờ mua nhiều hơn chờ bán.</p>
          {c.noLO ? <Info>Chưa vào phiên LO.</Info> :
            <VBars items={c.rows.filter(r => r.obi != null).sort((a, b) => (b.obi as number) - (a.obi as number)).map(r => ({ k: r.sym, v: r.obi }))} lim={1} label="OBI" />}
          <div className="legend"><span className="pill"><span className="dot" style={cv("--div-neg")} />Nghiêng mua</span><span className="pill"><span className="dot" style={cv("--div-pos")} />Nghiêng bán</span></div></div>
      </div>
    </div>
    <Rank {...c} />
  </section>;
}

function Kpis({ rows, noLO }: Ctx) {
  const R = noLO ? [] : rows;
  if (!R.length) return <div className="kpis">{["Spread trung vị VN30", "Độ sâu sổ lệnh (3 mức)", "OBI trung bình rổ", "Khối ngoại ròng"].map((l, i) =>
    <Kpi key={l} label={l} value="—" sub={i ? "" : "chưa vào phiên LO"} />)}</div>;
  const obi = R.reduce((s, r) => s + (r.obi || 0), 0) / R.length, fn = R.reduce((s, r) => s + (r.fnet || 0), 0);
  return <div className="kpis">
    <Kpi label="Spread trung vị VN30" value={nf(median(R.map(r => r.spread_bps)), 1) + " bps"} sub={`${R.filter(r => r.ticks === 1).length}/${R.length} mã chặt 1 bước giá`} />
    <Kpi label="Độ sâu sổ lệnh (3 mức)" value={nf(R.reduce((s, r) => s + (r.depth || 0), 0)) + " tỷ đ"} sub="tổng chờ mua + chờ bán" />
    <Kpi label="OBI trung bình rổ" value={nf(obi, 2, true)} sub={`${R.filter(r => (r.obi ?? 0) > 0).length} mã nghiêng mua · ${R.filter(r => (r.obi ?? 0) < 0).length} nghiêng bán`} />
    <Kpi label="Khối ngoại ròng" value={nf(fn, 1, true) + " tỷ đ"} sub={fn >= 0 ? "mua ròng" : "bán ròng"} />
  </div>;
}

function Heat({ b, T, t0, t1, noLO, openSym }: Ctx) {
  const [by, setBy] = useState<"sym" | "sector">("sym");
  const syms = Object.keys(b.snap).sort();
  const buckets = [...new Set(Object.values(b.heat).flatMap(o => Object.keys(o).map(Number)))].sort((x, y) => x - y).filter(x => x >= t0 && x <= t1);
  const head = <div className="ch"><div><h2>Bản đồ spread so với mức thường</h2><p className="desc">{by === "sym"
    ? "Mỗi ô = trung vị spread trong 15 phút ÷ trung vị spread phiên LO các ngày trước của chính mã. Đỏ: đắt hơn thường; xanh: rẻ hơn. Bấm tên mã để xem chi tiết."
    : "Mỗi ô = trung vị của các mã trong ngành (spread ÷ mức thường của từng mã), theo khung 15 phút."}</p></div>
    <Seg value={by} options={[["sym", "Theo mã"], ["sector", "Theo ngành"]]} onChange={setBy} /></div>;
  if (noLO || !buckets.length) return <div className="card">{head}<Info>{noLO ? "Chưa vào phiên khớp lệnh liên tục (LO): bản đồ bắt đầu từ 9:15." : "Không có quan sát LO nào trong khung giờ đã chọn."}</Info></div>;
  const val = (s: string, bk: number) => heatValue(b, s, bk, T);
  let rows: { name: string; key: string | null; v: (bk: number) => number | null | undefined }[];
  if (by === "sym") rows = syms.map(s => ({ name: s, key: s, v: (bk: number) => val(s, bk) }));
  else {
    const groups: Record<string, string[]> = {};
    syms.forEach(s => (groups[SECTOR[s] || "Khác"] ||= []).push(s));
    rows = Object.entries(groups).map(([g, ss]) => ({ name: `${g} (${ss.length})`, key: null, v: (bk: number) => median(ss.map(s => val(s, bk))) }));
  }
  const vis = (bk: number) => bk <= T;
  const score = (r: typeof rows[0]) => { const v = buckets.filter(vis).map(r.v).filter((x): x is number => x != null); return v.reduce((a, x) => a + Math.log2(x), 0) / (v.length || 1); };
  rows.sort((x, y) => score(y) - score(x));
  const every = Math.ceil(buckets.length / 10);
  return <div className="card">{head}
    <div className="hm num" style={{ gridTemplateColumns: `${by === "sym" ? 44 : 150}px repeat(${buckets.length}, minmax(0,1fr))` }} onMouseLeave={hideTip}>
      <div />{buckets.map((bk, i) => <div key={bk} className="t">{i % every === 0 ? hm(bk) : ""}</div>)}
      {rows.map(r => [<div key={r.name} className="s" title={r.name} onClick={() => r.key && openSym(r.key)}>{r.name}</div>,
        ...buckets.map(bk => {
          if (!vis(bk)) return <div key={r.name + bk} className="c fut" />;
          const v = r.v(bk), part = bk + 15 > T + 1;
          return <div key={r.name + bk} className={`c${v == null ? " na" : ""}${part ? " part" : ""}`} style={v == null ? undefined : { "--bg": diverge(Math.log2(v)) } as React.CSSProperties}
            onClick={() => r.key && openSym(r.key)}
            onMouseMove={e => showTip(e, `<b>${r.name}</b> · ${hm(bk)}–${hm(bk + 15)}${part ? " (đến " + hm(T) + ")" : ""}<br><span class="k">Spread / mức thường</span> <b class="num">${v == null ? "không có dữ liệu" : "×" + nf(v, 2)}</b>`)} />;
        })])}
    </div>
    <div className="legend"><span>×0,5</span><span className="ramp" style={{ background: `linear-gradient(90deg,${[-1, -.5, 0, .5, 1].map(diverge).join(",")})` }} /><span>×2</span>
      <span style={{ marginLeft: 12 }}>Ô gạch: không có quan sát LO · viền đứt: sau thời điểm đang xem / khung đang dở</span></div>
  </div>;
}

function Alerts({ b, alerts, isEnd, T, noLO, rows, watch }: Ctx) {
  const zs = nf(b.z, b.z % 1 ? 1 : 0);
  const noHist = rows.length > 0 && rows.every(r => r.z.every(x => x == null));
  return <div className="card"><h2>Cảnh báo</h2>
    <p className="desc">|z| &gt; {zs} kéo dài ≥ {b.k} quan sát · cửa sổ {b.window} · {isEnd ? (b.t_lo ? `trạng thái LO lúc ${b.t_lo}` : "") : `phát lại lúc ${hm(T)}`}</p>
    {noLO ? <Info>Chưa vào phiên LO: cảnh báo chỉ tính trên sổ lệnh khớp liên tục (từ 9:15).</Info>
      : noHist ? <Info>Chưa đủ lịch sử phiên LO để tính z-score, nên chưa đánh giá được trạng thái bất thường.</Info>
        : alerts.length ? alerts.map(a => { const [c, ic] = ALERT_STYLE[a.i];
          return <div key={a.sym + a.i} className="alert"><span className="ic" style={cv(c)}>{ic}</span><div><b>{watch.has(a.sym) ? "★ " : ""}{a.sym}</b> · {b.alert_labels[a.i]}<div className="sub num">z = {nf(a.z, 1, true)}</div></div></div>; })
          : <Info c="--good" ic="✓">Không có trạng thái bất thường {isEnd ? `(|z| > ${zs} kéo dài ≥ ${b.k} quan sát)` : `lúc ${hm(T)}`}.</Info>}
  </div>;
}

function Rank({ rows, noLO, isEnd, T, b, watch, toggleWatch, openSym }: Ctx) {
  const [key, setKey] = useState<"risk" | "rel">("rel");
  const [only, setOnly] = useState(false);
  let R = only ? rows.filter(r => watch.has(r.sym)) : [...rows];
  const noScore = R.every(r => r[key] == null);
  R.sort(noScore ? (x, y) => (y.ticks - x.ticks) || (x.depth - y.depth) : (x, y) => (y[key] ?? -1e9) - (x[key] ?? -1e9));
  const nd = (col: keyof Row) => R.every(x => x[col] == null) ? <span className="sub">chưa đủ dữ liệu</span> : "—";
  const csv = () => downloadCSV(`xep_hang_${b.day}_${hm(T).replace(":", "")}.csv`,
    ["Mã", "Ngành", "Điểm rủi ro", "Spread / mức thường", "Giá khớp", "Spread (bps)", "Spread (bước giá)", "Độ sâu (tỷ đ)", "OBI", "NN ròng (tỷ đ)"],
    R.map(r => [r.sym, r.sector, r.risk, r.rel, r.price, r.spread_bps, r.ticks, r.depth, r.obi, r.fnet]));
  return <div className="card">
    <div className="ch"><div><h2>Xếp hạng rủi ro thanh khoản</h2><p className="desc">{key === "risk"
      ? "Điểm rủi ro = z(spread theo bước giá) − z(độ sâu): lệch so với ~6 phút gần nhất của chính mã, báo trước chi phí yếu (mục 7.6 báo cáo). Bấm ☆ để theo dõi, bấm dòng để xem chi tiết."
      : "Spread hiện tại ÷ mức thường của mã (mặc định): báo trước spread ~1 phút sau tốt hơn điểm rủi ro (Spearman 0,75 so với 0,04; trượt giá 0,37 so với 0,13), chủ yếu vì spread rất bền. Bấm ☆ để theo dõi, bấm dòng để xem chi tiết."}</p></div>
      <div className="hctl">
        <label className="sub"><input type="checkbox" checked={only} onChange={e => setOnly(e.target.checked)} /> Chỉ mã theo dõi (★)</label>
        <Seg value={key} options={[["rel", "Spread / mức thường"], ["risk", "Điểm rủi ro"]]} onChange={setKey} />
        <button className="ctl" onClick={csv} disabled={!R.length}>⤓ CSV</button></div></div>
    {noLO ? <Info>Chưa vào phiên khớp lệnh liên tục (LO): sổ lệnh ATO/đấu giá không so được nên chưa xếp hạng. Phiên LO của HOSE bắt đầu lúc 9:15.</Info>
      : !R.length ? <Info>Chưa có mã nào trong danh sách theo dõi. Bấm ☆ ở bảng để thêm.</Info>
        : <div className="tw"><table><thead><tr><th className="l"></th><th>#</th><th className="l">Mã</th><th className="l">Ngành</th><th>Điểm rủi ro</th><th>Spread / mức thường</th><th>Giá khớp</th><th>Spread (bps)</th><th>Spread (bước giá)</th><th>Độ sâu (tỷ đ)</th><th>OBI</th><th>NN ròng (tỷ đ)</th></tr></thead>
          <tbody>{R.map((r, i) => <tr key={r.sym} data-sym={r.sym} onClick={() => openSym(r.sym)}>
            <td className="l"><button className={`star${watch.has(r.sym) ? " on" : ""}`} aria-label={`Theo dõi ${r.sym}`} onClick={e => { e.stopPropagation(); toggleWatch(r.sym); }}>{watch.has(r.sym) ? "★" : "☆"}</button></td>
            <td className="num" style={{ color: "var(--muted)" }}>{i + 1}</td><td className="sym l">{r.sym}</td><td className="l sub">{r.sector}</td>
            <td>{r.risk == null ? nd("risk") : <InlineBar v={r.risk} lim={4} label={nf(r.risk, 2, true)} />}</td>
            <td>{r.rel == null ? nd("rel") : <InlineBar v={Math.log2(r.rel)} lim={1} label={"×" + nf(r.rel, 2)} />}</td>
            <td className="num">{nf(r.price)}</td><td className="num">{nf(r.spread_bps, 1)}</td>
            <td className="num">{r.ticks > 1 ? <Warn title="Giãn hơn 1 bước giá">{r.ticks}</Warn> : nf(r.ticks)}</td>
            <td className="num">{nf(r.depth, 1)}</td><td><InlineBar v={r.obi} lim={1} label={nf(r.obi, 2, true)} pos="--div-neg" neg="--div-pos" /></td>
            <td className={`num ${(r.fnet ?? 0) > 0 ? "up" : (r.fnet ?? 0) < 0 ? "down" : ""}`}>{nf(r.fnet, 1, true)}</td></tr>)}</tbody></table></div>}
    <p className="desc" style={{ margin: "10px 0 0" }}>{isEnd ? (b.t_lo ? `Trạng thái phiên khớp lệnh liên tục (LO) lúc ${b.t_lo}; sổ lệnh ATC/đóng cửa không dùng để xếp hạng.` : "") : `Trạng thái lúc ${hm(T)} (phát lại).`}
      {noScore && !noLO ? " Chưa đủ lịch sử: tạm xếp theo spread (bước giá), rồi độ sâu tăng dần. Điểm rủi ro cần ≥ 20 quan sát LO trước đó; mức thường cần ít nhất 1 ngày trước." : ""}</p>
  </div>;
}
