/**
 * Customer care and the business dashboard for api mode (real backend only, no sample data).
 * SLA figures come from the server (`ticket.sla`); the screen only formats them.
 */
import { useMemo, useState } from 'react';
import { CommentsCard } from './CommentsApi';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Btn, Card, Field, Pill, type Tone } from '../components/ui/primitives';
import { BarList, ColumnChart, DL, DataTable, FormDrawer, Kpi, confirmDialog, toast } from '../components/kit/kit';
import { dtt, vnd } from '../components/kit/format';
import { Header, Status } from '../features/shared';
import { sessionPort } from '../services/data';
import { invalidate, useQuery } from '../services/data/hooks';
import { ApiError } from '../services/data/errors';
import { newRequestKey } from '../services/data/http/client';
import { salesApi, type Priority, type SlaTargets, type Ticket, type TicketStatus } from '../services/data/http/sales';
import { ConflictBanner, ErrorState, LoadingState } from './states';
import { STAGE } from './PipelineApi';
import { EMAIL_STATE, ProviderBanner } from './EmailApi';

export const TICKET_STATE: Record<string, { label: string; tone: Tone }> = {
  open: { label: 'Mới', tone: 'info' }, in_progress: { label: 'Đang xử lý', tone: 'info' }, waiting_customer: { label: 'Chờ khách', tone: 'warning' },
  resolved: { label: 'Đã giải quyết', tone: 'success' }, closed: { label: 'Đã đóng', tone: 'neutral' },
};
const PRIORITY: Record<Priority, { label: string; tone: Tone }> = {
  P1: { label: 'P1 Khẩn cấp', tone: 'danger' }, P2: { label: 'P2 Cao', tone: 'warning' }, P3: { label: 'P3 Bình thường', tone: 'info' }, P4: { label: 'P4 Thấp', tone: 'neutral' },
};
const CHANNEL: Record<string, string> = { email: 'Email', phone: 'Điện thoại', chat: 'Chat', portal: 'Cổng khách hàng', other: 'Khác' };
const MOVE_LABEL: Record<TicketStatus, string> = { open: 'Mở lại', in_progress: 'Đang xử lý', waiting_customer: 'Chờ khách phản hồi', resolved: 'Giải quyết', closed: 'Đóng yêu cầu' };
const useMe = () => useQuery('session:me', () => sessionPort.me()).data;
const fail = (e: unknown, onConflict?: () => void) => {
  if (e instanceof ApiError && e.kind === 'precondition' && onConflict) { onConflict(); return; }
  toast(e instanceof ApiError ? e.message : 'Không thể hoàn tất thao tác. Vui lòng thử lại.', 'danger');
};
const left = (min: number) => {
  const a = Math.abs(min); const s = a >= 1440 ? `${Math.floor(a / 1440)} ngày ${Math.floor((a % 1440) / 60)} giờ` : a >= 60 ? `${Math.floor(a / 60)} giờ ${a % 60} phút` : `${a} phút`;
  return min < 0 ? `quá ${s}` : `còn ${s}`;
};
function SlaPill({ t }: { t: Ticket }) {
  if (t.status === 'resolved' || t.status === 'closed') return t.sla.resolutionBreached ? <Pill tone="danger">Đã trễ SLA</Pill> : <Pill tone="success">Đúng SLA</Pill>;
  if (t.sla.paused) return <Pill tone="neutral">Tạm dừng</Pill>;
  if (t.sla.resolutionBreached || t.sla.firstResponseBreached) return <Pill tone="danger">Trễ SLA</Pill>;
  const m = t.sla.minutesLeft ?? 0;
  return <Pill tone={m < 120 ? 'warning' : 'success'}>{left(m)}</Pill>;
}

