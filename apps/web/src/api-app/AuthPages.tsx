/**
 * Production access screens: login, password recovery, invitation acceptance, workspace selection.
 * The Demo role picker (/demo) is a separate, mock-only flow and never shares state with these screens.
 * Behaviour (routes, validation, rate limits, neutral reset response, wrong-account handling) is unchanged
 * from the first P0 iteration; only the presentation moved to the brand-led AuthLayout.
 */
import { useState, type FormEvent, type ReactNode } from 'react';
import { Link, Navigate, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useI18n } from '../i18n';
import { accountPort, sessionPort } from '../services/data';
import { clearCache, useQuery } from '../services/data/hooks';
import { ApiError, errorMessage } from '../services/data/errors';
import { useSession } from './ApiShell';
import { AuthLayout, Monogram, Notice, PasswordField, SubmitBtn, TextField, type Story } from './AuthLayout';
import { ErrorState, LoadingState } from './states';
import { readFailure, SsoNotice, SsoOptions } from './Sso';

export { PrefsToggles } from './AuthLayout';
export const ROLE_LABEL: Record<string, string> = { owner: 'Chủ sở hữu', admin: 'Quản trị', sales: 'Kinh doanh', approver: 'Người duyệt', viewer: 'Chỉ xem', finance: 'Tài chính', support: 'Chăm sóc khách hàng' };
/** Plain-language role guidance shown when inviting or accepting. Final permission matrix: BE-00C. */
export const ROLE_HELP: Record<string, string> = {
  owner: 'Toàn quyền, gồm thanh toán dịch vụ và xóa không gian làm việc.',
  admin: 'Quản lý thành viên, vai trò và phân hệ.',
  sales: 'Làm việc với lead, khách hàng và báo giá.',
  approver: 'Xem và phê duyệt báo giá trước khi gửi khách hàng.',
  finance: 'Theo dõi thanh toán và công nợ.',
  support: 'Tiếp nhận và xử lý yêu cầu hỗ trợ của khách hàng.',
  viewer: 'Chỉ xem dữ liệu, không chỉnh sửa.',
};
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const MIN_PASSWORD = 10;

/** Backwards-compatible wrapper used by other Production screens. */
export function AuthFrame({ title, sub, children, wide, story = 'signin' }: { title: string; sub?: ReactNode; children: ReactNode; wide?: boolean; story?: Story }) {
  return <AuthLayout story={story} title={title} sub={sub} wide={wide}>{children}</AuthLayout>;
}

export function LoginPage() {
  const nav = useNavigate();
  const { t } = useI18n();
  const [sp] = useSearchParams();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const next = sp.get('next');
  const ssoFail = readFailure(sp.get('sso'));
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    if (!email.trim() || !password) { setErr('Nhập email và mật khẩu.'); return; }
    setBusy(true); setErr('');
    try {
      await sessionPort.login(email.trim(), password); clearCache();
      // Account-level destinations (e.g. an invitation) open directly; in-app paths need a workspace first.
      nav(next?.startsWith('/invite/') ? next : `/workspaces${next ? `?next=${encodeURIComponent(next)}` : ''}`, { replace: true });
    }
    catch (x) {
      setErr(x instanceof ApiError && x.status === 401 ? 'Email hoặc mật khẩu không đúng.'
        : x instanceof ApiError && x.kind === 'rate_limited' ? 'Đăng nhập sai quá nhiều lần. Vui lòng thử lại sau 15 phút.' : errorMessage(x));
    } finally { setBusy(false); }
  };
  return (
    <AuthLayout story={next?.startsWith('/invite/') ? 'invite' : 'signin'} title="Chào mừng trở lại" sub="Đăng nhập để tiếp tục làm việc cùng đội ngũ của bạn.">
      {sp.get('expired') && <Notice tone="info" state="session-expired" title="Phiên làm việc đã kết thúc"><p>{t('Vì lý do bảo mật, bạn cần đăng nhập lại. Bạn sẽ quay về trang đang mở.')}</p></Notice>}
      {sp.get('reset') && <Notice tone="success" title="Đã đặt mật khẩu mới"><p>{t('Đăng nhập bằng mật khẩu mới của bạn.')}</p></Notice>}
      {ssoFail && <SsoNotice reason={ssoFail} provider={sp.get('provider')} />}
      <SsoOptions next={next ?? undefined} divider="hoặc đăng nhập bằng email" />
      <form className="ax-form" onSubmit={submit} noValidate>
        {err && <Notice tone="danger" role="alert" state="auth-error"><p>{t(err)}</p></Notice>}
        <TextField id="login-email" label="Email công việc" type="email" inputMode="email" autoComplete="username" value={email} onChange={setEmail} autoFocus placeholder="ten@congty.vn" />
        <PasswordField id="login-password" label="Mật khẩu" autoComplete="current-password" value={password} onChange={setPassword} />
        <div className="ax-row-end"><Link className="ax-link" to="/forgot-password">{t('Quên mật khẩu?')}</Link></div>
        <SubmitBtn busy={busy} label="Đăng nhập" busyLabel="Đang đăng nhập…" />
      </form>
      <p className="ax-aside-note">{t('Chưa có tài khoản? Quản trị viên doanh nghiệp sẽ gửi lời mời qua email.')}</p>
    </AuthLayout>
  );
}

