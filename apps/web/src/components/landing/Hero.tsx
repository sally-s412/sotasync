import { useNavigate } from 'react-router-dom';
import { Icon } from '../../design-system/Icon';
import { useI18n } from '../../i18n';
import { ApprovalCard, C360Mock, SentToast, AdmissionsDashMock } from './Mocks';
import heroDots from '../../assets/bg/hero-dots.svg';
import glowAzure from '../../assets/bg/hero-glow-azure.svg';
import glowTopLeft from '../../assets/bg/hero-glow-topleft.svg';

export type Audience = 'business' | 'education';

export function AudienceSwitch({ value, onChange, tone = 'light' }: { value: Audience; onChange: (a: Audience) => void; tone?: 'light' | 'dark' }) {
  const { t } = useI18n();
  return (
    <div className={`aud ${tone}`} role="tablist" aria-label={t('Chọn lĩnh vực của bạn')}>
      {(['business', 'education'] as const).map((a) => (
        <button key={a} role="tab" aria-selected={value === a} className={value === a ? `on ${a}` : ''} onClick={() => onChange(a)}>
          <Icon name={a === 'business' ? 'building' : 'graduation'} size={18} />
          {t(a === 'business' ? 'Business' : 'Education')}
        </button>
      ))}
    </div>
  );
}

/** Figma 400:23094 — "01 · Header + Hero (Business / Education)". */
export function Hero({ audience, setAudience, onContact }: { audience: Audience; setAudience: (a: Audience) => void; onContact: () => void }) {
  const { t } = useI18n();
  const nav = useNavigate();
  const biz = audience === 'business';
  const chips = biz
    ? ['Customer 360', 'Báo giá & phê duyệt', 'Công nợ', 'Ticket & SLA', 'AI soạn nháp']
    : ['ex.e1', 'ex.e2', 'ex.e5', 'AI soạn nháp'];
  return (
    <section className="hero" id="top">
      <div className="hero-bg" aria-hidden>
        <img src={glowTopLeft} alt="" className="hero-glow tl" />
        <img src={glowAzure} alt="" className="hero-glow az" />
        <img src={heroDots} alt="" className="hero-dots" />
        <div className="hero-lift" />
      </div>
      <div className="hero-inner">
        <div className="hero-copy">
          <span className="hero-eyebrow">Connected Intelligence</span>
          <h1 className="hero-title">
            <span>{t('Mọi hoạt động.')}</span>
            <span className="grad">{t('Một nhịp vận hành.')}</span>
          </h1>
          <p className="hero-body">{t('Một nền tảng hợp nhất — mỗi lĩnh vực một cách vận hành riêng.')}</p>
          <p className="hero-pick">{t('Chọn lĩnh vực của bạn')}</p>
          <AudienceSwitch value={audience} onChange={setAudience} tone="dark" />
          <div className="hero-panel" aria-live="polite">
            <p className="hero-panel-t">{biz ? t('Từ lead đến dòng tiền: bán hàng, báo giá, công nợ và chăm sóc khách hàng trên một luồng.') : t('hero.edu.panel')}</p>
            <ul className="hero-chips">
              {chips.map((c) => <li key={c}><Icon name="check" size={13} />{t(c)}</li>)}
            </ul>
            <div className="hero-ctas">
              <button className="btn-white" onClick={() => nav(`/demo?go=${audience}`)}>{t('Khám phá bản demo')} <Icon name="arrow-right" size={16} /></button>
              <button className="btn-outline-inv" onClick={onContact}>{t('Đặt lịch demo')}</button>
            </div>
            <p className="hero-status"><i className={biz ? 'demo' : 'preview'} />{biz ? t('SotaSync Business · Lead → Cash → Care') : t('hero.edu.status')}</p>
          </div>
        </div>
        <div className="hero-stage" aria-label={t('Hồ sơ khách hàng')}>
          <div className="hero-halo" aria-hidden />
          <div className="hero-card">{biz ? <C360Mock /> : <AdmissionsDashMock />}</div>
          {biz && <ApprovalCard />}
          {biz && <SentToast />}
        </div>
      </div>
      <button className="hero-scroll" onClick={() => document.getElementById('explorer')?.scrollIntoView({ behavior: 'smooth' })}>
        {t('Khám phá sản phẩm bên dưới')} <Icon name="chevron-down" size={14} />
      </button>
    </section>
  );
}
