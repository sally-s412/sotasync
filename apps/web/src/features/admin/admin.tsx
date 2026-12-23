import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import type { Permission, Role, Tenant, User, Workspace } from '../../domain/types';
import { useDb } from '../../services/store';
import { can, markNotification, me, myNotifications, refLink, userName } from '../../services/core';
import { deleteRole, inviteUser, requestIntegration, saveProfile, savePreferences, saveRole, saveTenant, togglePermission, updateUser } from '../../services/platform';
import { savePolicy } from '../../services/erp';
import { Btn, Card, Pill } from '../../components/ui/primitives';
import { DL, DataTable, FormDrawer, NotFoundCard, Seg, confirmDialog, run, toast, useLoading } from '../../components/kit/kit';
import { dt, dtt } from '../../components/kit/format';
import { Header } from '../shared';
import { useI18n } from '../../i18n';

const PERM_GROUPS: { label: string; perms: [Permission, string][] }[] = [
  { label: 'CRM', perms: [['crm.view', 'Xem'], ['crm.edit', 'Tạo/sửa'], ['crm.assign', 'Phân công']] },
  { label: 'ERP Lite', perms: [['erp.view', 'Xem'], ['erp.edit', 'Tạo/sửa'], ['erp.approve', 'Duyệt báo giá'], ['erp.verify', 'Xác minh chấp nhận của khách'], ['erp.payment', 'Ghi nhận thanh toán']] },
  { label: 'HRM Lite', perms: [['hrm.view', 'Xem'], ['hrm.edit', 'Tạo/sửa'], ['hrm.approve', 'Duyệt nghỉ phép']] },
  { label: 'Dashboard', perms: [['dash.exec', 'Điều hành'], ['dash.finance', 'Tài chính']] },
  { label: 'AI & Tự động hóa', perms: [['ai.use', 'Dùng trợ lý'], ['ai.send', 'Xác nhận gửi'], ['ai.settings', 'Cấu hình AI']] },
  { label: 'Tuyển sinh', perms: [['edu.view', 'Xem'], ['edu.edit', 'Tạo/sửa'], ['edu.assign', 'Phân công']] },
  { label: 'Quản trị', perms: [['admin.users', 'Người dùng'], ['admin.roles', 'Vai trò'], ['admin.settings', 'Cài đặt'], ['admin.audit', 'Nhật ký']] },
];
const USER_STATUS = { active: { label: 'Đang hoạt động', tone: 'success' }, invited: { label: 'Đã mời', tone: 'info' }, disabled: { label: 'Đã khoá', tone: 'neutral' } } as const;
const WS_LABEL: Record<Workspace, string> = { business: 'Doanh nghiệp', education: 'Tuyển sinh' };
const INT_STATUS = { connected: { label: 'Đã kết nối', tone: 'success' }, not_connected: { label: 'Chưa kết nối', tone: 'neutral' }, needs_attention: { label: 'Đã gửi yêu cầu', tone: 'warning' } } as const;

