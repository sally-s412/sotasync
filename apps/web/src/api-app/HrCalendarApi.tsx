/**
 * Team leave calendar (month grid: one row per colleague, one column per day) and the workspace's public holidays.
 * Who appears is decided by the server (HR managers: everyone; others: their department and direct reports);
 * the leave type is only sent for people whose leave the viewer may decide or for themselves.
 */
import { useMemo, useState } from 'react';
import { Btn, Card, Drawer } from '../components/ui/primitives';
import { confirmDialog, toast } from '../components/kit/kit';
import { dt } from '../components/kit/format';
import { invalidate, useQuery } from '../services/data/hooks';
import { ApiError } from '../services/data/errors';
import { request } from '../services/data/http/client';
import { ErrorState } from './states';

type Holiday = { id: string; date: string; name: string };
type CalItem = { id: string; employeeId: string; employeeName: string; startDate: string; endDate: string; halfDay: boolean; status: 'pending' | 'approved'; type: string | null };
type Cal = { month: string; start: string; end: string; holidays: Holiday[]; people: { id: string; name: string; department: string | null }[]; items: CalItem[] };
const TYPE: Record<string, string> = { annual: 'Phép năm', sick: 'Nghỉ ốm', unpaid: 'Nghỉ không lương', other: 'Khác' };
const WD = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];
const fail = (e: unknown) => toast(e instanceof ApiError ? e.message : 'Không thể hoàn tất thao tác. Vui lòng thử lại.', 'danger');
const shift = (ym: string, n: number) => { const d = new Date(Date.UTC(+ym.slice(0, 4), +ym.slice(5, 7) - 1 + n, 1)); return d.toISOString().slice(0, 7); };