export function ForgotPasswordPage() {
  const { t } = useI18n();
  const [email, setEmail] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    if (!EMAIL.test(email.trim())) { setErr('Email không hợp lệ.'); return; }
    setBusy(true); setErr('');
    try { await accountPort.requestPasswordReset(email.trim()); setDone(true); }
    catch (x) { setErr(x instanceof ApiError && x.kind === 'rate_limited' ? 'Bạn đã yêu cầu quá nhiều lần. Vui lòng thử lại sau ít phút.' : errorMessage(x)); }
    finally { setBusy(false); }
  };
  if (done) return (
    <AuthLayout story="recover" title="Kiểm tra hộp thư của bạn" sub={<>{t('Đã gửi yêu cầu cho')} <b>{email.trim()}</b></>}>
      <Notice tone="info" state="reset-requested"><p>{t('Nếu email này có tài khoản SotaSync, chúng tôi sẽ gửi liên kết đặt lại mật khẩu. Liên kết có hiệu lực trong 30 phút.')}</p></Notice>
      <p className="ax-aside-note">{t('Không nhận được email? Kiểm tra thư rác hoặc thử lại sau vài phút.')}</p>
      <Link className="ax-btn secondary" to="/login">{t('Quay lại đăng nhập')}</Link>
    </AuthLayout>
  );
  return (
    <AuthLayout story="recover" title="Quên mật khẩu" sub="Nhập email đăng nhập. Chúng tôi sẽ gửi liên kết để bạn đặt mật khẩu mới.">
      <form className="ax-form" onSubmit={submit} noValidate>
        {err && <Notice tone="danger" role="alert"><p>{t(err)}</p></Notice>}
        <TextField id="forgot-email" label="Email" type="email" inputMode="email" autoComplete="username" value={email} onChange={setEmail} autoFocus placeholder="ten@congty.vn" />
        <SubmitBtn busy={busy} label="Gửi liên kết đặt lại" busyLabel="Đang gửi yêu cầu…" />
      </form>
      <Link className="ax-link ax-back" to="/login">← {t('Quay lại đăng nhập')}</Link>
    </AuthLayout>
  );
}

