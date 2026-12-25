/**
 * Application shell for api mode (Staging/Production): real session, active workspace, server-driven access.
 * Navigation shows only modules the workspace has enabled; the server re-checks every request.
 */
import { Link, NavLink, Navigate, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Icon } from '../design-system/Icon';
import { Logo } from '../design-system/Logo';
import { useTheme } from '../design-system/theme';
import { useI18n } from '../i18n';
import { ConfirmHost, ErrorBoundary, ToastHost, toast } from '../components/kit/kit';
import { onSessionChange, readSession, writeSession } from '../services/data/session-store';
import { sessionPort } from '../services/data';
import { clearCache, useQuery } from '../services/data/hooks';
import { errorMessage } from '../services/data/errors';
import type { ModuleKey } from '../services/data/ports';
import { PrefsToggles, ROLE_LABEL } from './AuthPages';
import { NotEnabledState } from './states';
import { MODULE_INFO, SALES_SCREENS } from './modules';
import { DashboardPanel } from './CareApi';
import { NotificationBell } from './NotificationBell';
import { Header } from '../features/shared';

export function useSession() {
  const [s, setS] = useState(readSession);
  useEffect(() => onSessionChange(setS), []);
  return s;
}

/** Ends the session at its expiry time even if the tab is idle, so the next action never runs on a dead token. */
function useExpiry(expiresAt?: string) {
  useEffect(() => {
    if (!expiresAt) return;
    const ms = Date.parse(expiresAt) - Date.now();
    const id = setTimeout(() => writeSession(null), Math.max(0, Math.min(ms, 2 ** 31 - 1)));
    return () => clearTimeout(id);
  }, [expiresAt]);
}

export function RequireModule({ m, children }: { m: ModuleKey; children: ReactNode }) {
  const s = useSession();
  if (!s?.modules?.includes(m)) return <NotEnabledState module={m} canManage={s?.role === 'owner' || s?.role === 'admin'} />;
  return <>{children}</>;
}

function WorkspaceSwitcher() {
  const s = useSession()!;
  const { t } = useI18n();
  const nav = useNavigate();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  const q = useQuery(open ? 'session:workspaces' : null, () => sessionPort.workspaces());
  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', onDoc); document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('mousedown', onDoc); document.removeEventListener('keydown', onKey); };
  }, [open]);
  const choose = async (id: string) => {
    if (busy) return;
    if (id === s.tenantId) { setOpen(false); return; }
    setBusy(id);
    try { await sessionPort.select(id); clearCache(); setOpen(false); nav('/app', { replace: true }); toast(t('Đã chuyển không gian làm việc'), 'info'); }
    catch (x) { toast(errorMessage(x), 'danger'); } finally { setBusy(null); }
  };
  return (
    <div className="ws-switch-wrap" ref={ref}>
      <button className="ws-switch-btn" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        <span className="ws-mono" aria-hidden>{(s.workspaceName ?? '?').slice(0, 1)}</span>
        <span className="ws-meta"><b data-testid="active-tenant">{s.workspaceName ?? s.tenantId}</b><small>{t(ROLE_LABEL[s.role ?? ''] ?? s.role ?? '')}</small></span>
        <Icon name="chevron-down" size={14} />
      </button>
      {open && (
        <div className="ws-menu" role="menu" aria-label={t('Không gian làm việc')}>
          <p className="ws-menu-h">{t('Không gian làm việc')}</p>
          {q.loading && <div className="skel" style={{ height: 40, margin: 8 }} />}
          {q.error && <p className="form-err" style={{ margin: 8 }}>{q.error.message}</p>}
          {q.data?.items.map((w) => (
            <button key={w.id} role="menuitemradio" aria-checked={w.id === s.tenantId} className={`ws-menu-item ${w.id === s.tenantId ? 'on' : ''}`} disabled={!!busy} onClick={() => choose(w.id)}>
              <span className="ws-mono" aria-hidden>{w.name.slice(0, 1)}</span>
              <span className="ws-meta"><b>{w.name}</b><small>{t(ROLE_LABEL[w.role] ?? w.role)}</small></span>
              {w.id === s.tenantId && <Icon name="check" size={16} />}
            </button>
          ))}
          <Link role="menuitem" className="ws-menu-item add" to="/onboarding" onClick={() => setOpen(false)}>{t('+ Tạo không gian làm việc mới')}</Link>
        </div>
      )}
    </div>
  );
}

