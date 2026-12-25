/**
 * Organization onboarding (gap matrix A5): 1 workspace → 2 modules → 3 invite team (skippable) → welcome.
 * Progress is kept in sessionStorage so a reload resumes the same step, and the workspace is created once
 * (request key reused on retry), so a double click or a refresh never creates two workspaces.
 * The left rail answers "where am I / what next"; the right side holds the single task of the step.
 */
import { useEffect, useState, type FormEvent } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { Icon, type IconName } from '../design-system/Icon';
import { useI18n } from '../i18n';
import { session } from '../lib/storage';
import { sessionPort } from '../services/data';
import { clearCache, useQuery } from '../services/data/hooks';
import { newRequestKey } from '../services/data/http/client';
import { ApiError, errorMessage } from '../services/data/errors';
import { MODULE_KEYS, type MemberRole, type ModuleKey } from '../services/data/ports';
import { ROLE_HELP, ROLE_LABEL } from './AuthPages';
import { AuthLayout, Monogram, Notice, SubmitBtn, TextField } from './AuthLayout';
import { useSession } from './ApiShell';
import { MODULE_INFO } from './modules';

const KEY = 'ss-onboarding';
type Step = 1 | 2 | 3 | 4;
interface Draft { step: Step; name: string; requestKey: string; workspaceId?: string; modules: ModuleKey[]; invites: { email: string; role: MemberRole }[] }
const fresh = (): Draft => ({ step: 1, name: '', requestKey: newRequestKey(), modules: ['crm', 'sales'], invites: [] });
const read = (): Draft => { try { return (JSON.parse(session.get(KEY) ?? 'null') as Draft | null) ?? fresh(); } catch { return fresh(); } };
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const INVITE_ROLES: MemberRole[] = ['admin', 'sales', 'approver', 'finance', 'support', 'viewer'];
const MOD_ICON: Record<ModuleKey, IconName> = { crm: 'nav-crm', sales: 'nav-erp', care: 'inbox', hrm: 'nav-hrm' };
const STEPS = [
  ['Không gian làm việc', 'Đặt tên cho doanh nghiệp của bạn'],
  ['Phân hệ', 'Chọn công cụ đội ngũ cần dùng'],
  ['Đội ngũ', 'Mời đồng nghiệp cùng tham gia'],
] as const;

function Rail({ d }: { d: Draft }) {
  const { t } = useI18n();
  return (
    <div className="ax-rail">
      <p className="ax-eyebrow">{t('Thiết lập không gian làm việc')}</p>
      <h2>{t(d.step === 4 ? 'Mọi thứ đã sẵn sàng.' : 'Ba bước ngắn để bắt đầu.')}</h2>
      <ol className="ax-vsteps" aria-label={t('Các bước thiết lập')}>
        {STEPS.map(([title, desc], i) => {
          const n = i + 1; const st = n === d.step ? 'on' : n < d.step ? 'done' : '';
          return (
            <li key={title} className={st} aria-current={st === 'on' ? 'step' : undefined}>
              <span className="ax-vnum">{st === 'done' ? '✓' : n}</span>
              <span><b>{t(title)}</b><small>{t(desc)}</small></span>
            </li>
          );
        })}
      </ol>
      <WorkspacePreview d={d} />
    </div>
  );
}

