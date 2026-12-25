/**
 * HRM Lite screens on the real API: attendance (check-in / check-out, team timesheet, corrections, work hours),
 * leave (balance, requests, manager decisions) and employees (directory, departments, profiles).
 * The server decides who sees and does what; these screens only hide what the server would refuse.
 * Times are shown in the workspace time zone. No location or photo is collected.
 */
import { useMemo, useState } from 'react';
import { ImportDrawer } from './ImportApi';
import { LeaveCalendar } from './HrCalendarApi';
import { Link } from 'react-router-dom';
import { Btn, Card, Pill, Tabs, type Tone } from '../components/ui/primitives';
import { DataTable, FormDrawer, Kpi, confirmDialog, toast } from '../components/kit/kit';
import { dt } from '../components/kit/format';
import { Header } from '../features/shared';
import { useI18n } from '../i18n';
import { invalidate, useQuery } from '../services/data/hooks';
import { ApiError } from '../services/data/errors';
import { hrApi, type Attendance, type Employee, type HrMe, type Leave, type LeaveStatus, type LeaveType } from '../services/data/http/hr';
import { membersApi } from '../services/data/http/members';
import { useSession } from './ApiShell';
import { ErrorState, LoadingState } from './states';

const fail = (e: unknown) => toast(e instanceof ApiError ? e.message : 'Không thể hoàn tất thao tác. Vui lòng thử lại.', 'danger');
const WEEKDAYS = ['', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'];
const LEAVE_TYPE: Record<LeaveType, string> = { annual: 'Phép năm', sick: 'Nghỉ ốm', unpaid: 'Nghỉ không lương', other: 'Khác' };
const LEAVE_STATUS: Record<LeaveStatus, [string, Tone]> = { pending: ['Chờ duyệt', 'warning'], approved: ['Đã duyệt', 'success'], rejected: ['Từ chối', 'danger'], cancelled: ['Đã huỷ', 'neutral'] };

// ---------- time helpers (workspace time zone) ----------

const hm = (iso: string | null, tz: string) => (iso ? new Intl.DateTimeFormat('vi-VN', { timeZone: tz, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(iso)) : '—');
const dur = (m: number | null) => (m === null ? '—' : `${Math.floor(m / 60)} giờ ${String(m % 60).padStart(2, '0')} phút`);
/** Local date + HH:MM in a time zone → ISO instant (the offset is read for that date, so daylight saving is handled). */
function zonedIso(date: string, time: string, tz: string) {
  const guess = Date.UTC(+date.slice(0, 4), +date.slice(5, 7) - 1, +date.slice(8, 10), +time.slice(0, 2), +time.slice(3, 5));
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }).formatToParts(new Date(guess)).map((x) => [x.type, x.value]));
  const asLocal = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour % 24, +p.minute);
  return new Date(guess - (asLocal - guess)).toISOString();
}
const monthRange = (ym: string) => {
  const [y, m] = ym.split('-').map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return { from: `${ym}-01`, to: `${ym}-${String(last).padStart(2, '0')}` };
};
function downloadCsv(name: string, rows: (string | number)[][]) {
  const csv = '\uFEFF' + rows.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\r\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  a.download = name; a.click(); URL.revokeObjectURL(a.href);
}

function useHrMe() { return useQuery('hr:me', () => hrApi.me()); }
function NoProfile({ me }: { me: HrMe }) {
  const { t } = useI18n();
  return (
    <div className="state-banner info" role="status" data-state="no-employee-profile"><div>
      <p><b>{t('Bạn chưa có hồ sơ nhân viên')}</b></p>
      <p>{t(me.canManage ? 'Thêm hồ sơ cho chính bạn ở trang Nhân viên (chọn tài khoản của bạn) để chấm công và gửi đơn nghỉ.' : 'Hãy nhờ quản trị viên thêm bạn ở trang Nhân viên để chấm công và gửi đơn nghỉ.')}</p>
      {me.canManage && <p><Link to="/app/hr/employees">{t('Đến trang Nhân viên')}</Link></p>}
    </div></div>
  );
}

// ---------- attendance ----------