export function ResetPasswordPage() {
  const nav = useNavigate();
  const { t } = useI18n();
  const [sp] = useSearchParams();
  const token = sp.get('token') ?? '';
  const check = useQuery(token ? `account:reset:${token}` : null, () => accountPort.checkResetToken(token));
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [fe, setFe] = useState<Record<string, string>>({});
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const invalid = !token || check.error;
  if (invalid) {
    const expired = check.error?.code === 'RESET_TOKEN_EXPIRED';
    return (
      <AuthLayout story="recover" title={expired ? 'Liên kết đã hết hạn' : 'Liên kết không hợp lệ'}>
        <Notice tone="warning" role="alert" state={expired ? 'token-expired' : 'token-invalid'}><p>{t(expired ? 'Liên kết đặt lại mật khẩu chỉ có hiệu lực trong 30 phút. Hãy yêu cầu liên kết mới.' : 'Liên kết đã được sử dụng hoặc không đúng. Hãy yêu cầu liên kết mới.')}</p></Notice>
        <Link className="ax-btn primary" to="/forgot-password">{t('Yêu cầu liên kết mới')}</Link>
        <Link className="ax-link ax-back" to="/login">← {t('Quay lại đăng nhập')}</Link>
      </AuthLayout>
    );
  }
  if (check.loading) return <AuthLayout story="recover" title="Đặt mật khẩu mới"><LoadingState rows={2} /></AuthLayout>;
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    const f: Record<string, string> = {};
    if (pw.length < MIN_PASSWORD) f.password = 'Mật khẩu cần ít nhất 10 ký tự.';
    if (pw2 !== pw) f.confirm = 'Mật khẩu nhập lại không khớp.';
    setFe(f); if (Object.keys(f).length) return;
    setBusy(true); setErr('');
    try { await accountPort.resetPassword(token, pw); nav('/login?reset=1', { replace: true }); }
    catch (x) { if (x instanceof ApiError) setFe(x.fields); setErr(errorMessage(x)); }
    finally { setBusy(false); }
  };
  const strength = pw.length === 0 ? 0 : pw.length < MIN_PASSWORD ? 1 : pw.length < 14 ? 2 : 3;
  return (
    <AuthLayout story="recover" title="Đặt mật khẩu mới" sub={<>{t('Tài khoản')}: <b>{check.data?.email}</b></>}>
      <form className="ax-form" onSubmit={submit} noValidate>
        {err && <Notice tone="danger" role="alert"><p>{t(err)}</p></Notice>}
        <PasswordField id="reset-password" label="Mật khẩu mới" autoComplete="new-password" value={pw} onChange={setPw} error={fe.password} hint="Ít nhất 10 ký tự. Nên dùng cụm từ dễ nhớ, khó đoán." autoFocus />
        <div className="ax-meter" data-level={strength} aria-hidden><i /><i /><i /></div>
        <PasswordField id="reset-confirm" label="Nhập lại mật khẩu" autoComplete="new-password" value={pw2} onChange={setPw2} error={fe.confirm} />
        <SubmitBtn busy={busy} label="Lưu mật khẩu mới" busyLabel="Đang lưu…" />
      </form>
    </AuthLayout>
  );
}

