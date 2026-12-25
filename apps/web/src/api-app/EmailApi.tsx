/**
 * Email for api mode: outbox with honest delivery states, compose drawer, suppression list.
 * "Sent" is shown only when the provider accepted the message (server stores its id); without a provider
 * messages stay queued and the screen says so.
 */
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Btn, Card, Pill, type Tone } from '../components/ui/primitives';
import { DataTable, FormDrawer, confirmDialog, toast } from '../components/kit/kit';
import { dtt } from '../components/kit/format';
import { Header, Status } from '../features/shared';
import { sessionPort } from '../services/data';
import { invalidate, useQuery } from '../services/data/hooks';
import { ApiError } from '../services/data/errors';
import { newRequestKey } from '../services/data/http/client';
import { salesApi, type Email, type Suppression } from '../services/data/http/sales';
import { ErrorState } from './states';

export const EMAIL_STATE: Record<string, { label: string; tone: Tone }> = {
  queued: { label: 'Đang chờ gửi', tone: 'warning' }, sending: { label: 'Đang gửi', tone: 'info' }, sent: { label: 'Nhà cung cấp đã nhận', tone: 'success' },
  failed: { label: 'Gửi thất bại', tone: 'danger' }, suppressed: { label: 'Bị chặn', tone: 'neutral' }, blocked: { label: 'Không được phép gửi', tone: 'neutral' },
};
const REASON: Record<string, string> = { bounce: 'Thư bị trả lại', complaint: 'Khách báo spam', unsubscribe: 'Khách từ chối nhận', manual: 'Chặn thủ công' };
const ENTITY_LINK: Record<string, (id: string) => string> = {
  customer: (id) => `/app/crm/customers/${id}`, ticket: (id) => `/app/care/tickets/${id}`, quotation: (id) => `/app/sales/quotations/${id}`, invoice: (id) => `/app/sales/invoices/${id}`,
};
const ENTITY_LABEL: Record<string, string> = { customer: 'Khách hàng', ticket: 'Yêu cầu hỗ trợ', quotation: 'Báo giá', invoice: 'Hoá đơn' };
const useMe = () => useQuery('session:me', () => sessionPort.me()).data;
const fail = (e: unknown) => toast(e instanceof ApiError ? e.message : 'Không thể hoàn tất thao tác. Vui lòng thử lại.', 'danger');

/** Toast that tells the truth about what happened to the message. */
export function reportEmail(m: Email) {
  if (m.status === 'sent') toast(`Nhà cung cấp email đã nhận thư gửi ${m.to.address}`);
  else if (m.status === 'queued' || m.status === 'sending') toast(m.lastError ? `Chưa gửi được (${m.lastError}); hệ thống sẽ thử lại` : 'Thư đang chờ gửi, chưa được gửi đi', 'info');
  else toast(`${EMAIL_STATE[m.status].label}: ${m.lastError ?? ''}`, 'danger');
}

export function ProviderBanner() {
  const s = useQuery('email:settings', () => salesApi.emailSettings());
  if (!s.data) return null;
  if (!s.data.configured) return <div className="banner warn" data-state="email-not-configured"><span className="ic">!</span><div><b>Chưa kết nối nhà cung cấp email</b>Thư được lưu ở trạng thái chờ và chưa được gửi đi. Quản trị hệ thống cần cấu hình nhà cung cấp email cho môi trường này.</div></div>;
  if (s.data.restrictedToDomains.length) return <div className="banner"><span className="ic">i</span><div><b>Môi trường thử</b>Chỉ gửi tới địa chỉ thuộc: {s.data.restrictedToDomains.join(', ')}.</div></div>;
  return null;
}

export function ComposeEmailDrawer({ open, onClose, to, toName, entity, subject = '', body = '', pdf }: { open: boolean; onClose: () => void; to?: string | null; toName?: string | null; entity: Email['entity']; subject?: string; body?: string; pdf?: string }) {
  const [key, setKey] = useState(newRequestKey);
  const init = useMemo(() => ({ to: to ?? '', subject, body, attachPdf: !!pdf }), [to, subject, body, pdf]);
  return (
    <FormDrawer open={open} onClose={onClose} title="Gửi email" submitLabel="Gửi email" initial={init}
      fields={[
        { name: 'to', label: 'Tới', type: 'email', required: true, full: true },
        { name: 'subject', label: 'Tiêu đề', required: true, full: true },
        { name: 'body', label: 'Nội dung', type: 'textarea', required: true },
        ...(pdf ? [{ name: 'attachPdf', label: 'Tệp đính kèm', type: 'checkbox' as const, placeholder: `Đính kèm ${pdf} (PDF)`, full: true }] : []),
      ]}
      onSubmit={async (v) => {
        const m = await salesApi.sendEmail({ to: String(v.to).trim(), toName: toName ?? null, subject: String(v.subject).trim(), body: String(v.body), entity, ...(pdf && v.attachPdf ? { attachPdf: true } : {}) }, key);
        setKey(newRequestKey()); invalidate('email:'); reportEmail(m);
      }} />
  );
}

