import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import type { AiRun, Suppression } from '../../domain/types';
import { useDb } from '../../services/store';
import { can, userName } from '../../services/core';
import { savePolicy } from '../../services/erp';
import { SUPPRESSION_LABEL, addSuppression, cancelRun, decideRunStep, removeSuppression, retryRun } from '../../services/ai';
import { API_SCOPES, WEBHOOK_EVENTS, createApiKey, deleteWebhook, revokeApiKey, saveWebhook, toggleWebhook, validateWebhookUrl } from '../../services/developer';
import { Btn, Card, Pill } from '../../components/ui/primitives';
import { DL, DataTable, FormDrawer, Kpi, NotFoundCard, confirmDialog, run, toast } from '../../components/kit/kit';
import { dtt } from '../../components/kit/format';
import { Header, Status } from '../shared';

const PRIORITY = { urgent: 'Khẩn cấp', high: 'Cao', medium: 'Trung bình', low: 'Thấp' } as const;
const DAYS = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];

/* ------------------------------------------------ SLA settings */
export function SlaPage() {
  const d = useDb();
  const [edit, setEdit] = useState(false);
  const p = d.policy;
  const editable = can(d, 'admin.settings');
  const now = new Date().toISOString().slice(0, 19);
  const open = d.tickets.filter((t) => !['resolved', 'closed'].includes(t.status));
  const breach = open.filter((t) => t.slaDue < now).length;
  const soon = open.filter((t) => t.slaDue >= now && t.slaDue < new Date(Date.now() + 4 * 3600_000).toISOString().slice(0, 19)).length;
  return (
    <>
      <Header crumbs={['ERP Lite', { label: 'Chăm sóc khách hàng', to: '/app/erp/tickets' }]} title="Cài đặt SLA" sub="Thời hạn phản hồi và xử lý theo mức ưu tiên, tính trong giờ làm việc. Áp dụng cho yêu cầu tạo mới." actions={editable ? <Btn kind="primary" onClick={() => setEdit(true)}>Chỉnh sửa SLA</Btn> : undefined} />
      <div className="kpis">
        <Kpi label="Yêu cầu đang mở" value={open.length} to="/app/erp/tickets" />
        <Kpi label="Quá SLA" value={breach} tone={breach ? 'danger' : undefined} to="/app/erp/tickets" />
        <Kpi label="Sắp đến hạn (4 giờ)" value={soon} tone={soon ? 'warn' : undefined} />
      </div>
      <div className="cols-2">
        <Card title="Mục tiêu theo mức ưu tiên" pad={false}>
          <table className="tbl" data-state="sla-targets"><thead><tr><th>Mức ưu tiên</th><th className="num">Phản hồi đầu tiên</th><th className="num">Xử lý xong</th></tr></thead>
            <tbody>{(Object.keys(PRIORITY) as (keyof typeof PRIORITY)[]).map((k) => <tr key={k}><td>{PRIORITY[k]}</td><td className="num">{p.sla[k].response} giờ</td><td className="num">{p.sla[k].resolve} giờ</td></tr>)}</tbody></table>
        </Card>
        <Card title="Giờ làm việc"><DL items={[['Khung giờ', `${p.businessHours.start} – ${p.businessHours.end}`], ['Ngày làm việc', p.businessHours.workdays.map((x) => DAYS[x]).join(', ')], ['Tạm dừng khi chờ khách', p.pauseWhenWaiting ? 'Có — thời gian chờ khách phản hồi không tính vào SLA' : 'Không']]} />
          <p className="note">Hạn SLA của yêu cầu đã tạo không đổi khi bạn sửa cài đặt.</p></Card>
      </div>
      <FormDrawer open={edit} onClose={() => setEdit(false)} title="Chỉnh sửa SLA" sub="Đơn vị: giờ làm việc."
        fields={[
          ...(Object.keys(PRIORITY) as (keyof typeof PRIORITY)[]).flatMap((k) => [{ name: `${k}_r`, label: `${PRIORITY[k]} · phản hồi`, type: 'number' as const, required: true }, { name: `${k}_x`, label: `${PRIORITY[k]} · xử lý`, type: 'number' as const, required: true }]),
          { name: 'start', label: 'Bắt đầu', required: true, hint: 'HH:MM' }, { name: 'end', label: 'Kết thúc', required: true, hint: 'HH:MM' },
          { name: 'days', label: 'Ngày làm việc', type: 'multicheck', options: [1, 2, 3, 4, 5, 6, 0].map((x) => ({ value: String(x), label: DAYS[x] })) },
          { name: 'pause', label: 'Tạm dừng SLA khi chờ khách phản hồi', type: 'checkbox' },
        ]}
        initial={{ ...Object.fromEntries((Object.keys(PRIORITY) as (keyof typeof PRIORITY)[]).flatMap((k) => [[`${k}_r`, p.sla[k].response], [`${k}_x`, p.sla[k].resolve]])), start: p.businessHours.start, end: p.businessHours.end, days: p.businessHours.workdays.map(String), pause: p.pauseWhenWaiting }}
        onSubmit={(v) => { savePolicy({ sla: Object.fromEntries((Object.keys(PRIORITY) as (keyof typeof PRIORITY)[]).map((k) => [k, { response: Number(v[`${k}_r`]), resolve: Number(v[`${k}_x`]) }])) as typeof p.sla, businessHours: { start: String(v.start), end: String(v.end), workdays: (v.days as string[]).map(Number).sort() }, pauseWhenWaiting: !!v.pause }); toast('Đã lưu cài đặt SLA'); }} />
    </>
  );
}

