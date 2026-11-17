// Biểu đồ SVG tự vẽ (giữ đúng giao diện bản nháp đã duyệt, không cần thư viện biểu đồ).
import { useEffect, useRef, useState } from "react";
import { hideTip, hm, nf, showTip } from "./lib";

export function useWidth<T extends HTMLElement>(fallback = 500): [React.RefObject<T>, number] {
  const ref = useRef<T>(null);
  const [w, setW] = useState(fallback);
  useEffect(() => {
    if (!ref.current) return;
    const ro = new ResizeObserver(([e]) => setW(Math.max(200, Math.floor(e.contentRect.width))));
    ro.observe(ref.current);
    return () => ro.disconnect();
  }, []);
  return [ref, w];
}

export interface Bar { k: string; v: number | null; c?: string }
// Cột dọc có trục 0; lim -> trục đối xứng [-lim, lim]
export function VBars({ items, H = 230, lim, posVar = "--div-neg", negVar = "--div-pos", dec = 2, label = "", unit = "", rot = true, hl }:
  { items: Bar[]; H?: number; lim?: number; posVar?: string; negVar?: string; dec?: number; label?: string; unit?: string; rot?: boolean; hl?: number }) {
  const [ref, W] = useWidth<HTMLDivElement>();
  const m = { l: 40, r: 4, t: 8, b: rot ? 44 : 22 };
  const vals = items.map(d => d.v).filter((v): v is number => v != null);
  let lo = Math.min(0, ...vals), hi = Math.max(0, ...vals);
  if (lim) { lo = -lim; hi = lim; }
  if (hi === lo) hi = lo + 1;
  if (!lim) { const pad = (hi - lo) * .08; hi += pad; if (lo < 0) lo -= pad; }
  const n = Math.max(items.length, 1), bw = (W - m.l - m.r) / n;
  const y = (v: number) => m.t + (1 - (v - lo) / (hi - lo)) * (H - m.t - m.b), y0 = y(0);
  const ticks = Array.from({ length: 5 }, (_, i) => lo + (hi - lo) * i / 4);
  return (
    <div ref={ref}>
      <svg width={W} height={H} role="img" aria-label={label} onMouseLeave={hideTip}>
        {ticks.map((v, i) => <g key={i}><line x1={m.l} x2={W - m.r} y1={y(v)} y2={y(v)} stroke="var(--grid)" />
          <text x={m.l - 6} y={y(v) + 4} textAnchor="end">{nf(v, Math.abs(hi - lo) < 3 ? 1 : 0)}</text></g>)}
        <line x1={m.l} x2={W - m.r} y1={y0} y2={y0} stroke="var(--axis)" />
        {items.map((d, i) => {
          const x = m.l + i * bw + 1, w = Math.max(bw - 2, 1);
          return <g key={d.k + i}>
            {d.v != null && <rect x={x} y={Math.min(y(d.v), y0)} width={w} height={Math.max(Math.abs(y(d.v) - y0), 1)} rx={Math.min(3, w / 2)}
              fill={`var(${d.c || (d.v >= 0 ? posVar : negVar)})`} fillOpacity={hl != null && hl !== i ? .45 : 1} />}
            <rect x={x - 1} y={m.t} width={bw} height={H - m.t - m.b} fill="transparent"
              onMouseMove={e => showTip(e, `<b>${d.k}</b><br><span class="k">${label}</span> <b class="num">${nf(d.v, dec, lim != null)}${unit}</b>`)} />
            {rot ? <text transform={`translate(${x + w / 2 + 3},${H - m.b + 8}) rotate(-60)`} textAnchor="end">{d.k}</text>
              : i % Math.ceil(n / 9) === 0 && <text x={x + w / 2} y={H - 6} textAnchor="middle">{d.k}</text>}
          </g>;
        })}
      </svg>
    </div>
  );
}