export function ApiShell() {
  const s = useSession();
  const loc = useLocation();
  const nav = useNavigate();
  const { theme } = useTheme();
  const { t } = useI18n();
  const [sideOpen, setSideOpen] = useState(false);
  useEffect(() => setSideOpen(false), [loc.pathname]);
  useExpiry(s?.expiresAt);
  // "Session ended" only when this page actually had a session (expiry, revoked token); a first visit just shows login.
  const hadSession = useRef(false);
  if (s) hadSession.current = true;
  if (!s) return <Navigate to={`/login?next=${encodeURIComponent(loc.pathname + loc.search)}${hadSession.current ? '&expired=1' : ''}`} replace />;
  if (!s.tenantId) return <Navigate to="/workspaces" replace />;
  const mods = (s.modules ?? []) as ModuleKey[];
  const admin = s.role !== 'viewer';
  const manager = s.role === 'owner' || s.role === 'admin';
  const logout = async () => {
    try { await sessionPort.logout(); } catch { /* session is cleared locally either way */ }
    clearCache(); toast(t('Đã đăng xuất'), 'info'); nav('/login', { replace: true });
  };
  const item = (to: string, icon: Parameters<typeof Icon>[0]['name'], label: string, end = false) =>
    <NavLink to={to} end={end} className={({ isActive }) => `nav-item ${isActive ? 'on' : ''}`}><Icon name={icon} size={20} />{t(label)}</NavLink>;
  return (
    <div className={`app-root app ${sideOpen ? 'side-open' : ''}`}>
      <a className="skip" href="#main">{t('Bỏ qua tới nội dung')}</a>
      <aside className="side" aria-label={t('Điều hướng phân hệ')}>
        <span className="side-logo"><Logo variant="compact" tone={theme === 'dark' ? 'dark' : 'light'} /></span>
        {item('/app', 'nav-home', 'Tổng quan', true)}
        {SALES_SCREENS && ((mods.includes('sales') && ['owner', 'admin', 'approver'].includes(s.role ?? '')) || mods.includes('hrm')) && item('/app/approvals', 'check', 'Chờ duyệt')}
        {mods.includes('crm') && <><p className="side-label">CRM</p>{item('/app/crm/leads', 'users', 'Lead')}{SALES_SCREENS && <>{item('/app/crm/customers', 'building', 'Khách hàng')}{item('/app/crm/opportunities', 'chart', 'Cơ hội')}{item('/app/crm/activities', 'clock', 'Hoạt động')}</>}</>}
        {SALES_SCREENS && mods.includes('sales') && <><p className="side-label">ERP Lite</p>{item('/app/sales/products', 'layers', 'Sản phẩm')}{item('/app/sales/quotations', 'file', 'Báo giá')}{item('/app/sales/orders', 'nav-erp', 'Đơn bán')}{item('/app/sales/invoices', 'chart', 'Công nợ phải thu')}</>}
        {SALES_SCREENS && mods.includes('care') && <><p className="side-label">{t('Chăm sóc khách hàng')}</p>{item('/app/care/tickets', 'mail', 'Yêu cầu hỗ trợ')}</>}
        {SALES_SCREENS && mods.includes('hrm') && <><p className="side-label">{t('Nhân sự')}</p>{item('/app/hr/attendance', 'clock', 'Chấm công')}{item('/app/hr/leave', 'file', 'Nghỉ phép')}{item('/app/hr/employees', 'nav-hrm', 'Nhân viên')}</>}
        {SALES_SCREENS && <><p className="side-label">{t('Liên lạc')}</p>{item('/app/emails', 'send-arrow', 'Email đã gửi')}{item('/app/ai/approvals', 'sparkles', 'Duyệt email AI')}</>}
        {admin && <><p className="side-label">{t('Quản trị')}</p>{manager && item('/app/admin/members', 'users', 'Thành viên')}{item('/app/admin/modules', 'nav-admin', 'Phân hệ')}{SALES_SCREENS && item('/app/admin/email-suppressions', 'shield', 'Danh sách chặn email')}{SALES_SCREENS && item('/app/admin/ai', 'sparkles', 'Cài đặt AI')}{SALES_SCREENS && manager && item('/app/admin/developers', 'layers', 'Nhà phát triển')}{SALES_SCREENS && manager && item('/app/admin/jobs', 'inbox', 'Tác vụ nền')}</>}
        <div className="side-spacer" />
      </aside>
      <div className="side-scrim" onClick={() => setSideOpen(false)} />
      <div className="main-col">
        <header className="top">
          <button className="top-burger" aria-label={t('Mở điều hướng')} onClick={() => setSideOpen(true)}><Icon name="layers" size={18} /></button>
          <WorkspaceSwitcher />
          <div className="top-right">
            <PrefsToggles />
            {SALES_SCREENS && <NotificationBell />}
            <span className="note top-user">{s.displayName}</span>
            <button className="btn secondary" onClick={logout}>{t('Đăng xuất')}</button>
          </div>
        </header>
        <main id="main" className="page" tabIndex={-1}><ErrorBoundary><Outlet /></ErrorBoundary></main>
      </div>
      <ToastHost />
      <ConfirmHost />
    </div>
  );
}

export function WorkspaceHome() {
  const s = useSession()!;
  const { t } = useI18n();
  const mods = (s.modules ?? []) as ModuleKey[];
  return (
    <>
      <Header crumbs={['Tổng quan']} title={s.workspaceName ?? ''} sub={<>{t('Vai trò của bạn')}: {t(ROLE_LABEL[s.role ?? ''] ?? s.role ?? '')}</>} />
      {SALES_SCREENS && <DashboardPanel />}
      <div className="home-mods">
        {(Object.keys(MODULE_INFO) as ModuleKey[]).map((k) => {
          const on = mods.includes(k);
          const body = <><b>{t(MODULE_INFO[k].label)}</b><p className="note">{t(MODULE_INFO[k].desc)}</p><span className={`pill ${on ? 'success' : 'neutral'}`}><i />{t(on ? 'Đang bật' : 'Đang tắt')}</span></>;
          return on && (k === 'crm' || SALES_SCREENS) ? <Link key={k} className="card home-mod" to={MODULE_INFO[k].home}>{body}</Link> : <div key={k} className="card home-mod">{body}</div>;
        })}
      </div>
    </>
  );
}