export function InvitePage() {
  const { token = '' } = useParams();
  const nav = useNavigate();
  const { t } = useI18n();
  const s = useSession();
  const [sp] = useSearchParams();
  const ssoFail = readFailure(sp.get('sso'));
  const inv = useQuery(`account:invite:${token}`, () => accountPort.getInvitation(token));
  const [name, setName] = useState('');
  const [pw, setPw] = useState('');
  const [fe, setFe] = useState<Record<string, string>>({});
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  if (inv.loading) return <AuthLayout story="invite" title="Lời mời tham gia"><LoadingState rows={3} /></AuthLayout>;
  if (inv.error) return (
    <AuthLayout story="invite" title="Lời mời tham gia">
      <ErrorState error={inv.error} retry={inv.refetch} notFound={{ title: 'Không tìm thấy lời mời', body: 'Liên kết không đúng hoặc lời mời đã bị thu hồi. Liên hệ người đã mời bạn.', back: '/login', backLabel: 'Đến trang đăng nhập' }} />
    </AuthLayout>
  );
  const i = inv.data!;
  const orgCard = (
    <div className="ax-org" data-state={i.status === 'pending' ? 'invite-pending' : undefined}>
      <Monogram name={i.workspaceName} size="lg" />
      <div className="ax-org-meta">
        <small>{i.inviterName} {t('mời bạn tham gia')}</small>
        <b className="invite-ws">{i.workspaceName}</b>
        <span className="ax-org-line"><span className="ax-badge">{t(ROLE_LABEL[i.role] ?? i.role)}</span><span className="ax-muted">{i.email}</span></span>
      </div>
    </div>
  );
  if (i.status !== 'pending') {
    const msg = i.status === 'expired' ? ['Lời mời đã hết hạn', 'Lời mời có hiệu lực 7 ngày. Hãy nhờ người mời gửi lại.'] : i.status === 'accepted' ? ['Lời mời đã được sử dụng', 'Tài khoản đã tham gia không gian làm việc này. Hãy đăng nhập để tiếp tục.'] : ['Lời mời đã bị thu hồi', 'Liên hệ người đã mời bạn.'];
    return (
      <AuthLayout story="invite" title={msg[0]}>
        {orgCard}
        <Notice tone="warning" role="alert" state={`invite-${i.status}`}><p>{t(msg[1])}</p></Notice>
        <Link className="ax-btn primary" to="/login">{t('Đến trang đăng nhập')}</Link>
      </AuthLayout>
    );
  }
  const wrongAccount = i.accountExists && s && s.email !== i.email;
  const needsLogin = i.accountExists && !s;
  const accept = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    const f: Record<string, string> = {};
    if (!i.accountExists) {
      if (!name.trim()) f.displayName = 'Nhập họ tên.';
      if (pw.length < MIN_PASSWORD) f.password = 'Mật khẩu cần ít nhất 10 ký tự.';
    }
    setFe(f); if (Object.keys(f).length) return;
    setBusy(true); setErr('');
    try {
      await accountPort.acceptInvitation(token, i.accountExists ? {} : { displayName: name.trim(), password: pw });
      clearCache(); nav('/workspaces', { replace: true });
    } catch (x) { if (x instanceof ApiError) setFe(x.fields); setErr(errorMessage(x)); }
    finally { setBusy(false); }
  };
  return (
    <AuthLayout story="invite" title="Lời mời tham gia" sub={!i.accountExists ? 'Tạo tài khoản để tham gia. Chỉ mất chưa tới một phút.' : undefined} wide>
      {orgCard}
      <p className="ax-role-help"><b>{t(ROLE_LABEL[i.role] ?? i.role)}:</b> {t(ROLE_HELP[i.role] ?? '')}</p>
      {err && <Notice tone="danger" role="alert"><p>{t(err)}</p></Notice>}
      {ssoFail && !wrongAccount && <SsoNotice reason={ssoFail} provider={sp.get('provider')} invitedEmail={i.email} />}
      {wrongAccount ? (
        <Notice tone="warning" role="alert" state="invite-wrong-account" title="Lời mời dành cho tài khoản khác">
          <p>{t('Bạn đang đăng nhập bằng')} <b>{s!.email}</b>. {t('Lời mời này dành cho')} <b>{i.email}</b>.</p>
          <p>{t('Để bảo vệ dữ liệu, chỉ đúng email được mời mới có thể chấp nhận.')}</p>
          <button className="ax-btn secondary" onClick={async () => { await sessionPort.logout().catch(() => undefined); clearCache(); nav(`/login?next=${encodeURIComponent(`/invite/${token}`)}`); }}>{t('Đăng xuất và đổi tài khoản')}</button>
        </Notice>
      ) : needsLogin ? (
        <div className="ax-form">
          <p className="ax-aside-note">{t('Email này đã có tài khoản SotaSync. Đăng nhập để chấp nhận lời mời.')}</p>
          <Link className="ax-btn primary" to={`/login?next=${encodeURIComponent(`/invite/${token}`)}`}>{t('Đăng nhập để chấp nhận')}</Link>
        </div>
      ) : (
        <form className="ax-form" onSubmit={accept} noValidate>
          {!i.accountExists && <SsoOptions inviteToken={token} divider="hoặc tạo mật khẩu" />}
          {!i.accountExists && <>
            <TextField id="invite-name" label="Họ và tên" value={name} onChange={setName} error={fe.displayName} autoComplete="name" autoFocus />
            <PasswordField id="invite-password" label="Tạo mật khẩu" value={pw} onChange={setPw} error={fe.password} autoComplete="new-password" hint="Ít nhất 10 ký tự." />
          </>}
          <SubmitBtn busy={busy} label="Chấp nhận và tham gia" busyLabel="Đang tham gia…" />
        </form>
      )}
    </AuthLayout>
  );
}

