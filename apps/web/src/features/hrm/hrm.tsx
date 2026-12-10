import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import type { Department, Employee, LeaveRequest, Position } from '../../domain/types';
import { EMP_STATUS, EMP_TYPE, LEAVE_STATUS, LEAVE_TYPE, LEVEL } from '../../domain/labels';
import { workingDays } from '../../domain/rules';
import { useDb, today } from '../../services/store';
import { can, me } from '../../services/core';
import { cancelLeave, decideLeave, deleteDepartment, deletePosition, requestLeave, saveDepartment, saveEmployee, savePosition, validateEmployee } from '../../services/hrm';
import { Btn, Card, Pill, Tabs } from '../../components/ui/primitives';
import { BarList, DL, DataTable, FormDrawer, History, Kpi, NotFoundCard, Stack100, confirmDialog, run, toast, useLoading, type FieldDef } from '../../components/kit/kit';
import { dt, dtt } from '../../components/kit/format';
import { Header, Status, opts } from '../shared';
import { addDays, daysBetweenSafe } from './util';
import type { Db } from '../../data/seed';

const dept = (d: Db, id?: string) => d.departments.find((x) => x.id === id);
const pos = (d: Db, id?: string) => d.positions.find((x) => x.id === id);
const emp = (d: Db, id?: string) => d.employees.find((x) => x.id === id);
const EmpLink = ({ id }: { id?: string }) => { const d = useDb(); const e = emp(d, id); return e ? <Link className="rl" to={`/app/hrm/employees/${e.id}`}>{e.name}</Link> : <>—</>; };

function empFields(d: Db, depId?: string): FieldDef[] {
  return [
    { name: 'name', label: 'Họ tên', required: true },
    { name: 'gender', label: 'Giới tính', type: 'select', options: [{ value: 'female', label: 'Nữ' }, { value: 'male', label: 'Nam' }], required: true },
    { name: 'email', label: 'Email công việc', type: 'email', required: true },
    { name: 'phone', label: 'Điện thoại', type: 'tel' },
    { name: 'departmentId', label: 'Phòng ban', type: 'select', options: d.departments.map((x) => ({ value: x.id, label: x.name })), required: true },
    { name: 'positionId', label: 'Vị trí', type: 'select', options: d.positions.filter((p) => !depId || p.departmentId === depId).map((p) => ({ value: p.id, label: `${p.title} · ${dept(d, p.departmentId)?.code}` })), required: true },
    { name: 'managerId', label: 'Quản lý trực tiếp', type: 'select', options: d.employees.filter((e) => e.status !== 'resigned').map((e) => ({ value: e.id, label: e.name })) },
    { name: 'startDate', label: 'Ngày vào làm', type: 'date', required: true },
    { name: 'type', label: 'Loại hợp đồng', type: 'select', options: opts(EMP_TYPE), required: true },
    { name: 'status', label: 'Trạng thái', type: 'select', options: opts(EMP_STATUS), required: true },
    { name: 'location', label: 'Nơi làm việc', required: true },
    { name: 'leaveBalance', label: 'Số ngày phép còn lại', type: 'number', min: 0, max: 30 },
  ];
}

