/**
 * Product UI illustrations used inside the Landing (hero stage, explorer stage, workflow preview).
 * Built from Figma "01b — LANDING · FINAL" frames; data is illustrative (Dữ liệu minh hoạ).
 */
import type { ReactNode } from 'react';
import { Icon, type IconName } from '../../design-system/Icon';
import { Logo } from '../../design-system/Logo';
import { useI18n } from '../../i18n';
import { useTheme } from '../../design-system/theme';

export function ProductWindow({ crumb, title, rail = 1, children, edu, className = '' }: { crumb: string; title: string; rail?: number; children: ReactNode; edu?: boolean; className?: string }) {
  const { t } = useI18n();
  const { theme } = useTheme();
  const icons: IconName[] = edu ? ['users', 'inbox', 'mail', 'chart', 'file'] : ['users', 'file', 'inbox', 'mail', 'chart'];
  return (
    <div className={`pw ${edu ? 'edu' : ''} ${className}`}>
      <div className="pw-rail">
        <Logo variant="symbol" tone={theme === 'dark' ? 'dark' : 'light'} className="pw-mark" />
        {icons.map((ic, i) => (
          <span key={ic} className={`pw-railic ${i === rail - 1 ? 'on' : ''}`}><Icon name={ic} size={17} /></span>
        ))}
      </div>
      <div className="pw-main">
        <div className="pw-top">
          <div>
            <p className="pw-crumb">{t(crumb)}</p>
            <p className="pw-title">{t(title)}</p>
          </div>
          <span className="pw-preview"><i />{t(edu ? 'Tổng quan' : 'Hồ sơ khách hàng')}</span>
        </div>
        <div className="pw-body">{children}</div>
      </div>
    </div>
  );
}

export function C360Mock() {
  const { t } = useI18n();
  const acts: [string, string, string][] = [
    ['Khách hàng xem báo giá BG-0012', '10:24', 'var(--ss-accent-bright)'],
    ['Quản lý đã phê duyệt BG-0012', '09:10', 'var(--ss-status-demo)'],
    ['Email theo dõi gửi sau xác nhận', 'Hôm qua', 'var(--ss-chart-2)'],
    ['Ticket #208 đã giải quyết', '12/12', 'var(--ss-text-muted)'],
  ];
  return (
    <ProductWindow crumb="CRM / Khách hàng" title="Customer 360">
      <div className="m-company">
        <span className="m-coic"><Icon name="building" size={18} /></span>
        <div className="m-coname">
          <p>Minh An Trading</p>
          <span>{t('Bán sỉ thiết bị văn phòng · Hà Nội')}</span>
        </div>
        <span className="m-pill demo"><i />{t('Đang hoạt động')}</span>
      </div>
      <div className="m-kpis">
        <Kpi label="Cơ hội đang mở" value="1,24 tỷ ₫" foot="3 cơ hội" />
        <Kpi label="Công nợ còn lại" value="36 tr ₫" foot="Đến hạn 20/12" tone="warn" />
        <Kpi label="Ticket đang xử lý" value="1" foot="SLA 4 giờ" />
      </div>
      <div className="m-split">
        <div className="m-card">
          <p className="m-cardt">{t('Dòng hoạt động')}</p>
          <ul className="m-acts">
            {acts.map(([a, time, c]) => (
              <li key={a}><i style={{ background: c }} /><span>{t(a)}</span><time>{t(time)}</time></li>
            ))}
          </ul>
        </div>
        <div className="m-card m-ai">
          <p className="m-cardt"><Icon name="sparkles" size={14} /> {t('Tóm tắt từ AI')}</p>
          <p className="m-aitext">{t('Khách đã xem báo giá, chờ chấp nhận. Một khoản phải thu đến hạn 20/12.')}</p>
          <span className="m-btn-sm">{t('Xem lại')}</span>
        </div>
      </div>
    </ProductWindow>
  );
}

function Kpi({ label, value, foot, tone }: { label: string; value: string; foot: string; tone?: 'warn' }) {
  const { t } = useI18n();
  return (
    <div className="m-kpi">
      <span>{t(label)}</span>
      <b>{t(value)}</b>
      <em className={tone}>{t(foot)}</em>
    </div>
  );
}