/* ------------------------------------------------ Email suppression list (inside AI settings) */
export function SuppressionCard() {
  const d = useDb();
  const [add, setAdd] = useState(false);
  const editable = can(d, 'ai.settings');
  return (
    <Card title="Danh sách chặn gửi email" extra={editable ? <Btn onClick={() => setAdd(true)}>Thêm địa chỉ</Btn> : undefined}>
      <p className="note">Email tới các địa chỉ này không qua được bước xác minh người nhận. Địa chỉ báo spam không thể gỡ chặn.</p>
      {d.suppressions.length ? <table className="tbl" data-state="suppressions"><thead><tr><th>Email</th><th>Lý do</th><th>Thêm lúc</th><th /></tr></thead>
        <tbody>{d.suppressions.map((s) => <tr key={s.email}><td>{s.email}{s.note && <small className="note" style={{ display: 'block' }}>{s.note}</small>}</td><td>{SUPPRESSION_LABEL[s.reason]}</td><td>{dtt(s.at)} · {userName(d, s.by)}</td>
          <td className="actions">{editable && s.reason !== 'complaint' && <button className="link" onClick={async () => { const r = await confirmDialog({ title: `Gỡ chặn ${s.email}?`, body: 'Email tới địa chỉ này sẽ lại được phép gửi sau khi xác minh.', input: { label: 'Lý do gỡ chặn', required: true }, confirm: 'Gỡ chặn' }); if (r) run(() => removeSuppression(s.email, r), 'Đã gỡ chặn'); }}>Gỡ chặn</button>}</td></tr>)}</tbody></table>
        : <p className="note">Chưa có địa chỉ nào bị chặn.</p>}
      <FormDrawer open={add} onClose={() => setAdd(false)} title="Thêm vào danh sách chặn" submitLabel="Chặn gửi"
        fields={[{ name: 'email', label: 'Email', type: 'email', required: true, full: true }, { name: 'reason', label: 'Lý do', type: 'select', required: true, full: true, options: (Object.keys(SUPPRESSION_LABEL) as Suppression['reason'][]).map((k) => ({ value: k, label: SUPPRESSION_LABEL[k] })) }, { name: 'note', label: 'Ghi chú', type: 'textarea', full: true }]}
        initial={{ email: '', reason: 'manual', note: '' }}
        onSubmit={(v) => { const held = addSuppression({ email: String(v.email), reason: v.reason as Suppression['reason'], note: String(v.note ?? '') }); toast(held ? `Đã chặn. ${held} email chưa gửi tới địa chỉ này cần xác minh lại.` : 'Đã thêm vào danh sách chặn'); }} />
    </Card>
  );
}

