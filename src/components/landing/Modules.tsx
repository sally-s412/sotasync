import { useNavigate } from 'react-router-dom';
import { Icon, type IconName } from '../../design-system/Icon';
import { useI18n } from '../../i18n';

const MODULES: { id: string; icon: IconName; name: string; desc: string; points: string[]; go: string }[] = [
  { id: 'crm', icon: 'nav-crm', name: 'CRM', desc: 'Lead, khách hàng, liên hệ, cơ hội và hoạt động bán hàng trên một hồ sơ thống nhất.', points: ['Chuyển lead thành khách hàng và cơ hội', 'Pipeline theo giai đoạn, lịch bán hàng', 'Customer 360 và báo cáo CRM'], go: 'crm' },
  { id: 'erp', icon: 'nav-erp', name: 'ERP Lite', desc: 'Từ báo giá đến thu tiền: phê duyệt nội bộ, đơn bán, hoá đơn theo đợt và công nợ phải thu.', points: ['Báo giá theo dòng hàng, duyệt khi vượt hạn mức', 'Đơn bán và hoá đơn theo đợt thanh toán', 'Theo dõi công nợ, chăm sóc sau bán theo SLA'], go: 'erp' },
  { id: 'hrm', icon: 'nav-hrm', name: 'HRM Lite', desc: 'Hồ sơ nhân sự, cơ cấu tổ chức và nghỉ phép. Không bao gồm lương, thuế hay chấm công.', points: ['Danh bạ và hồ sơ nhân viên', 'Phòng ban, vị trí và sơ đồ tổ chức', 'Đơn nghỉ phép có duyệt và số ngày còn lại'], go: 'hrm' },
  { id: 'dash', icon: 'nav-dashboard', name: 'Dashboard', desc: 'Số liệu theo vai trò, tính trực tiếp từ dữ liệu vận hành; bấm vào số để mở danh sách chi tiết.', points: ['Điều hành, bán hàng, tài chính, vận hành', 'Trang cá nhân với việc cần làm và gợi ý', 'Dashboard tuyển sinh cho giáo dục'], go: 'dash' },
  { id: 'ai', icon: 'nav-ai', name: 'AI & Tự động hóa', desc: 'Trợ lý trả lời trên dữ liệu của bạn, soạn nháp email và gợi ý việc cần làm. Con người duyệt trước khi gửi.', points: ['Soạn → duyệt → xác minh người nhận → xác nhận gửi', 'Quy tắc tạo gợi ý theo điều kiện', 'Lịch sử AI và nhật ký đầy đủ'], go: 'ai' },
];

/** Five-module overview (brief: "5 module intros"). Each card opens the module in the demo workspace. */
export function Modules() {
  const { t } = useI18n();
  const nav = useNavigate();
  return (
    <section className="md" id="modules" aria-labelledby="md-title">
      <div className="md-head">
        <p className="eyebrow">{t('Sản phẩm')}</p>
        <h2 className="sec-title center" id="md-title">{t('Năm module. Một nguồn dữ liệu.')}</h2>
        <p className="ds-sub">{t('Các module dùng chung khách hàng, nhân sự, quyền và nhật ký — dữ liệu nhập một lần, dùng ở mọi nơi.')}</p>
      </div>
      <div className="md-grid">
        {MODULES.map((m) => (
          <article key={m.id} className="md-card">
            <span className="md-ic"><Icon name={m.icon} size={20} /></span>
            <h3>{t(m.name)}</h3>
            <p>{t(m.desc)}</p>
            <ul>{m.points.map((p) => <li key={p}><Icon name="check" size={12} />{t(p)}</li>)}</ul>
            <button className="link-accent" onClick={() => nav(`/demo?go=${m.go}`)}>{t('Xem trong demo')} <Icon name="arrow-right" size={14} /></button>
          </article>
        ))}
      </div>
    </section>
  );
}