export function TenantPage() {
  const d = useDb();
  const [edu, setEdu] = useState(d.workspace === 'education');
  const [open, setOpen] = useState(false);
  const t = edu ? d.eduTenant : d.tenant;
  const editable = can(d, 'admin.settings');
  return (
    <>
      <Header crumbs={['Quản trị']} title="Thông tin đơn vị" sub="Hồ sơ pháp nhân dùng trên báo giá, hoá đơn và email."
        actions={<><Seg label="Đơn vị" value={edu ? 'edu' : 'biz'} onChange={(v) => setEdu(v === 'edu')} options={[{ value: 'biz', label: 'Doanh nghiệp' }, { value: 'edu', label: 'Trường học' }]} />{editable && <Btn kind="primary" onClick={() => setOpen(true)}>Chỉnh sửa</Btn>}</>} />
      <div className="dgrid">
        <Card title={t.name}><DL items={[['Tên pháp lý', t.legalName], ['Mã số thuế', t.taxCode], ['Địa chỉ', t.address], ['Điện thoại', t.phone], ['Email', t.email], ['Lĩnh vực', t.industry]]} /></Card>
        <Card title="Khu vực & định dạng"><DL items={[['Múi giờ', t.timezone], ['Tiền tệ', t.currency], ['Ngôn ngữ mặc định', t.locale === 'vi' ? 'Tiếng Việt' : 'English'], ['Năm tài chính bắt đầu', t.fiscalYearStart]]} /></Card>
      </div>
      <FormDrawer open={open} onClose={() => setOpen(false)} title="Chỉnh sửa thông tin đơn vị"
        fields={[{ name: 'name', label: 'Tên hiển thị', required: true }, { name: 'legalName', label: 'Tên pháp lý', required: true }, { name: 'taxCode', label: 'Mã số thuế' }, { name: 'industry', label: 'Lĩnh vực' }, { name: 'address', label: 'Địa chỉ', type: 'textarea' }, { name: 'phone', label: 'Điện thoại', type: 'tel' }, { name: 'email', label: 'Email', type: 'email' },
          { name: 'locale', label: 'Ngôn ngữ mặc định', type: 'select', options: [{ value: 'vi', label: 'Tiếng Việt' }, { value: 'en', label: 'English' }] }, { name: 'fiscalYearStart', label: 'Năm tài chính bắt đầu (MM-DD)' }]}
        initial={t as unknown as Record<string, unknown>}
        onSubmit={(v) => { saveTenant(v as Partial<Tenant>, edu); toast('Đã lưu thông tin đơn vị'); }} />
    </>
  );
}

