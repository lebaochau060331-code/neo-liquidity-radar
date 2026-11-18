import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ApiError, Bundle, get, Status } from "./api";
import { Sparkline } from "./charts";
import { ALERT_STYLE, hm, nf, SESS, store, vnDate } from "./lib";
import { alertsOf, snapshot } from "./model";
import { Pill } from "./ui";
import Overview from "./tabs/Overview";
import HoursTab from "./tabs/Hours";
import CostTab from "./tabs/Cost";
import ForeignTab from "./tabs/Foreign";
import SymbolTab from "./tabs/Symbol";
import ValidationTab from "./tabs/Validation";
import DataTab from "./tabs/Data";
import MethodTab from "./tabs/Method";

export interface Ctx {
  b: Bundle; rows: ReturnType<typeof snapshot>; T: number; isEnd: boolean; noLO: boolean; alerts: ReturnType<typeof alertsOf>;
  watch: Set<string>; toggleWatch: (s: string) => void; openSym: (s: string) => void; t0: number; t1: number; version: number;
  sym: string | null; setSym: (s: string) => void;
}

const TABS: [string, string][] = [["ov", "Tổng quan"], ["hours", "Giờ giao dịch"], ["cost", "Chi phí giao dịch"], ["foreign", "Khối ngoại"],
  ["sym", "Theo mã"], ["valid", "Kiểm chứng"], ["data", "Dữ liệu"], ["meth", "Phương pháp"]];
const TIMES = Array.from({ length: 25 }, (_, i) => 540 + i * 15);

function useDebounced<T>(v: T, ms = 300) {
  const [d, setD] = useState(v);
  useEffect(() => { const t = setTimeout(() => setD(v), ms); return () => clearTimeout(t); }, [v, ms]);
  return d;
}

const errText = (e: unknown) => e instanceof ApiError ? `${e.message}${e.code ? " (" + e.code + ")" : ""}` : "không kết nối được máy chủ";

interface Toast { id: number; c: string; title: string; sub: string }