/* ------------------------------------------------ Tickets */
export function TicketsApiPage() {
  const nav = useNavigate();
  const me = useMe();
  const perms = me?.permissions ?? [];
  const [view, setView] = useState<'active' | 'mine' | 'breached' | 'all'>('active');
  const [add, setAdd] = useState(false);
  const [key, setKey] = useState(newRequestKey);
  const list = useQuery(`care:tickets:${view}`, () => salesApi.tickets(view === 'all' ? {} : { view }));
  const all = useQuery('care:tickets:active', () => salesApi.tickets({ view: 'active' }));
  const customers = useQuery('sales:customers', () => salesApi.customers());
  const active = all.data?.items ?? [];
  const canWrite = perms.includes('ticket:write');
  return (
    <>
      <Header crumbs={['Chăm sóc khách hàng']} title="Yêu cầu hỗ trợ" sub="Mỗi yêu cầu có thời hạn phản hồi và xử lý theo mức ưu tiên. Thời hạn tạm dừng khi chờ khách phản hồi."
        actions={<>
          {perms.includes('workspace:settings') && <Btn onClick={() => nav('/app/care/sla')}>Cài đặt SLA</Btn>}
          {canWrite && <Btn kind="primary" icon="mail" onClick={() => setAdd(true)}>Tạo yêu cầu</Btn>}
        </>} />
      {!all.error && <div className="kpis">
        <Kpi label="Đang mở" value={String(active.length)} sub={`${active.filter((t) => !t.assignee).length} chưa có người nhận`} />
        <Kpi label="Trễ SLA" value={String(active.filter((t) => !t.sla.paused && (t.sla.resolutionBreached || t.sla.firstResponseBreached)).length)} tone="danger" />
        <Kpi label="Khẩn cấp (P1)" value={String(active.filter((t) => t.priority === 'P1').length)} tone="warn" />
        <Kpi label="Chờ khách" value={String(active.filter((t) => t.status === 'waiting_customer').length)} />
      </div>}
      <div className="row" style={{ gap: 8, marginBottom: 12, flexWrap: 'wrap' }}>
        {([['active', 'Đang mở'], ['mine', 'Tôi nhận'], ['breached', 'Trễ SLA'], ['all', 'Tất cả']] as const).map(([v, l]) => <Btn key={v} kind={view === v ? 'primary' : 'secondary'} onClick={() => setView(v)}>{l}</Btn>)}
      </div>
      {list.error ? <ErrorState error={list.error} retry={list.refetch} /> : (
        <DataTable rows={list.data?.items ?? []} loading={list.loading} rowTo={(t) => `/app/care/tickets/${t.id}`} initialSort={{ key: 'created', dir: 'desc' }}
          exportAs={{ file: 'yeu-cau-ho-tro', cols: [{ label: 'Số', value: (t) => t.number }, { label: 'Tiêu đề', value: (t) => t.subject }, { label: 'Khách hàng', value: (t) => t.customer.name },
            { label: 'Ưu tiên', value: (t) => t.priority }, { label: 'Trạng thái', value: (t) => TICKET_STATE[t.status]?.label ?? t.status }, { label: 'Hạn phản hồi', value: (t) => t.sla.firstResponseDue ?? '' },
            { label: 'Hạn giải quyết', value: (t) => t.sla.resolutionDue ?? '' }, { label: 'Người nhận', value: (t) => t.assignee?.displayName ?? '' }, { label: 'Tạo lúc', value: (t) => t.audit.createdAt }] }}
          search={(t) => `${t.number} ${t.subject} ${t.customer.name}`}
          filters={[{ key: 'priority', label: 'Ưu tiên', options: Object.entries(PRIORITY).map(([value, p]) => ({ value, label: p.label })), test: (t, v) => t.priority === v }]}
          cols={[
            { key: 'number', label: 'Yêu cầu', sort: (t) => t.number, render: (t) => <><Link className="id" to={`/app/care/tickets/${t.id}`}>{t.number}</Link><small>{t.subject}</small></> },
            { key: 'customer', label: 'Khách hàng', sort: (t) => t.customer.name, render: (t) => t.customer.name },
            { key: 'priority', label: 'Ưu tiên', sort: (t) => t.priority, render: (t) => <Status m={PRIORITY} v={t.priority} /> },
            { key: 'status', label: 'Trạng thái', sort: (t) => t.status, render: (t) => <Status m={TICKET_STATE} v={t.status} /> },
            { key: 'sla', label: 'SLA', sort: (t) => t.sla.resolutionDue, render: (t) => <SlaPill t={t} /> },
            { key: 'assignee', label: 'Người nhận', sort: (t) => t.assignee?.displayName ?? '', render: (t) => t.assignee?.displayName ?? '—' },
            { key: 'created', label: 'Tạo lúc', sort: (t) => t.audit.createdAt, render: (t) => dtt(t.audit.createdAt) },
          ]}
          empty={{ title: view === 'breached' ? 'Không có yêu cầu trễ SLA' : 'Chưa có yêu cầu hỗ trợ', body: canWrite ? 'Tạo yêu cầu khi khách hàng liên hệ qua email, điện thoại hoặc chat.' : 'Nhân viên chăm sóc khách hàng tạo và xử lý yêu cầu.' }} />
      )}
      <FormDrawer open={add} onClose={() => setAdd(false)} title="Tạo yêu cầu hỗ trợ" initial={{ customerId: '', subject: '', description: '', channel: 'email', priority: 'P3', mine: true }}
        fields={[
          { name: 'customerId', label: 'Khách hàng', type: 'select', required: true, full: true, options: (customers.data?.items ?? []).map((c) => ({ value: c.id, label: c.name })) },
          { name: 'subject', label: 'Tiêu đề', required: true, full: true },
          { name: 'description', label: 'Nội dung khách báo', type: 'textarea', required: true },
          { name: 'channel', label: 'Kênh', type: 'select', required: true, options: Object.entries(CHANNEL).map(([value, label]) => ({ value, label })) },
          { name: 'priority', label: 'Ưu tiên', type: 'select', required: true, options: Object.entries(PRIORITY).map(([value, p]) => ({ value, label: p.label })) },
          { name: 'mine', label: 'Tôi nhận xử lý', type: 'checkbox' },
        ]}
        onSubmit={async (v) => {
          const t = await salesApi.createTicket({ customerId: String(v.customerId), subject: String(v.subject).trim(), description: String(v.description).trim(), channel: String(v.channel), priority: v.priority as Priority, assigneeId: v.mine ? me?.id ?? null : null }, key);
          setKey(newRequestKey()); invalidate('care:'); toast(`Đã tạo ${t.number}`); nav(`/app/care/tickets/${t.id}`);
        }} />
    </>
  );
}