export function UsersPage() {
  const d = useDb();
  const loading = useLoading();
  const [inv, setInv] = useState(false);
  const role = (id: string) => d.roles.find((r) => r.id === id)?.name ?? '—';
  const editable = can(d, 'admin.users');
  const changeRole = async (u: User) => { const r = await confirmDialog({ title: `Đổi vai trò · ${u.name}`, input: { label: 'Vai trò', required: true, options: d.roles.map((x) => ({ value: x.id, label: x.name })), initial: u.roleId } }); if (r && r !== u.roleId) run(() => updateUser(u.id, { roleId: r }), `Đã đổi vai trò: ${role(r)}`); };
  const toggle = async (u: User) => {
    const off = u.status !== 'disabled';
    if (await confirmDialog({ title: off ? `Khoá tài khoản ${u.name}?` : `Mở khoá ${u.name}?`, body: off ? 'Người dùng sẽ không thể đăng nhập. Dữ liệu họ phụ trách được giữ nguyên.' : undefined, confirm: off ? 'Khoá' : 'Mở khoá', danger: off }))
      run(() => updateUser(u.id, { status: off ? 'disabled' : 'active' }), off ? 'Đã khoá tài khoản' : 'Đã mở khoá');
  };
  return (
    <>
      <Header crumbs={['Quản trị']} title="Người dùng" sub={`${d.users.filter((u) => u.status === 'active').length} đang hoạt động · ${d.users.filter((u) => u.status === 'invited').length} lời mời chờ chấp nhận`} actions={editable && <Btn kind="primary" icon="users" onClick={() => setInv(true)}>Mời người dùng</Btn>} />
      <DataTable rows={d.users} loading={loading} initialSort={{ key: 'name', dir: 'asc' }} search={(u) => `${u.name} ${u.email} ${u.title}`}
        filters={[{ key: 'role', label: 'Vai trò', options: d.roles.map((r) => ({ value: r.id, label: r.name })), test: (u, v) => u.roleId === v }, { key: 'status', label: 'Trạng thái', options: Object.entries(USER_STATUS).map(([value, x]) => ({ value, label: x.label })), test: (u, v) => u.status === v }]}
        cols={[
          { key: 'name', label: 'Người dùng', sort: (u) => u.name, render: (u) => <span className="row" style={{ gap: 10 }}><span className="av sm">{u.initials}</span><span><b>{u.name}{u.id === d.currentUserId && ' (bạn)'}</b><small>{u.email}</small></span></span> },
          { key: 'title', label: 'Chức danh', render: (u) => u.title },
          { key: 'role', label: 'Vai trò', sort: (u) => role(u.roleId), render: (u) => (editable && u.id !== d.currentUserId ? <button className="link" onClick={() => changeRole(u)}>{role(u.roleId)}</button> : role(u.roleId)) },
          { key: 'ws', label: 'Không gian', render: (u) => u.workspace.map((w) => WS_LABEL[w]).join(', ') },
          { key: 'status', label: 'Trạng thái', sort: (u) => u.status, render: (u) => <Pill tone={USER_STATUS[u.status].tone}>{USER_STATUS[u.status].label}</Pill> },
          { key: 'last', label: 'Hoạt động gần nhất', sort: (u) => u.lastActive ?? '', render: (u) => dtt(u.lastActive) },
          { key: 'act', label: '', render: (u) => editable && u.id !== d.currentUserId && <button className="link" onClick={() => toggle(u)}>{u.status === 'disabled' ? 'Mở khoá' : 'Khoá'}</button> },
        ]} />
      <FormDrawer open={inv} onClose={() => setInv(false)} title="Mời người dùng" sub="Lời mời được lưu ở trạng thái “Đã mời”. Email mời được gửi khi dịch vụ email của hệ thống được kết nối."
        fields={[{ name: 'name', label: 'Họ tên', required: true }, { name: 'email', label: 'Email công việc', type: 'email', required: true }, { name: 'title', label: 'Chức danh' }, { name: 'roleId', label: 'Vai trò', type: 'select', required: true, options: d.roles.filter((r) => r.id !== 'r-owner').map((r) => ({ value: r.id, label: r.name })) },
          { name: 'workspace', label: 'Không gian làm việc', type: 'multicheck', options: [{ value: 'business', label: 'Doanh nghiệp' }, { value: 'education', label: 'Tuyển sinh' }] }]}
        initial={{ name: '', email: '', title: '', roleId: 'r-sales', workspace: ['business'] }}
        onSubmit={(v) => { const u = inviteUser(v as unknown as Parameters<typeof inviteUser>[0]); toast(`Đã tạo lời mời cho ${u.email}`); }} submitLabel="Tạo lời mời" />
    </>
  );
}