export default function App() {
  const [status, setStatus] = useState<Status | null>(null);
  const [fatal, setFatal] = useState<ApiError | null>(null);
  const [days, setDays] = useState<string[]>([]);
  const [day, setDay] = useState<string | null>(null);            // null = luôn theo phiên mới nhất
  const [win, setWin] = useState(60), [z, setZ] = useState(3), [k, setK] = useState(3);
  const paramKey = useDebounced(`window=${win}&z=${z}&k=${k}`);
  const [bundle, setBundle] = useState<Bundle | null>(null);
  const [loading, setLoading] = useState(false);
  const [T, setT] = useState<number | null>(null);                // null = cuối phiên / trực tiếp
  const [playing, setPlaying] = useState(false), [speed, setSpeed] = useState(250);
  const [t0, setT0] = useState(540), [t1, setT1] = useState(900);
  const [tab, setTab] = useState(() => store.get("radar.tab", "ov"));
  const [sym, setSym] = useState<string | null>(null);
  const [watch, setWatch] = useState(() => new Set(store.get<string[]>("radar.watch", ["VCB", "FPT", "HPG"])));
  const [notify, setNotify] = useState(false);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [theme, setTheme] = useState<string | null>(() => store.get("radar.theme", null));
  const [now, setNow] = useState(Date.now());
  const [netErr, setNetErr] = useState<string | null>(null);      // lỗi gọi /api/status (mất backend, lỗi 5xx)
  const [dayErr, setDayErr] = useState<string | null>(null);      // lỗi gọi /api/day

  // ---- trạng thái dữ liệu: hỏi mỗi 5 giây (backend chỉ đọc lại CSDL tối đa 30 giây/lần) ----
  useEffect(() => {
    let alive = true;
    const poll = () => get<Status>("/api/status").then(s => { if (alive) { setStatus(s); setFatal(null); setNetErr(null); } })
      .catch(e => { if (!alive) return; if (e instanceof ApiError && e.code === "NO_DATA") setFatal(e); else setNetErr(errText(e)); });
    poll();
    const id = setInterval(poll, 5000);
    const clock = setInterval(() => setNow(Date.now()), 15000);   // đồng hồ riêng: dữ liệu ngừng về thì nhãn tự chuyển "cũ"
    return () => { alive = false; clearInterval(id); clearInterval(clock); };
  }, []);
  const version = status?.version;
  useEffect(() => { if (version) get<string[]>("/api/days").then(setDays).catch(() => {}); }, [version]);
  const curDay = day ?? status?.day ?? null;
  const live = curDay != null && curDay === status?.day;
  const liveVersion = live ? version : 0;
  const online = netErr === null;

  useEffect(() => {
    if (!curDay) return;
    let alive = true;
    setLoading(true);
    get<Bundle>(`/api/day/${curDay}?${paramKey}`)
      .then(b => { if (alive) { setBundle(b); setDayErr(null); } }).catch(e => alive && setDayErr(errText(e))).finally(() => alive && setLoading(false));
    return () => { alive = false; };
  }, [curDay, paramKey, liveVersion, online]);   // online: backend hồi phục thì tải lại
  useEffect(() => { setT(null); setPlaying(false); }, [curDay]);

  // ---- phát lại phiên ----
  const mins = bundle?.minutes ?? [];
  const END = mins.length ? mins[mins.length - 1] : 0;
  const Tcur = T == null ? END : Math.min(T, END);
  const isEnd = T == null || T >= END;
  const noLO = !mins.length;
  useEffect(() => {
    if (!playing) return;
    const i = mins.indexOf(Tcur);
    if (i < 0 || i >= mins.length - 1) { setPlaying(false); setT(null); return; }
    const id = setTimeout(() => setT(mins[i + 1]), speed);
    return () => clearTimeout(id);
  }, [playing, Tcur, mins, speed]);
  const play = () => { if (playing) return setPlaying(false); if (isEnd) setT(mins[0]); setPlaying(true); };

  const rows = useMemo(() => bundle ? snapshot(bundle, Tcur) : [], [bundle, Tcur]);
  const alerts = useMemo(() => alertsOf(rows), [rows]);

  // ---- thông báo khi mã ★ có cảnh báo MỚI (lúc phát lại, hoặc khi dữ liệu trực tiếp cập nhật) ----
  const prev = useRef<{ key: string; ver: number; set: Set<string> } | null>(null);
  useEffect(() => {
    if (!bundle) return;
    const key = `${bundle.day}|${bundle.window}|${bundle.z}|${bundle.k}`, set = new Set(alerts.map(a => a.sym + a.i));
    const p = prev.current;
    const advanced = p && p.key === key && (playing || (isEnd && p.ver !== bundle.version));
    if (advanced) for (const a of alerts) if (!p.set.has(a.sym + a.i) && watch.has(a.sym)) {
      const title = `★ ${a.sym} · ${bundle.alert_labels[a.i]}`, sub = `z = ${nf(a.z, 1, true)} · ${hm(Tcur)}`;
      const id = Math.random();
      setToasts(t => [...t.slice(-3), { id, c: ALERT_STYLE[a.i][0], title, sub }]);
      setTimeout(() => setToasts(t => t.filter(x => x.id !== id)), 6000);
      if (notify && "Notification" in window && Notification.permission === "granted") new Notification("Ra-đa VN30", { body: `${title} (${sub})` });
    }
    prev.current = { key, ver: bundle.version, set };
  }, [alerts]); // eslint-disable-line react-hooks/exhaustive-deps

  const toggleWatch = useCallback((s: string) => setWatch(w => {
    const n = new Set(w); n.has(s) ? n.delete(s) : n.add(s); store.set("radar.watch", [...n]); return n;
  }), []);
  const selectTab = (t: string) => { setTab(t); store.set("radar.tab", t); };
  const openSym = useCallback((s: string) => { setSym(s); setTab("sym"); scrollTo({ top: 0 }); }, []);
  useEffect(() => { if (theme) document.documentElement.dataset.theme = theme; else delete document.documentElement.dataset.theme; }, [theme]);
  const flipTheme = () => {
    const cur = theme ?? (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light");
    const n = cur === "dark" ? "light" : "dark"; setTheme(n); store.set("radar.theme", n);
  };
  const toggleNotify = async () => {
    if (notify) return setNotify(false);
    let perm = "denied";
    try { perm = "Notification" in window ? await Notification.requestPermission() : "denied"; } catch { /* không hỗ trợ */ }
    setNotify(true);
    const id = Math.random();
    setToasts(t => [...t, { id, c: "--good", title: perm === "granted" ? "Đã bật thông báo trình duyệt cho mã ★ theo dõi." : "Trình duyệt không cho phép thông báo; sẽ hiện thông báo ngay trong trang.", sub: "" }]);
    setTimeout(() => setToasts(t => t.filter(x => x.id !== id)), 5000);
  };

  const header = (
    <header>
      <div className="brand">
        <svg width="34" height="34" viewBox="0 0 34 34" aria-hidden="true"><rect width="34" height="34" rx="8" fill="var(--accent)" /><circle cx="17" cy="17" r="10" fill="none" stroke="#fff" strokeOpacity=".45" strokeWidth="1.5" /><circle cx="17" cy="17" r="5" fill="none" stroke="#fff" strokeOpacity=".7" strokeWidth="1.5" /><path d="M17 17 L25 10" stroke="#fff" strokeWidth="2" strokeLinecap="round" /><circle cx="23" cy="12.5" r="2" fill="#fff" /></svg>
        <div><h1>Ra-đa Thanh khoản &amp; Áp lực Cung–Cầu VN30</h1>
          <p>Mã nào lúc này dễ hay khó giao dịch, và sổ lệnh đang nghiêng về mua hay bán. Dành cho nhà đầu tư cá nhân giao dịch cổ phiếu VN30. Nguồn: NEO API (VPBankS).</p></div>
      </div>
      <div className="hctl">
        <button className="ctl" onClick={toggleNotify} title="Báo khi mã trong danh sách theo dõi có cảnh báo mới">{notify ? "🔕 Tắt thông báo" : "🔔 Bật thông báo"}</button>
        <button className="ctl" onClick={flipTheme} aria-label="Đổi giao diện sáng/tối">◐ Giao diện</button>
      </div>
    </header>
  );
  const footer = <footer><span>Công cụ phân tích học thuật, không phải khuyến nghị đầu tư. Ứng dụng không gửi lệnh giao dịch.</span><span>Dữ liệu: <code>data/neo.db</code> (chỉ đọc)</span></footer>;

  if (fatal) return <div className="wrap">{header}<div className="card empty-state"><h2>Chưa có dữ liệu ở <code>data/neo.db</code></h2>
    <p className="desc">Chạy bộ thu: <code>python -m src.data.collector</code> (cần IP đã đăng ký với NEO API). Dashboard chỉ đọc dữ liệu đã lưu, không gọi API.</p></div>{footer}</div>;
  const failMsg = !status ? netErr : !bundle ? dayErr ?? netErr : null;
  if (failMsg) return <div className="wrap">{header}<div className="card empty-state"><h2>Không tải được dữ liệu từ backend</h2>
    <p className="desc">{failMsg}. Kiểm tra backend còn chạy không: <code>uvicorn backend.main:app --port 8000</code>. Trang tự thử lại mỗi 5 giây.</p></div>{footer}</div>;
  if (!status || !bundle) return <div className="wrap">{header}<div className="loading">Đang tải dữ liệu…</div></div>;

  // ---- dải trạng thái ----
  const replay = !isEnd;
  const ageMin = (now - Date.parse(status.last + "+07:00")) / 60000;
  const col = status.collector;
  const alive = !!(col && col.ok && now - Date.parse(col.ts) < 120_000);
  const st: [string, string, string] = netErr ? ["--critical", "✕", "Mất kết nối backend"] : replay ? ["--accent", "⏵", "Đang phát lại"]
    : status.last_session === "C" && ageMin < 4 * 1440 ? ["--muted", "■", `Đóng cửa phiên ${vnDate(status.day).slice(0, 5)}`]
      : ageMin < 2 || alive ? ["--good", "✓", "Đang cập nhật"]
        : ageMin < 1440 ? ["--warning", "!", "Dữ liệu cũ"] : ["--critical", "✕", "Không có dữ liệu mới"];
  const ixs = bundle.index;
  const ixRow = ixs.length ? (replay ? [...ixs].reverse().find(x => x[0] <= Tcur) ?? ixs[0] : ixs[ixs.length - 1]) : null;
  const ix = ixRow ? { value: ixRow[1], chg: ixRow[2], adv: ixRow[3], dec: ixRow[4], nc: ixRow[5], time: ixRow[6] } : status.index;
  const sess = replay ? "LO" : status.last_session;
  const ctx: Ctx = { b: bundle, rows, T: Tcur, isEnd, noLO, alerts, watch, toggleWatch, openSym, t0, t1: Math.max(t1, t0 + 15), version: status.version, sym, setSym };

  return (
    <div className="wrap">
      {header}
      <section className="strip" aria-label="Trạng thái dữ liệu">
        <div><div className="lbl">Cập nhật gần nhất</div><div className="big num">{replay ? hm(Tcur) + ":59" : status.last.slice(11)}</div><div className="sub">{vnDate(replay ? bundle.day : status.day)} · giờ Việt Nam</div></div>
        <div><div className="lbl">Phiên lúc cập nhật</div><div className="big"><span className="num">{sess}</span><span className="sub" style={{ fontWeight: 500 }}>{SESS[sess] || ""}</span></div><div className="sub">PRE · ATO · LO · ATC · C</div></div>
        <div><div className="lbl">Trạng thái dữ liệu</div><div className="big"><Pill c={st[0]}>{st[1]} {st[2]}</Pill></div>
          <div className="sub num">{replay ? "dữ liệu đã lưu của phiên" : ageMin < 90 ? `${Math.round(ageMin)} phút trước` : ageMin < 2880 ? `${Math.round(ageMin / 60)} giờ trước` : `${Math.round(ageMin / 1440)} ngày trước`}</div></div>
        <div><div className="lbl">Kết nối NEO API (bộ thu)</div><div className="big">{col ? <Pill c={!col.ok ? "--critical" : alive ? "--good" : "--muted"}>{!col.ok ? "✕ Lỗi" : alive ? "✓ OK" : "✓ OK (lần gọi cuối, đã cũ)"}</Pill> : "—"}</div>
          <div className="sub num">{col ? `lúc ${col.ts.slice(11, 19)} ngày ${vnDate(col.ts.slice(0, 10))}` : ""}</div></div>
        <div><div className="lbl">Chỉ số VN30</div><div className="idx"><div>
          {ix ? <><div className="big num">{nf(ix.value, 2)} <span className={ix.chg >= 0 ? "up" : "down"} style={{ fontSize: 13 }}>{ix.chg >= 0 ? "▲" : "▼"} {nf(ix.chg, 2, true)}%</span></div>
            <div className="sub num"><span className="up">▲ {ix.adv}</span> · <span className="down">▼ {ix.dec}</span> · ■ {ix.nc} · lúc {ix.time}</div></> : <div className="big">—</div>}
        </div><Sparkline pts={ixs.map(x => [x[0], x[1]] as [number, number])} marker={replay ? Tcur : null} /></div></div>
      </section>

      {netErr && <div className="banner crit"><span className="ic" style={{ "--c": "var(--critical)" } as React.CSSProperties}>✕</span><span><b>Mất kết nối với backend:</b> {netErr}. Số liệu bên dưới là lần tải cuối, có thể đã cũ; trang tự thử lại mỗi 5 giây.</span></div>}
      {dayErr && !netErr && <div className="banner crit"><span className="ic" style={{ "--c": "var(--critical)" } as React.CSSProperties}>✕</span><span><b>Không tải được số liệu phiên đã chọn:</b> {dayErr}. Đang hiển thị lần tải trước.</span></div>}
      {col && !col.ok && <div className="banner crit"><span className="ic" style={{ "--c": "var(--critical)" } as React.CSSProperties}>✕</span><span><b>Bộ thu báo lỗi ở lần gọi gần nhất:</b> {col.message}. Số liệu bên dưới có thể là dữ liệu cũ.</span></div>}
      {!live && <div className="banner"><span className="ic" style={{ "--c": "var(--accent)" } as React.CSSProperties}>i</span><span>Đang xem lại phiên {vnDate(bundle.day)}. Chọn phiên {vnDate(status.day)} để theo dõi dữ liệu mới nhất.</span></div>}

      <section className="filters" aria-label="Bộ lọc">
        <label>Phiên giao dịch <select className="ctl" value={curDay ?? ""} onChange={e => setDay(e.target.value === status.day ? null : e.target.value)}>
          {days.map(d => <option key={d} value={d}>{vnDate(d)}</option>)}</select></label>
        <label>Cửa sổ z-score <input type="range" min={20} max={240} step={10} value={win} onChange={e => setWin(+e.target.value)} /><output className="num">{win}</output> quan sát</label>
        <label>Ngưỡng |z| <input type="range" min={1.5} max={4} step={0.5} value={z} onChange={e => setZ(+e.target.value)} /><output className="num">{nf(z, z % 1 ? 1 : 0)}</output></label>
        <label title="Mặc định |z| > 3 kéo dài ≥ 3 quan sát: chọn trên dữ liệu 5 phiên để mỗi loại cảnh báo ~1% quan sát. |z| > 2 đơn lẻ gắn cờ ~20% quan sát → quá dày.">
          Kéo dài ≥ <input type="range" min={1} max={10} step={1} value={k} onChange={e => setK(+e.target.value)} /><output className="num">{k}</output> quan sát</label>
        <label>Khung giờ biểu đồ <select className="ctl num" value={t0} onChange={e => setT0(+e.target.value)}>{TIMES.map(t => <option key={t} value={t}>{hm(t)}</option>)}</select>–
          <select className="ctl num" value={t1} onChange={e => setT1(+e.target.value)}>{TIMES.map(t => <option key={t} value={t}>{hm(t)}</option>)}</select></label>
        {loading && <span className="sub">Đang tính lại…</span>}
        <div className="replay">
          <span className="sub" style={{ fontWeight: 600 }}>Phát lại phiên</span>
          <button className="ctl primary" onClick={play} disabled={noLO}>{playing ? "⏸ Tạm dừng" : "▶ Phát"}</button>
          <select className="ctl" value={speed} onChange={e => setSpeed(+e.target.value)} aria-label="Tốc độ">
            <option value={600}>1 phút / 0,6 s</option><option value={250}>1 phút / 0,25 s</option><option value={80}>1 phút / 0,08 s</option></select>
          <input type="range" min={0} max={Math.max(mins.length - 1, 0)} value={Math.max(mins.indexOf(Tcur), 0)} disabled={noLO} aria-label="Thời điểm"
            onChange={e => { setPlaying(false); const i = +e.target.value; setT(i >= mins.length - 1 ? null : mins[i]); }} />
          <span className="tm num">{noLO ? "--:--" : hm(Tcur)}</span>
          <button className="ctl" onClick={() => { setPlaying(false); setT(null); }}>{live ? "Về hiện tại" : "Về cuối phiên"}</button>
        </div>
        <p className="fnote">Kéo thanh thời gian hoặc bấm Phát để xem lại phiên: KPI, xếp hạng, cảnh báo, bản đồ, sổ lệnh và chi phí hiện đúng trạng thái lúc đó. Đổi cửa sổ, |z| hay k thì backend tính lại cho cả phiên.</p>
      </section>

      <nav role="tablist">{TABS.map(([id, l]) => <button key={id} role="tab" aria-selected={tab === id} onClick={() => { selectTab(id); scrollTo({ top: 0 }); }}>{l}</button>)}</nav>

      {tab === "ov" && <Overview {...ctx} />}
      {tab === "hours" && <HoursTab version={status.version} />}
      {tab === "cost" && <CostTab {...ctx} />}
      {tab === "foreign" && <ForeignTab {...ctx} />}
      {tab === "sym" && <SymbolTab {...ctx} />}
      {tab === "valid" && <ValidationTab version={status.version} />}
      {tab === "data" && <DataTab version={status.version} />}
      {tab === "meth" && <MethodTab />}
      {footer}
      <div id="toasts" aria-live="polite">{toasts.map(t => <div key={t.id} className="toast" style={{ "--c": `var(${t.c})` } as React.CSSProperties}><b>{t.title}</b>{t.sub && <div className="sub num">{t.sub}</div>}</div>)}</div>
    </div>
  );
}