const BANDS: [number, number, string][] = [[540, 555, "ATO"], [690, 780, "nghỉ trưa"], [870, 900, "ATC/đóng"]];
// Đường theo phút; điểm cách nhau > 20 phút thì ngắt nét (nghỉ trưa); vùng xám = ngoài phiên LO
export function LineChart({ pts, x0, x1, color, dec = 1, zero = false, label, H = 220, marker, tipExtra }:
  { pts: [number, number][]; x0: number; x1: number; color: string; dec?: number; zero?: boolean; label: string; H?: number;
    marker?: number | null; tipExtra?: (i: number) => string }) {
  const [ref, W] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const m = { l: 52, r: 10, t: 10, b: 26 };
  if (!pts.length) return <div ref={ref} className="info"><span className="ic" style={{ "--c": "var(--accent)" } as React.CSSProperties}>i</span><span>Không có quan sát trong khung giờ đã chọn.</span></div>;
  const ys = pts.map(p => p[1]);
  let lo = Math.min(...ys, ...(zero ? [0] : [])), hi = Math.max(...ys, ...(zero ? [0] : []));
  const pad = (hi - lo) * .08 || 1; lo -= pad; hi += pad;
  const X = (v: number) => m.l + (v - x0) / (x1 - x0) * (W - m.l - m.r);
  const Y = (v: number) => m.t + (1 - (v - lo) / (hi - lo)) * (H - m.t - m.b);
  let d = "", prev: number | null = null;
  for (const [x, yv] of pts) { d += `${d && !(prev != null && x - prev > 20) ? "L" : "M"}${X(x).toFixed(1)},${Y(yv).toFixed(1)}`; prev = x; }
  const step = (x1 - x0) > 240 ? 60 : (x1 - x0) > 90 ? 30 : 15;
  const xt: number[] = [];
  for (let t = Math.ceil(x0 / step) * step; t <= x1; t += step) xt.push(t);
  const move = (e: React.MouseEvent<SVGRectElement>) => {
    const mx = e.clientX - (e.currentTarget.ownerSVGElement as SVGSVGElement).getBoundingClientRect().left;
    const tv = x0 + (mx - m.l) / (W - m.l - m.r) * (x1 - x0);
    let bi = 0;
    pts.forEach((p, i) => { if (Math.abs(p[0] - tv) < Math.abs(pts[bi][0] - tv)) bi = i; });
    setHover(bi);
    showTip(e, `<b class="num">${hm(pts[bi][0])}</b>${tipExtra ? tipExtra(bi) : ""}<br><span class="k">${label}</span> <b class="num">${nf(pts[bi][1], dec, zero)}</b>`);
  };
  return (
    <div ref={ref}>
      <svg width={W} height={H} style={{ marginTop: 8 }} onMouseLeave={() => { hideTip(); setHover(null); }}>
        {BANDS.map(([a, b, lab]) => { const A = Math.max(a, x0), B = Math.min(b, x1); if (B <= A) return null;
          return <g key={lab}><rect x={X(A)} y={m.t} width={X(B) - X(A)} height={H - m.t - m.b} fill="var(--surface-2)" />
            {X(B) - X(A) > 34 && <text x={(X(A) + X(B)) / 2} y={m.t + 14} textAnchor="middle">{lab}</text>}</g>; })}
        {Array.from({ length: 4 }, (_, i) => lo + (hi - lo) * (i + .5) / 4).map((v, i) => <g key={i}>
          <line x1={m.l} x2={W - m.r} y1={Y(v)} y2={Y(v)} stroke="var(--grid)" />
          <text x={m.l - 6} y={Y(v) + 4} textAnchor="end">{nf(v, dec)}</text></g>)}
        {xt.map(t => <text key={t} x={X(t)} y={H - 6} textAnchor="middle">{hm(t)}</text>)}
        {zero && <line x1={m.l} x2={W - m.r} y1={Y(0)} y2={Y(0)} stroke="var(--axis)" strokeDasharray="4 4" />}
        <path d={d} fill="none" stroke={`var(${color})`} strokeWidth={2} strokeLinejoin="round" />
        {marker != null && marker >= x0 && marker <= x1 && <g>
          <line x1={X(marker)} x2={X(marker)} y1={m.t} y2={H - m.b} stroke="var(--ink-2)" strokeDasharray="3 3" />
          <text x={X(marker) + 4} y={H - m.b - 4} style={{ fill: "var(--ink-2)" }}>{hm(marker)}</text></g>}
        {hover != null && <g>
          <line x1={X(pts[hover][0])} x2={X(pts[hover][0])} y1={m.t} y2={H - m.b} stroke="var(--axis)" />
          <circle cx={X(pts[hover][0])} cy={Y(pts[hover][1])} r={4} fill={`var(${color})`} stroke="var(--surface)" strokeWidth={2} /></g>}
        <rect x={m.l} y={m.t} width={Math.max(W - m.l - m.r, 0)} height={H - m.t - m.b} fill="transparent" onMouseMove={move} />
      </svg>
    </div>
  );
}

export function Sparkline({ pts, marker }: { pts: [number, number][]; marker?: number | null }) {
  if (pts.length < 2) return <svg width={96} height={40} />;
  const v = pts.map(p => p[1]), lo = Math.min(...v), hi = Math.max(...v), x0 = pts[0][0], x1 = pts[pts.length - 1][0];
  const X = (t: number) => 1 + (t - x0) / ((x1 - x0) || 1) * 94, Y = (y: number) => 38 - (y - lo) / (hi - lo || 1) * 34;
  return (
    <svg width={96} height={40} aria-label="Diễn biến VN30 trong phiên">
      <polyline points={pts.map(p => `${X(p[0]).toFixed(1)},${Y(p[1]).toFixed(1)}`).join(" ")} fill="none" stroke="var(--s1)" strokeWidth={1.5} strokeLinejoin="round" />
      {marker != null && <line x1={X(marker)} x2={X(marker)} y1={0} y2={40} stroke="var(--ink-2)" strokeDasharray="2 2" />}
    </svg>
  );
}
