import { useEffect } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import '../../components/ui/app.css';
import '../../components/landing/landing.css';
import { Icon, type IconName } from '../../design-system/Icon';
import { Logo } from '../../design-system/Logo';
import { useI18n } from '../../i18n';
import { useTheme } from '../../design-system/theme';
import { resetDb } from '../../services/store';
import { switchUser, switchWorkspace } from '../../services/core';
import { toast, ToastHost } from '../../components/kit/kit';

type Ws = 'business' | 'education';
/** ?go=<target> deep-links from landing CTAs: [workspace, default user, path]. */
const GO: Record<string, [Ws, string, string]> = {
  business: ['business', 'u-kim', '/app'],
  home: ['business', 'u-kim', '/app'],
  crm: ['business', 'u-bao', '/app/crm/opportunities'],
  erp: ['business', 'u-kim', '/app/erp/quotes'],
  receivables: ['business', 'u-chau', '/app/erp/receivables'],
  care: ['business', 'u-hang', '/app/erp/tickets'],
  ai: ['business', 'u-bao', '/app/ai'],
  hrm: ['business', 'u-mai', '/app/hrm'],
  dash: ['business', 'u-kim', '/app/dash/executive'],
  education: ['education', 'u-an', '/app/edu/workspace'],
  'edu-dashboard': ['education', 'u-ngoc', '/app/edu/dashboard'],
};
/** Demo roles. Shown by role only (no personal names); each maps to a seeded demo account. */
const ROLES: Record<Ws, { id: string; path: string; role: string; focus: string; icon: IconName }[]> = {
  business: [
    { id: 'u-kim', path: '/app', role: 'Ban giám đốc', focus: 'Toàn quyền · dashboard điều hành, duyệt báo giá', icon: 'nav-dashboard' },
    { id: 'u-bao', path: '/app/crm/opportunities', role: 'Kinh doanh', focus: 'Lead, cơ hội, báo giá, email khách hàng', icon: 'nav-crm' },
    { id: 'u-chau', path: '/app/erp/receivables', role: 'Kế toán', focus: 'Công nợ, ghi nhận thanh toán, dashboard tài chính', icon: 'nav-erp' },
    { id: 'u-hang', path: '/app/erp/tickets', role: 'Chăm sóc khách hàng', focus: 'Yêu cầu hỗ trợ và chăm sóc khách hàng', icon: 'inbox' },
    { id: 'u-mai', path: '/app/hrm', role: 'Nhân sự', focus: 'Hồ sơ nhân sự, phòng ban, duyệt nghỉ phép', icon: 'nav-hrm' },
  ],
  education: [
    { id: 'u-an', path: '/app/edu/workspace', role: 'Tư vấn tuyển sinh', focus: 'Tư vấn thí sinh, hồ sơ đăng ký, email tư vấn', icon: 'users' },
    { id: 'u-ngoc', path: '/app/edu/dashboard', role: 'Trưởng nhóm tuyển sinh', focus: 'Phân công tư vấn viên, báo cáo tuyển sinh', icon: 'chart' },
  ],
};
const MODULES: Record<Ws, string[]> = {
  business: ['CRM', 'ERP Lite', 'HRM Lite', 'Dashboard', 'AI'],
  education: ['CRM tuyển sinh', 'Dashboard', 'AI'],
};

export function DemoEntry() {
  const { t, lang, setLang } = useI18n();
  const { theme, toggle } = useTheme();
  const nav = useNavigate();
  const [params] = useSearchParams();
  const go = GO[params.get('go') ?? ''];

  useEffect(() => { document.title = 'SotaSync · Demo'; return () => { document.title = 'SotaSync'; }; }, []);

  const enter = (ws: Ws, userId: string, path: string) => { switchUser(userId); switchWorkspace(ws); nav(path); };

  const card = (ws: Ws) => {
    const biz = ws === 'business';
    const highlight = go ? go[0] === ws : biz;
    const [, defUser, defPath] = go && go[0] === ws ? go : biz ? GO.business : GO.education;
    return (
      <article className={`entry-card ${ws} ${highlight ? 'ds-card selected' : ''}`} style={{ border: highlight ? '2px solid var(--ss-accent-bright)' : undefined }}>
        <div className="ds-cardhead">
          <div className="ds-cardtop">
            <span className="ds-ic"><Icon name={biz ? 'building' : 'graduation'} size={20} /></span>
            <span className="ds-label">{biz ? t('Doanh nghiệp') : t('Giáo dục')}</span>
          </div>
          <h3>{t(biz ? 'Không gian Doanh nghiệp' : 'Không gian Tuyển sinh')}</h3>
          <ul className="entry-mods" aria-label={t('Phân hệ')}>
            {MODULES[ws].map((m) => <li key={m}>{t(m)}</li>)}
          </ul>
        </div>
        <div className="ds-body">
          <p className="entry-role">{t('Chọn vai trò để bắt đầu')}</p>
          <ul className="entry-personas">
            {ROLES[ws].map((r) => (
              <li key={r.id}>
                <button className="entry-persona" onClick={() => enter(ws, r.id, r.path)}>
                  <span className="ep-ic"><Icon name={r.icon} size={18} /></span>
                  <span className="ep-txt"><b>{t(r.role)}</b><small>{t(r.focus)}</small></span>
                  <Icon name="arrow-right" size={16} className="ep-go" />
                </button>
              </li>
            ))}
          </ul>
          <button className={`btn-solid ${biz ? '' : 'edu'}`} onClick={() => enter(ws, defUser, defPath)}>
            {t(biz ? 'Vào không gian Doanh nghiệp' : 'Vào không gian Tuyển sinh')} <Icon name="arrow-right" size={16} />
          </button>
        </div>
      </article>
    );
  };

  return (
    <div className="entry">
      <div className="entry-top">
        <button onClick={() => nav('/')} aria-label={t('de.back')}><Logo variant="horizontal" tone="dark" /></button>
        <div className="row">
          <button onClick={() => setLang(lang === 'vi' ? 'en' : 'vi')}>{lang === 'vi' ? 'EN' : 'VI'}</button>
          <button onClick={toggle}>{theme === 'light' ? 'Dark' : 'Light'}</button>
          <button onClick={() => nav('/')}>← {t('de.back')}</button>
        </div>
      </div>
      <div className="entry-head">
        <h1>{t('de.title')}</h1>
        <p>{t('Dữ liệu mẫu được lưu trong trình duyệt của bạn và có thể khôi phục bất cứ lúc nào. Email, thanh toán và tích hợp bên ngoài không được thực hiện thật.')}</p>
      </div>
      <div className="entry-cards">{card('business')}{card('education')}</div>
      <div className="entry-quick">
        <button onClick={() => { resetDb(); toast(t('Đã khôi phục dữ liệu mẫu')); }}>{t('Khôi phục dữ liệu mẫu')}</button>
      </div>
      <ToastHost />
    </div>
  );
}