export function ApprovalCard() {
  const { t } = useI18n();
  return (
    <div className="m-float m-approval">
      <div className="m-aphead">
        <span className="m-coic sm"><Icon name="file" size={15} /></span>
        <div><p>{t('Báo giá BG-0012')}</p><span>{t('Minh An Trading · 128.500.000 ₫')}</span></div>
      </div>
      <div className="m-aprow ok"><Icon name="check" size={14} /><div><p>{t('Phê duyệt nội bộ')}</p><span>{t('Quản lý bán hàng · 09:10')}</span></div></div>
      <div className="m-aprow wait"><Icon name="clock" size={14} /><div><p>{t('Khách hàng chấp nhận')}</p><span>{t('Đang chờ khách xác nhận')}</span></div></div>
      <p className="m-lock"><Icon name="lock" size={12} /> {t('Sales Order chỉ tạo khi đủ hai xác nhận')}</p>
    </div>
  );
}

export function SentToast() {
  const { t } = useI18n();
  return (
    <div className="m-float m-toast">
      <span className="m-toastic"><Icon name="mail" size={14} /></span>
      <div><p>{t('Email đã gửi sau khi Sales xác nhận')}</p><span>{t('Nhà cung cấp email đã nhận · có nhật ký')}</span></div>
    </div>
  );
}

export function QuoteMock({ approved = true }: { approved?: boolean }) {
  const { t } = useI18n();
  const rows: [string, string, string][] = [
    ['Gói triển khai CRM', '1', '48.000.000 ₫'],
    ['Giấy phép người dùng (năm)', '12', '72.000.000 ₫'],
    ['Đào tạo đội ngũ', '1', '8.500.000 ₫'],
  ];
  return (
    <ProductWindow crumb="ERP Lite / Báo giá" title="Báo giá BG-0012 · Minh An Trading" rail={2}>
      <table className="m-table">
        <thead><tr><th>{t('Hạng mục')}</th><th>{t('SL')}</th><th>{t('Thành tiền')}</th></tr></thead>
        <tbody>
          {rows.map(([a, q, v]) => <tr key={a}><td>{t(a)}</td><td>{q}</td><td>{v}</td></tr>)}
          <tr className="total"><td>{t('Tổng cộng')}</td><td /><td>128.500.000 ₫</td></tr>
        </tbody>
      </table>
      <div className="m-aprows">
        <div className={`m-aprow ${approved ? 'ok' : 'wait'}`}><Icon name={approved ? 'check' : 'clock'} size={14} /><div><p>{t('Phê duyệt nội bộ')}</p><span>{t('Quản lý bán hàng · 09:10')}</span></div></div>
        <div className="m-aprow wait"><Icon name="clock" size={14} /><div><p>{t('Khách hàng chấp nhận')}</p><span>{t('Đang chờ khách xác nhận')}</span></div></div>
      </div>
      <p className="m-lock"><Icon name="lock" size={12} /> {t('Sales Order chỉ được tạo khi đủ hai xác nhận')}</p>
    </ProductWindow>
  );
}

export function AiMailCard() {
  const { t } = useI18n();
  return (
    <div className="m-float m-mail">
      <div className="m-aphead">
        <span className="m-coic sm ai"><Icon name="sparkles" size={15} /></span>
        <div><p>{t('AI soạn nháp email')}</p><span>{t('Ngữ cảnh: báo giá BG-0012')}</span></div>
      </div>
      <p className="m-to">{t('Tới')} <span className="m-verified"><Icon name="check" size={11} />lan.nguyen@minhan.demo</span></p>
      <p className="m-mailbody">{t('Chào chị Lan, cảm ơn chị đã xem báo giá BG-0012. Em gửi tóm tắt 3 hạng mục và đề xuất lịch trao đổi trong tuần này.')}</p>
      <div className="m-mailact">
        <span className="m-btn-sm">{t('Chỉnh sửa')}</span>
        <span className="m-btn-sm primary">{t('Xác nhận gửi')}</span>
        <span className="m-notsent">{t('Chưa gửi')}</span>
      </div>
    </div>
  );
}

