/**
 * Organization onboarding (gap matrix A5): 1 organization → 2 modules → 3 invite team (skippable).
 * Progress is kept in sessionStorage so a reload resumes the same step, and the workspace is created once
 * (request key reused on retry), so a double click or a refresh never creates two workspaces.
 */
import { useEffect, useState, type FormEvent } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { useI18n } from '../i18n';
import { Btn } from '../components/ui/primitives';
import { session } from '../lib/storage';
import { sessionPort } from '../services/data';
import { clearCache } from '../services/data/hooks';
import { newRequestKey } from '../services/data/http/client';
import { ApiError, errorMessage } from '../services/data/errors';
import { MODULE_KEYS, type MemberRole, type ModuleKey } from '../services/data/ports';
import { AuthFrame, ROLE_LABEL } from './AuthPages';
import { useSession } from './ApiShell';
import { MODULE_INFO } from './modules';

const KEY = 'ss-onboarding';
interface Draft { step: 1 | 2 | 3; name: string; requestKey: string; workspaceId?: string; modules: ModuleKey[]; invites: { email: string; role: MemberRole }[] }
const fresh = (): Draft => ({ step: 1, name: '', requestKey: newRequestKey(), modules: ['crm', 'sales'], invites: [] });
const read = (): Draft => { try { return (JSON.parse(session.get(KEY) ?? 'null') as Draft | null) ?? fresh(); } catch { return fresh(); } };
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const INVITE_ROLES: MemberRole[] = ['admin', 'sales', 'approver', 'finance', 'support', 'viewer'];