export function LeaveCalendar({ today, workDays, canManage }: { today: string; workDays: number[]; canManage: boolean }) {
  const [month, setMonth] = useState(today.slice(0, 7));
  const [hol, setHol] = useState(false);
  const cal = useQuery(`hr:calendar:${month}`, () => request<Cal>('/hr/calendar', { query: { month } }));
  const days = useMemo(() => {
    if (!cal.data) return [];
    const out: { date: string; d: number; wd: number }[] = [];
    for (let t = Date.parse(`${cal.data.start}T00:00:00Z`); t <= Date.parse(`${cal.data.end}T00:00:00Z`); t += 86_400_000) {
      const x = new Date(t); out.push({ date: x.toISOString().slice(0, 10), d: x.getUTCDate(), wd: x.getUTCDay() });
    }
    return out;
  }, [cal.data]);
  const c = cal.data;
  const holidays = new Map((c?.holidays ?? []).map((h) => [h.date, h.name]));
  const off = (wd: number) => !workDays.includes(wd === 0 ? 7 : wd);
  const label = `Tháng ${+month.slice(5)}/${month.slice(0, 4)}`;
  const offToday = (c?.items ?? []).filter((i) => i.startDate <= today && i.endDate >= today);

  return (
    <>
      <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap', marginBottom: 12 }}>
        <div className="row" style={{ gap: 8, alignItems: 'center' }}>
          <Btn kind="ghost" onClick={() => setMonth(shift(month, -1))} aria-label="Tháng trước">‹</Btn>
          <b style={{ minWidth: 120, textAlign: 'center' }} data-state="cal-month">{label}</b>
          <Btn kind="ghost" onClick={() => setMonth(shift(month, 1))} aria-label="Tháng sau">›</Btn>
          {month !== today.slice(0, 7) && <button className="link" onClick={() => setMonth(today.slice(0, 7))}>Tháng này</button>}
        </div>
        <div className="row" style={{ gap: 12, alignItems: 'center' }}>
          <span className="cal-key"><i className="cal-sw approved" /> Đã duyệt</span>
          <span className="cal-key"><i className="cal-sw pending" /> Chờ duyệt</span>
          <span className="cal-key"><i className="cal-sw holiday" /> Ngày lễ</span>
          <Btn kind="ghost" onClick={() => setHol(true)}>{canManage ? 'Quản lý ngày lễ' : 'Ngày lễ'}</Btn>
        </div>
      </div>
      {month === today.slice(0, 7) && c && (
        <p className="note" style={{ margin: '0 0 10px' }} data-state="off-today">
          {offToday.length ? `Hôm nay nghỉ: ${[...new Set(offToday.map((i) => i.employeeName))].join(', ')}` : 'Hôm nay không ai trong nhóm nghỉ.'}
        </p>
      )}
      {cal.error ? <ErrorState error={cal.error} retry={cal.refetch} /> : (
        <Card pad={false}>
          {!c ? <p className="note" style={{ padding: 18 }}>Đang tải…</p> : !c.people.length ? <p className="note" style={{ padding: 18 }}>Chưa có nhân viên nào để hiển thị.</p> : (
            <div className="lcal-wrap" role="region" aria-label={`Lịch nghỉ ${label}`} tabIndex={0}>
              <table className="lcal" data-state="leave-calendar">
                <thead><tr><th className="cal-name">Nhân viên</th>{days.map((d) => (
                  <th key={d.date} className={`${off(d.wd) ? 'off' : ''} ${holidays.has(d.date) ? 'hol' : ''} ${d.date === today ? 'today' : ''}`} title={holidays.get(d.date)}>
                    <span>{WD[d.wd]}</span><b>{d.d}</b>
                  </th>))}</tr></thead>
                <tbody>
                  {c.people.map((p) => {
                    const mine = c.items.filter((i) => i.employeeId === p.id);
                    return (
                      <tr key={p.id}>
                        <th className="cal-name" scope="row">{p.name}{p.department && <small>{p.department}</small>}</th>
                        {days.map((d) => {
                          const it = mine.find((i) => i.startDate <= d.date && i.endDate >= d.date);
                          const weekend = off(d.wd) || holidays.has(d.date);
                          const tip = it ? `${p.name}: ${it.type ? TYPE[it.type] ?? it.type : 'Nghỉ'}${it.halfDay ? ' (nửa ngày)' : ''} · ${it.status === 'approved' ? 'đã duyệt' : 'chờ duyệt'} · ${dt(it.startDate)}${it.endDate !== it.startDate ? ` – ${dt(it.endDate)}` : ''}` : undefined;
                          return (
                            <td key={d.date} className={`${weekend ? 'off' : ''} ${holidays.has(d.date) ? 'hol' : ''}`}>
                              {it && !weekend && <span className={`cal-bar ${it.status} ${it.halfDay ? 'half' : ''}`} title={tip} aria-label={tip} />}
                            </td>
                          );
                        })}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}
      {c && c.holidays.length > 0 && <p className="note" style={{ marginTop: 10 }}>Ngày lễ trong tháng: {c.holidays.map((h) => `${dt(h.date)} ${h.name}`).join(' · ')}</p>}
      <HolidaysDrawer open={hol} onClose={() => setHol(false)} year={+month.slice(0, 4)} canManage={canManage} />
    </>
  );
}

function HolidaysDrawer({ open, onClose, year: y0, canManage }: { open: boolean; onClose: () => void; year: number; canManage: boolean }) {
  const [year, setYear] = useState(y0);
  const [date, setDate] = useState(''); const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const list = useQuery(open ? `hr:holidays:${year}` : null, () => request<{ items: Holiday[] }>('/hr/holidays', { query: { year: String(year) } }));
  const done = () => { invalidate(`hr:holidays:${year}`); invalidate('hr:calendar:'); };
  const add = async () => {
    if (!date || !name.trim()) return;
    setBusy(true);
    try { await request('/hr/holidays', { method: 'POST', body: { date, name: name.trim() } }); setDate(''); setName(''); done(); toast('Đã thêm ngày lễ'); } catch (e) { fail(e); } finally { setBusy(false); }
  };
  const preset = async () => {
    setBusy(true);
    try { const r = await request<{ added: number }>(`/hr/holidays/${year}/preset`, { method: 'POST' }); done(); toast(r.added ? `Đã thêm ${r.added} ngày lễ cố định` : 'Các ngày lễ cố định đã có đủ'); } catch (e) { fail(e); } finally { setBusy(false); }
  };
  const remove = async (h: Holiday) => {
    if (!(await confirmDialog({ title: `Xoá ngày lễ ${dt(h.date)}?`, body: `${h.name}. Đơn nghỉ đã gửi không tự tính lại số ngày.`, confirm: 'Xoá', danger: true }))) return;
    try { await request(`/hr/holidays/${encodeURIComponent(h.id)}`, { method: 'DELETE' }); done(); } catch (e) { fail(e); }
  };
  return (
    <Drawer open={open} onClose={onClose} title={`Ngày lễ năm ${year}`} sub="Đơn nghỉ không tính ngày lễ là ngày làm việc. Đơn đã gửi trước khi thêm ngày lễ giữ nguyên số ngày.">
      <div className="stack">
        <div className="row" style={{ gap: 8, alignItems: 'center' }}>
          <Btn kind="ghost" onClick={() => setYear(year - 1)} aria-label="Năm trước">‹</Btn><b>{year}</b><Btn kind="ghost" onClick={() => setYear(year + 1)} aria-label="Năm sau">›</Btn>
        </div>
        {list.error ? <ErrorState error={list.error} retry={list.refetch} /> : (
          <div className="tbl-wrap"><table className="tbl" data-state="holidays"><tbody>
            {(list.data?.items ?? []).map((h) => <tr key={h.id}><td style={{ width: 110 }}>{dt(h.date)}</td><td>{h.name}</td>{canManage && <td className="num"><button className="link" onClick={() => remove(h)}>Xoá</button></td>}</tr>)}
            {list.data && !list.data.items.length && <tr><td className="note">Chưa có ngày lễ nào trong năm {year}.</td></tr>}
          </tbody></table></div>
        )}
        {canManage && (
          <>
            <div className="row" style={{ gap: 8, alignItems: 'flex-end', flexWrap: 'wrap' }}>
              <div className="field" style={{ flex: '0 0 160px' }}><label htmlFor="hol-date">Ngày</label><input id="hol-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} /></div>
              <div className="field" style={{ flex: 1, minWidth: 160 }}><label htmlFor="hol-name">Tên ngày lễ</label><input id="hol-name" value={name} maxLength={100} onChange={(e) => setName(e.target.value)} placeholder="VD: Tết Nguyên đán" /></div>
              <Btn kind="primary" disabled={busy || !date || !name.trim()} onClick={() => void add()}>Thêm</Btn>
            </div>
            <div className="banner">
              <p style={{ margin: 0 }}>Thêm nhanh 4 ngày lễ cố định theo Bộ luật Lao động (1/1, 30/4, 1/5, 2/9). Tết Nguyên đán, Giỗ Tổ Hùng Vương, ngày nghỉ liền kề 2/9 và ngày nghỉ bù đổi theo từng năm — hãy thêm tay theo thông báo chính thức.</p>
              <p style={{ margin: '8px 0 0' }}><Btn kind="ghost" disabled={busy} onClick={() => void preset()}>Thêm ngày lễ cố định {year}</Btn></p>
            </div>
          </>
        )}
      </div>
    </Drawer>
  );
}
