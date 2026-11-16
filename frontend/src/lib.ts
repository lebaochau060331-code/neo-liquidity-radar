// Tiện ích dùng chung: định dạng số kiểu Việt Nam, giờ, màu, trượt giá (cùng thuật toán với est_slippage() bên Python).

export type Level = [number | null, number | null];
export interface Row {
  sym: string; sector: string; t: number; price: number; mid: number; spread_bps: number; ticks: number;
  depth: number; obi: number | null; fnet: number | null; rel: number | null; room: number | null;
  risk: number | null; flags: number; z: (number | null)[]; bid: Level[]; ask: Level[];
}

export const nf = (v: number | null | undefined, d = 0, sign = false) =>
  v == null || Number.isNaN(v) ? "—" :
    (sign && v > 0 ? "+" : "") + v.toLocaleString("vi-VN", { minimumFractionDigits: d, maximumFractionDigits: d });
export const vnDate = (s: string) => s.split("-").reverse().join("/");
export const hm = (m: number) => `${String((m / 60) | 0).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
export const toMin = (t: string) => { const [h, m] = t.split(":").map(Number); return h * 60 + m; };
export const median = (a: (number | null | undefined)[]) => {
  const b = a.filter((x): x is number => x != null).sort((x, y) => x - y);
  if (!b.length) return null;
  const m = b.length >> 1;
  return b.length % 2 ? b[m] : (b[m - 1] + b[m]) / 2;
};
// Thang phân kỳ xanh ↔ xám ↔ đỏ, t ∈ [-1, 1]; dùng color-mix nên tự đổi theo giao diện sáng/tối
export const diverge = (t: number) => {
  t = Math.max(-1, Math.min(1, t));
  return `color-mix(in srgb, var(${t < 0 ? "--div-neg" : "--div-pos"}) ${Math.round(Math.abs(t) * 100)}%, var(--div-mid))`;
};

export const store = {
  get<T>(k: string, d: T): T { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k: string, v: unknown) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* trình duyệt chặn lưu trữ */ } },
};

export function downloadCSV(name: string, header: string[], rows: unknown[][]) {
  const q = (v: unknown) => v == null ? "" : /[",;\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v);
  const blob = new Blob(["﻿" + [header, ...rows].map(r => r.map(q).join(",")).join("\n")], { type: "text/csv;charset=utf-8" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob); a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

export function slippage(r: Row, notionalBn: number, side: "buy" | "sell") {
  const levels = side === "buy" ? r.ask : r.bid;
  let remaining = notionalBn * 1e9, spent = 0, shares = 0;
  for (const [p, v] of levels) {
    const P = p || 0, V = v || 0, take = Math.min(remaining, P * V);
    spent += take; shares += P > 0 ? take / P : 0; remaining -= take;
  }
  const avg = shares > 0 ? spent / shares : NaN;
  return { avg, slip: side === "buy" ? (avg / r.mid - 1) * 1e4 : (1 - avg / r.mid) * 1e4, fill: spent / (notionalBn * 1e9) * 100 };
}

export const SECTOR: Record<string, string> = {
  ACB: "Ngân hàng", BID: "Ngân hàng", CTG: "Ngân hàng", HDB: "Ngân hàng", LPB: "Ngân hàng", MBB: "Ngân hàng", SHB: "Ngân hàng",
  SSB: "Ngân hàng", STB: "Ngân hàng", TCB: "Ngân hàng", VCB: "Ngân hàng", VIB: "Ngân hàng", VPB: "Ngân hàng",
  SSI: "Chứng khoán", TCX: "Chứng khoán", VHM: "Bất động sản", VIC: "Bất động sản", VRE: "Bất động sản",
  BSR: "Năng lượng", GAS: "Năng lượng", MCH: "Tiêu dùng", MSN: "Tiêu dùng", MWG: "Tiêu dùng", SAB: "Tiêu dùng", VNM: "Tiêu dùng",
  GVR: "Vật liệu", HPG: "Vật liệu", FPT: "Công nghệ", VJC: "Hàng không & du lịch", VPL: "Hàng không & du lịch",
};
export const SESS: Record<string, string> = {
  PRE: "Trước giờ", ATO: "Mở cửa (ATO)", LO: "Khớp lệnh liên tục", L: "Nghỉ trưa", ATC: "Đóng cửa (ATC)", PT: "Thỏa thuận", C: "Đóng cửa",
};
export const ALERT_RULES: [number, number][] = [[0, 1], [1, -1], [2, 1], [2, -1]]; // (chỉ số z, chiều) theo bit cờ
export const ALERT_STYLE: [string, string][] = [["--critical", "!"], ["--serious", "!"], ["--div-neg", "↑"], ["--div-pos", "↓"]];

// ---- tooltip dùng chung (một phần tử, đặt vị trí theo chuột) ----
export function showTip(e: { clientX: number; clientY: number }, html: string) {
  const tip = document.getElementById("tip");
  if (!tip) return;
  tip.innerHTML = html; tip.style.display = "block";
  const w = tip.offsetWidth, h = tip.offsetHeight;
  tip.style.left = Math.min(e.clientX + 14, innerWidth - w - 8) + "px";
  tip.style.top = (e.clientY + h + 20 > innerHeight ? e.clientY - h - 12 : e.clientY + 14) + "px";
}
export const hideTip = () => { const t = document.getElementById("tip"); if (t) t.style.display = "none"; };
