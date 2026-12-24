/**
 * Developer integrations for api mode: API keys (shown once), outbound webhooks with delivery history, and the
 * background-jobs overview. Owners and admins only; the server enforces it.
 */
import { useState, type FormEvent } from 'react';
import { Btn, Card, Pill, type Tone } from '../components/ui/primitives';
import { DataTable, Kpi, confirmDialog, toast } from '../components/kit/kit';
import { dtt } from '../components/kit/format';
import { Header, Status } from '../features/shared';
import { invalidate, useQuery } from '../services/data/hooks';
import { ApiError } from '../services/data/errors';
import { salesApi, type ApiKeyInfo, type WebhookInfo } from '../services/data/http/sales';
import { ErrorState } from './states';

const fail = (e: unknown) => toast(e instanceof ApiError ? e.message : 'Không thể hoàn tất thao tác. Vui lòng thử lại.', 'danger');
const SCOPE: Record<string, string> = {
  'lead:read': 'Xem khách hàng tiềm năng', 'lead:write': 'Tạo, sửa khách hàng tiềm năng', 'customer:read': 'Xem khách hàng', 'customer:write': 'Tạo, sửa khách hàng',
  'activity:read': 'Xem hoạt động', 'activity:write': 'Tạo, sửa hoạt động', 'opportunity:read': 'Xem cơ hội', 'quotation:read': 'Xem báo giá', 'sales-order:read': 'Xem đơn hàng',
  'invoice:read': 'Xem hoá đơn', 'product:read': 'Xem sản phẩm', 'ticket:read': 'Xem yêu cầu hỗ trợ', 'dashboard:read': 'Xem tổng quan', 'email:read': 'Xem email đã gửi',
};
const EVENT: Record<string, string> = { 'lead.created': 'Có khách hàng tiềm năng mới', 'opportunity.stage_changed': 'Cơ hội đổi giai đoạn', 'ticket.created': 'Có yêu cầu hỗ trợ mới', 'payment.recorded': 'Ghi nhận thanh toán', 'webhook.test': 'Thư thử' };
const DELIVERY: Record<string, { label: string; tone: Tone }> = { pending: { label: 'Chờ gửi', tone: 'warning' }, delivering: { label: 'Đang gửi', tone: 'info' }, delivered: { label: 'Bên nhận đã nhận', tone: 'success' }, failed: { label: 'Thất bại', tone: 'danger' } };
const KEY_STATE: Record<string, { label: string; tone: Tone }> = { active: { label: 'Đang dùng', tone: 'success' }, revoked: { label: 'Đã thu hồi', tone: 'neutral' }, expired: { label: 'Hết hạn', tone: 'neutral' } };

function SecretOnce({ label, value, onDone }: { label: string; value: string; onDone: () => void }) {
  return (
    <div className="banner warn" data-state="secret-once">
      <span className="ic">!</span>
      <div><b>{label}</b>Chỉ hiển thị một lần. Sao chép và lưu ở nơi an toàn; hệ thống không lưu bản rõ.
        <code style={{ display: 'block', margin: '8px 0', wordBreak: 'break-all' }} data-secret>{value}</code>
        <span className="row" style={{ gap: 8 }}>
          <Btn onClick={() => navigator.clipboard?.writeText(value).then(() => toast('Đã sao chép'), () => undefined)}>Sao chép</Btn>
          <Btn kind="ghost" onClick={onDone}>Tôi đã lưu</Btn>
        </span>
      </div>
    </div>
  );
}