export function HrmOverview() {
  const d = useDb();
  const T = today();
  const act = d.employees.filter((e) => e.status !== 'resigned');
  const offToday = d.leaves.filter((l) => l.status === 'approved' && l.from <= T && l.to >= T);
  const pend = d.leaves.filter((l) => l.status === 'pending');
  const newHires = act.filter((e) => e.startDate >= addDays(T, -90));
  return (
    <>
      <Header crumbs={['HRM Lite']} title="Tổng quan nhân sự" sub="Hồ sơ, cơ cấu tổ chức và nghỉ phép. Không bao gồm lương, thuế hay chấm công." />
      <div className="kpis">
        <Kpi label="Nhân sự đang làm việc" value={act.length} sub={`${act.filter((e) => e.status === 'probation').length} thử việc`} to="/app/hrm/employees" />
        <Kpi label="Nghỉ hôm nay" value={offToday.length} to="/app/hrm/leave?status=approved" />
        <Kpi label="Đơn nghỉ chờ duyệt" value={pend.length} to="/app/hrm/leave?status=pending" tone={pend.length ? 'warn' : undefined} />
        <Kpi label="Tuyển mới 90 ngày" value={newHires.length} />
      </div>
      <div className="cols-2">
        <Card title="Nhân sự theo phòng ban"><BarList items={d.departments.map((x) => ({ label: x.name, value: act.filter((e) => e.departmentId === x.id).length, to: `/app/hrm/employees?dept=${x.id}` })).sort((a, b) => b.value - a.value)} /></Card>
        <Card title="Loại hợp đồng"><Stack100 parts={Object.entries(EMP_TYPE).map(([k, v]) => ({ label: v, value: act.filter((e) => e.type === k).length, to: `/app/hrm/employees?type=${k}` }))} /></Card>
        <Card title="Nghỉ phép sắp tới" pad={false}>
          <table className="tbl"><thead><tr><th>Nhân viên</th><th>Loại</th><th>Thời gian</th><th>Trạng thái</th></tr></thead><tbody>
            {d.leaves.filter((l) => l.to >= T && ['approved', 'pending'].includes(l.status)).sort((a, b) => a.from.localeCompare(b.from)).slice(0, 6).map((l) => <tr key={l.id}><td><EmpLink id={l.employeeId} /></td><td>{LEAVE_TYPE[l.type]}</td><td>{dt(l.from)} – {dt(l.to)}</td><td><Status m={LEAVE_STATUS} v={l.status} /></td></tr>)}
          </tbody></table>
        </Card>
        <Card title="Kỷ niệm ngày vào làm tháng này">
          <div className="hlist">{act.filter((e) => e.startDate.slice(5, 7) === T.slice(5, 7) && e.startDate < addDays(T, -300)).slice(0, 6).map((e) => <div key={e.id}><span className="av sm blue">{e.initials}</span><span className="grow"><EmpLink id={e.id} /><small>{Math.round(daysBetweenSafe(e.startDate, T) / 365)} năm · {dept(d, e.departmentId)?.name}</small></span></div>)}</div>
        </Card>
      </div>
    </>
  );
}

export function EmployeesPage() {
  const d = useDb();
  const nav = useNavigate();
  const loading = useLoading();
  const [add, setAdd] = useState(false);
  return (
    <>
      <Header crumbs={['HRM Lite']} title="Danh bạ nhân sự" sub={`${d.employees.filter((e) => e.status !== 'resigned').length} người đang làm việc`} actions={can(d, 'hrm.edit') && <Btn kind="primary" icon="users" onClick={() => setAdd(true)}>Thêm nhân viên</Btn>} />
      <DataTable rows={d.employees} loading={loading} rowTo={(e) => `/app/hrm/employees/${e.id}`} initialSort={{ key: 'code', dir: 'asc' }} search={(e) => `${e.name} ${e.code} ${e.email} ${e.phone}`}
        filters={[
          { key: 'dept', label: 'Phòng ban', options: d.departments.map((x) => ({ value: x.id, label: x.name })), test: (e, v) => e.departmentId === v },
          { key: 'status', label: 'Trạng thái', options: opts(EMP_STATUS), test: (e, v) => e.status === v },
          { key: 'type', label: 'Hợp đồng', options: opts(EMP_TYPE), test: (e, v) => e.type === v },
        ]}
        cols={[
          { key: 'code', label: 'Mã', sort: (e) => e.code, render: (e) => e.code },
          { key: 'name', label: 'Họ tên', sort: (e) => e.name, render: (e) => <span className="row" style={{ gap: 10, flexWrap: 'nowrap' }}><span className="av sm blue">{e.initials}</span><span><Link className="id" to={`/app/hrm/employees/${e.id}`}>{e.name}</Link><small>{e.email}</small></span></span> },
          { key: 'pos', label: 'Vị trí', sort: (e) => pos(d, e.positionId)?.title ?? '', render: (e) => <>{pos(d, e.positionId)?.title}<small>{dept(d, e.departmentId)?.name}</small></> },
          { key: 'type', label: 'Hợp đồng', render: (e) => EMP_TYPE[e.type] },
          { key: 'status', label: 'Trạng thái', sort: (e) => e.status, render: (e) => <Status m={EMP_STATUS} v={e.status} /> },
          { key: 'start', label: 'Vào làm', sort: (e) => e.startDate, render: (e) => dt(e.startDate) },
        ]} />
      <FormDrawer open={add} onClose={() => setAdd(false)} title="Thêm nhân viên" fields={empFields(d)}
        initial={{ name: '', gender: 'female', email: '', phone: '', departmentId: '', positionId: '', managerId: '', startDate: today(), type: 'full_time', status: 'probation', location: 'Hà Nội', leaveBalance: 12 }}
        validate={(v) => validateEmployee(v as Partial<Employee>)}
        onSubmit={(v) => { const e = saveEmployee({ ...(v as Partial<Employee>), managerId: (v.managerId as string) || undefined, leaveBalance: Number(v.leaveBalance || 0) }); toast(`Đã thêm ${e.name} (${e.code})`); nav(`/app/hrm/employees/${e.id}`); }} />
    </>
  );
}

