import { useNavigate } from 'react-router-dom';
import { Logo } from '../../design-system/Logo';
import { useI18n } from '../../i18n';

/** Figma 400:23751 — 09 · Footer. */
export function Footer({ onContact }: { onContact: () => void }) {
  const { t } = useI18n();
  const nav = useNavigate();
  const scroll = (id: string) => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth' });
  const cols: [string, [string, () => void][]][] = [
    ['SẢN PHẨM', [['CRM', () => nav('/demo?go=crm')], ['ERP Lite', () => nav('/demo?go=erp')], ['HRM Lite', () => nav('/demo?go=hrm')], ['Dashboard', () => nav('/demo?go=home')], ['AI & Tự động hoá', () => scroll('ai')]]],
    ['GIẢI PHÁP', [['Business', () => scroll('explorer')], ['Education', () => scroll('explorer-edu')]]],
    ['DEMO', [['Trải nghiệm demo', () => nav('/demo')], ['Demo Business', () => nav('/demo?go=business')], ['Demo Education', () => nav('/demo?go=education')]]],
    ['LIÊN HỆ', [['Liên hệ tư vấn', onContact], ['Chính sách quyền riêng tư', onContact]]],
  ];
  return (
    <footer className="ft">
      <div className="ft-top">
        <div className="ft-brand">
          <Logo variant="horizontal" tone="dark" />
          <p>{t('Nền tảng vận hành hợp nhất cho doanh nghiệp\nvà tổ chức giáo dục.')}</p>
        </div>
        <nav className="ft-cols" aria-label="Footer">
          {cols.map(([h, links]) => (
            <div key={h}>
              <p className="ft-h">{t(h)}</p>
              <ul>{links.map(([l, fn]) => <li key={l}><button onClick={fn}>{t(l)}</button></li>)}</ul>
            </div>
          ))}
        </nav>
      </div>
      <div className="ft-bottom">
        <span>{t('© 2026 SotaSync. Bảo lưu mọi quyền.')}</span>
        <span>{t('Yêu cầu tư vấn chưa phải lịch hẹn đã xác nhận.')}</span>
      </div>
    </footer>
  );
}
