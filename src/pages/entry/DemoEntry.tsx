import { useEffect } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import '../../components/ui/app.css';
import '../../components/landing/landing.css';
import { Icon } from '../../design-system/Icon';
import { Logo } from '../../design-system/Logo';
import { useI18n } from '../../i18n';
import { useTheme } from '../../design-system/theme';
import { resetDb, useDb } from '../../services/store';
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
const PERSONAS: Record<Ws, { id: string; path: string; focus: string }[]> = {
  business: [
    { id: 'u-kim', path: '/app', focus: 'Toàn quyền · dashboard điều hành, duyệt báo giá' },
    { id: 'u-bao', path: '/app/crm/opportunities', focus: 'Lead, cơ hội, báo giá, email khách hàng' },
    { id: 'u-chau', path: '/app/erp/receivables', focus: 'Công nợ, ghi nhận thanh toán, dashboard tài chính' },
    { id: 'u-hang', path: '/app/erp/tickets', focus: 'Yêu cầu hỗ trợ và chăm sóc khách hàng' },
    { id: 'u-mai', path: '/app/hrm', focus: 'Hồ sơ nhân sự, phòng ban, duyệt nghỉ phép' },
  ],
  education: [
    { id: 'u-an', path: '/app/edu/workspace', focus: 'Tư vấn thí sinh, hồ sơ đăng ký, email tư vấn' },
    { id: 'u-ngoc', path: '/app/edu/dashboard', focus: 'Phân công tư vấn viên, báo cáo tuyển sinh' },
  ],
};

export function DemoEntry() {
  const { t, lang, setLang } = useI18n();
  const { theme, toggle } = useTheme();
  const d = useDb();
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
          <h3>{t(biz ? 'CRM · ERP Lite · HRM Lite · Dashboard · AI' : 'CRM tuyển sinh · Dashboard · AI')}</h3>
          <p className="ds-time">{biz ? d.tenant.name : d.eduTenant.name}</p>
        </div>
        <div className="ds-body">
          <p className="entry-role">{t('Chọn vai trò để bắt đầu')}</p>
          <ul className="entry-personas">
            {PERSONAS[ws].map((p) => {
              const u = d.users.find((x) => x.id === p.id);
              if (!u) return null;
              return (
                <li key={p.id}>
                  <button className="entry-persona" onClick={() => enter(ws, p.id, p.path)}>
                    <span className="av sm">{u.initials}</span>
                    <span><b>{u.name}</b> · {t(u.title)}<small>{t(p.focus)}</small></span>
                    <Icon name="arrow-right" size={14} />
                  </button>
                </li>
              );
            })}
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
