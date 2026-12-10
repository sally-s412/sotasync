/**
 * Brand-led access layout for Production screens (login, recovery, invitation, workspace, onboarding).
 * Desktop: asymmetric split — brand story + product preview on the left, task on the right.
 * Tablet: brand band on top, task card overlapping it. Mobile: compact brand header, task first.
 * The preview is built from real SotaSync UI patterns with synthetic sample data — no customer data,
 * no testimonials, no metrics.
 */
import { useId, useState, type ReactNode } from 'react';
import { Logo } from '../design-system/Logo';
import { useTheme } from '../design-system/theme';
import { useI18n } from '../i18n';
import './access.css';

export type Story = 'signin' | 'recover' | 'invite' | 'workspace' | 'onboarding';

const STORY: Record<Story, { eyebrow: string; title: string; body: string; points: string[] }> = {
  signin: {
    eyebrow: 'CRM · Bán hàng · Chăm sóc khách hàng',
    title: 'Từ lead đầu tiên đến đơn hàng, trong một không gian làm việc.',
    body: 'SotaSync kết nối đội kinh doanh, người phê duyệt và bộ phận chăm sóc khách hàng trên cùng một nguồn dữ liệu.',
    points: ['Mỗi thành viên làm việc theo đúng vai trò của mình', 'Chỉ bật những phân hệ doanh nghiệp cần', 'Phiên đăng nhập có thời hạn để bảo vệ dữ liệu'],
  },
  recover: {
    eyebrow: 'Bảo mật tài khoản',
    title: 'Lấy lại quyền truy cập, an toàn và nhanh chóng.',
    body: 'Liên kết đặt lại mật khẩu chỉ dùng được một lần và hết hạn sau 30 phút.',
    points: ['Không chuyển tiếp liên kết cho người khác', 'Dùng mật khẩu từ 10 ký tự, khó đoán', 'Sau khi đổi, hãy đăng nhập lại bằng mật khẩu mới'],
  },
  invite: {
    eyebrow: 'Lời mời tham gia',
    title: 'Đồng nghiệp đang chờ bạn trên SotaSync.',
    body: 'Tham gia để cùng theo dõi khách hàng, báo giá và yêu cầu hỗ trợ trong một nơi.',
    points: ['Quyền truy cập theo vai trò được giao', 'Chỉ thấy dữ liệu của doanh nghiệp đã mời bạn', 'Có thể rời khỏi hoặc chuyển không gian làm việc bất cứ lúc nào'],
  },
  workspace: {
    eyebrow: 'Không gian làm việc',
    title: 'Mỗi doanh nghiệp, một không gian làm việc riêng.',
    body: 'Thành viên, phân hệ và dữ liệu được quản lý riêng cho từng không gian. Bạn có thể chuyển đổi bất cứ lúc nào.',
    points: ['Vai trò của bạn có thể khác nhau ở mỗi nơi', 'Chuyển đổi nhanh từ thanh trên cùng', 'Tạo không gian mới cho doanh nghiệp của bạn'],
  },
  onboarding: { eyebrow: '', title: '', body: '', points: [] },
};