export function EmployeeDetail() {
  const { id } = useParams();
  const d = useDb();
  const [edit, setEdit] = useState(false);
  const [leave, setLeave] = useState(false);
  const e = emp(d, id);
  if (!e) return <NotFoundCard what="nhân viên" back="/app/hrm/employees" />;
  const reports = d.employees.filter((x) => x.managerId === e.id && x.status !== 'resigned');
  const leaves = d.leaves.filter((l) => l.employeeId === e.id);
  const user = d.users.find((u) => u.employeeId === e.id);
  return (
    <>
      <Header crumbs={['HRM Lite', { label: 'Danh bạ', to: '/app/hrm/employees' }]} title={e.name} status={<Status m={EMP_STATUS} v={e.status} />} sub={`${e.code} · ${pos(d, e.positionId)?.title} · ${dept(d, e.departmentId)?.name}`}
        actions={<>{(can(d, 'hrm.edit') || me(d).employeeId === e.id) && <Btn onClick={() => setLeave(true)}>Tạo đơn nghỉ</Btn>}{can(d, 'hrm.edit') && <Btn kind="primary" onClick={() => setEdit(true)}>Sửa hồ sơ</Btn>}</>} />
      <div className="dgrid">
        <div className="stack">
          <Card title="Thông tin công việc"><DL items={[['Mã nhân viên', e.code], ['Phòng ban', dept(d, e.departmentId)?.name], ['Vị trí', `${pos(d, e.positionId)?.title} · ${LEVEL[pos(d, e.positionId)?.level ?? 'staff']}`], ['Quản lý trực tiếp', <EmpLink key="m" id={e.managerId} />], ['Loại hợp đồng', EMP_TYPE[e.type]], ['Ngày vào làm', dt(e.startDate)], ['Nơi làm việc', e.location], ['Phép năm còn lại', `${e.leaveBalance} ngày`]]} /></Card>
          <Card title="Liên hệ"><DL items={[['Email', <a key="e" className="rl" href={`mailto:${e.email}`}>{e.email}</a>], ['Điện thoại', e.phone], ['Giới tính', e.gender === 'female' ? 'Nữ' : 'Nam'], ['Tài khoản SotaSync', user ? `${user.email} · ${d.roles.find((r) => r.id === user.roleId)?.name}` : 'Chưa có']]} /></Card>
          <Card pad={false} title="Nghỉ phép"><table className="tbl"><thead><tr><th>Mã</th><th>Loại</th><th>Thời gian</th><th className="num">Ngày</th><th>Trạng thái</th></tr></thead><tbody>{leaves.map((l) => <tr key={l.id}><td>{l.id}</td><td>{LEAVE_TYPE[l.type]}</td><td>{dt(l.from)} – {dt(l.to)}</td><td className="num">{l.days}</td><td><Status m={LEAVE_STATUS} v={l.status} /></td></tr>)}</tbody></table>{!leaves.length && <p className="note" style={{ padding: 20 }}>Chưa có đơn nghỉ.</p>}</Card>
        </div>
        <div className="stack">
          <Card title={`Cấp dưới (${reports.length})`}>{reports.length ? <div className="hlist">{reports.map((r) => <div key={r.id}><span className="av sm blue">{r.initials}</span><span className="grow"><EmpLink id={r.id} /><small>{pos(d, r.positionId)?.title}</small></span></div>)}</div> : <p className="note">Không có.</p>}</Card>
          <Card title="Lịch sử"><History type="employee" id={e.id} /></Card>
        </div>
      </div>
      <FormDrawer open={edit} onClose={() => setEdit(false)} title="Sửa hồ sơ" fields={empFields(d)} initial={{ ...e, managerId: e.managerId ?? '' } as unknown as Record<string, unknown>}
        validate={(v) => validateEmployee(v as Partial<Employee>)} onSubmit={(v) => { saveEmployee({ ...(v as Partial<Employee>), id: e.id, managerId: (v.managerId as string) || undefined, leaveBalance: Number(v.leaveBalance || 0) }); toast('Đã cập nhật hồ sơ'); }} />
      <LeaveDrawer open={leave} onClose={() => setLeave(false)} employeeId={e.id} />
    </>
  );
}