export function AttendanceApiPage() {
  const { t } = useI18n();
  const me = useHrMe();
  const [tab, setTab] = useState<'mine' | 'team'>('mine');
  const [month, setMonth] = useState(() => new Date().toISOString().slice(0, 7));
  const [busy, setBusy] = useState(false);
  const [edit, setEdit] = useState<Attendance | null>(null);
  const [add, setAdd] = useState(false);
  const [hours, setHours] = useState(false);
  const range = monthRange(month);
  const d = me.data;
  const team = tab === 'team';
  const list = useQuery(d ? `hr:att:${tab}:${month}` : null, () => hrApi.attendance({ ...range, ...(team ? {} : { employeeId: d!.employee?.id }) }));
  const emps = useQuery(d?.canManage ? 'hr:employees:active' : null, () => hrApi.employees('active'));
  if (me.error) return <ErrorState error={me.error} retry={me.refetch} />;
  if (!d) return <LoadingState />;
  const tz = d.timeZone, a = d.attendance, s = d.settings;
  const clock = async (verb: 'in' | 'out') => {
    if (busy) return;
    setBusy(true);
    try { await (verb === 'in' ? hrApi.checkIn() : hrApi.checkOut()); invalidate('hr:'); toast(t(verb === 'in' ? 'Đã chấm công vào' : 'Đã chấm công ra')); }
    catch (e) { fail(e); } finally { setBusy(false); }
  };
  const rows = (team ? list.data?.items : d.employee ? list.data?.items : []) ?? [];
  const showTeam = d.canManage || d.reports > 0;
  const exportCsv = () => downloadCsv(`cham-cong-${month}${team ? '-nhom' : ''}.csv`, [
    ['Ngày', 'Nhân viên', 'Giờ vào', 'Giờ ra', 'Số phút làm', 'Đi muộn (phút)', 'Về sớm (phút)', 'Ghi chú', 'Lý do điều chỉnh'],
    ...rows.map((r) => [r.workDate, r.employeeName, hm(r.checkInAt, tz), hm(r.checkOutAt, tz), r.workedMinutes ?? '', r.lateMinutes, r.earlyLeaveMinutes, r.note ?? '', r.adjustReason ?? '']),
  ]);
  return (
    <>
      <Header crumbs={['Nhân sự']} title="Chấm công" sub={`${t('Giờ làm việc')}: ${s.workStart}–${s.workEnd}, ${s.workDays.map((x) => WEEKDAYS[x]).join(', ')}. ${t('Không thu thập vị trí hay hình ảnh.')}`}
        actions={d.canManage && <><Btn onClick={() => setHours(true)}>{t('Giờ làm việc')}</Btn><Btn onClick={() => setAdd(true)}>{t('Bổ sung công')}</Btn></>} />
      {!d.employee ? <NoProfile me={d} /> : (
        <Card>
          <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 16 }} data-state={a?.checkOutAt ? 'checked-out' : a?.checkInAt ? 'checked-in' : 'not-checked-in'}>
            <div>
              <p className="note">{t('Hôm nay')} · {dt(d.today)}</p>
              <h2 style={{ margin: '4px 0' }}>{a?.checkOutAt ? t('Đã kết thúc ngày làm việc') : a?.checkInAt ? t('Đang làm việc') : t('Chưa chấm công vào')}</h2>
              <p>{t('Vào')}: <b>{hm(a?.checkInAt ?? null, tz)}</b> · {t('Ra')}: <b>{hm(a?.checkOutAt ?? null, tz)}</b>{a?.workedMinutes != null && <> · {dur(a.workedMinutes)}</>}
                {!!a?.lateMinutes && <> · <Pill tone="warning">{t('Muộn')} {a.lateMinutes} {t('phút')}</Pill></>}</p>
            </div>
            {!a?.checkInAt && <Btn kind="primary" icon="clock" onClick={() => clock('in')} disabled={busy}>{t(busy ? 'Đang ghi…' : 'Chấm công vào')}</Btn>}
            {a?.checkInAt && !a.checkOutAt && <Btn kind="primary" icon="check" onClick={() => clock('out')} disabled={busy}>{t(busy ? 'Đang ghi…' : 'Chấm công ra')}</Btn>}
          </div>
        </Card>
      )}
      <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center', margin: '20px 0 10px', gap: 12, flexWrap: 'wrap' }}>
        {showTeam ? <Tabs items={[{ id: 'mine', label: 'Của tôi' }, { id: 'team', label: d.canManage ? 'Toàn bộ' : 'Nhóm của tôi' }]} active={tab} onChange={(x) => setTab(x as 'mine' | 'team')} /> : <h3 style={{ margin: 0 }}>{t('Lịch sử chấm công')}</h3>}
        <div className="row" style={{ gap: 8 }}>
          <input className="input" type="month" value={month} onChange={(e) => e.target.value && setMonth(e.target.value)} aria-label={t('Tháng')} style={{ width: 170 }} />
          <Btn onClick={exportCsv} disabled={!rows.length}>{t('Xuất Excel (CSV)')}</Btn>
        </div>
      </div>
      {list.error ? <ErrorState error={list.error} retry={list.refetch} /> : (
        <Card pad={false}>
          <DataTable rows={rows} loading={list.loading} initialSort={{ key: 'date', dir: 'desc' }} search={team ? (r) => r.employeeName : undefined} pageSize={31}
            cols={[
              { key: 'date', label: 'Ngày', sort: (r) => r.workDate, render: (r) => <><b>{dt(r.workDate)}</b><small>{WEEKDAYS[((new Date(`${r.workDate}T00:00:00Z`).getUTCDay() + 6) % 7) + 1]}</small></> },
              ...(team ? [{ key: 'emp', label: 'Nhân viên', sort: (r: Attendance) => r.employeeName, render: (r: Attendance) => r.employeeName }] : []),
              { key: 'in', label: 'Vào', render: (r) => <>{hm(r.checkInAt, tz)}{r.checkInDevice === 'mobile' && <small>{t('điện thoại')}</small>}</> },
              { key: 'out', label: 'Ra', render: (r) => hm(r.checkOutAt, tz) },
              { key: 'worked', label: 'Giờ làm', sort: (r) => r.workedMinutes ?? -1, render: (r) => dur(r.workedMinutes) },
              { key: 'late', label: 'Muộn / sớm', sort: (r) => r.lateMinutes + r.earlyLeaveMinutes, render: (r) => <>{r.lateMinutes > 0 && <Pill tone="warning">{t('Muộn')} {r.lateMinutes}′</Pill>} {r.earlyLeaveMinutes > 0 && <Pill tone="warning">{t('Sớm')} {r.earlyLeaveMinutes}′</Pill>}</> },
              { key: 'note', label: 'Ghi chú', render: (r) => <>{r.note}{r.adjusted && <small>{t('Đã điều chỉnh')}: {r.adjustReason}</small>}</> },
              ...(d.canManage ? [{ key: 'act', label: '', render: (r: Attendance) => <button className="link" onClick={() => setEdit(r)}>{t('Sửa')}</button> }] : []),
            ]}
            empty={{ title: 'Chưa có dữ liệu chấm công trong tháng này', body: d.employee ? 'Bấm "Chấm công vào" khi bắt đầu làm việc.' : undefined }} />
        </Card>
      )}
      {d.canManage && <>
        <FormDrawer open={!!edit} onClose={() => setEdit(null)} title={`${t('Sửa chấm công')} · ${edit?.employeeName ?? ''} · ${dt(edit?.workDate)}`} sub="Lý do và người sửa được lưu lại." submitLabel="Lưu điều chỉnh"
          initial={{ inT: edit?.checkInAt ? hm(edit.checkInAt, tz) : '', outT: edit?.checkOutAt ? hm(edit.checkOutAt, tz) : '', reason: '' }}
          fields={[{ name: 'inT', label: 'Giờ vào', type: 'time' }, { name: 'outT', label: 'Giờ ra', type: 'time' }, { name: 'reason', label: 'Lý do', type: 'textarea', required: true }]}
          onSubmit={async (v) => {
            await hrApi.adjust(edit!, { checkInAt: v.inT ? zonedIso(edit!.workDate, String(v.inT), tz) : null, checkOutAt: v.outT ? zonedIso(edit!.workDate, String(v.outT), tz) : null, reason: String(v.reason).trim() });
            invalidate('hr:'); toast(t('Đã lưu điều chỉnh'));
          }} />
        <FormDrawer open={add} onClose={() => setAdd(false)} title="Bổ sung công" sub="Cho ngày nhân viên quên chấm hoặc đi công tác. Lý do được lưu lại." submitLabel="Thêm"
          initial={{ employeeId: '', workDate: d.today, inT: s.workStart, outT: s.workEnd, reason: '' }}
          fields={[
            { name: 'employeeId', label: 'Nhân viên', type: 'select', required: true, full: true, options: (emps.data?.items ?? []).map((e) => ({ value: e.id, label: e.fullName })) },
            { name: 'workDate', label: 'Ngày', type: 'date', required: true, full: true },
            { name: 'inT', label: 'Giờ vào', type: 'time' }, { name: 'outT', label: 'Giờ ra', type: 'time' },
            { name: 'reason', label: 'Lý do', type: 'textarea', required: true },
          ]}
          onSubmit={async (v) => {
            const day = String(v.workDate);
            await hrApi.addAttendance({ employeeId: String(v.employeeId), workDate: day, ...(v.inT ? { checkInAt: zonedIso(day, String(v.inT), tz) } : {}), ...(v.outT ? { checkOutAt: zonedIso(day, String(v.outT), tz) } : {}), reason: String(v.reason).trim() });
            invalidate('hr:'); toast(t('Đã bổ sung công'));
          }} />
        <FormDrawer open={hours} onClose={() => setHours(false)} title="Giờ làm việc" sub="Dùng để tính đi muộn, về sớm và số ngày nghỉ phép." submitLabel="Lưu"
          initial={{ workStart: s.workStart, workEnd: s.workEnd, graceMinutes: s.graceMinutes, workDays: s.workDays.map(String) }}
          fields={[
            { name: 'workStart', label: 'Giờ bắt đầu', type: 'time', required: true }, { name: 'workEnd', label: 'Giờ kết thúc', type: 'time', required: true },
            { name: 'graceMinutes', label: 'Cho phép đến muộn (phút)', type: 'number', min: 0, max: 120, full: true },
            { name: 'workDays', label: 'Ngày làm việc', type: 'multicheck', options: [1, 2, 3, 4, 5, 6, 7].map((x) => ({ value: String(x), label: WEEKDAYS[x] })) },
          ]}
          onSubmit={async (v) => {
            await hrApi.saveSettings({ workStart: String(v.workStart), workEnd: String(v.workEnd), graceMinutes: Number(v.graceMinutes || 0), workDays: (v.workDays as string[]).map(Number) });
            invalidate('hr:'); toast(t('Đã lưu giờ làm việc'));
          }} />
      </>}
    </>
  );
}