export function AiRuleMock() {
  const { t } = useI18n();
  const rules: [string, string][] = [
    ['KHI', 'Báo giá đã gửi, khách chưa phản hồi sau 3 ngày'],
    ['NẾU', 'Người nhận đã xác minh (allowlist) và chưa huỷ đăng ký'],
    ['THÌ', 'AI soạn email nhắc → người dùng xem trước và xác nhận gửi'],
  ];
  return (
    <ProductWindow crumb="Tự động hoá / Quy tắc" title="Follow-up sau báo giá · 3 ngày" rail={4}>
      <div className="m-rules">
        {rules.map(([k, v]) => <div key={k} className="m-rule"><b>{t(k)}</b><span>{t(v)}</span></div>)}
      </div>
      <div className="m-card m-log">
        <p className="m-cardt muted">{t('Nhật ký gửi · MSG-2219')}</p>
        <div className="m-logrow"><span>{t('Đã xếp hàng (queued)')}</span><time className="chip">09:12:04</time></div>
        <div className="m-logrow"><span>{t('Nhà cung cấp đã nhận (accepted)')}</span><time>09:12:06</time></div>
        <div className="m-logrow"><span>{t('Đã giao (delivered)')}</span><time>{t('Chờ webhook')}</time></div>
      </div>
      <p className="m-lock"><Icon name="shield" size={12} /> {t('AI không tự gửi. Chỉ hiển thị trạng thái khi có bằng chứng từ nhà cung cấp.')}</p>
    </ProductWindow>
  );
}

export function PipelineMock() {
  const cols: [string, string, string[]][] = [
    ['Tiềm năng', 'var(--kk-chart-3)', ['Nha khoa Kim Ngân', 'Bao bì Minh Phát']],
    ['Đã xác định', 'var(--kk-chart-2)', ['Nhà thuốc An Khang']],
    ['Báo giá', 'var(--kk-chart-5)', ['Thép Đại Việt', 'Hưng Thịnh Mart']],
    ['Đàm phán', 'var(--kk-chart-6)', ['ĐH Hòa Bình']],
  ];
  return (
    <ProductWindow crumb="CRM / Pipeline" title="Pipeline bán hàng" rail={1}>
      <div className="m-kanban">
        {cols.map(([c, color, cards]) => (
          <div key={c} className="m-kcol">
            <p><i style={{ background: color }} />{c}</p>
            {cards.map((x) => <div key={x} className="m-kcard">{x}<span>1,4 tỷ ₫</span></div>)}
          </div>
        ))}
      </div>
    </ProductWindow>
  );
}

export function ReceivableMock() {
  return (
    <ProductWindow crumb="ERP Lite / Công nợ" title="Khoản phải thu" rail={2}>
      <div className="m-kpis">
        <Kpi label="Tất cả" value="4,50 tỷ ₫" foot="7 hoá đơn" />
        <Kpi label="Trong hạn" value="4,19 tỷ ₫" foot="4 hoá đơn" />
        <Kpi label="Quá hạn" value="312 tr ₫" foot="3 hoá đơn" tone="warn" />
      </div>
      <div className="m-card">
        <div className="m-logrow"><span>INV-2026-0431 · Thép Đại Việt</span><time className="chip">500 tr ₫ / 1,28 tỷ</time></div>
        <div className="m-logrow"><span>INV-2026-0388 · Hưng Thịnh Land</span><time className="warn">Quá 9 ngày</time></div>
        <div className="m-logrow"><span>INV-2026-0415 · Vận tải Sao Mai</span><time>Còn 17 ngày</time></div>
      </div>
    </ProductWindow>
  );
}

export function TicketMock() {
  return (
    <ProductWindow crumb="CRM / Customer Success" title="Yêu cầu hỗ trợ" rail={3}>
      <div className="m-card">
        <div className="m-logrow"><span>CS-2026-0207 · Không xuất được báo cáo</span><time className="warn">Còn 3 giờ</time></div>
        <div className="m-logrow"><span>CS-2026-0205 · Thêm 5 tài khoản</span><time>Còn 1 ngày</time></div>
        <div className="m-logrow"><span>CS-2026-0198 · Hướng dẫn phân quyền</span><time className="danger">Quá hạn 2 giờ</time></div>
      </div>
    </ProductWindow>
  );
}

