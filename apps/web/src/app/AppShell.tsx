import { Suspense, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import '../components/ui/app.css';
import { Icon } from '../design-system/Icon';
import { Logo } from '../design-system/Logo';
import { useTheme } from '../design-system/theme';
import { useI18n } from '../i18n';
import { NAV, homeOf, type NavLeaf } from './nav';
import { useDb, resetDb } from '../services/store';
import { canSeeRef, can, me, myNotifications, markNotification, roleOf, switchUser, switchWorkspace } from '../services/core';
import { answer } from '../services/ai';
import { ConfirmHost, ErrorBoundary, ToastHost, confirmDialog, toast } from '../components/kit/kit';
import { dtt } from '../components/kit/format';
import { Empty } from '../components/ui/primitives';
import type { Permission } from '../domain/types';

function useOutside(open: boolean, close: () => void) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) close(); };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') close(); };
    document.addEventListener('mousedown', onDown); document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('mousedown', onDown); document.removeEventListener('keydown', onKey); };
  }, [open, close]);
  return ref;
}

function GlobalSearch() {
  const d = useDb();
  const nav = useNavigate();
  const { t } = useI18n();
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const ref = useOutside(open, () => setOpen(false));
  const inputRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); inputRef.current?.focus(); setOpen(true); } };
    document.addEventListener('keydown', k); return () => document.removeEventListener('keydown', k);
  }, []);
  const res = useMemo(() => {
    const n = q.trim().toLowerCase();
    if (n.length < 2) return [];
    const m = (s: string) => s.toLowerCase().includes(n);
    const out: { label: string; sub: string; to: string; perm: Permission }[] = [];
    d.accounts.filter((a) => m(a.name) || m(a.taxCode ?? '')).slice(0, 4).forEach((a) => out.push({ label: a.name, sub: 'Khách hàng', to: `/app/crm/accounts/${a.id}`, perm: 'crm.view' }));
    d.leads.filter((l) => m(l.company) || m(l.contactName) || m(l.email)).slice(0, 3).forEach((l) => out.push({ label: `${l.contactName} · ${l.company}`, sub: 'Lead', to: `/app/crm/leads/${l.id}`, perm: 'crm.view' }));
    d.contacts.filter((c) => m(c.name) || m(c.email)).slice(0, 3).forEach((c) => out.push({ label: c.name, sub: 'Liên hệ', to: `/app/crm/contacts/${c.id}`, perm: 'crm.view' }));
    d.quotes.filter((x) => m(x.id) || m(x.title)).slice(0, 3).forEach((x) => out.push({ label: `${x.id} · ${x.title}`, sub: 'Báo giá', to: `/app/erp/quotes/${x.id}`, perm: 'erp.view' }));
    d.invoices.filter((x) => m(x.id)).slice(0, 3).forEach((x) => out.push({ label: x.id, sub: 'Công nợ', to: `/app/erp/receivables/${x.id}`, perm: 'erp.view' }));
    d.orders.filter((x) => m(x.id)).slice(0, 2).forEach((x) => out.push({ label: x.id, sub: 'Đơn bán', to: `/app/erp/orders/${x.id}`, perm: 'erp.view' }));
    d.tickets.filter((x) => m(x.id) || m(x.subject)).slice(0, 3).forEach((x) => out.push({ label: `${x.id} · ${x.subject}`, sub: 'Yêu cầu hỗ trợ', to: `/app/erp/tickets/${x.id}`, perm: 'erp.view' }));
    d.employees.filter((x) => m(x.name) || m(x.code)).slice(0, 3).forEach((x) => out.push({ label: `${x.name} · ${x.code}`, sub: 'Nhân sự', to: `/app/hrm/employees/${x.id}`, perm: 'hrm.view' }));
    d.inquiries.filter((x) => m(x.name) || m(x.code) || m(x.phone)).slice(0, 3).forEach((x) => out.push({ label: `${x.name} · ${x.code}`, sub: 'Thí sinh', to: `/app/edu/inquiries/${x.id}`, perm: 'edu.view' }));
    return out.filter((r) => can(d, r.perm)).slice(0, 10);
  }, [q, d]);
  return (
    <div className="gsearch" ref={ref}>
      <label className="top-search">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
        <span className="sr-only">{t('Tìm kiếm')}</span>
        <input ref={inputRef} value={q} role="combobox" aria-expanded={open && q.length > 1} aria-controls="gs-list" placeholder={t('Tìm khách hàng, báo giá, hoá đơn, nhân sự, thí sinh…')} onFocus={() => setOpen(true)} onChange={(e) => { setQ(e.target.value); setOpen(true); }}
          onKeyDown={(e) => { if (e.key === 'Enter' && res[0]) { nav(res[0].to); setOpen(false); setQ(''); } }} />
        <kbd>⌘K</kbd>
      </label>
      {open && q.trim().length > 1 && (
        <div className="menu gs-menu" id="gs-list" role="listbox">
          {res.length ? res.map((r) => (
            <button key={r.to} role="option" aria-selected={false} onClick={() => { nav(r.to); setOpen(false); setQ(''); }}>
              <span className="grow">{r.label}</span><small className="muted">{t(r.sub)}</small>
            </button>
          )) : <p className="note" style={{ padding: 10 }}>{t('Không tìm thấy kết quả phù hợp.')}</p>}
        </div>
      )}
    </div>
  );
}