export function PrefsToggles() {
  const { theme, toggle } = useTheme();
  const { lang, setLang, t } = useI18n();
  return (
    <div className="prefs">
      <button className="top-icon" aria-label={lang === 'vi' ? 'Switch to English' : 'Chuyển sang tiếng Việt'} onClick={() => setLang(lang === 'vi' ? 'en' : 'vi')}><b style={{ fontSize: 12 }}>{lang === 'vi' ? 'EN' : 'VI'}</b></button>
      <button className="top-icon" aria-label={t(theme === 'light' ? 'Giao diện tối' : 'Giao diện sáng')} onClick={toggle}>
        {theme === 'light'
          ? <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z" /></svg>
          : <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" /></svg>}
      </button>
    </div>
  );
}

function Check() {
  return <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>;
}
export function LockIcon({ size = 16 }: { size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden><rect x="4.5" y="10.5" width="15" height="10" rx="2.5" /><path d="M8 10.5V7.5a4 4 0 0 1 8 0v3" /></svg>;
}

/** Original product preview: CRM pipeline, quotation approval and order — synthetic sample data. */
export function ProductPreview({ kind = 'pipeline' }: { kind?: 'pipeline' | 'recover' | 'workspace' }) {
  const { t } = useI18n();
  if (kind === 'recover') return (
    <div className="ax-preview ax-recover" aria-hidden>
      {['Nhập email đăng nhập', 'Mở liên kết trong email', 'Đặt mật khẩu mới'].map((s, i) => (
        <div key={s} className="ax-pv-card ax-rise" style={{ animationDelay: `${120 + i * 120}ms` }}>
          <span className="ax-num">{i + 1}</span><b>{t(s)}</b>
        </div>
      ))}
      <div className="ax-pv-lock ax-rise" style={{ animationDelay: '520ms' }}><LockIcon size={28} /></div>
    </div>
  );
  if (kind === 'workspace') return (
    <div className="ax-preview ax-wsstack" aria-hidden>
      {[['S', 'Sao Mai Trading', 'Chủ sở hữu', 'CRM · Bán hàng'], ['H', 'Hạ Long Logistics', 'Kinh doanh', 'CRM'], ['Đ', 'Đà Nẵng Office', 'Chỉ xem', 'Chăm sóc khách hàng']].map(([m, n, r, mods], i) => (
        <div key={n} className="ax-pv-card ax-ws ax-rise" style={{ animationDelay: `${120 + i * 120}ms` }}>
          <span className={`ax-mono m${i}`}>{m}</span>
          <span className="ax-ws-meta"><b>{n}</b><small>{t(r)} · {t(mods)}</small></span>
        </div>
      ))}
    </div>
  );
  const cols: [string, [string, string][]][] = [
    ['Mới', [['Minh Phát Co.', '45 tr ₫'], ['An Khang Foods', '18 tr ₫']]],
    ['Đã liên hệ', [['Hòa Bình Logistics', '120 tr ₫']]],
    ['Báo giá', [['Sông Hàn Retail', '86 tr ₫']]],
  ];
  return (
    <div className="ax-preview" aria-hidden>
      <div className="ax-window ax-rise">
        <div className="ax-win-bar"><i /><i /><i /><span>{t('CRM · Lead')}</span></div>
        <div className="ax-board">
          {cols.map(([c, cards]) => (
            <div key={c} className="ax-col">
              <small>{t(c)}</small>
              {cards.map(([n, v]) => <div key={n} className="ax-lead"><b>{n}</b><span>{t(v)}</span></div>)}
            </div>
          ))}
        </div>
      </div>
      <div className="ax-float ax-approve ax-rise" style={{ animationDelay: '380ms' }}>
        <span className="ax-dot warn" /><div><b>{t('Báo giá BG-0142')}</b><small>{t('Chờ phê duyệt · 86 tr ₫')}</small></div>
      </div>
      <div className="ax-float ax-order ax-rise" style={{ animationDelay: '620ms' }}>
        <span className="ax-dot ok"><Check /></span><div><b>{t('Đã tạo đơn hàng')}</b><small>{t('Sau khi khách hàng chấp nhận')}</small></div>
      </div>
    </div>
  );
}

function BrandPanel({ story, side }: { story: Story; side?: ReactNode }) {
  const { t } = useI18n();
  const s = STORY[story];
  return (
    <aside className="ax-brand" aria-label="SotaSync">
      <div className="ax-brand-inner">
        <Logo variant="horizontal" tone="dark" />
        {side ?? (
          <div className="ax-story">
            <p className="ax-eyebrow">{t(s.eyebrow)}</p>
            <h2>{t(s.title)}</h2>
            <p className="ax-body">{t(s.body)}</p>
            <ul className="ax-points">{s.points.map((p) => <li key={p}><span><Check /></span>{t(p)}</li>)}</ul>
          </div>
        )}
        {!side && <ProductPreview kind={story === 'recover' ? 'recover' : story === 'workspace' ? 'workspace' : 'pipeline'} />}
      </div>
    </aside>
  );
}

export function AuthLayout({ story, title, sub, children, wide, side, footer = true }: { story: Story; title: string; sub?: ReactNode; children: ReactNode; wide?: boolean; side?: ReactNode; footer?: boolean }) {
  const { theme } = useTheme();
  const { t } = useI18n();
  return (
    <div className={`ax ${wide ? 'ax-wide' : ''}`} data-story={story}>
      <BrandPanel story={story} side={side} />
      <main className="ax-main">
        <header className="ax-top">
          <span className="ax-top-logo"><Logo variant="horizontal" tone={theme === 'dark' ? 'dark' : 'light'} /></span>
          <PrefsToggles />
        </header>
        <div className="ax-task">
          <div className="ax-head">
            <h1 tabIndex={-1}>{t(title)}</h1>
            {sub && <p className="ax-sub">{typeof sub === 'string' ? t(sub) : sub}</p>}
          </div>
          {children}
        </div>
        {footer && <p className="ax-foot"><LockIcon size={14} />{t('Phiên đăng nhập có thời hạn. Khi hết hạn, bạn sẽ được yêu cầu đăng nhập lại.')}</p>}
      </main>
    </div>
  );
}

export function TextField({ id, label, type = 'text', value, onChange, error, autoComplete, hint, autoFocus, placeholder, inputMode, maxLength }: { id: string; label: string; type?: string; value: string; onChange: (v: string) => void; error?: string; autoComplete?: string; hint?: string; autoFocus?: boolean; placeholder?: string; inputMode?: 'email' | 'text'; maxLength?: number }) {
  const { t } = useI18n();
  return (
    <div className={`ax-field ${error ? 'err' : ''}`}>
      <label htmlFor={id}>{t(label)}</label>
      <input id={id} type={type} value={value} autoComplete={autoComplete} autoFocus={autoFocus} placeholder={placeholder ? t(placeholder) : undefined} inputMode={inputMode} maxLength={maxLength}
        aria-invalid={!!error} aria-describedby={error ? `${id}-err` : hint ? `${id}-hint` : undefined} onChange={(e) => onChange(e.target.value)} />
      {error ? <span className="ax-err" id={`${id}-err`}>{t(error)}</span> : hint && <span className="ax-hint" id={`${id}-hint`}>{t(hint)}</span>}
    </div>
  );
}

export function PasswordField(p: { id: string; label: string; value: string; onChange: (v: string) => void; error?: string; autoComplete: string; hint?: string; autoFocus?: boolean }) {
  const { t } = useI18n();
  const [show, setShow] = useState(false);
  return (
    <div className={`ax-field ${p.error ? 'err' : ''}`}>
      <label htmlFor={p.id}>{t(p.label)}</label>
      <div className="ax-pw">
        <input id={p.id} type={show ? 'text' : 'password'} value={p.value} autoComplete={p.autoComplete} autoFocus={p.autoFocus} spellCheck={false}
          aria-invalid={!!p.error} aria-describedby={p.error ? `${p.id}-err` : p.hint ? `${p.id}-hint` : undefined} onChange={(e) => p.onChange(e.target.value)} />
        <button type="button" className="ax-eye" aria-pressed={show} aria-controls={p.id} aria-label={t(show ? 'Ẩn mật khẩu' : 'Hiện mật khẩu')} onClick={() => setShow((x) => !x)}>
          {show
            ? <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden><path d="M3 3l18 18M10.6 6.1A9.6 9.6 0 0 1 12 6c5 0 8.5 4.2 9.5 6-.4.8-1.3 2-2.5 3.2M6.6 7.6C4.7 8.9 3.2 10.7 2.5 12c1 1.8 4.5 6 9.5 6 1.6 0 3-.4 4.3-1.1M9.9 9.9a3 3 0 0 0 4.2 4.2" /></svg>
            : <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden><path d="M2.5 12C3.5 10.2 7 6 12 6s8.5 4.2 9.5 6c-1 1.8-4.5 6-9.5 6s-8.5-4.2-9.5-6z" /><circle cx="12" cy="12" r="3" /></svg>}
        </button>
      </div>
      {p.error ? <span className="ax-err" id={`${p.id}-err`}>{t(p.error)}</span> : p.hint && <span className="ax-hint" id={`${p.id}-hint`}>{t(p.hint)}</span>}
    </div>
  );
}

/** Primary submit with an inline spinner; label stays readable for screen readers. */
export function SubmitBtn({ busy, label, busyLabel, kind = 'primary', onClick, type = 'submit' }: { busy?: boolean; label: string; busyLabel: string; kind?: 'primary' | 'secondary' | 'ghost'; onClick?: () => void; type?: 'submit' | 'button' }) {
  const { t } = useI18n();
  return (
    <button type={type} className={`ax-btn ${kind}`} disabled={busy} aria-busy={busy || undefined} onClick={onClick}>
      {busy && <span className="ax-spin" aria-hidden />}{t(busy ? busyLabel : label)}
    </button>
  );
}

export function Notice({ tone, title, children, state, role = 'status' }: { tone: 'info' | 'warning' | 'success' | 'danger'; title?: string; children?: ReactNode; state?: string; role?: 'status' | 'alert' }) {
  const { t } = useI18n();
  const id = useId();
  return (
    <div className={`ax-notice ${tone}`} role={role} data-state={state} aria-labelledby={title ? id : undefined}>
      <span className="ax-notice-ic" aria-hidden>{tone === 'success' ? <Check /> : tone === 'info' ? 'i' : '!'}</span>
      <div>{title && <b id={id}>{t(title)}</b>}{children}</div>
    </div>
  );
}

const HUES = ['m0', 'm1', 'm2', 'm3'];
export function Monogram({ name, size = 'md' }: { name: string; size?: 'md' | 'lg' }) {
  let h = 0; for (const c of name) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return <span className={`ax-mono ${HUES[h % HUES.length]}${size === 'lg' ? ' ax-mono-lg' : ''}`} aria-hidden>{name.trim().charAt(0).toUpperCase() || '·'}</span>;
}
