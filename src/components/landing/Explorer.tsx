import { useState, type KeyboardEvent, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { Icon, type IconName } from '../../design-system/Icon';
import { useI18n } from '../../i18n';
import { AudienceSwitch, type Audience } from './Hero';
import { AdmissionsDashMock, AdmissionsPipelineMock, AiMailCard, AiRuleMock, C360Mock, PipelineMock, QuoteMock, ReceivableMock, TicketMock } from './Mocks';
import stageGrid from '../../assets/bg/stage-grid.svg';

type Tab = {
  id: string;
  icon: IconName;
  title: string;
  status: 'demo' | 'preview';
  desc: string;
  points: string[];
  scenario: string;
  stage: ReactNode;
  go: string;
};

const BIZ: Tab[] = [
  { id: 'crm', icon: 'users', title: 'CRM & Customer 360', status: 'demo', desc: 'Một hồ sơ khách hàng cho cả đội: lead, liên hệ, cơ hội, báo giá và ticket trên cùng một dòng thời gian.', points: ['Chuyển lead thành khách hàng, không tạo trùng', 'Lịch sử tương tác theo thời gian', 'Liên kết báo giá, đơn hàng và ticket'], scenario: 'Tình huống: Sales nhận lead Minh An Trading từ website, chuyển thành khách hàng và thấy ngay mọi giao dịch liên quan.', stage: <C360Mock />, go: 'crm' },
  { id: 'pipe', icon: 'chart', title: 'Sales Pipeline', status: 'preview', desc: 'ex.b2.d', points: ['ex.b2.p1', 'ex.b2.p2', 'ex.b2.p3'], scenario: 'ex.b2.s', stage: <PipelineMock />, go: 'crm' },
  { id: 'quote', icon: 'file', title: 'Báo giá & phê duyệt', status: 'demo', desc: 'ex.b3.d', points: ['ex.b3.p1', 'ex.b3.p2', 'ex.b3.p3'], scenario: 'ex.b3.s', stage: <QuoteMock approved />, go: 'erp' },
  { id: 'orders', icon: 'layers', title: 'Đơn hàng & công nợ', status: 'preview', desc: 'ex.b4.d', points: ['ex.b4.p1', 'ex.b4.p2', 'ex.b4.p3'], scenario: 'ex.b4.s', stage: <ReceivableMock />, go: 'receivables' },
  { id: 'care', icon: 'inbox', title: 'Chăm sóc khách hàng', status: 'preview', desc: 'ex.b5.d', points: ['ex.b5.p1', 'ex.b5.p2', 'ex.b5.p3'], scenario: 'ex.b5.s', stage: <TicketMock />, go: 'care' },
  { id: 'ai', icon: 'sparkles', title: 'AI & tự động hoá', status: 'demo', desc: 'AI tóm tắt, soạn nháp và gợi ý bước tiếp theo. Quy tắc tự động chạy theo điều kiện; người dùng xác nhận trước khi gửi.', points: ['Soạn email theo ngữ cảnh khách hàng', 'Quy tắc follow-up theo thời gian', 'Nhật ký gửi trung thực theo từng trạng thái'], scenario: 'Tình huống: 3 ngày sau báo giá chưa phản hồi, hệ thống tạo bản nháp nhắc — Sales xem lại rồi bấm gửi.', stage: <><AiRuleMock /><AiMailCard /></>, go: 'ai' },
];

const EDU: Tab[] = [
  { id: 'inq', icon: 'inbox', title: 'Thắc mắc tuyển sinh', status: 'preview', desc: 'ex.e1.d', points: ['ex.e1.p1', 'ex.e1.p2', 'ex.e1.p3'], scenario: 'ex.e1.s', stage: <AdmissionsPipelineMock />, go: 'education' },
  { id: 'assign', icon: 'users', title: 'Phân công tư vấn viên', status: 'preview', desc: 'ex.e2.d', points: ['ex.e2.p1', 'ex.e2.p2', 'ex.e2.p3'], scenario: 'ex.e1.s', stage: <AdmissionsPipelineMock assign />, go: 'education' },
  { id: 'talk', icon: 'mail', title: 'Trao đổi với thí sinh', status: 'preview', desc: 'ex.e3.d', points: ['ex.e3.p1', 'ex.e3.p2', 'ex.e3.p3'], scenario: 'ex.e1.s', stage: <AdmissionsPipelineMock />, go: 'education' },
  { id: 'apps', icon: 'layers', title: 'Pipeline & hồ sơ', status: 'preview', desc: 'ex.e4.d', points: ['ex.e4.p1', 'ex.e4.p2', 'ex.e4.p3'], scenario: 'ex.e1.s', stage: <AdmissionsPipelineMock />, go: 'education' },
  { id: 'dash', icon: 'chart', title: 'Dashboard tuyển sinh', status: 'preview', desc: 'Số thắc mắc, tỉ lệ liên hệ, ngành được quan tâm và nguồn tiếp nhận trên một màn hình.', points: ['KPI theo đợt tuyển sinh', 'Phân tích theo ngành và nguồn', 'Báo cáo theo tư vấn viên'], scenario: 'Tình huống: Trưởng phòng tuyển sinh xem nguồn nào mang lại nhiều hồ sơ nhất trước khi lên kế hoạch ngày hội.', stage: <AdmissionsDashMock />, go: 'edu-dashboard' },
];

/**
 * Figma 400:23205 (02 · Business explorer), 400:23360 (04 · AI showcase = explorer with AI tab),
 * 400:23441 (05 · Education explorer). One component, three instances.
 */
export function Explorer({ id, eyebrow, title, initialAudience, initialTab, onContact }: { id: string; eyebrow: string; title: string; initialAudience: Audience; initialTab: string; onContact: () => void }) {
  const { t } = useI18n();
  const nav = useNavigate();
  const [aud, setAud] = useState<Audience>(initialAudience);
  const tabs = aud === 'business' ? BIZ : EDU;
  const [active, setActive] = useState(initialTab);
  const cur = tabs.find((x) => x.id === active) ?? tabs[0];
  const edu = aud === 'education';

  const switchAud = (a: Audience) => {
    setAud(a);
    setActive(a === 'business' ? (initialAudience === 'business' ? initialTab : 'crm') : initialAudience === 'education' ? initialTab : 'dash');
  };
  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) return;
    e.preventDefault();
    const i = tabs.findIndex((x) => x.id === cur.id);
    const n = e.key === 'Home' ? 0 : e.key === 'End' ? tabs.length - 1 : e.key === 'ArrowDown' ? (i + 1) % tabs.length : (i - 1 + tabs.length) % tabs.length;
    setActive(tabs[n].id);
    document.getElementById(`${id}-tab-${tabs[n].id}`)?.focus();
  };

  return (
    <section className={`ex ${edu ? 'edu' : ''}`} id={id}>
      <div className="ex-head">
        <div>
          <p className="eyebrow">{t(edu && initialAudience === 'business' ? 'Khám phá sản phẩm' : eyebrow)}</p>
          <h2 className="sec-title">{t(edu && initialAudience === 'business' ? 'Tuyển sinh trên một luồng.\nTừ thắc mắc đến hồ sơ.' : !edu && initialAudience === 'education' ? 'Chọn một ứng dụng.\nXem nó vận hành thế nào.' : title)}</h2>
        </div>
        <AudienceSwitch value={aud} onChange={switchAud} />
      </div>
      <div className="ex-grid">
        <div className="ex-tabs" role="tablist" aria-orientation="vertical" onKeyDown={onKey}>
          {tabs.map((x) => {
            const on = x.id === cur.id;
            return (
              <div key={x.id} className={`ex-tab ${on ? 'on' : ''}`}>
                <button id={`${id}-tab-${x.id}`} role="tab" aria-selected={on} aria-controls={`${id}-panel`} tabIndex={on ? 0 : -1} className="ex-tabbtn" onClick={() => setActive(x.id)}>
                  <span className="ex-tabic"><Icon name={x.icon} size={18} /></span>
                  <span className="ex-tabt">{t(x.title)}</span>
                </button>
                {on && (
                  <div className="ex-tabbody">
                    <p className="ex-desc">{t(x.desc)}</p>
                    <ul className="ex-points">{x.points.map((p) => <li key={p}><Icon name="check" size={14} />{t(p)}</li>)}</ul>
                    <p className="ex-scn">{t(x.scenario)}</p>
                    <div className="ex-ctas">
                      <button className="btn-outline-accent" onClick={() => nav(`/demo?go=${x.go}`)}>{t('Xem chi tiết')} <Icon name="arrow-right" size={14} /></button>
                      <button className="link-accent" onClick={() => nav(`/demo?go=${edu ? 'education' : 'business'}`)}>{t(edu ? 'Xem demo Education →' : 'Mở demo Business →')}</button>
                      <button className="link-accent" onClick={onContact}>{t(edu ? 'Đặt lịch tư vấn Education →' : 'Đặt lịch demo →')}</button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
        <div className="ex-stage" id={`${id}-panel`} role="tabpanel" aria-labelledby={`${id}-tab-${cur.id}`}>
          <img src={stageGrid} alt="" className="ex-grid-bg" aria-hidden />
          <div className="ex-stage-inner" key={cur.id}>{cur.stage}</div>
        </div>
      </div>
      <p className="ex-caption">{t(edu ? 'SotaSync Education · Quản lý tuyển sinh' : 'Giao diện sản phẩm SotaSync')}</p>
    </section>
  );
}