function LeaveDrawer({ open, onClose, employeeId }: { open: boolean; onClose: () => void; employeeId?: string }) {
  const d = useDb();
  const self = me(d).employeeId;
  return (
    <FormDrawer open={open} onClose={onClose} title="Tạo đơn nghỉ phép" submitLabel="Gửi đơn"
      fields={[
        { name: 'employeeId', label: 'Nhân viên', type: 'select', required: true, full: true, disabled: !can(d, 'hrm.edit'), options: d.employees.filter((e) => e.status !== 'resigned').map((e) => ({ value: e.id, label: `${e.name} · còn ${e.leaveBalance} ngày phép` })) },
        { name: 'type', label: 'Loại nghỉ', type: 'select', options: opts(LEAVE_TYPE), required: true },
        { name: 'from', label: 'Từ ngày', type: 'date', required: true }, { name: 'to', label: 'Đến ngày', type: 'date', required: true },
        { name: 'reason', label: 'Lý do', type: 'textarea', required: true },
      ]}
      initial={{ employeeId: employeeId ?? self ?? '', type: 'annual', from: addDays(today(), 1), to: addDays(today(), 1), reason: '' }}
      validate={(v): Record<string, string> => (v.from && v.to && String(v.to) < String(v.from) ? { to: 'Ngày kết thúc phải sau ngày bắt đầu' } : v.from && v.to && workingDays(String(v.from), String(v.to)) === 0 ? { to: 'Khoảng ngày không có ngày làm việc' } : {})}
      onSubmit={(v) => { const l = requestLeave(v as unknown as Pick<LeaveRequest, 'employeeId' | 'type' | 'from' | 'to' | 'reason'>); toast(`Đã gửi đơn ${l.id} · ${l.days} ngày làm việc`); }} />
  );
}

export function LeavePage() {
  const d = useDb();
  const loading = useLoading();
  const [add, setAdd] = useState(false);
  const approver = can(d, 'hrm.approve');
  const self = me(d).employeeId;
  const rows = approver ? d.leaves : d.leaves.filter((l) => l.employeeId === self);
  const decide = async (l: LeaveRequest, ok: boolean) => {
    const r = await confirmDialog({ title: ok ? 'Duyệt đơn nghỉ?' : 'Từ chối đơn nghỉ?', body: `${emp(d, l.employeeId)?.name} · ${LEAVE_TYPE[l.type]} · ${dt(l.from)} – ${dt(l.to)} (${l.days} ngày)`, confirm: ok ? 'Duyệt' : 'Từ chối', danger: !ok, input: ok ? undefined : { label: 'Lý do từ chối', required: true } });
    if (r) run(() => decideLeave(l.id, ok, ok ? undefined : r), ok ? 'Đã duyệt đơn nghỉ' : 'Đã từ chối đơn nghỉ');
  };
  return (
    <>
      <Header crumbs={['HRM Lite']} title="Nghỉ phép" sub={approver ? 'Đơn nghỉ của toàn công ty. Ngày nghỉ tính theo ngày làm việc (T2–T6).' : 'Đơn nghỉ của bạn.'} actions={<Btn kind="primary" icon="clock" onClick={() => setAdd(true)}>Tạo đơn nghỉ</Btn>} />
      <DataTable rows={rows} loading={loading} initialSort={{ key: 'created', dir: 'desc' }} search={(l) => `${l.id} ${emp(d, l.employeeId)?.name} ${l.reason}`}
        filters={[{ key: 'status', label: 'Trạng thái', options: opts(LEAVE_STATUS), test: (l, v) => l.status === v }, { key: 'type', label: 'Loại', options: opts(LEAVE_TYPE), test: (l, v) => l.type === v }]}
        cols={[
          { key: 'emp', label: 'Nhân viên', sort: (l) => emp(d, l.employeeId)?.name ?? '', render: (l) => <><EmpLink id={l.employeeId} /><small>{l.id} · {dept(d, emp(d, l.employeeId)?.departmentId)?.name}</small></> },
          { key: 'type', label: 'Loại', render: (l) => LEAVE_TYPE[l.type] },
          { key: 'from', label: 'Thời gian', sort: (l) => l.from, render: (l) => <>{dt(l.from)} – {dt(l.to)}<small>{l.days} ngày làm việc</small></> },
          { key: 'reason', label: 'Lý do', render: (l) => <>{l.reason}{l.decisionNote && <small>Phản hồi: {l.decisionNote}</small>}</> },
          { key: 'status', label: 'Trạng thái', sort: (l) => l.status, render: (l) => <Status m={LEAVE_STATUS} v={l.status} /> },
          { key: 'created', label: 'Gửi lúc', sort: (l) => l.createdAt, render: (l) => dtt(l.createdAt) },
          { key: 'act', label: '', render: (l) => l.status === 'pending' && <span className="row" style={{ gap: 10, justifyContent: 'flex-end', flexWrap: 'nowrap' }}>
            {approver && l.employeeId !== self && <><button className="link" onClick={() => decide(l, true)}>Duyệt</button><button className="link" style={{ color: 'var(--kk-danger)' }} onClick={() => decide(l, false)}>Từ chối</button></>}
            {l.employeeId === self && <button className="link" onClick={async () => { if (await confirmDialog({ title: 'Huỷ đơn nghỉ?', confirm: 'Huỷ đơn' })) run(() => cancelLeave(l.id), 'Đã huỷ đơn'); }}>Huỷ</button>}</span> },
        ]} empty={{ title: 'Chưa có đơn nghỉ' }} />
      <LeaveDrawer open={add} onClose={() => setAdd(false)} />
    </>
  );
}

