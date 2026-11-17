// Trạng thái tại thời điểm T (phát lại phiên) dựng từ gói dữ liệu theo phút của /api/day.
import type { Bundle } from "./api";
import { ALERT_RULES, median, Row, SECTOR } from "./lib";

export interface Alert { sym: string; i: number; z: number | null }

export const colIndex = (b: Bundle) => Object.fromEntries(b.cols.map((c, i) => [c, i + 1])) as Record<string, number>;

// Quan sát LO cuối cùng của mã ≤ T (đã gộp theo phút ở backend)
export function rowAt(b: Bundle, sym: string, T: number) {
  const a = b.snap[sym];
  let lo = 0, hi = a.length - 1, ans = -1;
  while (lo <= hi) { const m = (lo + hi) >> 1; if ((a[m][0] as number) <= T) { ans = m; lo = m + 1; } else hi = m - 1; }
  return ans < 0 ? null : a[ans];
}

export function snapshot(b: Bundle, T: number): Row[] {
  const C = colIndex(b);
  return Object.keys(b.snap).sort().map(sym => {
    const r = rowAt(b, sym, T);
    if (!r) return null;
    const g = (c: string) => r[C[c]] as number;
    return {
      sym, sector: SECTOR[sym] || "Khác", t: r[0] as number, price: g("close"), mid: g("mid"), spread_bps: g("spread_bps"),
      ticks: g("spread_ticks"), depth: g("depth_bn"), obi: g("obi"), fnet: g("foreign_net_bn"), rel: g("spread_rel"),
      room: g("room_used_pct"), risk: g("risk_score"), flags: g("flags") || 0, z: [g("z_spread"), g("z_depth"), g("z_obi")],
      bid: [[g("bid1"), g("bidv1")], [g("bid2"), g("bidv2")], [g("bid3"), g("bidv3")]],
      ask: [[g("ask1"), g("askv1")], [g("ask2"), g("askv2")], [g("ask3"), g("askv3")]],
    } as Row;
  }).filter((r): r is Row => r != null);
}

// Cờ do backend tính đúng theo cửa sổ, |z| và k đang chọn: bit i = loại cảnh báo i
export function alertsOf(rows: Row[]): Alert[] {
  const out: Alert[] = [];
  for (const r of rows) ALERT_RULES.forEach(([zi], i) => { if ((r.flags >> i) & 1) out.push({ sym: r.sym, i, z: r.z[zi] }); });
  return out.sort((a, b) => Math.abs(b.z ?? 0) - Math.abs(a.z ?? 0));
}

// Khối ngoại ròng cả rổ theo phút, đến T
export function foreignSeries(b: Bundle, T: number): [number, number][] {
  const C = colIndex(b), syms = Object.keys(b.snap);
  return b.minutes.filter(m => m <= T).map(m => [m, syms.reduce((a, s) => a + ((rowAt(b, s, m)?.[C.foreign_net_bn] as number) || 0), 0)]);
}

// Ô bản đồ nhiệt của khung 15 phút đang chứa T: chỉ dùng các phút ≤ T (không nhìn trước khi phát lại)
export function heatValue(b: Bundle, sym: string, bucket: number, T: number): number | null | undefined {
  if (bucket + 15 <= T + 1) return b.heat[sym]?.[bucket];
  const C = colIndex(b);
  return median((b.snap[sym] || []).filter(r => (r[0] as number) >= bucket && (r[0] as number) <= T).map(r => r[C.spread_rel] as number));
}