// ---------- leave ----------

export function LeaveApiPage() {
  const { t } = useI18n();
  const me = useHrMe();
  const d = me.data;
  const [tab, setTab] = useState<'mine' | 'team' | 'calendar'>(() => (new URLSearchParams(location.search).get('view') === 'calendar' ? 'calendar' : 'mine'));
  const [open, setOpen] = useState(false);
  const list = useQuery(d && tab !== 'calendar' ? `hr:leave:${tab}` : null, () => hrApi.leave(tab as 'mine' | 'team'));
  if (me.error) return <ErrorState error={me.error} retry={me.refetch} />;
  if (!d) return <LoadingState />;
  const showTeam = d.canManage || d.reports > 0;
  const act = async (l: Leave, verb: 'approve' | 'reject' | 'cancel') => {
    const titles = { approve: 'Duyệt đơn nghỉ', reject: 'Từ chối đơn nghỉ', cancel: 'Huỷ đơn nghỉ' };
    const r = await confirmDialog({ title: `${t(titles[verb])} · ${l.employeeName}`, body: `${t(LEAVE_TYPE[l.type])}: ${dt(l.startDate)} – ${dt(l.endDate)} (${l.days} ${t('ngày')})`, confirm: t(titles[verb]), danger: verb !== 'approve',
      ...(verb === 'cancel' ? {} : { input: { label: verb === 'reject' ? t('Lý do từ chối') : t('Ghi chú (không bắt buộc)'), required: verb === 'reject' } }) });
    if (r === false) return;
    try { await hrApi.decide(l.id, verb, typeof r === 'string' && r.trim() ? r.trim() : undefined); invalidate('hr:'); toast(t(verb === 'approve' ? 'Đã duyệt' : verb === 'reject' ? 'Đã từ chối' : 'Đã huỷ đơn')); } catch (e) { fail(e); }
  };
  const b = d.leave;
  return (
    <>
      <Header crumbs={['Nhân sự']} title="Nghỉ phép" sub="Gửi đơn nghỉ, quản lý trực tiếp duyệt. Số ngày tính theo ngày làm việc."
        actions={d.employee && <Btn kind="primary" icon="file" onClick={() => setOpen(true)}>{t('Gửi đơn nghỉ')}</Btn>} />
      {!d.employee ? <NoProfile me={d} /> : b && (
        <div className="kpis">
          <Kpi label={`${t('Phép năm còn lại')} ${b.year}`} value={`${b.remaining} ${t('ngày')}`} />
          <Kpi label="Đã nghỉ" value={`${b.used} ${t('ngày')}`} />
          <Kpi label="Đang chờ duyệt" value={`${b.pending} ${t('ngày')}`} />
          <Kpi label="Được cấp trong năm" value={`${b.allowance} ${t('ngày')}`} />
        </div>
      )}
      <div style={{ margin: '20px 0 10px' }}>
        <Tabs items={[{ id: 'mine', label: 'Đơn của tôi' }, ...(showTeam ? [{ id: 'team', label: d.canManage ? 'Đơn của nhân viên' : 'Đơn nhóm của tôi' }] : []), { id: 'calendar', label: 'Lịch nghỉ' }]} active={tab} onChange={(x) => setTab(x as 'mine' | 'team' | 'calendar')} />
      </div>
      {tab === 'calendar' ? <LeaveCalendar today={d.today} workDays={d.settings.workDays} canManage={d.canManage} /> : list.error ? <ErrorState error={list.error} retry={list.refetch} /> : (
        <Card pad={false}>
          <DataTable rows={list.data?.items ?? []} loading={list.loading} initialSort={{ key: 'created', dir: 'desc' }}
            exportAs={{ file: 'don-nghi', cols: [{ label: 'Nhân viên', value: (l) => l.employeeName }, { label: 'Loại', value: (l) => t(LEAVE_TYPE[l.type]) }, { label: 'Từ ngày', value: (l) => l.startDate },
              { label: 'Đến ngày', value: (l) => l.endDate }, { label: 'Số ngày', value: (l) => l.days }, { label: 'Lý do', value: (l) => l.reason ?? '' },
              { label: 'Trạng thái', value: (l) => t(LEAVE_STATUS[l.status][0]) }, { label: 'Người duyệt', value: (l) => l.decidedBy ?? '' }, { label: 'Gửi lúc', value: (l) => l.createdAt.slice(0, 10) }] }}
            filters={[{ key: 'status', label: 'Trạng thái', options: Object.entries(LEAVE_STATUS).map(([value, [label]]) => ({ value, label })), test: (l, v) => l.status === v }]}
            cols={[
              ...(tab === 'team' ? [{ key: 'emp', label: 'Nhân viên', sort: (l: Leave) => l.employeeName, render: (l: Leave) => <b>{l.employeeName}</b> }] : []),
              { key: 'type', label: 'Loại', sort: (l) => l.type, render: (l) => t(LEAVE_TYPE[l.type]) },
              { key: 'when', label: 'Thời gian', sort: (l) => l.startDate, render: (l) => <>{dt(l.startDate)}{l.endDate !== l.startDate && <> – {dt(l.endDate)}</>}{l.halfDay && <small>{t('Nửa ngày')}</small>}</> },
              { key: 'days', label: 'Số ngày', num: true, sort: (l) => l.days, render: (l) => l.days },
              { key: 'reason', label: 'Lý do', render: (l) => l.reason ?? '' },
              { key: 'status', label: 'Trạng thái', sort: (l) => l.status, render: (l) => <><Pill tone={LEAVE_STATUS[l.status][1]}>{t(LEAVE_STATUS[l.status][0])}</Pill>{l.decidedBy && <small>{l.decidedBy}{l.decisionNote ? `: ${l.decisionNote}` : ''}</small>}</> },
              { key: 'created', label: 'Gửi lúc', sort: (l) => l.createdAt, render: (l) => dt(l.createdAt) },
              { key: 'act', label: '', render: (l) => l.status === 'pending' && (l.employeeId === d.employee?.id
                ? <button className="link" onClick={() => act(l, 'cancel')}>{t('Huỷ đơn')}</button>
                : <span className="row" style={{ gap: 12 }}><button className="link" onClick={() => act(l, 'approve')}>{t('Duyệt')}</button><button className="link" onClick={() => act(l, 'reject')}>{t('Từ chối')}</button></span>) },
            ]}
            empty={{ title: tab === 'team' ? 'Không có đơn nghỉ nào' : 'Bạn chưa gửi đơn nghỉ nào' }} />
        </Card>
      )}
      <FormDrawer open={open} onClose={() => setOpen(false)} title="Gửi đơn nghỉ" sub="Quản lý trực tiếp của bạn sẽ duyệt. Chưa có quản lý thì quản trị viên duyệt." submitLabel="Gửi đơn"
        initial={{ type: 'annual', startDate: d.today, endDate: d.today, halfDay: false, reason: '' }}
        fields={[
          { name: 'type', label: 'Loại nghỉ', type: 'select', required: true, full: true, options: Object.entries(LEAVE_TYPE).map(([value, label]) => ({ value, label })) },
          { name: 'startDate', label: 'Từ ngày', type: 'date', required: true }, { name: 'endDate', label: 'Đến ngày', type: 'date', required: true },
          { name: 'halfDay', label: 'Nghỉ nửa ngày', type: 'checkbox', placeholder: 'Nghỉ nửa ngày (chỉ khi nghỉ một ngày)', full: true },
          { name: 'reason', label: 'Lý do', type: 'textarea' },
        ]}
        onSubmit={async (v) => {
          await hrApi.requestLeave({ type: v.type as LeaveType, startDate: String(v.startDate), endDate: String(v.endDate), halfDay: !!v.halfDay, reason: String(v.reason ?? '').trim() || null });
          invalidate('hr:'); toast(t('Đã gửi đơn nghỉ'));
        }} />
    </>
  );
}