export function TicketApiDetail() {
  const { id = '' } = useParams();
  const me = useMe();
  const perms = me?.permissions ?? [];
  const [conflict, setConflict] = useState(false);
  const [msg, setMsg] = useState('');
  const [internal, setInternal] = useState(false);
  const [alsoEmail, setAlsoEmail] = useState(false);
  const [busy, setBusy] = useState(false);
  const q = useQuery(`care:ticket:${id}`, () => salesApi.ticket(id));
  if (q.loading && !q.data) return <LoadingState rows={3} height={80} />;
  if (q.error) return <ErrorState error={q.error} retry={q.refetch} notFound={{ title: 'Không tìm thấy yêu cầu', back: '/app/care/tickets', backLabel: 'Quay lại danh sách' }} />;
  const t = q.data!;
  const canWrite = perms.includes('ticket:write') && t.status !== 'closed';
  const run = async (verb: Parameters<typeof salesApi.ticketAction>[1], body: Record<string, unknown>, done: string) => {
    setBusy(true);
    try { await salesApi.ticketAction(t, verb, body); invalidate('care:'); toast(done); return true; } catch (e) { fail(e, () => setConflict(true)); return false; } finally { setBusy(false); }
  };
  const move = async (to: TicketStatus) => {
    if (to === 'resolved') {
      const r = await confirmDialog({ title: 'Giải quyết yêu cầu?', body: 'Ghi lại cách đã xử lý để khách và đồng nghiệp tra cứu.', confirm: 'Giải quyết', input: { label: 'Cách xử lý', required: true, multiline: true } });
      if (r === false) return; await run('transition', { status: to, resolution: r }, 'Đã giải quyết yêu cầu'); return;
    }
    if (to === 'closed' && !(await confirmDialog({ title: 'Đóng yêu cầu?', body: 'Yêu cầu đã đóng không mở lại được; nếu khách báo lại, hãy tạo yêu cầu mới.', confirm: 'Đóng yêu cầu' }))) return;
    await run('transition', { status: to }, `Đã chuyển sang ${TICKET_STATE[to].label}`);
  };
  const send = async () => {
    const withMail = !internal && alsoEmail;
    if (msg.trim() && (await run(internal ? 'note' : 'reply', { body: msg.trim(), ...(withMail ? { email: true } : {}) }, internal ? 'Đã lưu ghi chú nội bộ' : withMail ? 'Đã ghi nhận trả lời và đưa email vào hàng gửi' : 'Đã ghi nhận trả lời khách'))) { setMsg(''); invalidate('email:'); }
  };
  const prio = async () => {
    const r = await confirmDialog({ title: 'Đổi mức ưu tiên', body: 'Thời hạn được tính lại từ lúc tạo yêu cầu.', confirm: 'Đổi', input: { label: 'Mức mới (P1, P2, P3 hoặc P4)', required: true } });
    if (r === false) return;
    const p = String(r).trim().toUpperCase();
    if (!['P1', 'P2', 'P3', 'P4'].includes(p)) { toast('Chọn P1, P2, P3 hoặc P4', 'danger'); return; }
    await run('reprioritize', { priority: p }, `Đã đổi sang ${p}`);
  };
  return (
    <>
      <Header crumbs={['Chăm sóc khách hàng', { label: 'Yêu cầu hỗ trợ', to: '/app/care/tickets' }]} title={`${t.number} · ${t.subject}`}
        status={<Status m={TICKET_STATE} v={t.status} />}
        sub={<><Link className="rl" to={`/app/crm/customers/${t.customer.id}`}>{t.customer.name}</Link> · {CHANNEL[t.channel] ?? t.channel} · <Status m={PRIORITY} v={t.priority} /></>}
        actions={canWrite && <>{t.allowedActions.map((a) => <Btn key={a} kind={a === 'resolved' ? 'primary' : 'secondary'} disabled={busy} onClick={() => move(a)}>{MOVE_LABEL[a]}</Btn>)}</>} />
      {conflict && <ConflictBanner onReload={() => { setConflict(false); void q.refetch(); }} onDismiss={() => setConflict(false)} />}
      <div className="dgrid">
        <div className="stack">
          <Card title="Diễn biến">
            <ol className="timeline" data-state="ticket-events">
              {t.events.map((e) => (
                <li key={e.id} className={e.kind === 'note' ? 'muted' : ''}>
                  <b>{e.kind === 'created' ? 'Khách báo' : e.kind === 'reply' ? 'Trả lời khách' : e.kind === 'note' ? 'Ghi chú nội bộ' : e.kind === 'status' ? `Chuyển sang ${TICKET_STATE[String(e.data?.to)]?.label ?? e.data?.to}` : e.kind === 'assign' ? (e.data?.to ? 'Đã giao người xử lý' : 'Bỏ giao') : `Đổi ưu tiên ${e.data?.from} → ${e.data?.to}`}</b>
                  <span className="note"> · {e.by.displayName} · {dtt(e.at)}</span>
                  {e.body && <p style={{ whiteSpace: 'pre-wrap', margin: '4px 0 0' }}>{e.body}</p>}
                  {typeof e.data?.emailId === 'string' && <TicketMailState ticketId={t.id} id={e.data.emailId} initial={String(e.data.emailStatus)} />}
                </li>
              ))}
            </ol>
          </Card>
          {canWrite && t.status !== 'resolved' && (
            <Card title={internal ? 'Ghi chú nội bộ' : 'Trả lời khách'}>
              <Field label={internal ? 'Chỉ người trong không gian làm việc thấy' : 'Nội dung trả lời'} htmlFor="t-msg">
                <textarea id="t-msg" rows={4} value={msg} onChange={(e) => setMsg(e.target.value)} />
              </Field>
              <div className="row" style={{ gap: 8, justifyContent: 'space-between', flexWrap: 'wrap' }}>
                <span className="row" style={{ gap: 14, flexWrap: 'wrap' }}>
                  <label className="row" style={{ gap: 6 }}><input type="checkbox" checked={internal} onChange={(e) => setInternal(e.target.checked)} /> Ghi chú nội bộ</label>
                  {!internal && perms.includes('email:send') && <label className="row" style={{ gap: 6 }}><input type="checkbox" checked={alsoEmail} onChange={(e) => setAlsoEmail(e.target.checked)} /> Gửi kèm email cho khách</label>}
                </span>
                <Btn kind="primary" disabled={busy || !msg.trim()} onClick={send}>{internal ? 'Lưu ghi chú' : 'Ghi nhận trả lời'}</Btn>
              </div>
              {!internal && <p className="note">Trả lời được ghi vào yêu cầu và dừng đồng hồ phản hồi đầu tiên. {alsoEmail ? 'Email được gửi tới người liên hệ chính của khách hàng; trạng thái gửi hiện ngay dưới câu trả lời.' : 'Không gửi email nếu không chọn “Gửi kèm email”.'}</p>}
              {!internal && alsoEmail && <ProviderBanner />}
            </Card>
          )}
          <CommentsCard entityType="ticket" entityId={id} />
        </div>
        <div className="stack">
          <Card title="SLA"><DL items={[
            ['Phản hồi đầu tiên', t.sla.firstRespondedAt ? <>{dtt(t.sla.firstRespondedAt)} {t.sla.firstResponseBreached ? <Pill tone="danger">Trễ</Pill> : <Pill tone="success">Đúng hạn</Pill>}</> : <>hạn {dtt(t.sla.firstResponseDue)} {t.sla.firstResponseBreached && <Pill tone="danger">Trễ</Pill>}</>],
            ['Hạn xử lý', <>{dtt(t.sla.resolutionDue)} <SlaPill t={t} /></>],
            ['Mở lại', String(t.reopenCount)],
          ]} /></Card>
          <Card title="Chi tiết" extra={canWrite && <span className="row" style={{ gap: 10 }}>
            {t.assignee?.id !== me?.id ? <button className="link" disabled={busy} onClick={() => run('assign', { assigneeId: me?.id }, 'Bạn đã nhận yêu cầu')}>Nhận xử lý</button>
              : <button className="link" disabled={busy} onClick={() => run('assign', { assigneeId: null }, 'Đã bỏ nhận')}>Bỏ nhận</button>}
            {t.status !== 'resolved' && <button className="link" disabled={busy} onClick={prio}>Đổi ưu tiên</button>}
          </span>}>
            <DL items={[['Người nhận', t.assignee?.displayName ?? '—'], ['Kênh', CHANNEL[t.channel] ?? t.channel], ['Tạo bởi', `${t.audit.createdBy?.displayName ?? ''} · ${dtt(t.audit.createdAt)}`],
              ...(t.resolution ? [['Cách xử lý', t.resolution] as [string, string]] : []), ['Phiên bản', String(t.version)]]} />
          </Card>
        </div>
      </div>
    </>
  );
}