export function RolesPage() {
  const d = useDb();
  const [ed, setEd] = useState<Partial<Role> | null>(null);
  const editable = can(d, 'admin.roles');
  return (
    <>
      <Header crumbs={['Quản trị']} title="Vai trò & phân quyền" sub="Ma trận quyền theo vai trò. Bấm vào ô để cấp hoặc thu hồi quyền." actions={editable && <Btn kind="primary" onClick={() => setEd({ permissions: [] })}>Thêm vai trò</Btn>} />
      <Card pad={false}>
        <div className="tbl-wrap"><table className="tbl matrix">
          <thead><tr><th>Quyền</th>{d.roles.map((r) => <th key={r.id} title={r.description}><Link className="rl" to={`/app/admin/roles/${r.id}`}>{r.name}</Link><small>{d.users.filter((u) => u.roleId === r.id).length} người</small></th>)}</tr></thead>
          <tbody>{PERM_GROUPS.map((g) => [
            <tr key={g.label} className="grp"><th colSpan={d.roles.length + 1} style={{ textAlign: 'left' }}>{g.label}</th></tr>,
            ...g.perms.map(([p, label]) => <tr key={p}><td>{label}<small><code>{p}</code></small></td>{d.roles.map((r) => { const on = r.permissions.includes(p); return (
              <td key={r.id}><input type="checkbox" aria-label={`${r.name}: ${g.label} · ${label}`} checked={on} disabled={!editable || r.id === 'r-owner'} onChange={() => run(() => togglePermission(r.id, p), on ? `Đã thu hồi “${label}” khỏi ${r.name}` : `Đã cấp “${label}” cho ${r.name}`)} /></td>); })}</tr>),
          ])}</tbody>
        </table></div>
      </Card>
      <p className="note" style={{ marginTop: 12 }}>Vai trò Chủ sở hữu luôn có toàn quyền. Thay đổi quyền áp dụng ngay cho menu và thao tác của người dùng thuộc vai trò.</p>
      <FormDrawer open={!!ed} onClose={() => setEd(null)} title={ed?.id ? 'Sửa vai trò' : 'Thêm vai trò'}
        fields={[{ name: 'name', label: 'Tên vai trò', required: true }, { name: 'description', label: 'Mô tả', type: 'textarea' }, { name: 'copyFrom', label: 'Sao chép quyền từ', type: 'select', options: d.roles.map((r) => ({ value: r.id, label: r.name })) }]}
        initial={{ name: ed?.name ?? '', description: ed?.description ?? '', copyFrom: '' }}
        onSubmit={(v) => { const perms = v.copyFrom ? [...(d.roles.find((r) => r.id === v.copyFrom)?.permissions ?? [])] : ed?.permissions ?? []; saveRole({ ...(ed ?? {}), name: String(v.name), description: String(v.description), permissions: perms }); toast('Đã lưu vai trò'); }} />
    </>
  );
}

export function RoleDetail() {
  const { id } = useParams();
  const d = useDb();
  const nav = useNavigate();
  const r = d.roles.find((x) => x.id === id);
  if (!r) return <NotFoundCard what="vai trò" back="/app/admin/roles" />;
  const users = d.users.filter((u) => u.roleId === r.id);
  return (
    <>
      <Header crumbs={['Quản trị', { label: 'Vai trò & phân quyền', to: '/app/admin/roles' }]} title={r.name} sub={r.description}
        actions={can(d, 'admin.roles') && !r.system && <Btn kind="danger" onClick={async () => { if (await confirmDialog({ title: `Xoá vai trò ${r.name}?`, danger: true, confirm: 'Xoá' })) { if (run(() => deleteRole(r.id), 'Đã xoá vai trò') !== undefined) nav('/app/admin/roles'); } }}>Xoá vai trò</Btn>} />
      <div className="dgrid">
        <Card title={`Quyền (${r.permissions.length})`}>{PERM_GROUPS.map((g) => { const ps = g.perms.filter(([p]) => r.permissions.includes(p)); return ps.length ? <p key={g.label}><b>{g.label}:</b> {ps.map(([, l]) => l).join(', ')}</p> : null; })}</Card>
        <Card title={`Người dùng (${users.length})`}>{users.length ? <div className="hlist">{users.map((u) => <div key={u.id}><span className="grow"><b>{u.name}</b><small>{u.email}</small></span><Pill tone={USER_STATUS[u.status].tone}>{USER_STATUS[u.status].label}</Pill></div>)}</div> : <p className="note">Chưa có người dùng.</p>}</Card>
      </div>
    </>
  );
}

const ENTITY_LABEL: Record<string, string> = { lead: 'Lead', account: 'Khách hàng', contact: 'Liên hệ', opportunity: 'Cơ hội', activity: 'Hoạt động', product: 'Sản phẩm', quote: 'Báo giá', order: 'Đơn hàng', invoice: 'Hoá đơn', payment: 'Thanh toán', ticket: 'Yêu cầu hỗ trợ', employee: 'Nhân sự', department: 'Phòng ban', position: 'Vị trí', leave: 'Nghỉ phép', inquiry: 'Thí sinh', application: 'Hồ sơ đăng ký', program: 'Ngành', message: 'Email', user: 'Người dùng', role: 'Vai trò', settings: 'Cài đặt', approval: 'Phê duyệt', ai: 'AI' };