export function OnboardingPage() {
  const s = useSession();
  const nav = useNavigate();
  const { t } = useI18n();
  const [d, setD] = useState<Draft>(read);
  const [err, setErr] = useState('');
  const [fe, setFe] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<MemberRole>('sales');
  useEffect(() => { session.set(KEY, JSON.stringify(d)); }, [d]);
  if (!s) return <Navigate to="/login?next=/onboarding" replace />;
  const patch = (p: Partial<Draft>) => setD((x) => ({ ...x, ...p }));

  const step1 = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    const n = d.name.trim();
    if (n.length < 2 || n.length > 100) { setFe({ name: 'Tên tổ chức cần từ 2 đến 100 ký tự.' }); return; }
    setBusy(true); setErr(''); setFe({});
    try { const w = await sessionPort.createWorkspace(n, d.requestKey); patch({ workspaceId: w.id, step: 2 }); }
    catch (x) { if (x instanceof ApiError) setFe(x.fields); setErr(errorMessage(x)); }
    finally { setBusy(false); }
  };
  const step2 = async () => {
    if (busy || !d.workspaceId) return;
    if (!d.modules.length) { setErr('Chọn ít nhất một phân hệ.'); return; }
    setBusy(true); setErr('');
    try { await sessionPort.setModules(d.workspaceId, d.modules); patch({ step: 3 }); }
    catch (x) { setErr(errorMessage(x)); } finally { setBusy(false); }
  };
  const addInvite = async (e: FormEvent) => {
    e.preventDefault();
    if (busy || !d.workspaceId) return;
    const m = email.trim().toLowerCase();
    if (!EMAIL.test(m)) { setFe({ email: 'Email không hợp lệ.' }); return; }
    if (m === s.email?.toLowerCase() || d.invites.some((i) => i.email === m)) { setFe({ email: 'Email này đã có trong danh sách.' }); return; }
    setBusy(true); setErr(''); setFe({});
    try { await sessionPort.invite(d.workspaceId, m, role); patch({ invites: [...d.invites, { email: m, role }] }); setEmail(''); }
    catch (x) { if (x instanceof ApiError) setFe(x.fields); setErr(errorMessage(x)); }
    finally { setBusy(false); }
  };
  const finish = async () => {
    if (busy || !d.workspaceId) return;
    setBusy(true); setErr('');
    try { await sessionPort.select(d.workspaceId); session.remove(KEY); clearCache(); nav('/app', { replace: true }); }
    catch (x) { setErr(errorMessage(x)); setBusy(false); }
  };

  const steps = ['Tổ chức', 'Phân hệ', 'Mời thành viên'];
  return (
    <AuthFrame title="Thiết lập không gian làm việc" wide>
      <ol className="steps" aria-label={t('Các bước thiết lập')}>
        {steps.map((x, i) => <li key={x} className={i + 1 === d.step ? 'on' : i + 1 < d.step ? 'done' : ''} aria-current={i + 1 === d.step ? 'step' : undefined}><span>{i + 1}</span>{t(x)}</li>)}
      </ol>
      {err && <p className="form-err" role="alert">{t(err)}</p>}

      {d.step === 1 && (
        <form className="stack" style={{ gap: 14 }} onSubmit={step1} noValidate data-step="1">
          <div className="field">
            <label htmlFor="ob-name">{t('Tên tổ chức')}</label>
            <input id="ob-name" value={d.name} onChange={(e) => patch({ name: e.target.value })} autoFocus aria-invalid={!!fe.name} maxLength={100} />
            {fe.name ? <span className="field-err">{t(fe.name)}</span> : <span className="note">{t('Tên hiển thị cho mọi thành viên. Có thể đổi sau trong Quản trị.')}</span>}
          </div>
          <p className="note">{t('Bạn sẽ là Chủ sở hữu của không gian làm việc này.')}</p>
          <Btn kind="primary" type="submit" disabled={busy}>{t(busy ? 'Đang tạo…' : 'Tiếp tục')}</Btn>
        </form>
      )}

      {d.step === 2 && (
        <div className="stack" style={{ gap: 14 }} data-step="2">
          <p className="note">{t('Chọn các phân hệ cần dùng. Bạn có thể bật hoặc tắt sau trong Quản trị → Phân hệ.')}</p>
          <fieldset className="module-list">
            <legend className="sr-only">{t('Phân hệ')}</legend>
            {MODULE_KEYS.map((k) => (
              <label key={k} className={`module-opt ${d.modules.includes(k) ? 'on' : ''}`}>
                <input type="checkbox" checked={d.modules.includes(k)} onChange={(e) => patch({ modules: e.target.checked ? [...d.modules, k] : d.modules.filter((m) => m !== k) })} />
                <span><b>{t(MODULE_INFO[k].label)}</b><small>{t(MODULE_INFO[k].desc)}</small></span>
              </label>
            ))}
          </fieldset>
          <Btn kind="primary" onClick={step2} disabled={busy}>{t(busy ? 'Đang lưu…' : 'Tiếp tục')}</Btn>
        </div>
      )}

      {d.step === 3 && (
        <div className="stack" style={{ gap: 14 }} data-step="3">
          <p className="note">{t('Mời đồng nghiệp bằng email công việc. Bạn có thể bỏ qua bước này và mời sau.')}</p>
          <form className="invite-row" onSubmit={addInvite} noValidate>
            <div className="field" style={{ flex: 1 }}>
              <label htmlFor="ob-email">{t('Email')}</label>
              <input id="ob-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} aria-invalid={!!fe.email} />
              {fe.email && <span className="field-err">{t(fe.email)}</span>}
            </div>
            <div className="field">
              <label htmlFor="ob-role">{t('Vai trò')}</label>
              <select id="ob-role" value={role} onChange={(e) => setRole(e.target.value as MemberRole)}>{INVITE_ROLES.map((r) => <option key={r} value={r}>{t(ROLE_LABEL[r])}</option>)}</select>
            </div>
            <Btn type="submit" disabled={busy}>{t('Thêm')}</Btn>
          </form>
          {d.invites.length > 0 && (
            <ul className="invite-list" aria-label={t('Đã thêm')}>
              {d.invites.map((i) => <li key={i.email}><span>{i.email}</span><small>{t(ROLE_LABEL[i.role])}</small></li>)}
            </ul>
          )}
          <div className="row" style={{ justifyContent: 'space-between' }}>
            <Btn kind="ghost" onClick={finish} disabled={busy}>{t('Bỏ qua')}</Btn>
            <Btn kind="primary" onClick={finish} disabled={busy}>{t(busy ? 'Đang mở…' : 'Hoàn tất và vào không gian làm việc')}</Btn>
          </div>
        </div>
      )}
    </AuthFrame>
  );
}