export function DepartmentsPage() {
  const d = useDb();
  const [tab, setTab] = useState('dept');
  const [ed, setEd] = useState<Partial<Department> | null>(null);
  const [ep, setEp] = useState<Partial<Position> | null>(null);
  const editable = can(d, 'hrm.edit');
  const act = d.employees.filter((e) => e.status !== 'resigned');
  return (
    <>
      <Header crumbs={['HRM Lite']} title="Phòng ban & vị trí" actions={editable && (tab === 'dept' ? <Btn kind="primary" onClick={() => setEd({})}>Thêm phòng ban</Btn> : <Btn kind="primary" onClick={() => setEp({})}>Thêm vị trí</Btn>)}
        tabs={<Tabs active={tab} onChange={setTab} items={[{ id: 'dept', label: `Phòng ban (${d.departments.length})` }, { id: 'pos', label: `Vị trí (${d.positions.length})` }]} />} />
      {tab === 'dept' ? (
        <Card pad={false}><table className="tbl"><thead><tr><th>Mã</th><th>Phòng ban</th><th>Trưởng bộ phận</th><th>Trực thuộc</th><th className="num">Nhân sự</th><th /></tr></thead><tbody>
          {d.departments.map((x) => <tr key={x.id}><td><code>{x.code}</code></td><td><b>{x.name}</b><small>{x.description}</small></td><td><EmpLink id={x.headId} /></td><td>{dept(d, x.parentId)?.name ?? '—'}</td><td className="num"><Link className="rl" to={`/app/hrm/employees?dept=${x.id}`}>{act.filter((e) => e.departmentId === x.id).length}</Link></td>
            <td className="actions">{editable && <><button className="link" onClick={() => setEd(x)}>Sửa</button>{' '}<button className="link" style={{ color: 'var(--kk-danger)' }} onClick={async () => { if (await confirmDialog({ title: `Xoá phòng ban ${x.name}?`, confirm: 'Xoá', danger: true })) run(() => deleteDepartment(x.id), 'Đã xoá phòng ban'); }}>Xoá</button></>}</td></tr>)}
        </tbody></table></Card>
      ) : (
        <Card pad={false}><table className="tbl"><thead><tr><th>Vị trí</th><th>Phòng ban</th><th>Cấp bậc</th><th className="num">Nhân sự</th><th /></tr></thead><tbody>
          {d.positions.map((p) => <tr key={p.id}><td><b>{p.title}</b></td><td>{dept(d, p.departmentId)?.name}</td><td>{LEVEL[p.level]}</td><td className="num">{act.filter((e) => e.positionId === p.id).length}</td>
            <td className="actions">{editable && <><button className="link" onClick={() => setEp(p)}>Sửa</button>{' '}<button className="link" style={{ color: 'var(--kk-danger)' }} onClick={async () => { if (await confirmDialog({ title: `Xoá vị trí ${p.title}?`, confirm: 'Xoá', danger: true })) run(() => deletePosition(p.id), 'Đã xoá vị trí'); }}>Xoá</button></>}</td></tr>)}
        </tbody></table></Card>
      )}
      <FormDrawer open={!!ed} onClose={() => setEd(null)} title={ed?.id ? 'Sửa phòng ban' : 'Thêm phòng ban'}
        fields={[{ name: 'name', label: 'Tên phòng ban', required: true }, { name: 'code', label: 'Mã', required: true, hint: '2–6 chữ in hoa' }, { name: 'parentId', label: 'Trực thuộc', type: 'select', options: d.departments.filter((x) => x.id !== ed?.id).map((x) => ({ value: x.id, label: x.name })) }, { name: 'headId', label: 'Trưởng bộ phận', type: 'select', options: act.map((e) => ({ value: e.id, label: e.name })) }, { name: 'description', label: 'Mô tả', type: 'textarea' }]}
        initial={{ name: '', code: '', parentId: '', headId: '', description: '', ...ed }}
        onSubmit={(v) => { saveDepartment({ ...(ed ?? {}), ...(v as unknown as Department), code: String(v.code).toUpperCase(), parentId: (v.parentId as string) || undefined, headId: (v.headId as string) || undefined }); toast('Đã lưu phòng ban'); }} />
      <FormDrawer open={!!ep} onClose={() => setEp(null)} title={ep?.id ? 'Sửa vị trí' : 'Thêm vị trí'}
        fields={[{ name: 'title', label: 'Tên vị trí', required: true, full: true }, { name: 'departmentId', label: 'Phòng ban', type: 'select', options: d.departments.map((x) => ({ value: x.id, label: x.name })), required: true }, { name: 'level', label: 'Cấp bậc', type: 'select', options: opts(LEVEL), required: true }]}
        initial={{ title: '', departmentId: '', level: 'staff', ...ep }} onSubmit={(v) => { savePosition({ ...(ep ?? {}), ...(v as unknown as Position) }); toast('Đã lưu vị trí'); }} />
    </>
  );
}

