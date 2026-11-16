// Mảnh giao diện nhỏ dùng lại ở nhiều tab.
import type { CSSProperties, ReactNode } from "react";

export const cv = (v: string) => ({ "--c": `var(${v})` }) as CSSProperties;

export const Info = ({ children, c = "--accent", ic = "i" }: { children: ReactNode; c?: string; ic?: string }) =>
  <div className="info"><span className="ic" style={cv(c)}>{ic}</span><span>{children}</span></div>;

export const Pill = ({ c, children }: { c: string; children: ReactNode }) =>
  <span className="pill"><span className="dot" style={cv(c)} />{children}</span>;

export const Kpi = ({ label, value, sub, small }: { label: string; value: ReactNode; sub?: ReactNode; small?: boolean }) =>
  <div className="card kpi"><div className="lbl">{label}</div><div className="v num" style={small ? { fontSize: 22 } : undefined}>{value}</div><div className="sub">{sub}</div></div>;

export function InlineBar({ v, lim, label, pos = "--div-pos", neg = "--div-neg" }: { v: number | null; lim: number; label: string; pos?: string; neg?: string }) {
  if (v == null) return <>—</>;
  const t = Math.max(-1, Math.min(1, v / lim)), w = Math.abs(t) * 50;
  const st: CSSProperties = t >= 0 ? { left: "50%", width: `${w}%`, background: `var(${pos})` } : { right: "50%", width: `${w}%`, background: `var(${neg})` };
  return <span className="bar"><span className="num">{label}</span><span className="tr"><i style={st} /><span className="z" /></span></span>;
}

export function Seg<T extends string>({ value, options, onChange }: { value: T; options: [T, string][]; onChange: (v: T) => void }) {
  return <div className="seg">{options.map(([k, l]) =>
    <button key={k} aria-pressed={k === value} onClick={() => onChange(k)}>{l}</button>)}</div>;
}

export const Warn = ({ children, title }: { children: ReactNode; title?: string }) => <span className="warn" title={title}>{children}</span>;
