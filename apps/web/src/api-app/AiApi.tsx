/**
 * AI assistant for api mode (platform side only). Runs are executed by the separate AI service; this screen starts
 * them, shows their real status and output, and lets a person approve or reject emails the assistant proposes.
 * When the AI service is not connected or AI is switched off, the panel says so and offers nothing to click.
 */
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Btn, Card, Pill, type Tone } from '../components/ui/primitives';
import { DataTable, confirmDialog, toast } from '../components/kit/kit';
import { dtt } from '../components/kit/format';
import { Header, Status } from '../features/shared';
import { sessionPort } from '../services/data';
import { invalidate, useQuery } from '../services/data/hooks';
import { ApiError } from '../services/data/errors';
import { newRequestKey } from '../services/data/http/client';
import { salesApi, type AiApproval, type AiCapability, type AiRun } from '../services/data/http/sales';
import { ErrorState } from './states';

const RUN_STATE: Record<string, { label: string; tone: Tone }> = {
  requested: { label: 'Đang gửi yêu cầu', tone: 'info' }, queued: { label: 'Đang chờ xử lý', tone: 'info' }, running: { label: 'Đang xử lý', tone: 'info' },
  succeeded: { label: 'Hoàn tất', tone: 'success' }, failed: { label: 'Thất bại', tone: 'danger' }, cancelled: { label: 'Đã huỷ', tone: 'neutral' },
};
const APPROVAL_STATE: Record<string, { label: string; tone: Tone }> = { pending: { label: 'Chờ bạn duyệt', tone: 'warning' }, approved: { label: 'Đã duyệt gửi', tone: 'success' }, rejected: { label: 'Đã từ chối', tone: 'neutral' } };
const CAP: Record<AiCapability, string> = { summary: 'Tóm tắt khách hàng', draft_email: 'Soạn email', suggest_followups: 'Gợi ý bước tiếp theo' };
const useMe = () => useQuery('session:me', () => sessionPort.me()).data;
const fail = (e: unknown) => toast(e instanceof ApiError ? e.message : 'Không thể hoàn tất thao tác. Vui lòng thử lại.', 'danger');

function RunOutput({ r }: { r: AiRun }) {
  if (r.status === 'failed') return <p className="note">{r.error ?? 'Dịch vụ AI báo lỗi.'}</p>;
  if (r.status !== 'succeeded' || !r.output) return <p className="note">Kết quả sẽ hiện ở đây khi dịch vụ AI xử lý xong.</p>;
  const o = r.output;
  return (
    <div className="stack" style={{ gap: 6 }}>
      {o.text && <p style={{ whiteSpace: 'pre-wrap', margin: 0 }}>{o.text}</p>}
      {o.draft && <div><b>{o.draft.subject}</b><p style={{ whiteSpace: 'pre-wrap', margin: '4px 0 0' }}>{o.draft.body}</p><p className="note">Bản nháp chưa được gửi.</p></div>}
      {o.suggestions && <ul style={{ margin: 0, paddingLeft: 18 }}>{o.suggestions.map((s, i) => <li key={i}>{s}</li>)}</ul>}
    </div>
  );
}