export function OrgChart() {
  const d = useDb();
  const act = d.employees.filter((e) => e.status !== 'resigned');
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const node = (e: Employee, depth: number): JSX.Element => {
    const kids = act.filter((x) => x.managerId === e.id);
    const c = collapsed[e.id] ?? depth >= 2;
    return (
      <div key={e.id} className="org">
        <div className="org-node">
          <span className="av blue">{e.initials}</span>
          <span className="grow"><EmpLink id={e.id} /><small className="note" style={{ display: 'block' }}>{pos(d, e.positionId)?.title} · {dept(d, e.departmentId)?.code}</small></span>
          {kids.length > 0 && <button className="link" aria-expanded={!c} onClick={() => setCollapsed((s) => ({ ...s, [e.id]: !c }))}>{c ? `+${kids.length}` : 'Thu gọn'}</button>}
        </div>
        {!c && kids.length > 0 && <div className="org-kids">{kids.map((k) => node(k, depth + 1))}</div>}
      </div>
    );
  };
  const roots = act.filter((e) => !e.managerId || !act.some((x) => x.id === e.managerId));
  return (
    <>
      <Header crumbs={['HRM Lite']} title="Sơ đồ tổ chức" sub="Theo quan hệ quản lý trực tiếp. Bấm để mở rộng từng nhánh." actions={<><Btn onClick={() => setCollapsed(Object.fromEntries(act.map((e) => [e.id, false])))}>Mở tất cả</Btn><Btn onClick={() => setCollapsed({})}>Thu gọn</Btn></>} />
      <Card>{roots.map((r) => node(r, 0))}</Card>
      <div className="cols-3" style={{ marginTop: 20 }}>
        {d.departments.map((x) => <Card key={x.id} title={x.name} extra={<Pill tone="neutral" dot={false}>{act.filter((e) => e.departmentId === x.id).length}</Pill>}><p className="note">Trưởng bộ phận: <EmpLink id={x.headId} /></p></Card>)}
      </div>
    </>
  );
}