function KeysCard() {
  const q = useQuery('dev:keys', () => salesApi.apiKeys());
  const [form, setForm] = useState(false);
  const [secret, setSecret] = useState<string | null>(null);
  const [name, setName] = useState(''); const [scopes, setScopes] = useState<string[]>([]); const [days, setDays] = useState('90');
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    try {
      const r = await salesApi.createApiKey({ name: name.trim(), scopes, expiresInDays: days ? Number(days) : null });
      setSecret(r.secret); setForm(false); setName(''); setScopes([]); invalidate('dev:');
    } catch (err) { fail(err); }
  };
  const revoke = async (k: ApiKeyInfo) => {
    if (!(await confirmDialog({ title: `Thu hồi khoá “${k.name}”?`, body: 'Hệ thống dùng khoá này sẽ không truy cập được nữa. Không thể hoàn tác.', confirm: 'Thu hồi', danger: true }))) return;
    try { await salesApi.revokeApiKey(k.id); invalidate('dev:'); toast('Đã thu hồi khoá'); } catch (err) { fail(err); }
  };
  return (
    <Card title="Khoá API" extra={!form && <Btn kind="primary" onClick={() => setForm(true)}>Tạo khoá</Btn>} pad={false}>
      {secret && <div style={{ padding: 16 }}><SecretOnce label="Khoá API mới" value={secret} onDone={() => setSecret(null)} /></div>}
      {form && (
        <form onSubmit={submit} className="stack" style={{ padding: 16, borderBottom: '1px solid var(--line)' }}>
          <label className="stack" style={{ gap: 4 }}>Tên khoá<input id="k-name" value={name} onChange={(e) => setName(e.target.value)} required minLength={2} maxLength={80} placeholder="Ví dụ: Đồng bộ website" /></label>
          <fieldset className="stack" style={{ gap: 4, border: 0, padding: 0 }}><legend>Quyền (chọn tối thiểu cần dùng)</legend>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))', gap: 6 }}>
              {(q.data?.availableScopes ?? []).map((s) => <label key={s} className="row" style={{ gap: 6 }}><input type="checkbox" checked={scopes.includes(s)} onChange={(e) => setScopes(e.target.checked ? [...scopes, s] : scopes.filter((x) => x !== s))} />{SCOPE[s] ?? s}</label>)}
            </div>
          </fieldset>
          <label className="row" style={{ gap: 8 }}>Hết hạn sau
            <select id="k-days" value={days} onChange={(e) => setDays(e.target.value)}><option value="30">30 ngày</option><option value="90">90 ngày</option><option value="365">1 năm</option><option value="">Không hết hạn</option></select>
          </label>
          <span className="row" style={{ gap: 8 }}><Btn kind="primary" type="submit" disabled={!scopes.length}>Tạo khoá</Btn><Btn kind="ghost" type="button" onClick={() => setForm(false)}>Huỷ</Btn></span>
        </form>
      )}
      {q.error ? <ErrorState error={q.error} retry={q.refetch} /> : (
        <DataTable rows={q.data?.items ?? []} loading={q.loading} initialSort={{ key: 'created', dir: 'desc' }}
          cols={[
            { key: 'name', label: 'Khoá', sort: (k) => k.name, render: (k) => <><b>{k.name}</b><small><code>{k.prefix}</code> · tạo bởi {k.owner.displayName}</small></> },
            { key: 'scopes', label: 'Quyền', render: (k) => <small>{k.scopes.map((s) => SCOPE[s] ?? s).join(', ')}</small> },
            { key: 'state', label: 'Trạng thái', sort: (k) => k.status, render: (k) => <><Status m={KEY_STATE} v={k.status} />{k.expiresAt && k.status === 'active' && <small>Hết hạn {dtt(k.expiresAt)}</small>}</> },
            { key: 'used', label: 'Dùng gần nhất', sort: (k) => k.lastUsedAt ?? '', render: (k) => k.lastUsedAt ? dtt(k.lastUsedAt) : 'Chưa dùng' },
            { key: 'created', label: 'Tạo lúc', sort: (k) => k.createdAt, render: (k) => dtt(k.createdAt) },
            { key: 'act', label: '', render: (k) => k.status === 'active' && <button className="link" onClick={() => revoke(k)}>Thu hồi</button> },
          ]}
          empty={{ title: 'Chưa có khoá API', body: 'Tạo khoá để hệ thống khác đọc hoặc ghi dữ liệu theo quyền bạn chọn.' }} />
      )}
    </Card>
  );
}

