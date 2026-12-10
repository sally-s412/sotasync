/**
 * Production access screens: login, password recovery, invitation acceptance, workspace selection.
 * The Demo role picker (/demo) is a separate, mock-only flow and never shares state with these screens.
 */
import { useState, type FormEvent, type ReactNode } from 'react';
import { Link, Navigate, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { Logo } from '../design-system/Logo';
import { useTheme } from '../design-system/theme';
import { useI18n } from '../i18n';
import { Btn } from '../components/ui/primitives';
import { accountPort, sessionPort } from '../services/data';
import { clearCache, useQuery } from '../services/data/hooks';
import { ApiError, errorMessage } from '../services/data/errors';
import { useSession } from './ApiShell';
import { ErrorState, LoadingState } from './states';

export const ROLE_LABEL: Record<string, string> = { owner: 'Chủ sở hữu', admin: 'Quản trị', sales: 'Kinh doanh', approver: 'Người duyệt', viewer: 'Chỉ xem', finance: 'Tài chính', support: 'Chăm sóc khách hàng' };
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const MIN_PASSWORD = 10;

export function PrefsToggles() {
  const { theme, toggle } = useTheme();
  const { lang, setLang, t } = useI18n();
  return (
    <div className="prefs">
      <button className="top-icon" aria-label={lang === 'vi' ? 'Switch to English' : 'Chuyển sang tiếng Việt'} onClick={() => setLang(lang === 'vi' ? 'en' : 'vi')}><b style={{ fontSize: 12 }}>{lang === 'vi' ? 'EN' : 'VI'}</b></button>
      <button className="top-icon" aria-label={t(theme === 'light' ? 'Giao diện tối' : 'Giao diện sáng')} onClick={toggle}>
        {theme === 'light'
          ? <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z" /></svg>
          : <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" /></svg>}
      </button>
    </div>
  );
}

export function AuthFrame({ title, sub, children, wide }: { title: string; sub?: ReactNode; children: ReactNode; wide?: boolean }) {
  const { theme } = useTheme();
  const { t } = useI18n();
  return (
    <main className="auth-wrap">
      <PrefsToggles />
      <div className={`card auth-card ${wide ? 'wide' : ''}`}>
        <Logo variant="horizontal" tone={theme === 'dark' ? 'dark' : 'light'} />
        <h1>{t(title)}</h1>
        {sub && <p className="note">{typeof sub === 'string' ? t(sub) : sub}</p>}
        {children}
      </div>
    </main>
  );
}

function TextField({ id, label, type = 'text', value, onChange, error, autoComplete, hint, autoFocus }: { id: string; label: string; type?: string; value: string; onChange: (v: string) => void; error?: string; autoComplete?: string; hint?: string; autoFocus?: boolean }) {
  const { t } = useI18n();
  return (
    <div className="field">
      <label htmlFor={id}>{t(label)}</label>
      <input id={id} type={type} value={value} autoComplete={autoComplete} autoFocus={autoFocus} aria-invalid={!!error} aria-describedby={error ? `${id}-err` : hint ? `${id}-hint` : undefined} onChange={(e) => onChange(e.target.value)} />
      {error ? <span className="field-err" id={`${id}-err`}>{t(error)}</span> : hint && <span className="note" id={`${id}-hint`}>{t(hint)}</span>}
    </div>
  );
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
    <AuthFrame title="Đăng nhập" sub="Đăng nhập để vào không gian làm việc của doanh nghiệp.">
      {sp.get('expired') && <div className="state-banner info" role="status" data-state="session-expired"><div><b>{t('Phiên làm việc đã kết thúc')}</b><p>{t('Vì lý do bảo mật, bạn cần đăng nhập lại. Bạn sẽ quay về trang đang mở.')}</p></div></div>}
      {sp.get('reset') && <div className="state-banner success" role="status"><div><b>{t('Đã đặt mật khẩu mới')}</b><p>{t('Đăng nhập bằng mật khẩu mới của bạn.')}</p></div></div>}
      <form className="stack" style={{ gap: 14 }} onSubmit={submit} noValidate>
        {err && <p className="form-err" role="alert">{t(err)}</p>}
        <TextField id="login-email" label="Email" type="email" autoComplete="username" value={email} onChange={setEmail} autoFocus />
        <TextField id="login-password" label="Mật khẩu" type="password" autoComplete="current-password" value={password} onChange={setPassword} />
        <div className="row" style={{ justifyContent: 'flex-end', marginTop: -6 }}><Link className="link" to="/forgot-password">{t('Quên mật khẩu?')}</Link></div>
        <Btn kind="primary" type="submit" disabled={busy}>{t(busy ? 'Đang đăng nhập…' : 'Đăng nhập')}</Btn>
        <p className="note">{t('Chưa có tài khoản? Quản trị viên doanh nghiệp sẽ gửi lời mời qua email.')}</p>
      </form>
    </AuthFrame>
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
    <AuthFrame title="Kiểm tra hộp thư của bạn">
      <div className="state-banner info" role="status" data-state="reset-requested"><div>
        <p>{t('Nếu email này có tài khoản SotaSync, chúng tôi sẽ gửi liên kết đặt lại mật khẩu. Liên kết có hiệu lực trong 30 phút.')}</p>
        <p className="note">{email}</p>
      </div></div>
      <p className="note">{t('Không nhận được email? Kiểm tra thư rác hoặc thử lại sau vài phút.')}</p>
      <Link className="btn secondary" to="/login">{t('Quay lại đăng nhập')}</Link>
    </AuthFrame>
  );
  return (
    <AuthFrame title="Quên mật khẩu" sub="Nhập email đăng nhập. Chúng tôi sẽ gửi liên kết để bạn đặt mật khẩu mới.">
      <form className="stack" style={{ gap: 14 }} onSubmit={submit} noValidate>
        {err && <p className="form-err" role="alert">{t(err)}</p>}
        <TextField id="forgot-email" label="Email" type="email" autoComplete="username" value={email} onChange={setEmail} autoFocus />
        <Btn kind="primary" type="submit" disabled={busy}>{t(busy ? 'Đang gửi yêu cầu…' : 'Gửi liên kết đặt lại')}</Btn>
        <Link className="link" to="/login">{t('Quay lại đăng nhập')}</Link>
      </form>
    </AuthFrame>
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
      <AuthFrame title={expired ? 'Liên kết đã hết hạn' : 'Liên kết không hợp lệ'}>
        <div className="state-banner warning" role="alert" data-state={expired ? 'token-expired' : 'token-invalid'}><div><p>{t(expired ? 'Liên kết đặt lại mật khẩu chỉ có hiệu lực trong 30 phút. Hãy yêu cầu liên kết mới.' : 'Liên kết đã được sử dụng hoặc không đúng. Hãy yêu cầu liên kết mới.')}</p></div></div>
        <Link className="btn primary" to="/forgot-password">{t('Yêu cầu liên kết mới')}</Link>
        <Link className="link" to="/login">{t('Quay lại đăng nhập')}</Link>
      </AuthFrame>
    );
  }
  if (check.loading) return <AuthFrame title="Đặt mật khẩu mới"><LoadingState rows={2} /></AuthFrame>;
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
  return (
    <AuthFrame title="Đặt mật khẩu mới" sub={<>{t('Tài khoản')}: <b>{check.data?.email}</b></>}>
      <form className="stack" style={{ gap: 14 }} onSubmit={submit} noValidate>
        {err && <p className="form-err" role="alert">{t(err)}</p>}
        <TextField id="reset-password" label="Mật khẩu mới" type="password" autoComplete="new-password" value={pw} onChange={setPw} error={fe.password} hint="Ít nhất 10 ký tự. Nên dùng cụm từ dễ nhớ, khó đoán." autoFocus />
        <TextField id="reset-confirm" label="Nhập lại mật khẩu" type="password" autoComplete="new-password" value={pw2} onChange={setPw2} error={fe.confirm} />
        <Btn kind="primary" type="submit" disabled={busy}>{t(busy ? 'Đang lưu…' : 'Lưu mật khẩu mới')}</Btn>
      </form>
    </AuthFrame>
  );
}