export function EmailList({ rows, loading, showEntity }: { rows: Email[]; loading?: boolean; showEntity?: boolean }) {
  const me = useMe();
  const retry = async (m: Email) => { try { reportEmail(await salesApi.retryEmail(m.id)); invalidate('email:'); } catch (e) { fail(e); } };
  return (
    <DataTable rows={rows} loading={loading} initialSort={{ key: 'created', dir: 'desc' }} search={(m) => `${m.to.address} ${m.subject}`}
      filters={[{ key: 'status', label: 'Trạng thái', options: Object.entries(EMAIL_STATE).map(([value, s]) => ({ value, label: s.label })), test: (m, v) => m.status === v }]}
      cols={[
        { key: 'subject', label: 'Thư', sort: (m) => m.subject, render: (m) => <><b>{m.subject}</b><small>tới {m.to.name ? `${m.to.name} · ` : ''}{m.to.address}</small>{m.attachment && <small>Đính kèm: {m.attachment.name}</small>}</> },
        ...(showEntity ? [{ key: 'entity', label: 'Liên quan', render: (m: Email) => m.entity ? <Link className="rl" to={ENTITY_LINK[m.entity.type](m.entity.id)}>{ENTITY_LABEL[m.entity.type]}</Link> : '—' }] : []),
        { key: 'status', label: 'Trạng thái', sort: (m) => m.status, render: (m) => <><Status m={EMAIL_STATE} v={m.status} />{m.lastError && m.status !== 'sent' && <small>{m.lastError}</small>}{m.status === 'queued' && m.attempts > 0 && m.nextAttemptAt && <small>Thử lại lúc {dtt(m.nextAttemptAt)} (lần {m.attempts + 1})</small>}</> },
        { key: 'created', label: 'Tạo lúc', sort: (m) => m.createdAt, render: (m) => <>{dtt(m.createdAt)}<small>{m.createdBy.displayName}</small></> },
        { key: 'sent', label: 'Gửi lúc', sort: (m) => m.sentAt ?? '', render: (m) => m.sentAt ? dtt(m.sentAt) : '—' },
        { key: 'act', label: '', render: (m) => m.status === 'failed' && me?.permissions.includes('email:send') && <button className="link" onClick={() => retry(m)}>Gửi lại</button> },
      ]}
      empty={{ title: 'Chưa có email', body: 'Thư gửi từ khách hàng hoặc yêu cầu hỗ trợ sẽ hiện ở đây cùng trạng thái gửi.' }} />
  );
}

export function OutboxApiPage() {
  const list = useQuery('email:list', () => salesApi.emails());
  return (
    <>
      <Header crumbs={['Liên lạc']} title="Email đã gửi" sub="Mọi thư gửi cho khách cùng trạng thái thật: đang chờ, nhà cung cấp đã nhận, thất bại hoặc bị chặn." />
      <ProviderBanner />
      {list.error ? <ErrorState error={list.error} retry={list.refetch} /> : <EmailList rows={list.data?.items ?? []} loading={list.loading} showEntity />}
    </>
  );
}

export function SuppressionsApiPage() {
  const me = useMe();
  const list = useQuery('email:suppressions', () => salesApi.suppressions());
  const [add, setAdd] = useState(false);
  const canEdit = !!me?.permissions.includes('email:suppress');
  const lift = async (s: Suppression) => {
    const r = await confirmDialog({ title: `Gỡ chặn ${s.address}?`, body: 'Địa chỉ sẽ nhận được thư trở lại. Mục chặn được giữ lại trong lịch sử.', confirm: 'Gỡ chặn', input: { label: 'Lý do', required: true } });
    if (r === false) return;
    try { await salesApi.liftSuppression(s.id, String(r)); invalidate('email:'); toast('Đã gỡ chặn'); } catch (e) { fail(e); }
  };
  return (
    <>
      <Header crumbs={['Quản trị']} title="Danh sách chặn email" sub="Không gửi thư tới các địa chỉ này. Thư đang chờ tới địa chỉ vừa bị chặn sẽ được giữ lại, không gửi."
        actions={canEdit && <Btn kind="primary" icon="shield" onClick={() => setAdd(true)}>Chặn địa chỉ</Btn>} />
      {list.error ? <ErrorState error={list.error} retry={list.refetch} /> : (
        <Card pad={false}>
          <DataTable rows={list.data?.items ?? []} loading={list.loading} initialSort={{ key: 'created', dir: 'desc' }} search={(s) => s.address}
            cols={[
              { key: 'address', label: 'Địa chỉ', sort: (s) => s.address, render: (s) => <><b>{s.address}</b>{s.note && <small>{s.note}</small>}</> },
              { key: 'reason', label: 'Lý do', sort: (s) => s.reason, render: (s) => REASON[s.reason] },
              { key: 'state', label: 'Trạng thái', sort: (s) => Number(s.active), render: (s) => s.active ? <Pill tone="danger">Đang chặn</Pill> : <><Pill tone="neutral">Đã gỡ</Pill>{s.liftReason && <small>{s.liftReason}</small>}</> },
              { key: 'created', label: 'Chặn lúc', sort: (s) => s.createdAt, render: (s) => dtt(s.createdAt) },
              { key: 'act', label: '', render: (s) => canEdit && s.active && <button className="link" onClick={() => lift(s)}>Gỡ chặn</button> },
            ]}
            empty={{ title: 'Chưa chặn địa chỉ nào', body: 'Thêm địa chỉ khi khách từ chối nhận thư hoặc thư bị trả lại.' }} />
        </Card>
      )}
      <FormDrawer open={add} onClose={() => setAdd(false)} title="Chặn địa chỉ email" initial={{ address: '', reason: 'unsubscribe', note: '' }}
        fields={[
          { name: 'address', label: 'Email', type: 'email', required: true, full: true },
          { name: 'reason', label: 'Lý do', type: 'select', required: true, options: Object.entries(REASON).map(([value, label]) => ({ value, label })) },
          { name: 'note', label: 'Ghi chú', type: 'textarea' },
        ]}
        onSubmit={async (v) => { await salesApi.addSuppression({ address: String(v.address).trim(), reason: v.reason as Suppression['reason'], note: String(v.note ?? '').trim() || null }); invalidate('email:'); toast('Đã chặn địa chỉ'); }} />
    </>
  );
}