export function AuditLog() {
  const d = useDb();
  const loading = useLoading();
  const rows = d.audit;
  const actor = (a: string) => (a === 'system' ? 'Hệ thống' : a === 'ai' ? 'Trợ lý AI' : userName(d, a));
  return (
    <>
      <Header crumbs={['Quản trị']} title="Nhật ký hoạt động" sub="Ghi lại thao tác tạo, sửa, duyệt và thay đổi quyền trong không gian làm việc." />
      <DataTable rows={rows} loading={loading} pageSize={20} initialSort={{ key: 'at', dir: 'desc' }} search={(a) => `${a.action} ${a.detail ?? ''} ${a.refId} ${actor(a.actorId)}`}
        filters={[{ key: 'entity', label: 'Đối tượng', options: Object.entries(ENTITY_LABEL).map(([value, label]) => ({ value, label })), test: (a, v) => a.entity === v }, { key: 'actor', label: 'Người thực hiện', options: [{ value: 'ai', label: 'Trợ lý AI' }, { value: 'system', label: 'Hệ thống' }, ...d.users.map((u) => ({ value: u.id, label: u.name }))], test: (a, v) => a.actorId === v }]}
        cols={[
          { key: 'at', label: 'Thời gian', sort: (a) => a.at, render: (a) => dtt(a.at) },
          { key: 'actor', label: 'Người thực hiện', sort: (a) => actor(a.actorId), render: (a) => actor(a.actorId) },
          { key: 'action', label: 'Thao tác', render: (a) => <><b>{a.action}</b>{a.detail && <small>{a.detail}</small>}</> },
          { key: 'ref', label: 'Đối tượng', render: (a) => { const l = refLink(d, a.entity, a.refId); return <>{ENTITY_LABEL[a.entity] ?? a.entity} · {l.to ? <Link className="rl" to={l.to}>{l.label}</Link> : l.label}</>; } },
        ]} />
    </>
  );
}

export function IntegrationsPage() {
  const d = useDb();
  const editable = can(d, 'admin.settings');
  const CAT: Record<string, string> = { email: 'Email', calendar: 'Lịch', accounting: 'Kế toán', messaging: 'Nhắn tin', storage: 'Lưu trữ', identity: 'Đăng nhập' };
  return (
    <>
      <Header crumbs={['Quản trị']} title="Tích hợp" sub="Kết nối dịch vụ bên ngoài cần cấu hình thông tin xác thực ở máy chủ. Quản trị viên gửi yêu cầu, đội kỹ thuật hoàn tất kết nối." />
      <div className="cols-3">{d.integrations.map((i) => (
        <Card key={i.id} title={i.name} extra={<Pill tone={INT_STATUS[i.status].tone}>{INT_STATUS[i.status].label}</Pill>}>
          <p className="note">{CAT[i.category]} · {i.description}</p>
          {i.status === 'not_connected' && editable && <Btn kind="secondary" onClick={() => run(() => requestIntegration(i.id), `Đã gửi yêu cầu kết nối ${i.name}`)}>Yêu cầu kết nối</Btn>}
          {i.status === 'needs_attention' && <p className="note">Yêu cầu đã được ghi nhận. Tính năng phụ thuộc tích hợp này sẽ hoạt động sau khi kết nối hoàn tất.</p>}
          {i.status === 'connected' && <p className="note">Kết nối từ {dt(i.connectedAt)}</p>}
        </Card>))}</div>
    </>
  );
}