export function InvitePage() {
  const { token = '' } = useParams();
  const nav = useNavigate();
  const { t } = useI18n();
  const s = useSession();
  const inv = useQuery(`account:invite:${token}`, () => accountPort.getInvitation(token));
  const [name, setName] = useState('');
  const [pw, setPw] = useState('');
  const [fe, setFe] = useState<Record<string, string>>({});
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  if (inv.loading) return <AuthFrame title="Lời mời tham gia"><LoadingState rows={3} /></AuthFrame>;
  if (inv.error) return (
    <AuthFrame title="Lời mời tham gia">
      <ErrorState error={inv.error} retry={inv.refetch} notFound={{ title: 'Không tìm thấy lời mời', body: 'Liên kết không đúng hoặc lời mời đã bị thu hồi. Liên hệ người đã mời bạn.', back: '/login', backLabel: 'Đến trang đăng nhập' }} />
    </AuthFrame>
  );
  const i = inv.data!;
  if (i.status !== 'pending') {
    const msg = i.status === 'expired' ? ['Lời mời đã hết hạn', 'Lời mời có hiệu lực 7 ngày. Hãy nhờ người mời gửi lại.'] : i.status === 'accepted' ? ['Lời mời đã được sử dụng', 'Tài khoản đã tham gia không gian làm việc này. Hãy đăng nhập để tiếp tục.'] : ['Lời mời đã bị thu hồi', 'Liên hệ người đã mời bạn.'];
    return (
      <AuthFrame title={msg[0]}>
        <div className="state-banner warning" role="alert" data-state={`invite-${i.status}`}><div><p><b>{i.workspaceName}</b></p><p>{t(msg[1])}</p></div></div>
        <Link className="btn primary" to="/login">{t('Đến trang đăng nhập')}</Link>
      </AuthFrame>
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
    <AuthFrame title="Lời mời tham gia" wide>
      <div className="invite-summary" data-state="invite-pending">
        <p className="note">{i.inviterName} {t('mời bạn tham gia')}</p>
        <b className="invite-ws">{i.workspaceName}</b>
        <p className="note">{t('Vai trò')}: <b>{t(ROLE_LABEL[i.role] ?? i.role)}</b> · {i.email}</p>
      </div>
      {err && <p className="form-err" role="alert">{t(err)}</p>}
      {wrongAccount ? (
        <div className="state-banner warning" role="alert" data-state="invite-wrong-account"><div>
          <p>{t('Bạn đang đăng nhập bằng')} <b>{s!.email}</b>. {t('Lời mời này dành cho')} <b>{i.email}</b>.</p>
          <Btn onClick={async () => { await sessionPort.logout().catch(() => undefined); clearCache(); nav(`/login?next=${encodeURIComponent(`/invite/${token}`)}`); }}>{t('Đăng xuất và đổi tài khoản')}</Btn>
        </div></div>
      ) : needsLogin ? (
        <div className="stack" style={{ gap: 10 }}>
          <p className="note">{t('Email này đã có tài khoản SotaSync. Đăng nhập để chấp nhận lời mời.')}</p>
          <Link className="btn primary" to={`/login?next=${encodeURIComponent(`/invite/${token}`)}`}>{t('Đăng nhập để chấp nhận')}</Link>
        </div>
      ) : (
        <form className="stack" style={{ gap: 14 }} onSubmit={accept} noValidate>
          {!i.accountExists && <>
            <TextField id="invite-name" label="Họ và tên" value={name} onChange={setName} error={fe.displayName} autoComplete="name" autoFocus />
            <TextField id="invite-password" label="Tạo mật khẩu" type="password" value={pw} onChange={setPw} error={fe.password} autoComplete="new-password" hint="Ít nhất 10 ký tự." />
          </>}
          <Btn kind="primary" type="submit" disabled={busy}>{t(busy ? 'Đang tham gia…' : 'Chấp nhận và tham gia')}</Btn>
        </form>
      )}
    </AuthFrame>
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
  return (
    <AuthFrame title="Chọn không gian làm việc" sub={q.data ? <>{t('Đăng nhập với')} {q.data.account.email}</> : undefined}>
      {err && <p className="form-err" role="alert">{t(err)}</p>}
      {q.loading && <div className="stack" aria-busy="true">{[0, 1].map((i) => <div key={i} className="skel" style={{ height: 52 }} />)}</div>}
      {q.error && <ErrorState error={q.error} retry={q.refetch} />}
      {q.data && !q.data.items.length && (
        <div className="stack" style={{ gap: 10 }} data-state="no-workspace">
          <p>{t('Bạn chưa thuộc không gian làm việc nào.')}</p>
          <p className="note">{t('Tạo không gian làm việc cho doanh nghiệp của bạn, hoặc nhờ quản trị viên gửi lời mời tới email này.')}</p>
          <Link className="btn primary" to="/onboarding">{t('Tạo không gian làm việc')}</Link>
        </div>
      )}
      {q.data && q.data.items.length > 0 && (
        <div className="stack" style={{ gap: 8 }}>
          {q.data.items.map((w) => (
            <button key={w.id} className="ws-option" onClick={() => choose(w.id)} disabled={!!busy} aria-busy={busy === w.id} aria-current={w.id === q.data!.selectedId || undefined}>
              <b>{w.name}</b><span>{t(ROLE_LABEL[w.role] ?? w.role)}{w.id === q.data!.selectedId ? ` · ${t('đang dùng')}` : ''}</span>
            </button>
          ))}
          <Link className="link" to="/onboarding" style={{ marginTop: 6 }}>{t('+ Tạo không gian làm việc mới')}</Link>
        </div>
      )}
      <button className="link" style={{ justifySelf: 'start' }} onClick={async () => { await sessionPort.logout().catch(() => undefined); clearCache(); nav('/login', { replace: true }); }}>{t('Đăng xuất')}</button>
    </AuthFrame>
  );
}