export function AdmissionsDashMock() {
  const { t } = useI18n();
  const prog: [string, number][] = [['Quản trị kinh doanh', 38], ['Công nghệ thông tin', 31], ['Thiết kế đồ hoạ', 19], ['Ngôn ngữ Anh', 14]];
  const src: [string, string][] = [['Biểu mẫu web', '52%'], ['Ngày hội tư vấn', '28%'], ['Email', '20%']];
  return (
    <ProductWindow crumb="Tuyển sinh / Dashboard" title="Tổng quan tuyển sinh · Đợt 1/2027" rail={4} edu>
      <div className="m-kpis four">
        <Kpi label="Thắc mắc mới" value="128" foot="+18 tuần này" />
        <Kpi label="Đã liên hệ" value="96" foot="75% trong 24h" />
        <Kpi label="Quan tâm ngành" value="61" foot="4 ngành" />
        <Kpi label="Hồ sơ đã nộp" value="24" foot="Chưa phải nhập học" />
      </div>
      <div className="m-split">
        <div className="m-card">
          <p className="m-cardt">{t('Thắc mắc theo ngành')}</p>
          {prog.map(([p, v]) => (
            <div key={p} className="m-bar"><span>{t(p)}</span><b>{v}</b><i><u style={{ width: `${(v / 38) * 100}%` }} /></i></div>
          ))}
        </div>
        <div className="m-card">
          <p className="m-cardt">{t('Nguồn tiếp nhận')}</p>
          {src.map(([s, v]) => <div key={s} className="m-logrow"><span>{t(s)}</span><time className="edu">{v}</time></div>)}
        </div>
      </div>
      <p className="m-lock warn"><Icon name="clock" size={12} /> {t('KPI theo kỳ tuyển sinh hiện tại')}</p>
    </ProductWindow>
  );
}

export function AdmissionsPipelineMock({ assign }: { assign?: boolean }) {
  const { t } = useI18n();
  return (
    <ProductWindow crumb="Tuyển sinh / Pipeline" title="Pipeline tuyển sinh · Kỳ 2027" rail={1} edu>
      <div className="m-kpis">
        <Kpi label="Thắc mắc mới tuần này" value="24" foot="" />
        <Kpi label="Đang được tư vấn" value="11" foot="" />
        <Kpi label="Hồ sơ đã nộp" value="5" foot="" />
      </div>
      <div className="m-kanban three">
        <div className="m-kcol"><p><i style={{ background: 'var(--kk-chart-3)' }} />{t('Thắc mắc')}</p>
          <div className="m-kcard">Trần Khánh Linh<span>{t('Quản trị kinh doanh')}</span></div>
          <div className="m-kcard">Phạm Quốc Huy<span>{t('Công nghệ thông tin')}</span></div></div>
        <div className="m-kcol"><p><i style={{ background: 'var(--ss-edu-bright)' }} />{t('Đang tư vấn')}</p>
          <div className="m-kcard sel">Lê Minh Thư<span>{t('Thiết kế đồ hoạ')}</span><em>{t('Tư vấn viên: An')}</em></div></div>
        <div className="m-kcol"><p><i style={{ background: 'var(--kk-chart-7)' }} />{t('Đã nộp hồ sơ')}</p>
          <div className="m-kcard">Đỗ Gia Bảo<span>{t('Công nghệ thông tin')}</span></div></div>
      </div>
      {assign && (
        <div className="m-float m-assign">
          <div className="m-aphead"><span className="m-coic sm edu"><Icon name="users" size={15} /></span><div><p>{t('Phân công tư vấn viên')}</p><span>{t('Trần Khánh Linh · Quản trị kinh doanh')}</span></div></div>
          <div className="m-aprow sel"><b className="m-av">A</b><div><p>Nguyễn Thu An</p><span>{t('6 thí sinh đang tư vấn')}</span></div><Icon name="check" size={14} /></div>
          <div className="m-aprow"><b className="m-av muted">H</b><div><p>Vũ Minh Hà</p><span>{t('9 thí sinh đang tư vấn')}</span></div></div>
          <p className="m-lock"><Icon name="lock" size={12} /> {t('Gợi ý theo khối lượng; trưởng nhóm xác nhận')}</p>
        </div>
      )}
    </ProductWindow>
  );
}
