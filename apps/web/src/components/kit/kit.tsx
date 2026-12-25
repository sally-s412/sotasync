/** Generic app components shared by every module: feedback, data table, forms, charts, kanban, related links. */
import { tx } from '../../i18n';
import { Component, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Icon, type IconName } from '../../design-system/Icon';
import { Btn, Drawer, Empty, Field, Modal } from '../ui/primitives';
import { ServiceError, refLink, userName } from '../../services/core';
import { useDb } from '../../services/store';
import { ApiError } from '../../services/data/errors';
import type { EntityType } from '../../domain/types';
import { dtt } from './format';
import { downloadXlsx, type Cell } from '../../lib/xlsx';
import './kit.css';

/* ------------------------------------------------------------------ Feedback */
type ToastT = { id: number; msg: string; tone: 'success' | 'info' | 'danger' };
let toasts: ToastT[] = [];
const tsubs = new Set<() => void>();
const temit = () => tsubs.forEach((f) => f());
export function toast(msg: string, tone: ToastT['tone'] = 'success') {
  const id = Date.now() + Math.random();
  toasts = [...toasts, { id, msg, tone }].slice(-4);
  temit();
  setTimeout(() => { toasts = toasts.filter((t) => t.id !== id); temit(); }, tone === 'danger' ? 6000 : 4200);
}
export function ToastHost() {
  const list = useSyncExternalStore((f) => { tsubs.add(f); return () => tsubs.delete(f); }, () => toasts);
  return (
    <div className="toasts app-root" role="status" aria-live="polite">
      {list.map((t) => (
        <div key={t.id} className={`t ${t.tone}`}>
          <span className="ic"><Icon name={t.tone === 'danger' ? 'x' : t.tone === 'info' ? 'inbox' : 'check'} size={16} /></span>
          <span>{tx(t.msg)}</span>
          <button aria-label="Đóng" onClick={() => { toasts = toasts.filter((x) => x.id !== t.id); temit(); }}><Icon name="x" size={14} /></button>
        </div>
      ))}
    </div>
  );
}
/** Run a service call; show its success message or the business-rule error. Returns undefined on failure. */
export function run<T>(fn: () => T, success?: string | ((r: T) => string)): T | undefined {
  try {
    const r = fn();
    if (success) toast(typeof success === 'function' ? success(r) : success);
    return r;
  } catch (e) {
    toast(e instanceof ServiceError ? e.message : 'Không thể hoàn tất thao tác. Vui lòng thử lại.', 'danger');
    if (!(e instanceof ServiceError)) console.error(e);
    return undefined;
  }
}

