import { useNavigate } from 'react-router-dom';
import { Icon, type IconName } from '../../design-system/Icon';
import { useI18n } from '../../i18n';

type Row = [string, 'ok' | 'wait' | 'no'];
const BIZ: Row[] = [
  ['CRM, báo giá, phê duyệt, công nợ, ticket', 'ok'],
  ['AI soạn nháp email — bạn xác nhận gửi', 'ok'],
  ['Email cần xác minh người nhận trước khi gửi', 'ok'],
  ['Đơn bán và hoá đơn theo đợt sau khi khách chấp nhận', 'ok'],
  ['Thanh toán online, hoá đơn điện tử: chưa có', 'no'],
];
const EDU: Row[] = [
  ['Thắc mắc, phân công tư vấn viên, pipeline', 'ok'],
  ['AI soạn nháp email tư vấn — có xác nhận', 'ok'],
  ['Hồ sơ đăng ký, giấy tờ và dashboard tuyển sinh', 'ok'],
  ['Kết thúc ở “Đã nộp hồ sơ”, không tạo sinh viên', 'wait'],
  ['Không gồm SIS, LMS, học phí', 'no'],
];
const ICON: Record<Row[1], IconName> = { ok: 'check', wait: 'clock', no: 'x' };

/** Figma 400:23579 — 07 · Demo Selector. */
export function DemoSelector({ onContact }: { onContact: () => void }) {
  const { t } = useI18n();
  const nav = useNavigate();
  const card = (kind: 'business' | 'education') => {
    const biz = kind === 'business';
    return (
      <article className={`ds-card ${kind} ${biz ? 'selected' : ''}`}>
        <div className="ds-cardhead">
          <div className="ds-cardtop">
            <span className="ds-ic"><Icon name={biz ? 'building' : 'graduation'} size={20} /></span>
            <span className="ds-label">{biz ? 'Business' : 'Education'}</span>
            <span className={`ds-status ${biz ? 'main' : 'preview'}`}><i />{t(biz ? 'Hành trình chính' : 'CRM tuyển sinh')}</span>
          </div>
          <h3>{t(biz ? 'Lead → báo giá → phê duyệt → công nợ → chăm sóc' : 'Thắc mắc → tư vấn → email → hồ sơ đã nộp')}</h3>
          <p className="ds-time"><Icon name="clock" size={14} />{t(biz ? 'Khoảng 5–7 phút' : 'Khoảng 5 phút')}</p>
        </div>
        <div className="ds-body">
          <p className="ds-ready">{t('Trạng thái sẵn sàng')}</p>
          <ul>
            {(biz ? BIZ : EDU).map(([txt, st]) => (
              <li key={txt}><span className={`ds-st ${st}`}><Icon name={ICON[st]} size={12} /></span>{t(txt)}</li>
            ))}
          </ul>
          <button className={`btn-solid ${biz ? '' : 'edu'}`} onClick={() => nav(`/demo?go=${kind}`)}>
            {t(biz ? 'Bắt đầu demo Business' : 'Xem demo Education')} <Icon name="arrow-right" size={16} />
          </button>
          <p className="ds-foot">{biz ? '→ SOTASYNC · BUSINESS · LEAD → CASH → CARE' : '→ SOTASYNC · EDUCATION · ADMISSIONS JOURNEY'}</p>
        </div>
      </article>
    );
  };
  return (
    <section className="ds" id="demo">
      <div className="ds-head">
        <p className="eyebrow">{t('Trải nghiệm demo')}</p>
        <h2 className="sec-title center">{t('Chọn demo theo lĩnh vực của bạn.')}</h2>
        <p className="ds-sub">{t('Mỗi demo chạy trong không gian riêng với dữ liệu mẫu. Email do AI soạn luôn cần người duyệt và không được gửi ra ngoài trong bản demo.')}</p>
      </div>
      <div className="ds-cards">{card('business')}{card('education')}</div>
      <div className="ds-strip">
        <div>
          <p className="ds-strip-t">{t('Cần xem SotaSync với quy trình của riêng bạn?')}</p>
          <p className="ds-strip-d">{t('Trao đổi với đội ngũ về module cần thiết và lộ trình triển khai.')}</p>
        </div>
        <button className="btn-white" onClick={onContact}>{t('Đặt lịch demo & tư vấn')} <Icon name="arrow-right" size={16} /></button>
      </div>
    </section>
  );
}