function Deliveries({ hook }: { hook: WebhookInfo }) {
  const q = useQuery(`dev:deliveries:${hook.id}`, () => salesApi.webhookDeliveries(hook.id));
  const retry = async (id: string) => { try { const d = await salesApi.retryDelivery(id); invalidate('dev:'); toast(d.status === 'delivered' ? 'Bên nhận đã nhận' : `Chưa gửi được: ${d.lastError ?? ''}`, d.status === 'delivered' ? 'success' : 'danger'); } catch (e) { fail(e); } };
  return (
    <DataTable rows={q.data?.items ?? []} loading={q.loading} initialSort={{ key: 'created', dir: 'desc' }}
      cols={[
        { key: 'event', label: 'Sự kiện', sort: (d) => d.event, render: (d) => EVENT[d.event] ?? d.event },
        { key: 'status', label: 'Kết quả', sort: (d) => d.status, render: (d) => <><Status m={DELIVERY} v={d.status} />{d.lastError && d.status !== 'delivered' && <small>{d.lastError}{d.nextAttemptAt ? ` · thử lại ${dtt(d.nextAttemptAt)}` : ''}</small>}</> },
        { key: 'att', label: 'Số lần', sort: (d) => d.attempts, render: (d) => d.attempts },
        { key: 'created', label: 'Lúc', sort: (d) => d.createdAt, render: (d) => dtt(d.createdAt) },
        { key: 'act', label: '', render: (d) => d.status === 'failed' && <button className="link" onClick={() => retry(d.id)}>Gửi lại</button> },
      ]}
      empty={{ title: 'Chưa có lần gửi', body: 'Bấm “Gửi thử” để kiểm tra địa chỉ nhận.' }} />
  );
}

function WebhooksCard() {
  const q = useQuery('dev:hooks', () => salesApi.webhooks());
  const [form, setForm] = useState(false);
  const [secret, setSecret] = useState<string | null>(null);
  const [url, setUrl] = useState(''); const [events, setEvents] = useState<string[]>([]);
  const [open, setOpen] = useState<string | null>(null);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    try { const r = await salesApi.createWebhook({ url: url.trim(), events }); setSecret(r.secret); setForm(false); setUrl(''); setEvents([]); invalidate('dev:'); } catch (err) { fail(err); }
  };
  const test = async (h: WebhookInfo) => { try { const d = await salesApi.testWebhook(h.id); invalidate('dev:'); setOpen(h.id); toast(d.status === 'delivered' ? 'Bên nhận đã nhận thư thử' : `Gửi thử không thành công: ${d.lastError ?? ''}`, d.status === 'delivered' ? 'success' : 'danger'); } catch (e) { fail(e); } };
  const toggle = async (h: WebhookInfo) => { try { await salesApi.updateWebhook(h, { active: !h.active }); invalidate('dev:'); toast(h.active ? 'Đã tắt webhook' : 'Đã bật webhook'); } catch (e) { fail(e); } };
  return (
    <Card title="Webhook" extra={!form && q.data?.configured && <Btn onClick={() => setForm(true)}>Thêm webhook</Btn>} pad={false}>
      {q.data && !q.data.configured && <div style={{ padding: 16 }}><div className="banner warn"><span className="ic">!</span><div><b>Chưa bật webhook cho môi trường này</b>Quản trị hệ thống cần cấu hình khoá mã hoá webhook.</div></div></div>}
      {secret && <div style={{ padding: 16 }}><SecretOnce label="Khoá ký webhook" value={secret} onDone={() => setSecret(null)} /></div>}
      {form && (
        <form onSubmit={submit} className="stack" style={{ padding: 16, borderBottom: '1px solid var(--line)' }}>
          <label className="stack" style={{ gap: 4 }}>Địa chỉ nhận (https)<input id="w-url" type="url" value={url} onChange={(e) => setUrl(e.target.value)} required placeholder="https://he-thong-cua-ban.vn/sotasync" /></label>
          <fieldset className="stack" style={{ gap: 4, border: 0, padding: 0 }}><legend>Sự kiện</legend>
            {(q.data?.events ?? []).map((ev) => <label key={ev} className="row" style={{ gap: 6 }}><input type="checkbox" checked={events.includes(ev)} onChange={(e) => setEvents(e.target.checked ? [...events, ev] : events.filter((x) => x !== ev))} />{EVENT[ev] ?? ev} <small className="note">{ev}</small></label>)}
          </fieldset>
          <p className="note">Mỗi lần gửi có chữ ký HMAC-SHA256 trong header X-SotaSync-Signature. Nội dung chỉ gồm mã bản ghi; hệ thống nhận dùng khoá API để lấy chi tiết.</p>
          <span className="row" style={{ gap: 8 }}><Btn kind="primary" type="submit" disabled={!events.length}>Lưu webhook</Btn><Btn kind="ghost" type="button" onClick={() => setForm(false)}>Huỷ</Btn></span>
        </form>
      )}
      {q.error ? <ErrorState error={q.error} retry={q.refetch} /> : (
        <>
          <DataTable rows={q.data?.items ?? []} loading={q.loading} initialSort={{ key: 'created', dir: 'desc' }}
            cols={[
              { key: 'url', label: 'Địa chỉ nhận', sort: (h) => h.url, render: (h) => <><b style={{ wordBreak: 'break-all' }}>{h.url}</b><small>{h.events.map((e) => EVENT[e] ?? e).join(', ')}</small></> },
              { key: 'state', label: 'Trạng thái', sort: (h) => Number(h.active), render: (h) => h.active ? <Pill tone="success">Đang bật</Pill> : <><Pill tone="neutral">Đang tắt</Pill>{h.disabledReason && <small>{h.disabledReason}</small>}</> },
              { key: 'created', label: 'Tạo lúc', sort: (h) => h.createdAt, render: (h) => dtt(h.createdAt) },
              { key: 'act', label: '', render: (h) => <span className="row" style={{ gap: 10 }}>
                <button className="link" onClick={() => test(h)}>Gửi thử</button>
                <button className="link" onClick={() => setOpen(open === h.id ? null : h.id)}>Lịch sử gửi</button>
                <button className="link" onClick={() => toggle(h)}>{h.active ? 'Tắt' : 'Bật'}</button></span> },
            ]}
            empty={{ title: 'Chưa có webhook', body: 'Thêm địa chỉ để hệ thống của bạn nhận thông báo khi có sự kiện.' }} />
          {open && q.data?.items.find((h) => h.id === open) && <div style={{ borderTop: '1px solid var(--line)' }} data-state="deliveries"><Deliveries hook={q.data.items.find((h) => h.id === open)!} /></div>}
        </>
      )}
    </Card>
  );
}

