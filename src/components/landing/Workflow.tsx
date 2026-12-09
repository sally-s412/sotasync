import { useState } from 'react';
import { Icon } from '../../design-system/Icon';
import { useI18n } from '../../i18n';
import { AdmissionsDashMock, AdmissionsPipelineMock, AiMailCard, C360Mock, PipelineMock, QuoteMock, ReceivableMock, TicketMock } from './Mocks';
import workflowGlow from '../../assets/bg/workflow-glow.svg';

type Step = { title: string; role: string; desc: string; note?: string; preview: JSX.Element };

const BIZ: Step[] = [
  { title: 'Tiếp nhận lead', role: 'Sales', desc: 'wf.b1.d', preview: <C360Mock /> },
  { title: 'Chuyển thành cơ hội', role: 'Sales', desc: 'wf.b2.d', preview: <PipelineMock /> },
  { title: 'Báo giá & email theo dõi', role: 'Sales · AI Assist', desc: 'Sales lập báo giá theo dòng hàng. AI soạn nháp email theo dõi từ ngữ cảnh báo giá; Sales chỉnh sửa và xác nhận gửi.', note: 'AI không tự gửi — chỉ gửi tới người nhận đã xác minh', preview: <><QuoteMock approved /><AiMailCard /></> },
  { title: 'Phê duyệt & chấp nhận', role: 'Quản lý · Khách hàng', desc: 'wf.b4.d', note: 'Sales Order chỉ được tạo khi đủ hai xác nhận', preview: <QuoteMock approved /> },
  { title: 'Đơn hàng & công nợ', role: 'Kế toán', desc: 'wf.b5.d', preview: <ReceivableMock /> },
  { title: 'Chăm sóc sau bán', role: 'CSKH', desc: 'wf.b6.d', preview: <TicketMock /> },
];

const EDU: Step[] = [
  { title: 'Tiếp nhận thắc mắc', role: 'Biểu mẫu web · Email', desc: 'wf.e1.d', preview: <AdmissionsPipelineMock /> },
  { title: 'Phân công tư vấn viên', role: 'Trưởng nhóm tư vấn', desc: 'Hệ thống gợi ý tư vấn viên theo khối lượng hiện tại; trưởng nhóm xác nhận phân công.', note: 'Thí sinh chỉ hiển thị với tư vấn viên được phân công', preview: <AdmissionsPipelineMock assign /> },
  { title: 'Trao đổi với thí sinh', role: 'Tư vấn viên · AI Assist', desc: 'wf.e3.d', note: 'AI không tự gửi — chỉ gửi tới người nhận đã xác minh', preview: <AdmissionsPipelineMock /> },
  { title: 'Theo dõi ngành quan tâm', role: 'Tư vấn viên', desc: 'wf.e4.d', preview: <AdmissionsDashMock /> },
  { title: 'Hồ sơ đã nộp', role: 'Thí sinh', desc: 'wf.e5.d', preview: <AdmissionsDashMock /> },
];

/** Figma 400:23285 (03 · Business Workflow) and 400:23513 (06 · Education Workflow). */
export function Workflow({ kind }: { kind: 'business' | 'education' }) {
  const { t } = useI18n();
  const steps = kind === 'business' ? BIZ : EDU;
  const [cur, setCur] = useState(kind === 'business' ? 2 : 1);
  const edu = kind === 'education';
  const s = steps[cur];
  return (
    <section className={`wf ${edu ? 'edu' : ''}`} id={edu ? 'workflow-edu' : 'workflow'}>
      <img src={workflowGlow} alt="" className="wf-glow" aria-hidden />
      <div className="wf-inner">
        <div className="wf-steps">
          <p className="eyebrow inv">{t(edu ? 'Hành trình tuyển sinh · Education' : 'Quy trình Business')}</p>
          <h2 className="sec-title inv">{t(edu ? 'Từ thắc mắc đến hồ sơ,\nkhông bỏ sót thí sinh nào.' : 'Lead → Cash → Care,\ntừng bước một.')}</h2>
          <ol className="wf-list">
            {steps.map((st, i) => {
              const state = i < cur ? 'done' : i === cur ? 'active' : 'todo';
              return (
                <li key={st.title} className={`wf-step ${state}`}>
                  <button className="wf-stepbtn" aria-current={i === cur ? 'step' : undefined} onClick={() => setCur(i)}>
                    <span className="wf-dot">{state === 'done' ? <Icon name="check" size={12} /> : i + 1}</span>
                    <span className="wf-stept">{t(st.title)}</span>
                    {state !== 'active' && <span className="wf-role">{t(st.role)}</span>}
                  </button>
                  {state === 'active' && (
                    <div className="wf-card">
                      <div className="wf-cardhead"><b>{t(st.title)}</b><span>{t(st.role)}</span></div>
                      <p>{t(st.desc)}</p>
                      {st.note && <p className="wf-note"><Icon name="lock" size={12} /> {t(st.note)}</p>}
                    </div>
                  )}
                </li>
              );
            })}
          </ol>
        </div>
        <div className="wf-preview">
          <div className="wf-preview-inner" key={cur}>{s.preview}</div>
          <div className="wf-nav">
            <span>{t('Bước')} {cur + 1}/{steps.length}</span>
            <button onClick={() => setCur((c) => Math.max(0, c - 1))} disabled={cur === 0}>{t('Trước')}</button>
            <button className="on" onClick={() => setCur((c) => Math.min(steps.length - 1, c + 1))} disabled={cur === steps.length - 1}>{t('Tiếp')}</button>
          </div>
        </div>
      </div>
    </section>
  );
}
