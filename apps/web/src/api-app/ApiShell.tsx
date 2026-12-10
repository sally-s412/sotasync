/** Application shell for api mode (Staging/Production): real session, active workspace, server-driven access. */
import { NavLink, Navigate, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useEffect, useState } from 'react';
import { Icon } from '../design-system/Icon';
import { Logo } from '../design-system/Logo';
import { ConfirmHost, ErrorBoundary, ToastHost, toast } from '../components/kit/kit';
import { useTheme } from '../design-system/theme';
import { onSessionChange, readSession } from '../services/data/session-store';
import { sessionPort } from '../services/data';
import { clearCache } from '../services/data/hooks';

export function useSession() {
  const [s, setS] = useState(readSession);
  useEffect(() => onSessionChange(setS), []);
  return s;
}

export function ApiShell() {
  const s = useSession();
  const loc = useLocation();
  const nav = useNavigate();
  const { theme } = useTheme();
  const [sideOpen, setSideOpen] = useState(false);
  useEffect(() => setSideOpen(false), [loc.pathname]);
  if (!s) return <Navigate to={`/login?next=${encodeURIComponent(loc.pathname)}&expired=1`} replace />;
  if (!s.tenantId) return <Navigate to="/workspaces" replace />;
  const logout = async () => {
    try { await sessionPort.logout(); } catch { /* session is cleared locally either way */ }
    clearCache(); toast('Đã đăng xuất', 'info'); nav('/login', { replace: true });
  };
  return (
    <div className={`app-root app ${sideOpen ? 'side-open' : ''}`}>
      <a className="skip" href="#main">Bỏ qua tới nội dung</a>
      <aside className="side" aria-label="Điều hướng phân hệ">
        <span className="side-logo"><Logo variant="compact" tone={theme === 'dark' ? 'dark' : 'light'} /></span>
        <p className="side-label">CRM</p>
        <NavLink to="/app/crm/leads" className={({ isActive }) => `nav-item ${isActive ? 'on' : ''}`}><Icon name="users" size={20} />Lead</NavLink>
        <div className="side-spacer" />
        <div className="side-tenant">
          <p>Không gian làm việc</p>
          <b data-testid="active-tenant">{s.workspaceName ?? s.tenantId}</b>
          <button className="link ws-switch" onClick={() => { clearCache(); nav('/workspaces'); }}>Đổi không gian làm việc →</button>
        </div>
      </aside>
      <div className="side-scrim" onClick={() => setSideOpen(false)} />
      <div className="main-col">
        <header className="top">
          <button className="top-burger" aria-label="Mở điều hướng" onClick={() => setSideOpen(true)}><Icon name="layers" size={18} /></button>
          <div style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: 12 }}>
            <span className="note">{s.displayName}</span>
            <button className="btn secondary" onClick={logout}>Đăng xuất</button>
          </div>
        </header>
        <main id="main" className="page" tabIndex={-1}><ErrorBoundary><Outlet /></ErrorBoundary></main>
      </div>
      <ToastHost />
      <ConfirmHost />
    </div>
  );
}