/** Panel on a record page: start a capability, see this user's runs for the record. */
export function AiPanel({ subject }: { subject: { type: 'customer' | 'opportunity' | 'ticket' | 'quotation'; id: string } }) {
  const me = useMe();
  const can = !!me?.permissions.includes('ai:use');
  const s = useQuery(can ? 'ai:settings' : null, () => salesApi.aiSettings());
  const ready = !!s.data?.connected && !!s.data.enabled;
  const runs = useQuery(can && ready ? `ai:runs:${subject.type}:${subject.id}` : null, () => salesApi.aiRuns({ subjectType: subject.type, subjectId: subject.id }));
  const [busy, setBusy] = useState(false);
  if (!can || !s.data) return null;
  const go = async (capability: AiCapability) => {
    setBusy(true);
    try { const r = await salesApi.startAiRun({ capability, subject }, newRequestKey()); invalidate('ai:runs'); toast(r.status === 'failed' ? 'Dịch vụ AI không nhận yêu cầu' : 'Đã gửi yêu cầu tới trợ lý AI', r.status === 'failed' ? 'danger' : 'info'); }
    catch (e) { fail(e); } finally { setBusy(false); }
  };
  return (
    <Card title="Trợ lý AI">
      <div data-state={ready ? 'ai-ready' : s.data.connected ? 'ai-disabled' : 'ai-not-connected'}>
        {!s.data.connected ? <p className="note">Chưa kết nối dịch vụ AI cho môi trường này.</p>
          : !s.data.enabled ? <p className="note">Trợ lý AI đang tắt cho không gian làm việc. Quản trị viên bật trong Cài đặt AI.</p>
          : (
            <div className="stack">
              <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>{s.data.capabilities.map((c) => <Btn key={c} icon="sparkles" disabled={busy} onClick={() => go(c)}>{CAP[c]}</Btn>)}</div>
              <p className="note">AI chỉ đọc dữ liệu bạn được phép xem. Email do AI đề xuất chỉ được gửi sau khi bạn duyệt.</p>
              {(runs.data?.items ?? []).slice(0, 5).map((r) => (
                <div key={r.id} className="stack" style={{ gap: 4, borderTop: '1px solid var(--line)', paddingTop: 8 }}>
                  <span className="row" style={{ gap: 8 }}><b>{CAP[r.capability] ?? r.capability}</b><Status m={RUN_STATE} v={r.status} /><small className="note">{dtt(r.createdAt)}</small>
                    {!['succeeded', 'failed', 'cancelled'].includes(r.status) && <button className="link" onClick={async () => { try { await salesApi.cancelAiRun(r.id); invalidate('ai:runs'); } catch (e) { fail(e); } }}>Huỷ</button>}
                    {!['succeeded', 'failed', 'cancelled'].includes(r.status) && <button className="link" onClick={() => runs.refetch()}>Làm mới</button>}
                  </span>
                  <RunOutput r={r} />
                </div>
              ))}
            </div>
          )}
      </div>
    </Card>
  );
}

export function AiApprovalsApiPage() {
  const list = useQuery('ai:approvals', () => salesApi.aiApprovals());
  const me = useMe();
  const decide = async (a: AiApproval, verb: 'approve' | 'reject') => {
    if (verb === 'approve') {
      const ok = await confirmDialog({ title: `Gửi email tới ${a.payload.toName ?? a.payload.to}?`, body: `Tiêu đề: ${a.payload.subject}. Email được đưa vào hàng gửi; trạng thái gửi xem ở Email đã gửi.`, confirm: 'Duyệt và gửi' });
      if (!ok) return;
    }
    const r = verb === 'reject' ? await confirmDialog({ title: 'Từ chối email do AI đề xuất?', confirm: 'Từ chối', input: { label: 'Lý do', required: true } }) : true;
    if (r === false) return;
    try { await salesApi.decideAiApproval(a, verb, verb === 'reject' ? { reason: String(r) } : {}); invalidate('ai:'); invalidate('email:'); toast(verb === 'approve' ? 'Đã duyệt; email đã vào hàng gửi' : 'Đã từ chối'); } catch (e) { fail(e); }
  };
  return (
    <>
      <Header crumbs={['Trợ lý AI']} title="Duyệt email do AI đề xuất" sub="Trợ lý AI không tự gửi email. Mỗi thư cần người yêu cầu duyệt trước khi vào hàng gửi." />
      {list.error ? <ErrorState error={list.error} retry={list.refetch} /> : (
        <Card pad={false}>
          <DataTable rows={list.data?.items ?? []} loading={list.loading} initialSort={{ key: 'created', dir: 'desc' }}
            filters={[{ key: 'status', label: 'Trạng thái', options: Object.entries(APPROVAL_STATE).map(([value, s]) => ({ value, label: s.label })), test: (a, v) => a.status === v }]}
            cols={[
              { key: 'mail', label: 'Thư', sort: (a) => a.payload.subject, render: (a) => <><b>{a.payload.subject}</b><small>tới {a.payload.toName ? `${a.payload.toName} · ` : ''}{a.payload.to}</small><small style={{ whiteSpace: 'pre-wrap' }}>{a.payload.body.slice(0, 240)}{a.payload.body.length > 240 ? '…' : ''}</small></> },
              { key: 'cus', label: 'Khách hàng', render: (a) => <Link className="rl" to={`/app/crm/customers/${a.payload.customerId}`}>{a.payload.customerName}</Link> },
              { key: 'status', label: 'Trạng thái', sort: (a) => a.status, render: (a) => <><Status m={APPROVAL_STATE} v={a.status} />{a.reason && <small>{a.reason}</small>}</> },
              { key: 'created', label: 'Đề xuất lúc', sort: (a) => a.createdAt, render: (a) => dtt(a.createdAt) },
              { key: 'act', label: '', render: (a) => a.status === 'pending' && a.assignee.id === me?.id && <span className="row" style={{ gap: 10 }}>
                {me?.permissions.includes('email:send') && <button className="link" onClick={() => decide(a, 'approve')}>Duyệt gửi</button>}
                <button className="link" onClick={() => decide(a, 'reject')}>Từ chối</button></span> },
            ]}
            empty={{ title: 'Không có email chờ duyệt', body: 'Khi trợ lý AI đề xuất gửi email cho khách, thư sẽ chờ bạn duyệt tại đây.' }} />
        </Card>
      )}
    </>
  );
}

