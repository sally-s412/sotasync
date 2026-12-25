/**
 * Members of the workspace: invite by link (7 days, single use), change role, deactivate / reactivate, revoke links.
 * Owner and admins manage; only the owner grants or changes the admin role. The server re-checks every action.
 */
import { useState } from 'react';
import { Btn, Card, Pill } from '../components/ui/primitives';
import { DataTable, FormDrawer, confirmDialog, toast } from '../components/kit/kit';
import { dtt } from '../components/kit/format';
import { Header } from '../features/shared';
import { useI18n } from '../i18n';
import { invalidate, useQuery } from '../services/data/hooks';
import { ApiError } from '../services/data/errors';
import { membersApi, type CreatedInvitation, type InvitationRow, type Member } from '../services/data/http/members';
import { useSession } from './ApiShell';
import { ROLE_HELP, ROLE_LABEL } from './AuthPages';
import { ErrorState, ForbiddenState } from './states';

const ROLES = ['admin', 'sales', 'approver', 'finance', 'support', 'viewer'];
const fail = (e: unknown) => toast(e instanceof ApiError ? e.message : 'Không thể hoàn tất thao tác. Vui lòng thử lại.', 'danger');

export function MembersApiPage() {
  const s = useSession()!;
  const { t } = useI18n();
  const tenantId = s.tenantId!;
  const isOwner = s.role === 'owner';
  const manage = isOwner || s.role === 'admin';
  const members = useQuery(manage ? `members:${tenantId}` : null, () => membersApi.list(tenantId));
  const invites = useQuery(manage ? `members:inv:${tenantId}` : null, () => membersApi.invitations(tenantId));
  const [open, setOpen] = useState(false);
  const [created, setCreated] = useState<CreatedInvitation | null>(null);
  if (!manage) return <ForbiddenState />;
  const roleOptions = ROLES.filter((r) => isOwner || r !== 'admin').map((value) => ({ value, label: t(ROLE_LABEL[value]) }));
  const canEdit = (m: Member) => m.role !== 'owner' && m.email !== s.email && (isOwner || m.role !== 'admin');
  const refresh = () => invalidate('members');

  const changeRole = async (m: Member) => {
    const r = await confirmDialog({ title: `${t('Đổi vai trò của')} ${m.displayName || m.email}`, body: t('Quyền mới có hiệu lực ngay ở lần thao tác tiếp theo của người này.'), confirm: t('Đổi vai trò'),
      input: { label: t('Vai trò'), required: true, options: roleOptions, initial: m.role } });
    if (r === false || r === m.role) return;
    try { await membersApi.set(tenantId, m.email, String(r), m.active); refresh(); toast(t('Đã đổi vai trò')); } catch (e) { fail(e); }
  };
  const toggle = async (m: Member) => {
    if (m.active) {
      const ok = await confirmDialog({ title: `${t('Tạm khoá')} ${m.displayName || m.email}?`, body: t('Người này mất quyền truy cập không gian làm việc ngay lập tức. Dữ liệu họ đã tạo được giữ nguyên. Có thể mở lại bất cứ lúc nào.'), confirm: t('Tạm khoá'), danger: true });
      if (ok === false) return;
    }
    try { await membersApi.set(tenantId, m.email, m.role, !m.active); refresh(); toast(t(m.active ? 'Đã tạm khoá thành viên' : 'Đã mở lại quyền truy cập')); } catch (e) { fail(e); }
  };
  const revoke = async (i: InvitationRow) => {
    const ok = await confirmDialog({ title: `${t('Thu hồi lời mời gửi')} ${i.email}?`, body: t('Liên kết mời sẽ không dùng được nữa.'), confirm: t('Thu hồi'), danger: true });
    if (ok === false) return;
    try { await membersApi.revoke(tenantId, i.id); refresh(); toast(t('Đã thu hồi lời mời')); } catch (e) { fail(e); }
  };
  const copy = async (url: string) => {
    try { await navigator.clipboard.writeText(url); toast(t('Đã sao chép liên kết')); } catch { toast(t('Không sao chép được. Hãy chọn và sao chép thủ công.'), 'danger'); }
  };

  return (
    <>
      <Header crumbs={['Quản trị']} title="Thành viên" sub="Mời đồng nghiệp bằng liên kết, phân vai trò và tạm khoá khi cần."
        actions={<Btn kind="primary" icon="users" onClick={() => { setCreated(null); setOpen(true); }}>{t('Mời thành viên')}</Btn>} />

      {created && (
        <Card>
          <div data-state="invite-link">
            <p><b>{t('Đã tạo lời mời cho')} {created.email}</b> · {t(ROLE_LABEL[created.role])}</p>
            <p className="note">{t('Gửi liên kết này cho người được mời (Zalo, email, chat…). Liên kết dùng một lần, hết hạn sau 7 ngày. Liên kết chỉ hiện lúc này; nếu mất, hãy tạo lời mời mới.')}</p>
            <div className="row" style={{ gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
              <input className="input" readOnly value={created.inviteUrl} onFocus={(e) => e.currentTarget.select()} style={{ flex: 1, minWidth: 260 }} aria-label={t('Liên kết mời')} />
              <Btn kind="primary" onClick={() => copy(created.inviteUrl)}>{t('Sao chép liên kết')}</Btn>
              <Btn onClick={() => setCreated(null)}>{t('Đóng')}</Btn>
            </div>
            <p className="note">{created.accountExists ? t('Email này đã có tài khoản: người được mời đăng nhập rồi bấm "Tham gia".') : t('Người được mời mở liên kết, đặt họ tên và mật khẩu (hoặc dùng Google) là vào được ngay.')}</p>
          </div>
        </Card>
      )}

      <h3 style={{ margin: '24px 0 10px' }}>{t('Thành viên')}</h3>
      {members.error ? <ErrorState error={members.error} retry={members.refetch} /> : (
        <Card pad={false}>
          <DataTable rows={(members.data ?? []).map((m) => ({ ...m, id: m.userId }))} loading={members.loading} search={(m) => `${m.displayName} ${m.email}`} initialSort={{ key: 'name', dir: 'asc' }}
            exportAs={{ file: 'thanh-vien', cols: [{ label: 'Tên', value: (m) => m.displayName }, { label: 'Email', value: (m) => m.email }, { label: 'Vai trò', value: (m) => t(ROLE_LABEL[m.role] ?? m.role) },
              { label: 'Trạng thái', value: (m) => t(m.active ? 'Đang hoạt động' : 'Đã tạm khoá') }] }}
            filters={[{ key: 'state', label: 'Trạng thái', options: [{ value: 'on', label: 'Đang hoạt động' }, { value: 'off', label: 'Đã tạm khoá' }], test: (m, v) => (v === 'on') === m.active }]}
            cols={[
              { key: 'name', label: 'Thành viên', sort: (m) => m.displayName || m.email, render: (m) => <><b>{m.displayName || m.email}</b><small>{m.email}</small></> },
              { key: 'role', label: 'Vai trò', sort: (m) => m.role, render: (m) => <><span>{t(ROLE_LABEL[m.role] ?? m.role)}</span><small className="hide-sm">{t(ROLE_HELP[m.role] ?? '')}</small></> },
              { key: 'state', label: 'Trạng thái', sort: (m) => Number(m.active), render: (m) => m.active ? <Pill tone="success">{t('Đang hoạt động')}</Pill> : <Pill tone="neutral">{t('Đã tạm khoá')}</Pill> },
              { key: 'act', label: '', render: (m) => canEdit(m) && <span className="row" style={{ gap: 12 }}>
                <button className="link" onClick={() => changeRole(m)}>{t('Đổi vai trò')}</button>
                <button className="link" onClick={() => toggle(m)}>{t(m.active ? 'Tạm khoá' : 'Mở lại')}</button>
              </span> },
            ]}
            empty={{ title: 'Chưa có thành viên', body: 'Bấm "Mời thành viên" để thêm đồng nghiệp.' }} />
        </Card>
      )}

      <h3 style={{ margin: '24px 0 10px' }}>{t('Lời mời đang chờ')}</h3>
      {invites.error ? <ErrorState error={invites.error} retry={invites.refetch} /> : (
        <Card pad={false}>
          <DataTable rows={invites.data?.items ?? []} loading={invites.loading} initialSort={{ key: 'created', dir: 'desc' }}
            cols={[
              { key: 'email', label: 'Email', sort: (i) => i.email, render: (i) => <><b>{i.email}</b><small>{t('Mời bởi')} {i.invitedBy}</small></> },
              { key: 'role', label: 'Vai trò', sort: (i) => i.role, render: (i) => t(ROLE_LABEL[i.role] ?? i.role) },
              { key: 'state', label: 'Trạng thái', sort: (i) => i.status, render: (i) => i.status === 'pending' ? <Pill tone="warning">{t('Chờ chấp nhận')}</Pill> : <Pill tone="neutral">{t('Hết hạn')}</Pill> },
              { key: 'created', label: 'Hết hạn', sort: (i) => i.expiresAt, render: (i) => dtt(i.expiresAt) },
              { key: 'act', label: '', render: (i) => <span className="row" style={{ gap: 12 }}>
                <button className="link" onClick={async () => { try { setCreated(await membersApi.invite(tenantId, i.email, i.role)); refresh(); } catch (e) { fail(e); } }}>{t('Tạo lại liên kết')}</button>
                {i.status === 'pending' && <button className="link" onClick={() => revoke(i)}>{t('Thu hồi')}</button>}
              </span> },
            ]}
            empty={{ title: 'Không có lời mời đang chờ', body: 'Lời mời đã được chấp nhận sẽ chuyển thành thành viên ở bảng trên.' }} />
        </Card>
      )}

      <FormDrawer open={open} onClose={() => setOpen(false)} title="Mời thành viên" sub="Hệ thống tạo một liên kết mời để bạn gửi cho người được mời." submitLabel="Tạo liên kết mời"
        initial={{ email: '', role: 'sales' }}
        fields={[
          { name: 'email', label: 'Email công việc', type: 'email', required: true, full: true },
          { name: 'role', label: 'Vai trò', type: 'select', required: true, options: roleOptions, full: true },
        ]}
        onSubmit={async (v) => { const r = await membersApi.invite(tenantId, String(v.email).trim(), String(v.role)); setCreated(r); setOpen(false); refresh(); }} />
    </>
  );
}