/** Live delivery state of the email sent with a reply (from the outbox, not from the ticket event). */
function TicketMailState({ ticketId, id, initial }: { ticketId: string; id: string; initial: string }) {
  const q = useQuery(`email:ticket:${ticketId}`, () => salesApi.emails({ entityType: 'ticket', entityId: ticketId }));
  const m = q.data?.items.find((x) => x.id === id);
  const st = m?.status ?? initial;
  return <span className="row" style={{ gap: 6, marginTop: 4 }}><span className="note">Email:</span><Status m={EMAIL_STATE} v={st} />{m?.lastError && st !== 'sent' && <small className="note">{m.lastError}</small>}</span>;
}

/* ------------------------------------------------ SLA policy */
const PRIORITIES: Priority[] = ['P1', 'P2', 'P3', 'P4'];
export function SlaPolicyApiPage() {
  const me = useMe();
  const q = useQuery('care:sla', () => salesApi.slaPolicy());
  const [draft, setDraft] = useState<{ targets: SlaTargets; reopen: number } | null>(null);
  const [conflict, setConflict] = useState(false);
  const [busy, setBusy] = useState(false);
  const f = useMemo(() => draft ?? (q.data ? { targets: q.data.targets, reopen: q.data.reopenWindowDays } : null), [draft, q.data]);
  if (q.loading && !q.data) return <LoadingState rows={3} height={60} />;
  if (q.error) return <ErrorState error={q.error} retry={q.refetch} />;
  const canEdit = !!me?.permissions.includes('workspace:settings');
  const set = (p: Priority, k: 'firstResponseMin' | 'resolutionMin', hours: number) => setDraft({ ...f!, targets: { ...f!.targets, [p]: { ...f!.targets[p], [k]: Math.round(hours * 60) } } });
  const save = async () => {
    setBusy(true);
    try { await salesApi.updateSlaPolicy({ targets: f!.targets, reopenWindowDays: f!.reopen }, q.data!.version); setDraft(null); invalidate('care:sla'); toast('Đã lưu chính sách SLA'); }
    catch (e) { fail(e, () => setConflict(true)); } finally { setBusy(false); }
  };
  return (
    <>
      <Header crumbs={['Chăm sóc khách hàng', { label: 'Yêu cầu hỗ trợ', to: '/app/care/tickets' }]} title="Chính sách SLA"
        sub="Thời hạn tính theo giờ liên tục (chưa trừ ngoài giờ làm việc và ngày nghỉ). Áp dụng cho yêu cầu tạo mới hoặc đổi ưu tiên sau khi lưu."
        actions={canEdit && <Btn kind="primary" disabled={busy || !draft} onClick={save}>Lưu</Btn>} />
      {conflict && <ConflictBanner onReload={() => { setConflict(false); setDraft(null); void q.refetch(); }} onDismiss={() => setConflict(false)} />}
      {q.data!.isDefault && <div className="banner"><span className="ic">i</span><div><b>Đang dùng mức đề xuất mặc định</b>Các mức này là đề xuất, chưa phải chính sách đã duyệt. Điều chỉnh theo cam kết với khách hàng của bạn.</div></div>}
      <Card pad={false}>
        <div className="tbl-wrap"><table className="tbl"><thead><tr><th>Mức ưu tiên</th><th className="num">Phản hồi đầu tiên (giờ)</th><th className="num">Xử lý xong (giờ)</th></tr></thead><tbody>
          {PRIORITIES.map((p) => (
            <tr key={p}>
              <td><Status m={PRIORITY} v={p} /></td>
              {(['firstResponseMin', 'resolutionMin'] as const).map((k) => (
                <td key={k} className="num"><input className="input" style={{ width: 110, textAlign: 'right' }} type="number" min={0.25} step={0.25} disabled={!canEdit}
                  aria-label={`${p} ${k === 'firstResponseMin' ? 'phản hồi' : 'xử lý'}`} value={f!.targets[p][k] / 60} onChange={(e) => set(p, k, Number(e.target.value))} /></td>
              ))}
            </tr>
          ))}
        </tbody></table></div>
      </Card>
      <Card title="Mở lại yêu cầu">
        <Field label="Cho phép mở lại trong (ngày) sau khi giải quyết" htmlFor="sla-reopen">
          <input id="sla-reopen" type="number" min={0} max={90} disabled={!canEdit} value={f!.reopen} onChange={(e) => setDraft({ ...f!, reopen: Number(e.target.value) })} />
        </Field>
      </Card>
    </>
  );
}