/* Confirm / prompt dialog */
type Ask = { title: string; body?: ReactNode; confirm?: string; danger?: boolean; input?: { label: string; required?: boolean; placeholder?: string; multiline?: boolean; options?: { value: string; label: string }[]; initial?: string }; resolve: (v: string | false) => void };
let ask: Ask | null = null;
const asubs = new Set<() => void>();
export function confirmDialog(o: Omit<Ask, 'resolve'>): Promise<string | false> {
  return new Promise((resolve) => { ask = { ...o, resolve }; asubs.forEach((f) => f()); });
}
export function ConfirmHost() {
  const a = useSyncExternalStore((f) => { asubs.add(f); return () => asubs.delete(f); }, () => ask);
  const [v, setV] = useState('');
  const [err, setErr] = useState('');
  useEffect(() => { setV(a?.input?.initial ?? ''); setErr(''); }, [a]);
  if (!a) return null;
  const close = (r: string | false) => { a.resolve(r); ask = null; asubs.forEach((f) => f()); };
  const ok = () => { if (a.input?.required && !v.trim()) { setErr('Vui lòng nhập nội dung'); return; } close(a.input ? v.trim() : 'ok'); };
  return (
    <Modal open title={a.title} onClose={() => close(false)} footer={<><Btn onClick={() => close(false)}>Huỷ</Btn><Btn kind={a.danger ? 'danger' : 'primary'} onClick={ok}>{a.confirm ?? 'Xác nhận'}</Btn></>}>
      {a.body && <div className="note" style={{ fontSize: 14, color: 'var(--kk-text)' }}>{a.body}</div>}
      {a.input && (
        <div style={{ marginTop: 12 }}>
          <Field label={a.input.label} error={err} htmlFor="ask-in">
            {a.input.options ? <select id="ask-in" data-autofocus value={v} onChange={(e) => setV(e.target.value)}><option value="">— Chọn —</option>{a.input.options.map((o) => <option key={o.value} value={o.value}>{tx(o.label)}</option>)}</select>
              : a.input.multiline ? <textarea id="ask-in" rows={3} data-autofocus value={v} placeholder={a.input.placeholder} onChange={(e) => setV(e.target.value)} />
              : <input id="ask-in" data-autofocus value={v} placeholder={a.input.placeholder} onChange={(e) => setV(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && ok()} />}
          </Field>
        </div>
      )}
    </Modal>
  );
}

/** Short simulated load so list/detail screens exercise the same loading state an HTTP adapter will have. */
export function useLoading(ms = 260) {
  const [l, setL] = useState(true);
  useEffect(() => { const t = setTimeout(() => setL(false), ms); return () => clearTimeout(t); }, [ms]);
  return l;
}

export class ErrorBoundary extends Component<{ children: ReactNode }, { err: boolean }> {
  state = { err: false };
  static getDerivedStateFromError() { return { err: true }; }
  componentDidCatch(e: unknown) { console.error(e); }
  render() {
    if (!this.state.err) return this.props.children;
    return (
      <div className="card errbox">
        <Empty icon="x" title="Không thể hiển thị màn hình này" body="Đã xảy ra lỗi khi tải dữ liệu. Thử tải lại; nếu vẫn lỗi, hãy đặt lại dữ liệu không gian làm việc trong menu tài khoản."
          action={<Btn kind="primary" onClick={() => { this.setState({ err: false }); location.reload(); }}>Tải lại</Btn>} />
      </div>
    );
  }
}

/* ------------------------------------------------------------------ Data table */
export type Col<T> = { key: string; label: string; render: (r: T) => ReactNode; sort?: (r: T) => string | number; num?: boolean; width?: number | string; hideSm?: boolean };
export type Filter<T> = { key: string; label: string; options: { value: string; label: string }[]; test: (r: T, v: string) => boolean };
/** Excel export of a table: every row that passes the current search and filters (not just the visible page), in the current sort. */
export type ExportSpec<T> = { file: string; cols: { label: string; value: (r: T) => Cell }[] };
export function DataTable<T extends { id: string }>({ rows, cols, search, filters = [], initialSort, pageSize = 12, rowTo, empty, toolbar, loading, views, exportAs }: {
  rows: T[]; cols: Col<T>[]; search?: (r: T) => string; filters?: Filter<T>[]; initialSort?: { key: string; dir: 'asc' | 'desc' };
  pageSize?: number; rowTo?: (r: T) => string; empty?: { title: string; body?: string; action?: ReactNode }; toolbar?: ReactNode; loading?: boolean; views?: ReactNode;
  exportAs?: ExportSpec<T>;
}) {
  const [sp, setSp] = useSearchParams();
  const nav = useNavigate();
  const q = sp.get('q') ?? '';
  const sortKey = sp.get('sort') ?? initialSort?.key ?? '';
  const dir = (sp.get('dir') as 'asc' | 'desc') ?? initialSort?.dir ?? 'asc';
  const page = Math.max(1, Number(sp.get('page') ?? 1));
  const set = (patch: Record<string, string | null>) => {
    const n = new URLSearchParams(sp);
    for (const [k, v] of Object.entries(patch)) { if (v == null || v === '') n.delete(k); else n.set(k, v); }
    if (!('page' in patch)) n.delete('page');
    setSp(n, { replace: true });
  };
  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase().normalize('NFC');
    let out = rows.filter((r) => (!needle || (search?.(r) ?? '').toLowerCase().normalize('NFC').includes(needle)) && filters.every((f) => { const v = sp.get(f.key); return !v || f.test(r, v); }));
    const col = cols.find((c) => c.key === sortKey);
    if (col?.sort) out = [...out].sort((a, b) => { const x = col.sort!(a), y = col.sort!(b); const c = typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y), 'vi'); return dir === 'asc' ? c : -c; });
    return out;
  }, [rows, q, sp, sortKey, dir, cols, filters, search]);
  const pages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const cur = Math.min(page, pages);
  const slice = filtered.slice((cur - 1) * pageSize, cur * pageSize);
  const active = filters.some((f) => sp.get(f.key)) || q;
  return (
    <>
      <div className="toolbar">
        {search && (
          <label className="searchbox">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
            <span className="sr-only">Tìm kiếm</span>
            <input value={q} placeholder={tx('Tìm kiếm…')} onChange={(e) => set({ q: e.target.value })} />
          </label>
        )}
        {filters.map((f) => (
          <select key={f.key} className="sel" aria-label={f.label} value={sp.get(f.key) ?? ''} onChange={(e) => set({ [f.key]: e.target.value })}>
            <option value="">{tx(f.label)}: {tx('Tất cả')}</option>
            {f.options.map((o) => <option key={o.value} value={o.value}>{tx(o.label)}</option>)}
          </select>
        ))}
        {active && <button className="link" onClick={() => set(Object.fromEntries([['q', null], ...filters.map((f) => [f.key, null])]))}>Xoá lọc</button>}
        <span className="grow" />
        {views}
        {toolbar}
        {exportAs && <Btn kind="ghost" icon="file" disabled={loading || !filtered.length} title="Xuất các dòng đang lọc ra tệp Excel"
          onClick={() => downloadXlsx(`${exportAs.file}-${new Date().toLocaleDateString('sv')}`, exportAs.cols.map((c) => c.label), filtered.map((r) => exportAs.cols.map((c) => c.value(r))))}>Xuất Excel</Btn>}
      </div>
      <div className="card nopad">
        <div className="tbl-wrap">
          <table className="tbl">
            <thead>
              <tr>
                {cols.map((c) => (
                  <th key={c.key} className={`${c.num ? 'num' : ''} ${c.sort ? 'sortable' : ''}`} style={{ width: c.width }} aria-sort={sortKey === c.key ? (dir === 'asc' ? 'ascending' : 'descending') : undefined}
                    onClick={c.sort ? () => set({ sort: c.key, dir: sortKey === c.key && dir === 'asc' ? 'desc' : 'asc' }) : undefined}
                    tabIndex={c.sort ? 0 : undefined} onKeyDown={c.sort ? (e) => { if (e.key === 'Enter') set({ sort: c.key, dir: sortKey === c.key && dir === 'asc' ? 'desc' : 'asc' }); } : undefined}>
                    {tx(c.label)}{sortKey === c.key && <span className="arr">{dir === 'asc' ? '▲' : '▼'}</span>}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {loading ? Array.from({ length: 5 }, (_, i) => (
                <tr key={i} className="skel-row">{cols.map((c) => <td key={c.key}><span className="skel" style={{ width: `${50 + ((i * 17 + c.key.length * 7) % 45)}%` }} /></td>)}</tr>
              )) : slice.map((r) => (
                <tr key={r.id} className={rowTo ? 'clickable' : ''} onClick={rowTo ? (e) => { if (!(e.target as HTMLElement).closest('a,button,input,select')) nav(rowTo(r)); } : undefined}>
                  {cols.map((c) => <td key={c.key} className={c.num ? 'num' : ''}>{c.render(r)}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {!loading && !slice.length && (
          active ? <Empty icon="inbox" title="Không có kết quả phù hợp" body="Thử từ khoá khác hoặc bỏ bớt bộ lọc." action={<Btn onClick={() => set(Object.fromEntries([['q', null], ...filters.map((f) => [f.key, null])]))}>Xoá lọc</Btn>} />
            : <Empty icon="inbox" title={empty?.title ?? 'Chưa có dữ liệu'} body={empty?.body} action={empty?.action} />
        )}
        {!loading && filtered.length > 0 && (
          <div className="pager">
            <span>{(cur - 1) * pageSize + 1}–{Math.min(cur * pageSize, filtered.length)} / {filtered.length}</span>
            {pages > 1 && (
              <div className="row">
                <button disabled={cur <= 1} onClick={() => set({ page: String(cur - 1) })} aria-label="Trang trước">‹</button>
                <span>Trang {cur}/{pages}</span>
                <button disabled={cur >= pages} onClick={() => set({ page: String(cur + 1) })} aria-label="Trang sau">›</button>
              </div>
            )}
          </div>
        )}
      </div>
    </>
  );
}

/* ------------------------------------------------------------------ Forms */
export type FieldDef = {
  name: string; label: string; type?: 'text' | 'email' | 'tel' | 'number' | 'money' | 'date' | 'time' | 'select' | 'textarea' | 'checkbox' | 'multicheck';
  options?: { value: string; label: string }[]; required?: boolean; full?: boolean; hint?: string; placeholder?: string; min?: number; max?: number; disabled?: boolean;
};
type Vals = Record<string, unknown>;
export function FormDrawer({ open, title, sub, fields, initial, validate, onSubmit, onClose, submitLabel = 'Lưu' }: {
  open: boolean; title: string; sub?: ReactNode; fields: FieldDef[]; initial: Vals; validate?: (v: Vals) => Record<string, string>;
  onSubmit: (v: Vals) => unknown; onClose: () => void; submitLabel?: string;
}) {
  const [v, setV] = useState<Vals>(initial);
  const [errs, setErrs] = useState<Record<string, string>>({});
  const [formErr, setFormErr] = useState('');
  const [busy, setBusy] = useState(false);
  const opened = useRef(false);
  useEffect(() => { if (open && !opened.current) { setV(initial); setErrs({}); setFormErr(''); } opened.current = open; }, [open, initial]);
  const submit = async () => {
    const e: Record<string, string> = {};
    for (const f of fields) if (f.required && (v[f.name] === '' || v[f.name] == null || (Array.isArray(v[f.name]) && !(v[f.name] as unknown[]).length))) e[f.name] = `Nhập ${f.label.toLowerCase()}`;
    Object.assign(e, validate?.(v) ?? {});
    setErrs(e);
    if (Object.keys(e).length) { setFormErr('Vui lòng kiểm tra các trường được đánh dấu.'); return; }
    setBusy(true); setFormErr('');
    await new Promise((r) => setTimeout(r, 250));
    try {
      const r = onSubmit(v);
      if (r instanceof Promise) await r; // API mode: wait for the server, keep the drawer open on failure
      onClose();
    } catch (err) {
      if (err instanceof ApiError) { if (Object.keys(err.fields).length) setErrs(err.fields); setFormErr(err.message); }
      else setFormErr(err instanceof ServiceError ? err.message : 'Không thể lưu. Vui lòng thử lại.');
    } finally { setBusy(false); }
  };
  const ch = (n: string, val: unknown) => { setV((x) => ({ ...x, [n]: val })); if (errs[n]) setErrs((x) => { const y = { ...x }; delete y[n]; return y; }); };
  return (
    <Drawer open={open} title={title} sub={sub} onClose={onClose} footer={<><Btn onClick={onClose}>Huỷ</Btn><Btn kind="primary" onClick={submit} disabled={busy}>{busy ? 'Đang lưu…' : submitLabel}</Btn></>}>
      <form className="stack" style={{ gap: 14 }} onSubmit={(e) => { e.preventDefault(); submit(); }} noValidate>
        {formErr && <p className="form-err" role="alert">{formErr}</p>}
        <div className="form-grid">
          {fields.map((f, i) => {
            const id = `f-${f.name}`;
            const val = v[f.name];
            const label = <>{tx(f.label)}{f.required && <span className="req" aria-hidden>*</span>}</>;
            let input: ReactNode;
            if (f.type === 'select') input = <select id={id} value={String(val ?? '')} disabled={f.disabled} onChange={(e) => ch(f.name, e.target.value)}><option value="">{tx('— Chọn —')}</option>{f.options?.map((o) => <option key={o.value} value={o.value}>{tx(o.label)}</option>)}</select>;
            else if (f.type === 'textarea') input = <textarea id={id} rows={3} value={String(val ?? '')} placeholder={f.placeholder} onChange={(e) => ch(f.name, e.target.value)} />;
            else if (f.type === 'checkbox') input = <label className="chkline"><input id={id} type="checkbox" checked={!!val} onChange={(e) => ch(f.name, e.target.checked)} />{tx(f.placeholder ?? f.label)}</label>;
            else if (f.type === 'multicheck') input = <div className="chipset" role="group" aria-label={f.label}>{f.options?.map((o) => { const arr = (val as string[]) ?? []; const on = arr.includes(o.value); return <button type="button" key={o.value} className={on ? 'on' : ''} aria-pressed={on} onClick={() => ch(f.name, on ? arr.filter((x) => x !== o.value) : [...arr, o.value])}>{tx(o.label)}</button>; })}</div>;
            else if (f.type === 'money') input = <input id={id} inputMode="numeric" value={val == null || val === '' ? '' : Number(val).toLocaleString('vi-VN')} placeholder={f.placeholder ?? '0'} onChange={(e) => { const n = e.target.value.replace(/\D/g, ''); ch(f.name, n === '' ? '' : Number(n)); }} />;
            else input = <input id={id} type={f.type ?? 'text'} value={String(val ?? '')} min={f.min} max={f.max} disabled={f.disabled} placeholder={f.placeholder} autoFocus={i === 0} onChange={(e) => ch(f.name, f.type === 'number' ? (e.target.value === '' ? '' : Number(e.target.value)) : e.target.value)} />;
            return (
              <div key={f.name} className={f.full || f.type === 'textarea' || f.type === 'multicheck' ? 'full' : ''}>
                <div className={`field ${errs[f.name] ? 'err' : ''}`}>
                  {f.type !== 'checkbox' && <label htmlFor={id}>{label}</label>}
                  {input}
                  {errs[f.name] ? <p className="field-err" role="alert">{errs[f.name]}</p> : f.hint ? <p className="field-hint">{f.hint}</p> : null}
                </div>
              </div>
            );
          })}
        </div>
        <button type="submit" hidden />
      </form>
    </Drawer>
  );
}

/* ------------------------------------------------------------------ Display */
export function Kpi({ label, value, sub, to, tone }: { label: string; value: ReactNode; sub?: ReactNode; to?: string; tone?: 'warn' | 'danger' }) {
  const inner = <><p>{tx(label)}</p><b>{value}</b>{sub && <span>{sub}</span>}</>;
  return to ? <Link className={`kpi ${tone ?? ''}`} to={to}>{inner}</Link> : <div className={`kpi ${tone ?? ''}`}>{inner}</div>;
}
export function RefLink({ type, id }: { type: EntityType; id: string }) {
  const d = useDb();
  const r = refLink(d, type, id);
  return <Link className="rl" to={r.to}>{r.label}</Link>;
}
export function DL({ items }: { items: [string, ReactNode][] }) {
  return <dl className="dl">{items.map(([k, v]) => <div key={k} style={{ display: 'contents' }}><dt>{k}</dt><dd>{v ?? '—'}</dd></div>)}</dl>;
}
/** History of a record from the audit trail. */
export function History({ type, id, limit = 12, extraIds = [] }: { type?: EntityType; id: string; limit?: number; extraIds?: string[] }) {
  const d = useDb();
  const ids = [id, ...extraIds];
  const ev = d.audit.filter((a) => ids.includes(a.refId) && (!type || a.entity === type || extraIds.includes(a.refId))).slice(0, limit);
  if (!ev.length) return <p className="note">Chưa có lịch sử thay đổi.</p>;
  return (
    <div className="timeline">
      {ev.map((e) => (
        <div className="tl" key={e.id}>
          <span className={`tl-ic ${e.actorId === 'ai' ? 'ai' : ''}`}><Icon name={e.actorId === 'ai' ? 'sparkles' : e.actorId === 'system' ? 'layers' : 'check'} size={13} /></span>
          <div><b>{e.action}</b><span>{userName(d, e.actorId)} · {dtt(e.at)}{e.detail ? ` · ${e.detail}` : ''}</span></div>
        </div>
      ))}
    </div>
  );
}
export function Seg<T extends string>({ value, options, onChange, label }: { value: T; options: { value: T; label: string }[]; onChange: (v: T) => void; label: string }) {
  return <div className="seg" role="group" aria-label={label}>{options.map((o) => <button key={o.value} className={o.value === value ? 'on' : ''} aria-pressed={o.value === value} onClick={() => onChange(o.value)}>{tx(o.label)}</button>)}</div>;
}
export function NotFoundCard({ what, back }: { what: string; back: string }) {
  return <div className="card"><Empty icon="inbox" title={`Không tìm thấy ${what}`} body="Bản ghi có thể đã bị xoá hoặc bạn không có quyền xem." action={<Link className="btn secondary" to={back}>Quay lại danh sách</Link>} /></div>;
}

/* ------------------------------------------------------------------ Charts (single hue for magnitude; categorical only for identity) */
export function BarList({ items, format = String, max }: { items: { label: string; value: number; to?: string; sub?: string }[]; format?: (n: number) => string; max?: number }) {
  const m = max ?? Math.max(1, ...items.map((i) => i.value));
  if (!items.length) return <p className="note">Chưa có dữ liệu.</p>;
  return (
    <div className="barlist">
      {items.map((i) => {
        const body = <><span className="bl-l" title={i.label}>{tx(i.label)}</span><span className="bl-track"><i style={{ width: `${Math.max(1.5, (i.value / m) * 100)}%` }} /></span><span className="bl-v">{format(i.value)}</span></>;
        return i.to ? <Link key={i.label} className="bl" to={i.to} title={`${i.label}: ${format(i.value)}${i.sub ? ` · ${i.sub}` : ''}`}>{body}</Link> : <div key={i.label} className="bl" title={`${i.label}: ${format(i.value)}`}>{body}</div>;
      })}
    </div>
  );
}
export function ColumnChart({ data, format = String, height = 200, onSelect, label }: { data: { label: string; value: number; to?: string }[]; format?: (n: number) => string; height?: number; onSelect?: (i: number) => void; label: string }) {
  const [hover, setHover] = useState<number | null>(null);
  const [table, setTable] = useState(false);
  const nav = useNavigate();
  const W = 600, H = height, pad = { l: 8, r: 8, t: 12, b: 24 };
  const max = Math.max(1, ...data.map((d) => d.value));
  const step = (W - pad.l - pad.r) / Math.max(1, data.length);
  const bw = Math.min(40, step * 0.6);
  const y = (v: number) => pad.t + (H - pad.t - pad.b) * (1 - v / max);
  const r = (n: number) => Math.min(4, n / 2);
  return (
    <div className="colchart">
      <button className="viztoggle" onClick={() => setTable((t) => !t)} style={{ float: 'right' }}>{table ? 'Xem biểu đồ' : 'Xem bảng'}</button>
      {table ? (
        <table className="tbl" style={{ clear: 'both' }}><thead><tr><th>{label}</th><th className="num">Giá trị</th></tr></thead><tbody>{data.map((d) => <tr key={d.label}><td>{d.label}</td><td className="num">{format(d.value)}</td></tr>)}</tbody></table>
      ) : (
        <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${label}: ${data.map((d) => `${d.label} ${format(d.value)}`).join(', ')}`}>
          {[0.5, 1].map((g) => <line key={g} className="grid" x1={pad.l} x2={W - pad.r} y1={y(max * g)} y2={y(max * g)} />)}
          <line className="grid" x1={pad.l} x2={W - pad.r} y1={y(0)} y2={y(0)} />
          {data.map((d, i) => {
            const x = pad.l + step * i + (step - bw) / 2, top = y(d.value), h = y(0) - top;
            return (
              <g key={d.label}>
                <rect className="hit" x={pad.l + step * i} y={pad.t} width={step} height={H - pad.t - pad.b} onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)} onClick={() => { onSelect?.(i); if (d.to) nav(d.to); }} />
                {h > 0 && <path className={`bar ${hover === i ? 'on' : ''}`} fill="var(--viz-seq)" pointerEvents="none" d={`M${x},${y(0)} V${top + r(h)} Q${x},${top} ${x + r(h)},${top} H${x + bw - r(h)} Q${x + bw},${top} ${x + bw},${top + r(h)} V${y(0)} Z`} />}
                <text className="axis" x={x + bw / 2} y={H - 6} textAnchor="middle">{d.label}</text>
              </g>
            );
          })}
        </svg>
      )}
      {!table && hover != null && (
        <span className="tip" style={{ left: `${((pad.l + step * hover + step / 2) / W) * 100}%`, top: `${(y(data[hover].value) / H) * 100}%` }}>{data[hover].label}: {format(data[hover].value)}</span>
      )}
    </div>
  );
}
const VIZ = ['var(--viz-1)', 'var(--viz-2)', 'var(--viz-3)', 'var(--viz-4)'];
/** Part-to-whole for ≤4 categories, with legend + values (identity never by color alone). */
export function Stack100({ parts, format = String }: { parts: { label: string; value: number; to?: string }[]; format?: (n: number) => string }) {
  const total = parts.reduce((a, p) => a + p.value, 0) || 1;
  const top = parts.slice(0, 4);
  return (
    <div>
      <div className="stack100" role="img" aria-label={top.map((p) => `${p.label} ${format(p.value)}`).join(', ')}>
        {top.map((p, i) => p.value > 0 && <i key={p.label} title={`${p.label}: ${format(p.value)}`} style={{ width: `${(p.value / total) * 100}%`, background: VIZ[i] }} />)}
      </div>
      <div className="legend">{top.map((p, i) => <span key={p.label}><i style={{ background: VIZ[i] }} />{p.to ? <Link to={p.to} className="rl">{tx(p.label)}</Link> : tx(p.label)} · <b style={{ color: 'var(--kk-text)' }}>{format(p.value)}</b> ({Math.round((p.value / total) * 100)}%)</span>)}</div>
    </div>
  );
}
export function Funnel({ steps }: { steps: { label: string; value: number; to?: string }[] }) {
  const m = Math.max(1, ...steps.map((s) => s.value));
  return (
    <div className="funnel">
      {steps.map((s) => {
        const body = <><span className="bl-l">{tx(s.label)}</span><i style={{ width: `${(s.value / m) * 100}%` }} /><span>{s.value}</span></>;
        return s.to ? <Link key={s.label} to={s.to} className="fr" title={`${s.label}: ${s.value}`}>{body}</Link> : <div key={s.label} className="fr">{body}</div>;
      })}
    </div>
  );
}

/* ------------------------------------------------------------------ Kanban (drag & drop + keyboard-accessible move select) */
export function Kanban<T extends { id: string }>({ columns, items, colOf, onMove, card, colExtra }: {
  columns: { id: string; label: string; color: string }[]; items: T[]; colOf: (t: T) => string; onMove: (t: T, col: string) => void; card: (t: T) => ReactNode; colExtra?: (col: string, list: T[]) => ReactNode;
}) {
  const [drag, setDrag] = useState<string | null>(null);
  const [over, setOver] = useState<string | null>(null);
  return (
    <div className="kb">
      {columns.map((c) => {
        const list = items.filter((t) => colOf(t) === c.id);
        return (
          <section key={c.id} className={`kcol ${over === c.id ? 'over' : ''}`} aria-label={c.label}
            onDragOver={(e) => { e.preventDefault(); setOver(c.id); }} onDragLeave={() => setOver(null)}
            onDrop={() => { const t = items.find((x) => x.id === drag); if (t && colOf(t) !== c.id) onMove(t, c.id); setDrag(null); setOver(null); }}>
            <div className="kcol-head"><i style={{ background: c.color }} />{tx(c.label)}<span>{list.length}</span>{colExtra && <em>{colExtra(c.id, list)}</em>}</div>
            {list.map((t) => (
              <article key={t.id} className={`kcard ${drag === t.id ? 'dragging' : ''}`} draggable onDragStart={() => setDrag(t.id)} onDragEnd={() => setDrag(null)}>
                {card(t)}
                <select className="kmove" aria-label="Chuyển sang cột" value={c.id} onChange={(e) => onMove(t, e.target.value)}>
                  {columns.map((x) => <option key={x.id} value={x.id}>{x.id === c.id ? `· ${x.label}` : `→ ${x.label}`}</option>)}
                </select>
              </article>
            ))}
            {!list.length && <p className="note" style={{ padding: 8 }}>Kéo thẻ vào đây</p>}
          </section>
        );
      })}
    </div>
  );
}

export function IconText({ icon, children }: { icon: IconName; children: ReactNode }) {
  return <span className="row" style={{ gap: 6 }}><Icon name={icon} size={14} />{children}</span>;
}
