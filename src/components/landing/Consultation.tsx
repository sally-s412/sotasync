import { session } from '../../lib/storage';
import { useRef, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { Icon } from '../../design-system/Icon';
import { useI18n } from '../../i18n';
import { AudienceSwitch, type Audience } from './Hero';
import consultGlow from '../../assets/bg/consult-glow.svg';

const INTERESTS = ['SotaSync for Business', 'SotaSync for Education', 'CRM & Sales Management', 'ERP & Business Operations', 'AI & Workflow Automation', 'Tư vấn giải pháp tổng thể', 'Khác'];
type Field = 'fullName' | 'org' | 'email' | 'phone' | 'interest' | 'consent';
type Status = 'idle' | 'submitting' | 'success' | 'error' | 'duplicate' | 'unavailable';
/** Lead-intake endpoint (POST JSON). Until it is configured the form never claims a request was received. */
const ENDPOINT = import.meta.env.VITE_CONSULT_ENDPOINT as string | undefined;

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const PHONE_RE = /^(0\d{9}|\+84\d{9})$/;

/**
 * Figma 400:23672 — 08 · Consultation (inline #demo-booking) + states C01–C12.
 * Submits to VITE_CONSULT_ENDPOINT. Without it, the form shows an honest "not available" state.
 * Submitting the same email twice in one session shows the duplicate state.
 */
export function Consultation({ audience, setAudience }: { audience: Audience; setAudience: (a: Audience) => void }) {
  const { t } = useI18n();
  const nav = useNavigate();
  const [v, setV] = useState({ fullName: '', org: '', email: '', phone: '', msg: '', time: '' });
  const [interest, setInterest] = useState<string[]>(['SotaSync for Business']);
  const [consent, setConsent] = useState(false);
  const [errors, setErrors] = useState<Partial<Record<Field, string>>>({});
  const [status, setStatus] = useState<Status>('idle');
  const [reqId, setReqId] = useState('');
  const formRef = useRef<HTMLFormElement>(null);

  const switchAud = (a: Audience) => {
    setAudience(a);
    const tag = a === 'business' ? 'SotaSync for Business' : 'SotaSync for Education';
    setInterest((cur) => (cur.includes(tag) ? cur : [tag, ...cur.filter((x) => !x.startsWith('SotaSync for'))]));
  };

  const validate = () => {
    const e: Partial<Record<Field, string>> = {};
    if (!v.fullName.trim()) e.fullName = t('cs.err.fullName');
    if (!v.org.trim()) e.org = t('cs.err.org');
    if (!v.email.trim()) e.email = t('cs.err.email');
    else if (!EMAIL_RE.test(v.email.trim())) e.email = t('cs.err.emailFormat');
    const phone = v.phone.replace(/[\s.-]/g, '');
    if (!phone) e.phone = t('cs.err.phone');
    else if (!PHONE_RE.test(phone)) e.phone = t('cs.err.phoneFormat');
    if (!interest.length) e.interest = t('cs.err.interest');
    if (!consent) e.consent = t('cs.err.consent');
    return e;
  };

  const submit = async (ev: FormEvent) => {
    ev.preventDefault();
    if (status === 'submitting') return; // double-submit lock
    const e = validate();
    setErrors(e);
    const first = Object.keys(e)[0];
    if (first) {
      (formRef.current?.querySelector(`[data-field="${first}"]`) as HTMLElement | null)?.focus();
      return;
    }
    const email = v.email.trim().toLowerCase();
    const sent: string[] = JSON.parse(session.get('ss-consult') || '[]');
    if (sent.includes(email)) return setStatus('duplicate');
    if (!ENDPOINT) return setStatus('unavailable');
    setStatus('submitting');
    try {
      const res = await fetch(ENDPOINT, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...v, email, interest, consent, audience, source: 'landing' }) });
      if (!res.ok) throw new Error(String(res.status));
      const body = await res.json().catch(() => ({}));
      session.set('ss-consult', JSON.stringify([...sent, email]));
      setReqId(typeof body.id === 'string' ? body.id : '');
      setStatus('success');
    } catch {
      setStatus('error');
    }
  };

  const field = (name: 'fullName' | 'org' | 'email' | 'phone', label: string, ph: string, type = 'text', auto?: string) => (
    <div className={`cs-field ${errors[name] ? 'err' : ''}`}>
      <label htmlFor={`cs-${name}`}>{t(label)}</label>
      <input
        id={`cs-${name}`}
        data-field={name}
        type={type}
        autoComplete={auto}
        placeholder={t(ph)}
        value={v[name]}
        aria-invalid={!!errors[name]}
        aria-describedby={errors[name] ? `cs-${name}-err` : undefined}
        disabled={status === 'submitting'}
        onChange={(e) => {
          setV({ ...v, [name]: e.target.value });
          if (errors[name]) setErrors({ ...errors, [name]: undefined });
        }}
      />
      {errors[name] && <p className="cs-err" id={`cs-${name}-err`}><Icon name="x" size={12} />{errors[name]}</p>}
    </div>
  );

  const errCount = Object.values(errors).filter(Boolean).length;

  return (
    <section className="cs" id="demo-booking">
      <img src={consultGlow} alt="" className="cs-glow" aria-hidden />
      <div className="cs-inner">
        <div className="cs-left">
          <p className="cs-eyebrow">{t('TƯ VẤN GIẢI PHÁP')}</p>
          <h2 className="cs-title">{t('Trao đổi với đội ngũ SotaSync về quy trình của bạn.')}</h2>
          <p className="cs-body">{t('Một buổi trao đổi để hiểu nhu cầu, chọn module phù hợp và xem SotaSync chạy trên kịch bản gần với doanh nghiệp hoặc tổ chức của bạn.')}</p>
          <p className="cs-after">{t('Sau khi bạn gửi yêu cầu')}</p>
          <ol className="cs-steps">
            {['Đội ngũ SotaSync liên hệ để tìm hiểu nhu cầu.', 'Đề xuất kịch bản demo Business hoặc Education phù hợp.', 'Lịch demo được xác nhận riêng với bạn — biểu mẫu này chưa phải lịch hẹn.'].map((s, i) => (
              <li key={s}><span>{i + 1}</span>{t(s)}</li>
            ))}
          </ol>
          <hr />
          <p className="cs-after">{t('Muốn xem ngay?')}</p>
          <button className="cs-now" onClick={() => nav('/demo')}>{t('Khám phá bản demo — tự trải nghiệm, không cần gửi biểu mẫu →')}</button>
        </div>

        <div className="cs-card">
          {status === 'success' || status === 'duplicate' ? (
            <div className="cs-done" role="status">
              <span className={`cs-doneic ${status}`}><Icon name={status === 'success' ? 'check' : 'clock'} size={28} /></span>
              <h3>{t(status === 'success' ? 'cs.ok.title' : 'cs.dup.title')}</h3>
              <p>{status === 'success' ? <>{t('cs.ok.body')}{reqId && <> {t('Mã yêu cầu:')} <b>{reqId}</b>.</>}</> : t('cs.dup.body')}</p>
              <p className="cs-foot">{t('Đây là yêu cầu tư vấn, chưa phải lịch hẹn đã xác nhận. Trường có dấu * là bắt buộc.').split('.')[0]}.</p>
              <div className="cs-donebtns">
                <button className="btn-solid" onClick={() => nav('/demo')}>{t('Khám phá bản demo')} <Icon name="arrow-right" size={16} /></button>
                <button className="btn-ghost" onClick={() => { setStatus('idle'); setV({ fullName: '', org: '', email: '', phone: '', msg: '', time: '' }); setConsent(false); }}>{t('cs.ok.again')}</button>
              </div>
            </div>
          ) : (
            <form ref={formRef} onSubmit={submit} noValidate aria-busy={status === 'submitting'}>
              <div className="cs-audrow">
                <span>{t('Bạn quan tâm cho')}</span>
                <AudienceSwitch value={audience} onChange={switchAud} />
              </div>
              <h3 className="cs-ftitle">{t('Đặt lịch demo & tư vấn giải pháp')}</h3>
              <p className="cs-fsub">{t('Để lại thông tin để đội ngũ SotaSync liên hệ, tìm hiểu nhu cầu và sắp xếp buổi demo phù hợp với doanh nghiệp hoặc tổ chức của bạn.')}</p>
              {errCount > 0 && <p className="cs-alert" role="alert"><Icon name="x" size={14} />{t('cs.err.summary')} ({errCount})</p>}
              {status === 'unavailable' && (
                <p className="cs-alert" role="alert"><Icon name="clock" size={14} />{t('Biểu mẫu trực tuyến tạm thời chưa nhận yêu cầu. Thông tin của bạn chưa được gửi đi — bạn có thể khám phá bản demo trong lúc chờ.')}</p>
              )}
              {status === 'error' && (
                <p className="cs-alert" role="alert"><Icon name="x" size={14} />{t('cs.err.network')}</p>
              )}
              <div className="cs-row">
                {field('fullName', 'Họ và tên *', 'Nguyễn Văn A', 'text', 'name')}
                {field('org', 'Tên doanh nghiệp / tổ chức *', 'Công ty / trường / trung tâm', 'text', 'organization')}
              </div>
              <div className="cs-row">
                {field('email', 'Email công việc *', 'ten@congty.vn', 'email', 'email')}
                {field('phone', 'Số điện thoại *', '0912 345 678', 'tel', 'tel')}
              </div>
              <fieldset className={`cs-field ${errors.interest ? 'err' : ''}`}>
                <legend>{t('Giải pháp quan tâm *')} <span>{t('· chọn một hoặc nhiều')}</span></legend>
                <div className="cs-chips" data-field="interest" tabIndex={-1}>
                  {INTERESTS.map((x) => {
                    const on = interest.includes(x);
                    return (
                      <button type="button" key={x} aria-pressed={on} className={on ? 'on' : ''} disabled={status === 'submitting'}
                        onClick={() => { setInterest(on ? interest.filter((y) => y !== x) : [...interest, x]); setErrors({ ...errors, interest: undefined }); }}>
                        {on && <Icon name="check" size={16} />}{t(x)}
                      </button>
                    );
                  })}
                </div>
                {errors.interest && <p className="cs-err"><Icon name="x" size={12} />{errors.interest}</p>}
              </fieldset>
              <div className="cs-field">
                <label htmlFor="cs-msg">{t('Nhu cầu cụ thể')}</label>
                <textarea id="cs-msg" maxLength={1000} rows={3} placeholder={t('Mô tả ngắn quy trình hoặc vấn đề bạn muốn giải quyết (không bắt buộc)')} value={v.msg} disabled={status === 'submitting'} onChange={(e) => setV({ ...v, msg: e.target.value })} />
                <p className="cs-hint">{t('Tối đa 1.000 ký tự')} · {v.msg.length}/1000</p>
              </div>
              <div className="cs-field">
                <label htmlFor="cs-time">{t('Thời gian liên hệ mong muốn')}</label>
                <input id="cs-time" placeholder={t('Ví dụ: sáng thứ 3–5, 9:00–11:00 (không bắt buộc)')} value={v.time} disabled={status === 'submitting'} onChange={(e) => setV({ ...v, time: e.target.value })} />
              </div>
              <div className={`cs-consent ${errors.consent ? 'err' : ''}`}>
                <input id="cs-consent" data-field="consent" type="checkbox" checked={consent} disabled={status === 'submitting'} aria-invalid={!!errors.consent}
                  onChange={(e) => { setConsent(e.target.checked); setErrors({ ...errors, consent: undefined }); }} />
                <label htmlFor="cs-consent">
                  {t('Tôi đồng ý để SotaSync sử dụng thông tin đã cung cấp nhằm liên hệ và tư vấn về sản phẩm, theo ')}
                  <a href="#demo-booking" onClick={(e) => e.preventDefault()}>{t('Chính sách quyền riêng tư')}</a>.
                </label>
              </div>
              {errors.consent && <p className="cs-err"><Icon name="x" size={12} />{errors.consent}</p>}
              <button type="submit" className="cs-submit" disabled={status === 'submitting'}>
                {status === 'submitting' ? <><span className="spin" />{t('cs.submitting')}</> : status === 'error' ? <>{t('cs.retry')} <Icon name="arrow-right" size={18} /></> : <>{t('Gửi yêu cầu tư vấn')} <Icon name="arrow-right" size={18} /></>}
              </button>
              <p className="cs-foot">{t('Đây là yêu cầu tư vấn, chưa phải lịch hẹn đã xác nhận. Trường có dấu * là bắt buộc.')}</p>
            </form>
          )}
        </div>
      </div>
    </section>
  );
}