export function WorkspacesPage() {
  const s = useSession();
  const nav = useNavigate();
  const { t } = useI18n();
  const [sp] = useSearchParams();
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState('');
  const q = useQuery(s ? 'session:workspaces' : null, () => sessionPort.workspaces());
  if (!s) return <Navigate to="/login" replace />;
  const choose = async (id: string) => {
    if (busy) return;
    setBusy(id); setErr('');
    try { await sessionPort.select(id); clearCache(); nav(sp.get('next') || '/app', { replace: true }); }
    catch (x) { setErr(errorMessage(x)); } finally { setBusy(null); }
  };
  const logout = async () => { await sessionPort.logout().catch(() => undefined); clearCache(); nav('/login', { replace: true }); };
  const empty = q.data && !q.data.items.length;
  return (
    <AuthLayout story="workspace" title={empty ? 'Bắt đầu với SotaSync' : 'Chọn không gian làm việc'} sub={q.data ? <>{t('Đăng nhập với')} <b>{q.data.account.email}</b></> : undefined}>
      {err && <Notice tone="danger" role="alert"><p>{t(err)}</p></Notice>}
      {q.loading && <div className="ax-ws-list" aria-busy="true">{[0, 1].map((i) => <div key={i} className="skel" style={{ height: 72, borderRadius: 14 }} />)}</div>}
      {q.error && <ErrorState error={q.error} retry={q.refetch} />}
      {empty && (
        <div className="ax-empty" data-state="no-workspace">
          <p><b>{t('Bạn chưa thuộc không gian làm việc nào.')}</b></p>
          <p className="ax-muted">{t('Tạo không gian làm việc cho doanh nghiệp của bạn, hoặc nhờ quản trị viên gửi lời mời tới email này.')}</p>
          <Link className="ax-btn primary" to="/onboarding">{t('Tạo không gian làm việc')}</Link>
        </div>
      )}
      {q.data && q.data.items.length > 0 && (
        <div className="ax-ws-list">
          {q.data.items.map((w) => {
            const cur = w.id === q.data!.selectedId;
            return (
              <button key={w.id} className="ws-option ax-ws-card" onClick={() => choose(w.id)} disabled={!!busy} aria-busy={busy === w.id} aria-current={cur || undefined}>
                <Monogram name={w.name} />
                <span className="ax-ws-meta"><b>{w.name}</b><span><span className="ax-badge">{t(ROLE_LABEL[w.role] ?? w.role)}</span>{cur && <span className="ax-badge ok">{t('đang dùng')}</span>}</span></span>
                {busy === w.id ? <span className="ax-spin dark" aria-hidden /> : <span className="ax-chev" aria-hidden>→</span>}
              </button>
            );
          })}
          <Link className="ax-ws-new" to="/onboarding"><span aria-hidden>+</span>{t('Tạo không gian làm việc mới')}</Link>
        </div>
      )}
      <button className="ax-link ax-back" onClick={logout}>{t('Đăng xuất')}</button>
    </AuthLayout>
  );
}