export function AdminSettings() {
  const d = useDb();
  const [pol, setPol] = useState(false);
  const p = d.policy;
  const editable = can(d, 'admin.settings');
  return (
    <>
      <Header crumbs={['Quản trị']} title="Cài đặt chung" sub="Chính sách áp dụng cho toàn bộ không gian làm việc." />
      <div className="cols-2">
        <Card title="Phê duyệt báo giá"><DL items={[['Chiết khấu tối đa không cần duyệt', '10%'], ['Giá trị cần duyệt', 'Từ 1 tỷ ₫'], ['Người duyệt', 'Vai trò có quyền “Duyệt báo giá”']]} /></Card>
        <Card title="Điều kiện tạo đơn bán" extra={editable ? <Btn onClick={() => setPol(true)}>Chỉnh sửa</Btn> : undefined}><DL items={[['Hợp đồng', p.contractRule === 'always' ? 'Luôn bắt buộc' : p.contractRule === 'never' ? 'Không bắt buộc' : `Bắt buộc từ ${p.contractThreshold.toLocaleString('vi-VN')} ₫`], ['Bằng chứng khách chấp nhận', 'Luôn bắt buộc'], ['Xác minh bằng chứng', 'Người khác người ghi nhận và người phụ trách']]} /></Card>
        <Card title="Email do AI soạn"><DL items={[['Quy trình', 'Soạn → Duyệt nội dung → Xác minh người nhận → Xác nhận gửi'], ['Người được xác nhận gửi', 'Vai trò có quyền “Xác nhận gửi”'], ['Chi tiết', <Link key="l" className="rl" to="/app/ai/settings">Cài đặt AI</Link>]]} /></Card>
        <Card title="Bảo mật"><DL items={[['Phân quyền', 'Theo vai trò'], ['Nhật ký hoạt động', 'Bật'], ['Đăng nhập một lần (SSO)', 'Chưa cấu hình']]} /><p className="note">Phân quyền trên giao diện chỉ điều khiển hiển thị; quyền truy cập dữ liệu được kiểm soát ở máy chủ.</p></Card>
        <Card title="Dữ liệu"><DL items={[['Tiền tệ', d.tenant.currency], ['Múi giờ', d.tenant.timezone], ['Định dạng ngày', 'DD/MM/YYYY']]} /></Card>
      </div>
      <FormDrawer open={pol} onClose={() => setPol(false)} title="Điều kiện tạo đơn bán" sub="Áp dụng cho các báo giá chưa tạo đơn. Đơn đã tạo không bị ảnh hưởng."
        fields={[{ name: 'rule', label: 'Yêu cầu hợp đồng', type: 'select', required: true, full: true, options: [{ value: 'above_threshold', label: 'Bắt buộc khi giá trị từ ngưỡng' }, { value: 'always', label: 'Luôn bắt buộc' }, { value: 'never', label: 'Không bắt buộc' }] }, { name: 'threshold', label: 'Ngưỡng giá trị (₫)', type: 'money', full: true, hint: 'Chỉ dùng khi chọn “Bắt buộc khi giá trị từ ngưỡng”' }]}
        initial={{ rule: p.contractRule, threshold: p.contractThreshold }}
        onSubmit={(v) => { savePolicy({ contractRule: v.rule as typeof p.contractRule, contractThreshold: Number(v.threshold) }); toast('Đã lưu điều kiện tạo đơn bán'); }} />
    </>
  );
}

export function ProfilePage() {
  const d = useDb();
  const u = me(d);
  const [open, setOpen] = useState(false);
  const role = d.roles.find((r) => r.id === u.roleId);
  return (
    <>
      <Header crumbs={['Tài khoản']} title="Hồ sơ cá nhân" actions={<Btn kind="primary" onClick={() => setOpen(true)}>Chỉnh sửa</Btn>} />
      <div className="dgrid">
        <Card title={u.name}><DL items={[['Email', u.email], ['Chức danh', u.title], ['Vai trò', role?.name], ['Không gian', u.workspace.map((w) => WS_LABEL[w]).join(', ')], ['Hồ sơ nhân sự', u.employeeId ? <Link key="e" className="rl" to={`/app/hrm/employees/${u.employeeId}`}>Xem</Link> : '—']]} /></Card>
        <Card title="Quyền của bạn">{PERM_GROUPS.map((g) => { const ps = g.perms.filter(([p]) => role?.permissions.includes(p)); return ps.length ? <p key={g.label}><b>{g.label}:</b> {ps.map(([, l]) => l).join(', ')}</p> : null; })}</Card>
      </div>
      <FormDrawer open={open} onClose={() => setOpen(false)} title="Chỉnh sửa hồ sơ" fields={[{ name: 'name', label: 'Họ tên', required: true }, { name: 'title', label: 'Chức danh' }]} initial={{ name: u.name, title: u.title }}
        onSubmit={(v) => { saveProfile({ name: String(v.name), title: String(v.title) }); toast('Đã lưu hồ sơ'); }} />
    </>
  );
}

