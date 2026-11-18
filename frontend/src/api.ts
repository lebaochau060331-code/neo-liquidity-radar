// Gọi API chỉ đọc của backend (FastAPI). Mọi số liệu đã tính ở backend/radar.py.

export interface Status {
  version: number; day: string; last: string; last_session: string;
  collector: { ts: string; ok: boolean; message: string } | null;
  index: { value: number; chg: number; adv: number; dec: number; nc: number; time: string } | null;
}
export interface Bundle {
  day: string; window: number; z: number; k: number; version: number; cols: string[]; alert_labels: string[];
  minutes: number[]; last: string; last_session: string; t_lo: string | null;
  snap: Record<string, (number | null)[][]>;
  series: Record<string, [number, number | null, number | null, number | null, number | null, string][]>;
  heat: Record<string, Record<string, number | null>>;
  index: [number, number, number, number, number, number, string][];
}
export interface Hours {
  buckets: number[]; days: string[];
  basket: Record<"spread" | "depth" | "cost", (number | null)[]>;
  sym: Record<string, Record<"spread" | "depth" | "cost", (number | null)[]>>;
}
type Stat = { n: number; mean: number | null; median: number | null };
export interface Validation {
  fwd_from: string; cut: string;
  ev: Record<"test" | "fwd", Record<string, Stat>>;
  ev_rel: Record<"test" | "fwd", Record<string, Stat>>;  // chi phí sau / chi phí lúc t
  grid: Record<string, number | null>[];
  per_day: { day: string; forward: boolean; n: number; alert: number | null; corr: number | null; hit: number | null }[];
  obi_test: Record<string, Record<"train" | "test", { n: number; corr: number | null; hit_rate: number | null }> | null>;
}
export interface Quality {
  day: string; rows: number; lo: number; syms: number; first: string; last: string; invalid: number | null;
  idx_rows: number; max_gap: number | null; sessions: string;
}

export class ApiError extends Error {
  constructor(public status: number, public code: string | undefined, message: string) { super(message); }
}

export async function get<T>(path: string): Promise<T> {
  const r = await fetch(path);
  if (!r.ok) {
    const body = await r.json().catch(() => ({}));
    throw new ApiError(r.status, body.code, body.detail || r.statusText);
  }
  return r.json();
}
