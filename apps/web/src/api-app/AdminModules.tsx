/**
 * Module entitlements (gap matrix A7). Owner/Admin can enable or disable modules for the workspace;
 * other roles see the list read-only; Viewer gets 403. The server re-checks on every request.
 */
import { useState } from 'react';
import { useI18n } from '../i18n';
import { Btn } from '../components/ui/primitives';
import { confirmDialog, toast } from '../components/kit/kit';
import { Header } from '../features/shared';
import { sessionPort } from '../services/data';
import { errorMessage } from '../services/data/errors';
import { MODULE_KEYS, type ModuleKey } from '../services/data/ports';
import { useSession } from './ApiShell';
import { ForbiddenState } from './states';
import { MODULE_INFO } from './modules';

export const canManageWorkspace = (role?: string) => role === 'owner' || role === 'admin';

export function AdminModulesPage() {
  const s = useSession()!;
  const { t } = useI18n();
  const enabled = (s.modules ?? []) as ModuleKey[];
  const [draft, setDraft] = useState<ModuleKey[]>(enabled);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  if (s.role === 'viewer') return <ForbiddenState />;
  const manage = canManageWorkspace(s.role);
  const dirty = draft.length !== enabled.length || draft.some((m) => !enabled.includes(m));
  const save = async () => {
    if (busy || !s.tenantId) return;
    if (!draft.length) { setErr('Cần bật ít nhất một phân hệ.'); return; }
    const off = enabled.filter((m) => !draft.includes(m));
    if (off.length) {
      const ok = await confirmDialog({ title: t('Tắt phân hệ?'), body: `${t('Thành viên sẽ không truy cập được')}: ${off.map((m) => t(MODULE_INFO[m].label)).join(', ')}. ${t('Dữ liệu không bị xoá và sẽ hiển thị lại khi bật lại.')}`, confirm: t('Tắt phân hệ'), danger: true });
      if (ok === false) return;
    }
    setBusy(true); setErr('');
    try { await sessionPort.setModules(s.tenantId, draft); toast(t('Đã cập nhật phân hệ')); }
    catch (x) { setErr(errorMessage(x)); } finally { setBusy(false); }
  };
  return (
    <>
      <Header crumbs={['Quản trị']} title="Phân hệ" sub="Bật hoặc tắt các phân hệ cho toàn bộ không gian làm việc." />
      {!manage && <div className="state-banner info" role="status" data-state="read-only"><div><p>{t('Chỉ Chủ sở hữu hoặc Quản trị viên được thay đổi phân hệ. Bạn đang xem ở chế độ chỉ đọc.')}</p></div></div>}
      {err && <p className="form-err" role="alert">{t(err)}</p>}
      <div className="card module-admin">
        {MODULE_KEYS.map((k) => {
          const on = draft.includes(k);
          return (
            <div key={k} className="module-row">
              <div><b>{t(MODULE_INFO[k].label)}</b><p className="note">{t(MODULE_INFO[k].desc)}</p></div>
              <div className="module-toggle">
                <em>{t(on ? 'Đang bật' : 'Đang tắt')}</em>
                <label className="switch">
                  <input type="checkbox" role="switch" aria-label={t(MODULE_INFO[k].label)} checked={on} disabled={!manage || busy}
                    onChange={(e) => setDraft(e.target.checked ? MODULE_KEYS.filter((m) => m === k || draft.includes(m)) : draft.filter((m) => m !== k))} />
                  <span aria-hidden />
                </label>
              </div>
            </div>
          );
        })}
      </div>
      {manage && <div className="row" style={{ justifyContent: 'flex-end', marginTop: 16 }}>
        <Btn onClick={() => setDraft(enabled)} disabled={!dirty || busy}>{t('Huỷ thay đổi')}</Btn>
        <Btn kind="primary" onClick={save} disabled={!dirty || busy}>{t(busy ? 'Đang lưu…' : 'Lưu thay đổi')}</Btn>
      </div>}
    </>
  );
}