/* ------------------------------------------------ Developer access: API keys + webhooks */
export function DevelopersPage() {
  const d = useDb();
  const [newKey, setNewKey] = useState(false);
  const [hook, setHook] = useState<null | { id?: string }>(null);
  const [secret, setSecret] = useState<null | { label: string; value: string }>(null);
  const editing = hook?.id ? d.webhooks.find((w) => w.id === hook.id) : undefined;
  const copy = (v: string) => navigator.clipboard?.writeText(v).then(() => toast('Đã sao chép'), () => toast('Không sao chép được, hãy chọn và sao chép thủ công', 'danger'));
  return (
    <>
      <Header crumbs={['Quản trị hệ thống']} title="Nhà phát triển" sub="Khoá API và webhook để kết nối hệ thống khác. Trong bản demo, khoá không truy cập được dữ liệu và webhook không gửi ra ngoài." />
      {secret && <div className="banner success" data-state="secret-once"><span className="ic">✓</span><div><b>{secret.label} — chỉ hiển thị một lần</b>Sao chép và lưu ở nơi an toàn. Sau khi đóng, SotaSync chỉ lưu 4 ký tự cuối.
        <div className="row" style={{ gap: 8, marginTop: 8, flexWrap: 'wrap' }}><code className="secret" aria-label="Giá trị bí mật">{secret.value}</code><Btn onClick={() => copy(secret.value)}>Sao chép</Btn><Btn kind="ghost" onClick={() => setSecret(null)}>Tôi đã lưu, đóng lại</Btn></div></div></div>}
      <Card title="Khoá API" extra={<Btn kind="primary" onClick={() => setNewKey(true)}>Tạo khoá</Btn>} pad={false}>
        <DataTable rows={d.apiKeys} initialSort={{ key: 'created', dir: 'desc' }} empty={{ title: 'Chưa có khoá API' }}
          cols={[
            { key: 'name', label: 'Tên', sort: (k) => k.name, render: (k) => <><b>{k.name}</b><small className="note" style={{ display: 'block' }}>{k.prefix}••••{k.last4}</small></> },
            { key: 'scopes', label: 'Quyền', render: (k) => k.scopes.map((s) => API_SCOPES.find((x) => x.value === s)?.label ?? s).join(', ') },
            { key: 'created', label: 'Tạo', sort: (k) => k.createdAt, render: (k) => `${dtt(k.createdAt)} · ${userName(d, k.createdBy)}` },
            { key: 'used', label: 'Dùng gần nhất', render: (k) => (k.lastUsedAt ? dtt(k.lastUsedAt) : 'Chưa dùng') },
            { key: 'state', label: 'Trạng thái', render: (k) => (k.revokedAt ? <Pill tone="neutral">Đã thu hồi {dtt(k.revokedAt)}</Pill> : <Pill tone="success">Đang hoạt động</Pill>) },
            { key: 'act', label: '', render: (k) => (!k.revokedAt ? <button className="link" style={{ color: 'var(--kk-danger)' }} onClick={async () => { if (await confirmDialog({ title: `Thu hồi khoá “${k.name}”?`, body: 'Hệ thống dùng khoá này sẽ mất quyền truy cập ngay. Không thể hoàn tác.', danger: true, confirm: 'Thu hồi' }) !== false) run(() => revokeApiKey(k.id), 'Đã thu hồi khoá'); }}>Thu hồi</button> : null) },
          ]} />
      </Card>
      <Card title="Webhook" extra={<Btn onClick={() => setHook({})}>Thêm webhook</Btn>} pad={false}>
        {d.webhooks.length ? <table className="tbl" data-state="webhooks"><thead><tr><th>Địa chỉ</th><th>Sự kiện</th><th>Trạng thái</th><th /></tr></thead><tbody>{d.webhooks.map((w) => <tr key={w.id}>
          <td><b>{w.url}</b><small className="note" style={{ display: 'block' }}>Khoá ký ••••{w.secretLast4} · {dtt(w.createdAt)}</small></td>
          <td>{w.events.map((e) => WEBHOOK_EVENTS.find((x) => x.value === e)?.label ?? e).join(', ')}</td>
          <td>{w.enabled ? <Pill tone="success">Bật</Pill> : <Pill tone="neutral">Tắt</Pill>}</td>
          <td className="actions"><button className="link" onClick={() => setHook({ id: w.id })}>Sửa</button> · <button className="link" onClick={() => run(() => toggleWebhook(w.id), w.enabled ? 'Đã tắt webhook' : 'Đã bật webhook')}>{w.enabled ? 'Tắt' : 'Bật'}</button> · <button className="link" style={{ color: 'var(--kk-danger)' }} onClick={async () => { if (await confirmDialog({ title: 'Xoá webhook?', body: w.url, danger: true, confirm: 'Xoá' }) !== false) run(() => deleteWebhook(w.id), 'Đã xoá webhook'); }}>Xoá</button></td></tr>)}</tbody></table>
          : <div style={{ padding: 20 }}><p className="note">Chưa có webhook. Thêm địa chỉ https:// của hệ thống nhận sự kiện.</p></div>}
        <div style={{ padding: '12px 20px 20px' }}><p className="side-label" style={{ padding: 0 }}>NHẬT KÝ GỬI</p><p className="note" data-state="delivery-log-empty">Chưa có lần gửi nào. Bản demo không gửi dữ liệu tới địa chỉ bên ngoài.</p></div>
      </Card>
      <FormDrawer open={newKey} onClose={() => setNewKey(false)} title="Tạo khoá API" submitLabel="Tạo khoá" sub="Chỉ cấp quyền tối thiểu cần dùng."
        fields={[{ name: 'name', label: 'Tên khoá', required: true, full: true, hint: 'Ví dụ: Đồng bộ kế toán' }, { name: 'scopes', label: 'Quyền', type: 'multicheck', options: API_SCOPES }]} initial={{ name: '', scopes: ['crm.read'] }}
        onSubmit={(v) => { const r = createApiKey({ name: String(v.name), scopes: v.scopes as string[] }); setSecret({ label: `Khoá “${r.key.name}”`, value: r.secret }); }} />
      <FormDrawer open={!!hook} onClose={() => setHook(null)} title={editing ? 'Sửa webhook' : 'Thêm webhook'} submitLabel="Lưu"
        fields={[{ name: 'url', label: 'Địa chỉ nhận (https://)', required: true, full: true }, { name: 'events', label: 'Sự kiện', type: 'multicheck', options: WEBHOOK_EVENTS }]}
        initial={{ url: editing?.url ?? '', events: editing?.events ?? ['quote.accepted'] }}
        validate={(v): Record<string, string> => { const e = validateWebhookUrl(String(v.url ?? "")); return e ? { url: e } : {}; }}
        onSubmit={(v) => { const r = saveWebhook({ id: editing?.id, url: String(v.url), events: v.events as string[] }); if (r.secret) setSecret({ label: 'Khoá ký webhook', value: r.secret }); else toast('Đã lưu webhook'); }} />
    </>
  );
}

/* ------------------------------------------------ AI runs */
const RUN_STATUS: Record<AiRun['status'], { label: string; tone: 'info' | 'success' | 'warning' | 'danger' | 'neutral' }> = {
  queued: { label: 'Đang chờ', tone: 'neutral' }, running: { label: 'Đang chạy', tone: 'info' }, waiting_approval: { label: 'Chờ duyệt', tone: 'warning' },
  completed: { label: 'Hoàn tất', tone: 'success' }, failed: { label: 'Lỗi', tone: 'danger' }, cancelled: { label: 'Đã huỷ', tone: 'neutral' },
};
const STEP_ICON: Record<string, string> = { done: '✓', running: '…', waiting: '⏳', pending: '○', failed: '!', skipped: '–', rejected: '✕' };
const STEP_LABEL: Record<string, string> = { done: 'Xong', running: 'Đang chạy', waiting: 'Chờ người duyệt', pending: 'Chưa chạy', failed: 'Lỗi', skipped: 'Bỏ qua', rejected: 'Bị từ chối' };
const relLink = (r: AiRun) => (r.related ? ({ quote: `/app/erp/quotes/${r.related.id}`, invoice: `/app/erp/receivables/${r.related.id}`, inquiry: `/app/edu/inquiries/${r.related.id}` } as Record<string, string>)[r.related.type] : undefined);

export function AiRunsPage() {
  const d = useDb();
  const waiting = d.aiRuns.filter((r) => r.status === 'waiting_approval').length;
  return (
    <>
      <Header crumbs={['AI & Tự động hóa']} title="Lượt chạy tự động" sub="Mỗi lần quy tắc tự động chạy được ghi lại theo từng bước. Bước nhạy cảm (gửi ra ngoài, phân công, sửa dữ liệu) luôn chờ người duyệt." />
      <div className="kpis">
        <Kpi label="Chờ duyệt" value={waiting} tone={waiting ? 'warn' : undefined} />
        <Kpi label="Lỗi" value={d.aiRuns.filter((r) => r.status === 'failed').length} />
        <Kpi label="Hoàn tất" value={d.aiRuns.filter((r) => r.status === 'completed').length} />
      </div>
      <Card pad={false}>
        <DataTable rows={d.aiRuns} rowTo={(r) => `/app/ai/runs/${r.id}`} initialSort={{ key: 'at', dir: 'desc' }} search={(r) => `${r.id} ${r.title}`}
          filters={[{ key: 'st', label: 'Trạng thái', options: Object.entries(RUN_STATUS).map(([k, v]) => ({ value: k, label: v.label })), test: (r, v) => r.status === v }]}
          empty={{ title: 'Chưa có lượt chạy nào' }}
          cols={[
            { key: 'id', label: 'Mã', sort: (r) => r.id, render: (r) => r.id },
            { key: 'title', label: 'Nội dung', render: (r) => <><b>{r.title}</b><small className="note" style={{ display: 'block' }}>{r.trigger}</small></> },
            { key: 'st', label: 'Trạng thái', render: (r) => <Status m={RUN_STATUS} v={r.status} /> },
            { key: 'at', label: 'Cập nhật', sort: (r) => r.updatedAt, render: (r) => dtt(r.updatedAt) },
          ]} />
      </Card>
    </>
  );
}

export function AiRunDetail() {
  const { id } = useParams();
  const d = useDb();
  const r = d.aiRuns.find((x) => x.id === id);
  if (!r) return <NotFoundCard what="lượt chạy" back="/app/ai/runs" />;
  const rule = d.automations.find((a) => a.id === r.automationId);
  const link = relLink(r);
  const decide = async (ok: boolean) => {
    const step = r.steps.find((s) => s.status === 'waiting');
    const v = await confirmDialog({ title: ok ? 'Duyệt bước này?' : 'Từ chối bước này?', body: step?.name, confirm: ok ? 'Duyệt' : 'Từ chối', danger: !ok, input: { label: ok ? 'Ghi chú (không bắt buộc)' : 'Lý do từ chối', required: !ok, multiline: true } });
    if (v !== false) run(() => decideRunStep(r.id, ok, v || undefined), ok ? 'Đã duyệt bước' : 'Đã từ chối, lượt chạy dừng');
  };
  return (
    <>
      <Header crumbs={['AI & Tự động hóa', { label: 'Lượt chạy tự động', to: '/app/ai/runs' }]} title={`${r.id} · ${r.title}`} status={<Status m={RUN_STATUS} v={r.status} />}
        sub={`${r.trigger} · khởi tạo bởi ${userName(d, r.requestedBy)} · ${dtt(r.createdAt)}`}
        actions={<>
          {r.status === 'waiting_approval' && can(d, 'ai.send') && <><Btn kind="danger" onClick={() => decide(false)}>Từ chối</Btn><Btn kind="primary" onClick={() => decide(true)}>Duyệt bước</Btn></>}
          {['queued', 'running', 'waiting_approval'].includes(r.status) && <Btn onClick={async () => { if (await confirmDialog({ title: 'Huỷ lượt chạy?', body: 'Các bước chưa chạy sẽ bị bỏ qua. Bước đã xong không bị hoàn tác.', danger: true, confirm: 'Huỷ lượt chạy' }) !== false) run(() => cancelRun(r.id), 'Đã huỷ lượt chạy'); }}>Huỷ lượt chạy</Btn>}
          {r.status === 'failed' && <Btn kind="primary" onClick={() => run(() => retryRun(r.id), (n) => `Đã tạo lượt chạy lại ${n?.id}`)}>Chạy lại</Btn>}
        </>} />
      {r.status === 'failed' && r.error && <div className="banner danger"><span className="ic">!</span><div><b>Lượt chạy bị lỗi</b>{r.error}</div></div>}
      {r.status === 'waiting_approval' && <div className="banner" data-state="run-waiting"><span className="ic">⏳</span><div><b>Đang chờ người duyệt</b>{can(d, 'ai.send') ? 'Xem lại bước dưới đây rồi duyệt hoặc từ chối.' : 'Người có quyền gửi email sẽ duyệt bước này.'}</div></div>}
      <div className="dgrid">
        <Card title="Các bước"><ol className="rounds" data-state="run-steps">{r.steps.map((s, i) => <li key={i}><b>{STEP_ICON[s.status]} {i + 1}. {s.name}{s.sensitive && <span className="tag-rev">Cần duyệt</span>}</b><span>{STEP_LABEL[s.status]}{s.detail ? ` · ${s.detail}` : ''}</span>{s.decidedBy && <span>{s.status === 'rejected' ? 'Từ chối' : 'Duyệt'} bởi {userName(d, s.decidedBy)} · {dtt(s.decidedAt)}</span>}{s.note && <small>“{s.note}”</small>}</li>)}</ol></Card>
        <Card title="Chi tiết"><DL items={[['Quy tắc', rule ? <Link key="r" className="rl" to="/app/ai/automations">{rule.name}</Link> : '—'], ['Liên quan', link && r.related ? <Link key="l" className="rl" to={link}>{r.related.id}</Link> : '—'], ['Chạy lại từ', r.retryOf ? <Link key="p" className="rl" to={`/app/ai/runs/${r.retryOf}`}>{r.retryOf}</Link> : '—'], ['Cập nhật', dtt(r.updatedAt)]]} />
          <p className="note">Email do lượt chạy tạo chỉ vào hàng đợi gửi; trạng thái giao nhận cần kết nối nhà cung cấp email.</p></Card>
      </div>
    </>
  );
}