/** Live preview of the workspace being configured — mirrors the name and module choices. */
function WorkspacePreview({ d, inline }: { d: Draft; inline?: boolean }) {
  const { t } = useI18n();
  const name = d.name.trim() || t('Tên doanh nghiệp');
  return (
    <div className={`ax-wsprev ${inline ? 'inline' : ''}`} aria-hidden={!inline} data-testid={inline ? 'ws-preview' : undefined}>
      <div className="ax-wsprev-top"><Monogram name={name} /><span><b>{name}</b><small>{t('Bạn là Chủ sở hữu')}</small></span></div>
      <div className="ax-wsprev-mods">
        {MODULE_KEYS.map((k) => <span key={k} className={`ax-chip ${d.modules.includes(k) ? 'on' : ''}`}><Icon name={MOD_ICON[k]} size={14} />{t(MODULE_INFO[k].label)}</span>)}
      </div>
      {d.invites.length > 0 && <p className="ax-wsprev-team">{d.invites.length} {t(d.invites.length === 1 ? 'invites.sent.one' : 'invites.sent.other')}</p>}
    </div>
  );
}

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
  const [sent, setSent] = useState('');
  useEffect(() => { session.set(KEY, JSON.stringify(d)); }, [d]);
  useEffect(() => { document.querySelector<HTMLElement>('.ax-head h1')?.focus(); }, [d.step]);
  // Creating an organisation is a server-granted right (PO): without it, workspaces come only from invitations.
  const ws = useQuery(s ? 'session:workspaces' : null, () => sessionPort.workspaces());
  if (!s) return <Navigate to="/login?next=/onboarding" replace />;
  if (ws.data && !ws.data.canCreateWorkspace && !d.workspaceId) return <Navigate to="/workspaces" replace />;
  const patch = (p: Partial<Draft>) => setD((x) => ({ ...x, ...p }));

  const step1 = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    const n = d.name.trim();
    if (n.length < 2 || n.length > 100) { setFe({ name: 'Tên doanh nghiệp cần từ 2 đến 100 ký tự.' }); return; }
    if (d.workspaceId) { patch({ step: 2 }); return; }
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
    setSent('');
    if (!EMAIL.test(m)) { setFe({ email: 'Email không hợp lệ.' }); return; }
    if (m === s.email?.toLowerCase() || d.invites.some((i) => i.email === m)) { setFe({ email: 'Email này đã có trong danh sách.' }); return; }
    setBusy(true); setErr(''); setFe({});
    try { await sessionPort.invite(d.workspaceId, m, role); patch({ invites: [...d.invites, { email: m, role }] }); setEmail(''); setSent(m); }
    catch (x) { if (x instanceof ApiError) setFe(x.fields); setErr(errorMessage(x)); }
    finally { setBusy(false); }
  };
  const enter = async () => {
    if (busy || !d.workspaceId) return;
    setBusy(true); setErr('');
    try { await sessionPort.select(d.workspaceId); session.remove(KEY); clearCache(); nav('/app', { replace: true }); }
    catch (x) { setErr(errorMessage(x)); setBusy(false); }
  };
  const toggle = (k: ModuleKey) => patch({ modules: d.modules.includes(k) ? d.modules.filter((m) => m !== k) : [...d.modules, k] });

  const head: Record<Step, [string, string]> = {
    1: ['Tạo không gian làm việc', 'Không gian làm việc là nơi đội ngũ quản lý khách hàng, báo giá và yêu cầu hỗ trợ. Mỗi doanh nghiệp có một không gian riêng.'],
    2: ['Chọn phân hệ', 'Bật những gì đội ngũ cần ngay hôm nay. Bạn có thể thay đổi bất cứ lúc nào trong Quản trị → Phân hệ.'],
    3: ['Mời đội ngũ', 'SotaSync hiệu quả nhất khi cả đội cùng tham gia. Mỗi người nhận một vai trò phù hợp với công việc.'],
    4: ['Không gian làm việc đã sẵn sàng', 'Bạn có thể bắt đầu ngay. Mọi thiết lập đều có thể thay đổi sau trong Quản trị.'],
  };
  return (
    <AuthLayout story="onboarding" title={head[d.step][0]} sub={head[d.step][1]} wide side={<Rail d={d} />} footer={false}>
      <p className="ax-progress" aria-live="polite">{d.step < 4 ? `${t('Bước')} ${d.step}/3` : t('Hoàn tất')}</p>
      {err && <Notice tone="danger" role="alert"><p>{t(err)}</p></Notice>}

      {d.step === 1 && (
        <form className="ax-form" onSubmit={step1} noValidate data-step="1">
          <TextField id="ob-name" label="Tên doanh nghiệp" value={d.name} onChange={(v) => patch({ name: v })} autoFocus maxLength={100} error={fe.name}
            placeholder="Ví dụ: Công ty TNHH Sao Mai" hint="Tên hiển thị cho mọi thành viên. Có thể đổi sau trong Quản trị." />
          <WorkspacePreview d={d} inline />
          <SubmitBtn busy={busy} label="Tiếp tục" busyLabel="Đang tạo…" />
        </form>
      )}

      {d.step === 2 && (
        <div className="ax-form" data-step="2">
          <fieldset className="ax-mods">
            <legend className="sr-only">{t('Phân hệ')}</legend>
            {MODULE_KEYS.map((k) => {
              const on = d.modules.includes(k); const m = MODULE_INFO[k];
              return (
                <label key={k} className={`ax-mod ${on ? 'on' : ''}`}>
                  <input type="checkbox" className="sr-only" checked={on} onChange={() => toggle(k)} />
                  <span className="ax-mod-ic" aria-hidden><Icon name={MOD_ICON[k]} size={22} /></span>
                  <span className="ax-mod-body">
                    <b>{t(m.label)}</b>
                    <em>{t(m.value)}</em>
                    <span className="ax-mod-uses">{m.uses.map((u) => <small key={u}>{t(u)}</small>)}</span>
                  </span>
                  <span className="ax-mod-check" aria-hidden>{on ? '✓' : ''}</span>
                </label>
              );
            })}
          </fieldset>
          <p className="ax-aside-note">{d.modules.length} / {MODULE_KEYS.length} {t('phân hệ được chọn')}</p>
          <div className="ax-actions">
            <button type="button" className="ax-btn ghost" onClick={() => patch({ step: 1 })} disabled={busy}>{t('Quay lại')}</button>
            <SubmitBtn type="button" busy={busy} label="Tiếp tục" busyLabel="Đang lưu…" onClick={step2} />
          </div>
        </div>
      )}

      {d.step === 3 && (
        <div className="ax-form" data-step="3">
          <form className="ax-invite" onSubmit={addInvite} noValidate>
            <TextField id="ob-email" label="Email đồng nghiệp" type="email" inputMode="email" value={email} onChange={setEmail} error={fe.email} placeholder="dongnghiep@congty.vn" />
            <div className="ax-field">
              <label htmlFor="ob-role">{t('Vai trò')}</label>
              <select id="ob-role" value={role} onChange={(e) => setRole(e.target.value as MemberRole)}>{INVITE_ROLES.map((r) => <option key={r} value={r}>{t(ROLE_LABEL[r])}</option>)}</select>
            </div>
            <SubmitBtn busy={busy} kind="secondary" label="Gửi lời mời" busyLabel="Đang gửi…" />
          </form>
          <p className="ax-role-help"><b>{t(ROLE_LABEL[role])}:</b> {t(ROLE_HELP[role])}</p>
          {sent && <Notice tone="success" state="invite-sent"><p>{t('Đã gửi lời mời tới')} <b>{sent}</b>.</p></Notice>}
          {d.invites.length > 0 && (
            <ul className="invite-list ax-invites" aria-label={t('Đã mời')}>
              {d.invites.map((i) => <li key={i.email}><Monogram name={i.email} /><span>{i.email}</span><span className="ax-badge">{t(ROLE_LABEL[i.role])}</span></li>)}
            </ul>
          )}
          <p className="ax-aside-note">{t('Người được mời nhận email kèm liên kết có hiệu lực 7 ngày. Bạn có thể mời thêm sau trong Quản trị.')}</p>
          <div className="ax-actions">
            <button type="button" className="ax-btn ghost" onClick={() => patch({ step: 4 })} disabled={busy}>{t('Bỏ qua, mời sau')}</button>
            <button type="button" className="ax-btn primary" onClick={() => patch({ step: 4 })} disabled={busy || !d.invites.length}>{t('Tiếp tục')}</button>
          </div>
        </div>
      )}

      {d.step === 4 && (
        <div className="ax-form" data-step="done" data-state="onboarding-complete">
          <div className="ax-welcome">
            <Monogram name={d.name} size="lg" />
            <div><b>{d.name}</b><small>{t('Bạn là Chủ sở hữu')}</small></div>
          </div>
          <dl className="ax-summary">
            <div><dt>{t('Phân hệ')}</dt><dd>{d.modules.map((k) => t(MODULE_INFO[k].label)).join(' · ')}</dd></div>
            <div><dt>{t('Đội ngũ')}</dt><dd>{d.invites.length ? `${d.invites.length} ${t(d.invites.length === 1 ? 'invites.sent.one' : 'invites.sent.other')}` : t('Chưa mời ai — có thể mời sau')}</dd></div>
          </dl>
          <p className="ax-aside-note">{t('Gợi ý: bắt đầu bằng việc thêm lead đầu tiên hoặc mời người phê duyệt báo giá.')}</p>
          <SubmitBtn type="button" busy={busy} label="Vào SotaSync" busyLabel="Đang mở…" onClick={enter} />
        </div>
      )}
    </AuthLayout>
  );
}