// ---------- employees and departments ----------

export function EmployeesApiPage() {
  const { t } = useI18n();
  const s = useSession()!;
  const me = useHrMe();
  const manage = !!me.data?.canManage;
  const [status, setStatus] = useState<'active' | 'left'>('active');
  const [imp, setImp] = useState(false);
  const list = useQuery(`hr:employees:${status}`, () => hrApi.employees(status));
  const all = useQuery(manage ? 'hr:employees:active' : null, () => hrApi.employees('active'));
  const deps = useQuery('hr:departments', () => hrApi.departments());
  const members = useQuery(manage && s.tenantId ? `members:${s.tenantId}` : null, () => membersApi.list(s.tenantId!));
  const [edit, setEdit] = useState<Employee | 'new' | null>(null);
  const cur = edit && edit !== 'new' ? edit : null;
  const taken = useMemo(() => new Set((all.data?.items ?? []).filter((e) => e.memberId && e.id !== cur?.id).map((e) => e.memberId)), [all.data, cur]);
  if (me.error) return <ErrorState error={me.error} retry={me.refetch} />;
  const depOptions = (deps.data?.items ?? []).filter((x) => !x.archived).map((x) => ({ value: x.id, label: x.name }));
  const addDep = async () => {
    const r = await confirmDialog({ title: t('Thêm phòng ban'), confirm: t('Thêm'), input: { label: t('Tên phòng ban'), required: true } });
    if (r === false) return;
    try { await hrApi.addDepartment(String(r).trim()); invalidate('hr:'); toast(t('Đã thêm phòng ban')); } catch (e) { fail(e); }
  };
  const renameDep = async (id: string, name: string) => {
    const r = await confirmDialog({ title: t('Đổi tên phòng ban'), confirm: t('Lưu'), input: { label: t('Tên phòng ban'), required: true, initial: name } });
    if (r === false || r === name) return;
    try { await hrApi.updateDepartment(id, { name: String(r).trim() }); invalidate('hr:'); } catch (e) { fail(e); }
  };
  const archiveDep = async (id: string, name: string) => {
    const ok = await confirmDialog({ title: `${t('Ẩn phòng ban')} ${name}?`, body: t('Chỉ ẩn được phòng ban không còn nhân viên. Dữ liệu cũ vẫn được giữ.'), confirm: t('Ẩn'), danger: true });
    if (ok === false) return;
    try { await hrApi.updateDepartment(id, { archived: true }); invalidate('hr:'); } catch (e) { fail(e); }
  };
  return (
    <>
      <Header crumbs={['Nhân sự']} title="Nhân viên" sub="Mọi thành viên trong tổ chức tự có hồ sơ. Quản trị viên bổ sung phòng ban, chức danh, quản lý trực tiếp."
        actions={manage && <><Btn icon="file" onClick={() => setImp(true)}>{t('Nhập Excel')}</Btn><Btn kind="primary" icon="users" onClick={() => setEdit('new')}>{t('Thêm nhân viên')}</Btn></>} />
      <ImportDrawer kind="employees" open={imp} onClose={() => setImp(false)} />
      <div className="row" style={{ margin: '0 0 10px' }}>
        <Tabs items={[{ id: 'active', label: 'Đang làm việc' }, { id: 'left', label: 'Đã nghỉ việc' }]} active={status} onChange={(x) => setStatus(x as 'active' | 'left')} />
      </div>
      {list.error ? <ErrorState error={list.error} retry={list.refetch} /> : (
        <Card pad={false}>
          <DataTable rows={list.data?.items ?? []} loading={list.loading} initialSort={{ key: 'name', dir: 'asc' }} search={(e) => `${e.fullName} ${e.email ?? ''} ${e.jobTitle ?? ''}`}
            exportAs={{ file: 'nhan-vien', cols: [{ label: 'Họ tên', value: (e) => e.fullName }, { label: 'Email', value: (e) => e.email ?? '' }, { label: 'Chức danh', value: (e) => e.jobTitle ?? '' },
              { label: 'Phòng ban', value: (e) => e.departmentName ?? '' }, { label: 'Quản lý trực tiếp', value: (e) => e.managerName ?? '' }] }}
            filters={[{ key: 'dep', label: 'Phòng ban', options: depOptions, test: (e, v) => e.departmentId === v }]}
            cols={[
              { key: 'name', label: 'Nhân viên', sort: (e) => e.fullName, render: (e) => <><b>{e.fullName}</b><small>{e.email ?? ''}</small></> },
              { key: 'title', label: 'Chức danh', sort: (e) => e.jobTitle ?? '', render: (e) => e.jobTitle ?? '' },
              { key: 'dep', label: 'Phòng ban', sort: (e) => e.departmentName ?? '', render: (e) => e.departmentName ?? '—' },
              { key: 'mgr', label: 'Quản lý trực tiếp', sort: (e) => e.managerName ?? '', render: (e) => e.managerName ?? '—' },
              ...(manage ? [
                { key: 'acc', label: 'Tài khoản', render: (e: Employee) => e.memberId ? <Pill tone="success">{t('Đã gắn')}</Pill> : <Pill tone="neutral">{t('Chưa gắn')}</Pill> },
                { key: 'act', label: '', render: (e: Employee) => <button className="link" onClick={() => setEdit(e)}>{t('Sửa')}</button> },
              ] : []),
            ]}
            empty={{ title: status === 'active' ? 'Chưa có nhân viên' : 'Chưa có ai nghỉ việc', body: manage && status === 'active' ? 'Mời đồng nghiệp ở Quản trị → Thành viên: họ có hồ sơ ngay khi tham gia.' : undefined }} />
        </Card>
      )}
      <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center', margin: '24px 0 10px' }}>
        <h3 style={{ margin: 0 }}>{t('Phòng ban')}</h3>
        {manage && <Btn onClick={addDep}>{t('Thêm phòng ban')}</Btn>}
      </div>
      <Card pad={false}>
        <DataTable rows={(deps.data?.items ?? []).filter((x) => !x.archived)} loading={deps.loading} initialSort={{ key: 'name', dir: 'asc' }}
          cols={[
            { key: 'name', label: 'Phòng ban', sort: (x) => x.name, render: (x) => <b>{x.name}</b> },
            { key: 'hc', label: 'Số nhân viên', num: true, sort: (x) => x.headcount, render: (x) => x.headcount },
            ...(manage ? [{ key: 'act', label: '', render: (x: { id: string; name: string }) => <span className="row" style={{ gap: 12 }}><button className="link" onClick={() => renameDep(x.id, x.name)}>{t('Đổi tên')}</button><button className="link" onClick={() => archiveDep(x.id, x.name)}>{t('Ẩn')}</button></span> }] : []),
          ]}
          empty={{ title: 'Chưa có phòng ban' }} />
      </Card>
      {manage && (
        <FormDrawer open={!!edit} onClose={() => setEdit(null)} title={cur ? `${t('Sửa hồ sơ')} · ${cur.fullName}` : 'Thêm nhân viên'} submitLabel={cur ? 'Lưu' : 'Thêm'}
          sub="Thành viên đã tham gia tổ chức tự có hồ sơ; chỉ cần sửa thông tin."
          initial={{ fullName: cur?.fullName ?? '', email: cur?.email ?? '', phone: cur?.phone ?? '', jobTitle: cur?.jobTitle ?? '', departmentId: cur?.departmentId ?? '', managerId: cur?.managerId ?? '',
            memberId: cur?.memberId ?? '', startDate: cur?.startDate ?? '', annualLeaveDays: cur?.annualLeaveDays ?? 12, left: cur?.status === 'left' }}
          fields={[
            { name: 'fullName', label: 'Họ và tên', required: true, full: true },
            { name: 'memberId', label: 'Tài khoản thành viên', type: 'select', full: true, disabled: !!cur?.memberId,
              hint: cur?.memberId ? 'Hồ sơ này gắn với tài khoản của người đó.' : 'Thành viên trong tổ chức tự có hồ sơ. Chỉ chọn khi thêm người chưa có tài khoản rồi mời sau.',
              options: (members.data ?? []).filter((m) => m.memberId === cur?.memberId || (m.active && !taken.has(m.memberId))).map((m) => ({ value: m.memberId, label: `${m.displayName || m.email} · ${m.email}` })) },
            { name: 'email', label: 'Email', type: 'email' }, { name: 'phone', label: 'Điện thoại', type: 'tel' },
            { name: 'jobTitle', label: 'Chức danh' }, { name: 'departmentId', label: 'Phòng ban', type: 'select', options: depOptions },
            { name: 'managerId', label: 'Quản lý trực tiếp', type: 'select', options: (all.data?.items ?? []).filter((e) => e.id !== cur?.id).map((e) => ({ value: e.id, label: e.fullName })) },
            { name: 'startDate', label: 'Ngày vào làm', type: 'date' },
            { name: 'annualLeaveDays', label: 'Số ngày phép năm', type: 'number', min: 0, max: 60 },
            ...(cur ? [{ name: 'left', label: 'Đã nghỉ việc', type: 'checkbox' as const, placeholder: 'Đánh dấu đã nghỉ việc (giữ lại lịch sử)', full: true }] : []),
          ]}
          onSubmit={async (v) => {
                        const body = {
              fullName: String(v.fullName).trim(), email: String(v.email ?? '').trim() || null, phone: String(v.phone ?? '').trim() || null, jobTitle: String(v.jobTitle ?? '').trim() || null,
              departmentId: String(v.departmentId || '') || null, managerId: String(v.managerId || '') || null, startDate: String(v.startDate || '') || null,
              annualLeaveDays: Number(v.annualLeaveDays === '' ? 12 : v.annualLeaveDays), ...(cur?.memberId ? {} : { memberId: String(v.memberId || '') || null }),
            };
            if (cur) await hrApi.updateEmployee(cur, { ...body, status: v.left ? 'left' : 'active' }); else await hrApi.addEmployee(body);
            invalidate('hr:'); toast(t(cur ? 'Đã lưu hồ sơ' : 'Đã thêm nhân viên'));
          }} />
      )}
    </>
  );
}