function AskPanel({ onClose }: { onClose: () => void }) {
  const d = useDb();
  const loc = useLocation();
  const [q, setQ] = useState('');
  const [log, setLog] = useState<{ q: string; a: ReturnType<typeof answer> }[]>([]);
  const ctx = loc.pathname.split('/')[2];
  const sugs = ctx === 'edu' ? ['Tình hình tuyển sinh hôm nay?', 'Có gì đang chờ duyệt?'] : ctx === 'hrm' ? ['Nhân sự hôm nay thế nào?', 'Có gì đang chờ duyệt?']
    : ['Công nợ quá hạn bao nhiêu?', 'Pipeline hiện tại thế nào?', 'Có gì đang chờ duyệt?', 'Ticket nào quá SLA?'];
  const ask = (text: string) => { if (!text.trim()) return; setLog((l) => [...l, { q: text, a: answer(d, text) }]); setQ(''); };
  const open = d.suggestions.filter((s) => s.status === 'open' && canSeeRef(d, s.related?.type)).slice(0, 3);
  return (
    <aside className="ask askpanel" role="dialog" aria-label="Hỏi SotaSync">
      <div className="ask-head"><Icon name="sparkles" size={16} /><b>Hỏi SotaSync</b><button className="link" onClick={onClose}>Đóng</button></div>
      <p className="note">Trả lời dựa trên dữ liệu trong không gian làm việc của bạn. Mọi thao tác gửi ra ngoài đều cần bạn duyệt.</p>
      <div className="ask-log">
        {log.map((l, i) => (
          <div key={i} className="ask-turn">
            <p className="ask-q">{l.q}</p>
            {l.a ? <div className="ask-a"><p>{l.a.text}</p><div className="row" style={{ gap: 8 }}>{l.a.links.map((k) => <Link key={k.to} className="rl" to={k.to} onClick={onClose}>{k.label} →</Link>)}</div></div>
              : <p className="ask-a">Mình chưa trả lời được câu hỏi này. Thử hỏi về công nợ, pipeline, việc chờ duyệt, ticket, tuyển sinh hoặc nhân sự.</p>}
          </div>
        ))}
        {!log.length && open.length > 0 && (
          <div className="stack" style={{ gap: 8 }}>
            <p className="side-label" style={{ padding: 0 }}>GỢI Ý CHO BẠN</p>
            {open.map((s) => <Link key={s.id} to="/app/ai" className="ask-sug" onClick={onClose}><b>{s.title}</b><span>{s.detail}</span></Link>)}
          </div>
        )}
      </div>
      <div className="ask-sugs">{sugs.map((s) => <button key={s} onClick={() => ask(s)}>{s}</button>)}</div>
      <form className="ask-form" onSubmit={(e) => { e.preventDefault(); ask(q); }}>
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Hỏi về dữ liệu của bạn…" aria-label="Câu hỏi" />
        <button className="btn primary" type="submit">Hỏi</button>
      </form>
    </aside>
  );
}

