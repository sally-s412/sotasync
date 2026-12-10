/** Login and workspace selection for api mode. The Demo role picker (/demo) is a separate, mock-only flow. */
import { useState, type FormEvent } from 'react';
import { Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { Logo } from '../design-system/Logo';
import { useTheme } from '../design-system/theme';
import { Btn, Empty } from '../components/ui/primitives';
import { sessionPort } from '../services/data';
import { useQuery } from '../services/data/hooks';
import { ApiError, errorMessage } from '../services/data/errors';
import { useSession } from './ApiShell';

function AuthFrame({ title, sub, children }: { title: string; sub?: string; children: React.ReactNode }) {
  const { theme } = useTheme();
  return (
    <main className="auth-wrap">
      <div className="card auth-card">
        <Logo variant="horizontal" tone={theme === 'dark' ? 'dark' : 'light'} />
        <h1>{title}</h1>
        {sub && <p className="note">{sub}</p>}
        {children}
      </div>
    </main>
  );
}

export function LoginPage() {
  const nav = useNavigate();
  const [sp] = useSearchParams();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    if (!email.trim() || !password) { setErr('Nhập email và mật khẩu.'); return; }
    setBusy(true); setErr('');
    try { await sessionPort.login(email.trim(), password); nav(`/workspaces${sp.get('next') ? `?next=${encodeURIComponent(sp.get('next')!)}` : ''}`, { replace: true }); }
    catch (x) { setErr(x instanceof ApiError && x.status === 401 ? 'Email hoặc mật khẩu không đúng.' : errorMessage(x)); }
    finally { setBusy(false); }
  };
  return (
    <AuthFrame title="Đăng nhập" sub={sp.get('expired') ? 'Phiên làm việc đã kết thúc. Vui lòng đăng nhập lại.' : 'Đăng nhập để vào không gian làm việc của doanh nghiệp.'}>
      <form className="stack" style={{ gap: 14 }} onSubmit={submit} noValidate>
        {err && <p className="form-err" role="alert">{err}</p>}
        <div className="field"><label htmlFor="login-email">Email</label><input id="login-email" type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} autoFocus /></div>
        <div className="field"><label htmlFor="login-password">Mật khẩu</label><input id="login-password" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} /></div>
        <Btn kind="primary" type="submit" disabled={busy}>{busy ? 'Đang đăng nhập…' : 'Đăng nhập'}</Btn>
        <p className="note">Quên mật khẩu? Liên hệ quản trị viên không gian làm việc. (Tự khôi phục mật khẩu đang được bổ sung.)</p>
      </form>
    </AuthFrame>
  );
}

export function WorkspacesPage() {
  const s = useSession();
  const nav = useNavigate();
  const [sp] = useSearchParams();
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState('');
  const q = useQuery(s ? 'session:workspaces' : null, () => sessionPort.workspaces());
  if (!s) return <Navigate to="/login" replace />;
  const choose = async (id: string) => {
    if (busy) return;
    setBusy(id); setErr('');
    try { await sessionPort.select(id); nav(sp.get('next') || '/app/crm/leads', { replace: true }); }
    catch (x) { setErr(errorMessage(x)); } finally { setBusy(null); }
  };
  return (
    <AuthFrame title="Chọn không gian làm việc" sub={q.data ? `Đăng nhập với ${q.data.account.email}` : undefined}>
      {err && <p className="form-err" role="alert">{err}</p>}
      {q.loading && <div className="stack" aria-busy="true">{[0, 1].map((i) => <div key={i} className="skel" style={{ height: 52 }} />)}</div>}
      {q.error && <Empty icon="x" title="Không tải được danh sách" body={q.error.message} action={<Btn onClick={() => q.refetch()}>Thử lại</Btn>} />}
      {q.data && !q.data.items.length && <Empty title="Bạn chưa thuộc không gian làm việc nào" body="Nhờ quản trị viên doanh nghiệp mời bạn bằng email đã đăng ký." />}
      {q.data && q.data.items.length > 0 && (
        <div className="stack" style={{ gap: 8 }}>
          {q.data.items.map((w) => (
            <button key={w.id} className="ws-option" onClick={() => choose(w.id)} disabled={!!busy} aria-busy={busy === w.id}>
              <b>{w.name}</b><span>{ROLE_LABEL[w.role] ?? w.role}{w.id === q.data!.selectedId ? ' · đang dùng' : ''}</span>
            </button>
          ))}
        </div>
      )}
    </AuthFrame>
  );
}
const ROLE_LABEL: Record<string, string> = { owner: 'Chủ sở hữu', admin: 'Quản trị', sales: 'Kinh doanh', approver: 'Người duyệt', viewer: 'Chỉ xem', finance: 'Tài chính', support: 'Chăm sóc khách hàng' };