/* ------------------------------------------------ Dashboard */
const MONTH = (m: string) => `T${Number(m.slice(5))}/${m.slice(2, 4)}`;
export function DashboardPanel() {
  const d = useQuery('dash:summary', () => salesApi.dashboard());
  if (d.loading && !d.data) return <LoadingState rows={2} height={90} />;
  if (d.error) return <ErrorState error={d.error} retry={d.refetch} />;
  const x = d.data!;
  return (
    <div className="stack" data-state="dashboard">
      <div className="kpis">
        {x.sales && <Kpi label="Cơ hội đang theo đuổi" value={vnd(x.sales.openPipeline.amount)} sub={`${x.sales.openPipeline.count} cơ hội`} to="/app/crm/opportunities" />}
        {x.receivables && <Kpi label="Công nợ phải thu" value={vnd(x.receivables.outstanding)} sub={x.receivables.overdue.count ? `${vnd(x.receivables.overdue.amount)} quá hạn` : 'Không có quá hạn'} tone={x.receivables.overdue.count ? 'danger' : undefined} to="/app/sales/invoices" />}
        {x.quotations && <Kpi label="Báo giá chờ duyệt" value={String(x.quotations.pendingApproval.count)} sub={vnd(x.quotations.pendingApproval.amount)} to="/app/sales/quotations" />}
        {x.activities && <Kpi label="Hoạt động quá hạn" value={String(x.activities.overdue)} sub={`${x.activities.dueToday} việc đến hạn hôm nay`} tone={x.activities.overdue ? 'warn' : undefined} to="/app/crm/activities" />}
        {x.care && <Kpi label="Yêu cầu trễ SLA" value={String(x.care.breached)} sub={`${x.care.active} đang mở · ${x.care.unassigned} chưa nhận`} tone={x.care.breached ? 'danger' : undefined} to="/app/care/tickets" />}
      </div>
      <div className="dgrid">
        <div className="stack">
          {x.receivables && <Card title="Tiền đã thu theo tháng" extra={<span className="note">{vnd(x.receivables.collectedThisMonth)} tháng này</span>}>
            {x.receivables.collectedByMonth.some((m) => m.collected > 0)
              ? <ColumnChart label="Tiền đã thu theo tháng" format={vnd} data={x.receivables.collectedByMonth.map((m) => ({ label: MONTH(m.month), value: m.collected }))} />
              : <p className="note">Chưa có khoản thu nào trong 6 tháng gần nhất. Số liệu xuất hiện khi kế toán ghi nhận thanh toán.</p>}
          </Card>}
          {x.sales && <Card title="Cơ hội theo giai đoạn" extra={x.sales.winRate90d !== null ? <span className="note">Tỷ lệ thắng 90 ngày: {x.sales.winRate90d}%</span> : undefined}>
            <BarList format={vnd} items={x.sales.byStage.filter((s) => s.stage !== 'lost').map((s) => ({ label: STAGE[s.stage].label, value: s.amount, sub: `${s.count} cơ hội`, to: '/app/crm/opportunities' }))} />
          </Card>}
        </div>
        {(x.leads || x.quotations || x.sales) && <div className="stack"><Card title="Tháng này">
          <DL items={[
            ...(x.leads ? [['Lead mới', String(x.leads.newThisMonth)], ['Lead đang mở', String(x.leads.open)]] as [string, string][] : []),
            ...(x.sales ? [['Cơ hội thắng', `${x.sales.wonThisMonth.count} · ${vnd(x.sales.wonThisMonth.amount)}`]] as [string, string][] : []),
            ...(x.quotations ? [['Báo giá được chấp nhận', `${x.quotations.acceptedThisMonth.count} · ${vnd(x.quotations.acceptedThisMonth.amount)}`], ['Báo giá chờ khách phản hồi', String(x.quotations.awaitingCustomer)]] as [string, string][] : []),
          ]} />
        </Card></div>}
      </div>
      <p className="note">Số liệu tính trực tiếp từ dữ liệu của không gian làm việc lúc {dtt(x.generatedAt)} ({x.timeZone}). Bạn chỉ thấy phần thuộc quyền của mình.</p>
    </div>
  );
}