export function AppShell() {
  const d = useDb();
  const { theme, toggle } = useTheme();
  const { lang, setLang, t } = useI18n();
  const loc = useLocation();
  const nav = useNavigate();
  const [menu, setMenu] = useState(false);
  const [bell, setBell] = useState(false);
  const [ask, setAsk] = useState(false);
  const [sideOpen, setSideOpen] = useState(false);
  const menuRef = useOutside(menu, () => setMenu(false));
  const bellRef = useOutside(bell, () => setBell(false));
  const user = me(d);
  const ws = d.workspace;
  const edu = ws === 'education';

  useEffect(() => {
    if (loc.pathname.startsWith('/app/edu') && !edu && user.workspace.includes('education')) switchWorkspace('education');
    if (/^\/app\/(crm|erp|dash)/.test(loc.pathname) && edu && user.workspace.includes('business')) switchWorkspace('business');
    setSideOpen(false);
  }, [loc.pathname, edu, user.workspace]);

  const groups = NAV[ws].filter((g) => !g.perm || can(d, g.perm)).map((g) => ({ ...g, items: g.items.filter((i) => !i.perm || can(d, i.perm)) })).filter((g) => g.items.length);
  const isOn = (to: string) => to === '/app' ? loc.pathname === '/app' : loc.pathname === to || (loc.pathname.startsWith(to + '/') && !groups.some((g) => g.items.some((i) => i.to !== to && i.to.startsWith(to + '/') && loc.pathname.startsWith(i.to))));
  const [openG, setOpenG] = useState<string | null>(null);
  const activeG = groups.find((g) => g.items.some((i) => isOn(i.to)))?.id ?? null;
  useEffect(() => { setOpenG(activeG); }, [activeG]);
  const badge = (b?: NavLeaf['badge']) => {
    if (b === 'approvals') return d.approvals.filter((a) => a.status === 'pending' && (a.approverId === d.currentUserId)).length;
    if (b === 'leave') return can(d, 'hrm.approve') ? d.leaves.filter((l) => l.status === 'pending').length : 0;
    if (b === 'outbox') return d.messages.filter((m) => ['draft', 'reviewed', 'verified'].includes(m.status) && m.createdBy === d.currentUserId).length;
    if (b === 'inquiries') return d.inquiries.filter((q) => !q.counselorId && q.stage === 'new').length;
    return 0;
  };
  const notes = myNotifications(d);
  const unread = notes.filter((n) => !n.read).length;
  const role = roleOf(d, user);
  const tenant = edu ? d.eduTenant : d.tenant;
  const others = d.users.filter((u) => u.status === 'active' && u.id !== user.id);

  return (
    <div className={`app-root app ${sideOpen ? 'side-open' : ''}`}>
      <a className="skip" href="#main">{t('Bỏ qua tới nội dung')}</a>
      <aside className="side" aria-label={t('Điều hướng phân hệ')}>
        <Link to="/" className="side-logo" title={t('Về trang giới thiệu')}><Logo variant="compact" tone={theme === 'dark' ? 'dark' : 'light'} /></Link>
        <NavLink to={homeOf(ws)} end className={({ isActive }) => `nav-item ${isActive ? 'on' : ''}`}><Icon name="nav-home" size={20} />{t(edu ? 'Bàn làm việc tư vấn' : 'Trang cá nhân')}</NavLink>
        <NavLink to="/app/notifications" className={({ isActive }) => `nav-item ${isActive ? 'on' : ''}`}><Icon name="inbox" size={20} />{t('Thông báo')}{unread > 0 && <span className="nav-count">{unread}</span>}</NavLink>
        <p className="side-label">{t('PHÂN HỆ')}</p>
        {groups.map((g) => {
          const open = openG === g.id;
          return (
            <div key={g.id}>
              <button className={`nav-item ${open ? 'open' : ''} ${activeG === g.id ? 'has-on' : ''}`} aria-expanded={open} onClick={() => setOpenG(open ? null : g.id)}>
                <Icon name={g.icon} size={20} />{t(g.label)}<Icon name="chevron-down" size={14} className={`nav-chev ${open ? 'up' : ''}`} />
              </button>
              {open && (
                <div className="nav-sub">
                  {g.items.map((i) => {
                    const n = badge(i.badge);
                    return <Link key={i.to} to={i.to} className={`nav-subitem ${isOn(i.to) ? 'on' : ''}`} aria-current={isOn(i.to) ? 'page' : undefined}>{t(i.label)}{n > 0 && <span className="nav-count">{n}</span>}</Link>;
                  })}
                </div>
              )}
            </div>
          );
        })}
        <div className="side-spacer" />
        <div className="side-tenant">
          <p>{t('Không gian làm việc')}</p>
          <b>{tenant.name}</b>
          {user.workspace.length > 1 && (
            <button className="link ws-switch" onClick={() => { const n = edu ? 'business' : 'education'; switchWorkspace(n); nav(homeOf(n)); }}>
              {t(edu ? 'Chuyển sang Business' : 'Chuyển sang Education')} →
            </button>
          )}
        </div>
      </aside>
      <div className="side-scrim" onClick={() => setSideOpen(false)} />

      <div className="main-col">
        <header className="top">
          <button className="top-burger" aria-label={t('Mở điều hướng')} onClick={() => setSideOpen(true)}><Icon name="layers" size={18} /></button>
          <GlobalSearch />
          <div className="top-spacer" />
          <button className="top-ask" onClick={() => setAsk((a) => !a)} aria-expanded={ask}><Icon name="sparkles" size={14} /> {t('Hỏi SotaSync')}</button>
          <button className="top-icon" aria-label={lang === 'vi' ? 'Switch to English' : 'Chuyển sang tiếng Việt'} onClick={() => setLang(lang === 'vi' ? 'en' : 'vi')}><b style={{ fontSize: 12 }}>{lang === 'vi' ? 'EN' : 'VI'}</b></button>
          <button className="top-icon" aria-label={t(theme === 'light' ? 'Giao diện tối' : 'Giao diện sáng')} onClick={toggle}>
            {theme === 'light' ? <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z" /></svg>
              : <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" /></svg>}
          </button>
          <div className="top-user" ref={bellRef}>
            <button className="top-icon bell" aria-label={`${t('Thông báo')}${unread ? ` (${unread})` : ''}`} aria-expanded={bell} onClick={() => setBell((b) => !b)}>
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M6 8a6 6 0 1 1 12 0c0 7 3 9 3 9H3s3-2 3-9" /><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" /></svg>
              {unread > 0 && <span className="bell-dot">{unread}</span>}
            </button>
            {bell && (
              <div className="menu notif-menu" role="menu">
                <div className="row" style={{ justifyContent: 'space-between', padding: '4px 8px 8px' }}><b>{t('Thông báo')}</b>{unread > 0 && <button className="link" style={{ width: 'auto', padding: 0 }} onClick={() => markNotification('all')}>{t('Đánh dấu đã đọc')}</button>}</div>
                {notes.slice(0, 6).map((n) => (
                  <button key={n.id} role="menuitem" className={n.read ? '' : 'unread'} onClick={() => { markNotification(n.id); setBell(false); if (n.link) nav(n.link); }}>
                    <span className="grow"><b>{n.title}</b><small>{n.body}</small><small>{dtt(n.at)}</small></span>
                  </button>
                ))}
                {!notes.length && <p className="note" style={{ padding: 10 }}>{t('Không có thông báo')}</p>}
                <hr /><button role="menuitem" onClick={() => { setBell(false); nav('/app/notifications'); }}>{t('Xem tất cả thông báo')}</button>
              </div>
            )}
          </div>
          <div className="top-user" ref={menuRef}>
            <button className="top-userbtn" aria-haspopup="menu" aria-expanded={menu} onClick={() => setMenu((m) => !m)}>
              <span className="av blue">{user.initials}</span>
              <span className="top-usertx"><b>{user.name}</b><span>{t(role.name)}</span></span>
            </button>
            {menu && (
              <div className="menu user-menu" role="menu">
                <button role="menuitem" onClick={() => { setMenu(false); nav('/app/profile'); }}>{t('Hồ sơ cá nhân')}</button>
                <button role="menuitem" onClick={() => { setMenu(false); nav('/app/preferences'); }}>{t('Tuỳ chọn')}</button>
                <hr />
                <p className="menu-label">{t('Chuyển tài khoản trong không gian thử nghiệm')}</p>
                <div className="menu-scroll">
                  {others.map((u) => (
                    <button key={u.id} role="menuitem" onClick={() => { switchUser(u.id); setMenu(false); const nu = d.users.find((x) => x.id === u.id)!; nav(homeOf(nu.workspace.includes(ws) ? ws : nu.workspace[0])); toast(`${t('Đang xem với tài khoản')} ${u.name}`, 'info'); }}>
                      <span className="av sm blue">{u.initials}</span><span className="grow">{u.name}<small className="muted" style={{ display: 'block' }}>{t(d.roles.find((r) => r.id === u.roleId)?.name ?? '')}</small></span>
                    </button>
                  ))}
                </div>
                <hr />
                <button role="menuitem" onClick={async () => { setMenu(false); if (await confirmDialog({ title: t('Đặt lại dữ liệu?'), body: t('Mọi thay đổi bạn đã thực hiện trong không gian thử nghiệm này sẽ bị xoá và dữ liệu mẫu được khôi phục.'), confirm: t('Đặt lại'), danger: true })) { resetDb(); nav(homeOf('business')); toast(t('Đã đặt lại dữ liệu')); } }}>{t('Đặt lại dữ liệu')}</button>
                <button role="menuitem" onClick={() => nav('/')}>{t('Về trang giới thiệu')}</button>
              </div>
            )}
          </div>
        </header>
        <main id="main" className="page" tabIndex={-1}>
          <ErrorBoundary key={loc.pathname}><Suspense fallback={<div className="stack" role="status" aria-label="Đang tải" style={{ gap: 14, paddingTop: 8 }}><span className="skel" style={{ width: 180 }} /><span className="skel" style={{ width: 320, height: 28 }} /><span className="skel" style={{ height: 160 }} /></div>}><Outlet /></Suspense></ErrorBoundary>
        </main>
      </div>
      {ask && <AskPanel onClose={() => setAsk(false)} />}
      <ToastHost />
      <ConfirmHost />
    </div>
  );
}

/** Page-level permission gate (FE only). Real enforcement must happen in the backend. */
export function Guard({ perm, children }: { perm: Permission; children: ReactNode }) {
  const d = useDb();
  const { t } = useI18n();
  if (can(d, perm)) return <>{children}</>;
  return (
    <div className="card" style={{ marginTop: 24 }}>
      <Empty icon="lock" title={t('Bạn chưa có quyền truy cập trang này')} body={t('Liên hệ quản trị viên để được cấp quyền phù hợp với vai trò của bạn.')} action={<Link className="btn secondary" to={homeOf(d.workspace)}>{t('Về trang chính')}</Link>} />
    </div>
  );
}