export function DevelopersApiPage() {
  return (
    <>
      <Header crumbs={['Quản trị']} title="Nhà phát triển" sub="Khoá API và webhook để kết nối hệ thống khác với dữ liệu của không gian làm việc." />
      <div className="stack"><KeysCard /><WebhooksCard /></div>
    </>
  );
}

export function JobsApiPage() {
  const q = useQuery('dev:jobs', () => salesApi.jobs());
  const d = q.data;
  return (
    <>
      <Header crumbs={['Quản trị']} title="Tác vụ nền" sub="Email, webhook và lượt AI đang chờ hoặc gặp lỗi." actions={<Btn onClick={() => q.refetch()}>Làm mới</Btn>} />
      {q.error ? <ErrorState error={q.error} retry={q.refetch} /> : d && (
        <div className="stack">
          <div className="kpis">
            <Kpi label="Email chờ gửi" value={d.email.pending} to="/app/emails" />
            <Kpi label="Email thất bại" value={d.email.failed} tone={d.email.failed ? 'danger' : undefined} to="/app/emails" />
            <Kpi label="Webhook chờ gửi" value={d.webhooks.pending} to="/app/admin/developers" />
            <Kpi label="Webhook thất bại" value={d.webhooks.failed} tone={d.webhooks.failed ? 'danger' : undefined} to="/app/admin/developers" />
            <Kpi label="Lượt AI đang chạy" value={d.ai.active} />
          </div>
          <p className="note">{d.schedule}</p>
          <Card title="Lỗi gần đây" pad={false}>
            <DataTable rows={d.recentProblems} initialSort={{ key: 'at', dir: 'desc' }}
              cols={[
                { key: 'kind', label: 'Loại', sort: (r) => r.kind, render: (r) => r.kind === 'email' ? 'Email' : 'Webhook' },
                { key: 'label', label: 'Nội dung', sort: (r) => r.label, render: (r) => r.kind === 'webhook' ? (EVENT[r.label] ?? r.label) : r.label },
                { key: 'err', label: 'Lỗi', render: (r) => <>{r.error}<small>{r.status === 'failed' ? 'Đã dừng thử lại' : r.nextAttemptAt ? `Thử lại ${dtt(r.nextAttemptAt)}` : ''} · {r.attempts} lần</small></> },
                { key: 'at', label: 'Lúc', sort: (r) => r.at, render: (r) => dtt(r.at) },
              ]}
              empty={{ title: 'Không có lỗi', body: 'Mọi tác vụ nền đang chạy bình thường.' }} />
          </Card>
        </div>
      )}
    </>
  );
}