export function AiSettingsApiPage() {
  const me = useMe();
  const s = useQuery('ai:settings', () => salesApi.aiSettings());
  const canEdit = !!me?.permissions.includes('workspace:settings');
  const [busy, setBusy] = useState(false);
  const save = async (body: { enabled?: boolean; dailyRunLimit?: number }) => {
    if (!s.data) return;
    setBusy(true);
    try { await salesApi.updateAiSettings(s.data.version, body); invalidate('ai:'); toast('Đã lưu cài đặt AI'); } catch (e) { fail(e); s.refetch(); } finally { setBusy(false); }
  };
  return (
    <>
      <Header crumbs={['Quản trị']} title="Cài đặt trợ lý AI" sub="Bật hoặc tắt trợ lý AI cho cả không gian làm việc và giới hạn số lượt dùng mỗi ngày." />
      {s.error ? <ErrorState error={s.error} retry={s.refetch} /> : s.data && (
        <Card>
          <div className="stack">
            <div className="row" style={{ gap: 8 }}><b>Kết nối dịch vụ AI:</b>{s.data.connected ? <Pill tone="success">Đã kết nối</Pill> : <Pill tone="neutral">Chưa kết nối</Pill>}</div>
            {!s.data.connected && <p className="note">Dịch vụ AI do đội AI vận hành riêng. Khi chưa kết nối, trợ lý không hoạt động dù đã bật.</p>}
            <label className="row" style={{ gap: 8 }}>
              <input type="checkbox" role="switch" aria-label="Bật trợ lý AI" checked={s.data.enabled} disabled={!canEdit || busy} onChange={(e) => save({ enabled: e.target.checked })} /> Bật trợ lý AI cho không gian làm việc
            </label>
            <label className="row" style={{ gap: 8 }}>Giới hạn lượt mỗi 24 giờ
              <input type="number" min={0} max={10000} defaultValue={s.data.dailyRunLimit} key={s.data.version} aria-label="Giới hạn lượt AI" disabled={!canEdit || busy} style={{ width: 100 }}
                onBlur={(e) => { const n = Number(e.target.value); if (Number.isInteger(n) && n !== s.data!.dailyRunLimit) save({ dailyRunLimit: n }); }} />
            </label>
            <p className="note">AI chỉ đọc dữ liệu mà người yêu cầu được phép xem, không thấy địa chỉ email của khách, và không tự gửi thư. Mỗi lần AI đọc dữ liệu đều được ghi lại.</p>
          </div>
        </Card>
      )}
    </>
  );
}