export function PreferencesPage() {
  const d = useDb();
  const { lang, setLang } = useI18n();
  const p = d.preferences;
  const Sw = ({ k, label, sub }: { k: 'emailDigest' | 'notifyApprovals' | 'notifyMentions'; label: string; sub: string }) => (
    <label className="chkline" style={{ justifyContent: 'space-between', padding: '10px 0' }}><span><b>{label}</b><br /><span className="note">{sub}</span></span><span className="switch"><input type="checkbox" checked={p[k]} onChange={() => { savePreferences({ [k]: !p[k] }); toast('Đã lưu tuỳ chọn'); }} /><span /></span></label>
  );
  return (
    <>
      <Header crumbs={['Tài khoản']} title="Tuỳ chọn" />
      <div className="cols-2">
        <Card title="Hiển thị">
          <p className="note">Ngôn ngữ</p><Seg label="Ngôn ngữ" value={lang} onChange={(v) => setLang(v)} options={[{ value: 'vi', label: 'Tiếng Việt' }, { value: 'en', label: 'English' }]} />
          <p className="note" style={{ marginTop: 14 }}>Mật độ bảng</p><Seg label="Mật độ" value={p.density} onChange={(v) => { savePreferences({ density: v }); document.documentElement.dataset.density = v; }} options={[{ value: 'comfortable', label: 'Thoáng' }, { value: 'compact', label: 'Gọn' }]} />
        </Card>
        <Card title="Thông báo trong ứng dụng">
          <Sw k="notifyApprovals" label="Yêu cầu phê duyệt" sub="Báo giá, nghỉ phép chờ bạn duyệt" />
          <Sw k="notifyMentions" label="Được giao việc" sub="Lead, thí sinh, yêu cầu hỗ trợ được giao cho bạn" />
          <Sw k="emailDigest" label="Tóm tắt qua email hằng ngày" sub="Gửi khi dịch vụ email của hệ thống được kết nối" />
        </Card>
      </div>
    </>
  );
}

export function NotificationsPage() {
  const d = useDb();
  const [f, setF] = useState<'all' | 'unread'>('all');
  const list = myNotifications(d).filter((n) => f === 'all' || !n.read).sort((a, b) => b.at.localeCompare(a.at));
  return (
    <>
      <Header crumbs={['Tài khoản']} title="Thông báo" actions={<><Seg label="Lọc" value={f} onChange={setF} options={[{ value: 'all', label: 'Tất cả' }, { value: 'unread', label: 'Chưa đọc' }]} /><Btn onClick={() => { markNotification('all'); toast('Đã đánh dấu tất cả là đã đọc'); }}>Đánh dấu đã đọc</Btn></>} />
      <Card>{list.length ? <div className="hlist">{list.map((n) => (
        <div key={n.id} style={{ opacity: n.read ? 0.7 : 1 }}><span className="grow">{n.link ? <Link className="rl" to={n.link} onClick={() => markNotification(n.id)}>{n.title}</Link> : <b>{n.title}</b>}<small>{n.body} · {dtt(n.at)}</small></span>{!n.read && <button className="link" onClick={() => markNotification(n.id)}>Đã đọc</button>}</div>))}</div>
        : <p className="note">Không có thông báo.</p>}</Card>
    </>
  );
}
