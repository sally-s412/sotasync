import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import type { Payment, Ticket } from '../../domain/types';
import { INVOICE_STATE, ORDER_STATUS, PRIORITY, TICKET_STATUS } from '../../domain/labels';
import { agingBucket, invoiceBalance, invoiceState, quoteTotals } from '../../domain/rules';
import { useDb, today, nowISO } from '../../services/store';
import { accountName, can, userName } from '../../services/core';
import { commentTicket, issueMilestoneInvoice, recordPayment, saveTicket, setOrderStatus, validatePayment, reversePayment } from '../../services/erp';
import { createDraft } from '../../services/ai';
import { Btn, Card, Pill } from '../../components/ui/primitives';
import { BarList, DL, DataTable, FormDrawer, History, Kpi, NotFoundCard, confirmDialog, run, toast, useLoading } from '../../components/kit/kit';
import { dt, dtt, short, vnd } from '../../components/kit/format';
import { Header, Owner, Status, accountOptions, opts } from '../shared';

/* ------------------------------------------------ Orders */
export function OrdersPage() {
  const d = useDb();
  const loading = useLoading();
  const paid = (id: string) => d.invoices.filter((i) => i.orderId === id).reduce((a, i) => a + invoiceBalance(i, d.payments).paid, 0);
  return (
    <>
      <Header crumbs={['ERP Lite']} title="Đơn bán" sub="Đơn bán được tạo từ báo giá đã duyệt và được khách chấp nhận." />
      <DataTable rows={d.orders} loading={loading} rowTo={(o) => `/app/erp/orders/${o.id}`} initialSort={{ key: 'created', dir: 'desc' }} search={(o) => `${o.id} ${o.quoteId} ${accountName(d, o.accountId)}`}
        filters={[{ key: 'status', label: 'Trạng thái', options: opts(ORDER_STATUS), test: (o, v) => o.status === v }]}
        cols={[
          { key: 'id', label: 'Số đơn', sort: (o) => o.id, render: (o) => <><Link className="id" to={`/app/erp/orders/${o.id}`}>{o.id}</Link><small>từ {o.quoteId}</small></> },
          { key: 'acc', label: 'Khách hàng', sort: (o) => accountName(d, o.accountId), render: (o) => accountName(d, o.accountId) },
          { key: 'status', label: 'Trạng thái', sort: (o) => o.status, render: (o) => <Status m={ORDER_STATUS} v={o.status} /> },
          { key: 'total', label: 'Giá trị', num: true, sort: (o) => o.total, render: (o) => vnd(o.total) },
          { key: 'paid', label: 'Đã thu', num: true, sort: (o) => paid(o.id), render: (o) => <>{vnd(paid(o.id))}<small>{Math.round((paid(o.id) / o.total) * 100)}%</small></> },
          { key: 'created', label: 'Ngày tạo', sort: (o) => o.createdAt, render: (o) => dt(o.createdAt) },
        ]} empty={{ title: 'Chưa có đơn bán', body: 'Tạo đơn bán từ một báo giá đã được khách chấp nhận.' }} />
    </>
  );
}

export function OrderDetail() {
  const { id } = useParams();
  const d = useDb();
  const o = d.orders.find((x) => x.id === id);
  if (!o) return <NotFoundCard what="đơn bán" back="/app/erp/orders" />;
  const q = d.quotes.find((x) => x.id === o.quoteId);
  const invs = d.invoices.filter((i) => i.orderId === o.id);
  const paid = invs.reduce((a, i) => a + invoiceBalance(i, d.payments).paid, 0);
  const T = today();
  const editable = can(d, 'erp.edit');
  return (
    <>
      <Header crumbs={['ERP Lite', { label: 'Đơn bán', to: '/app/erp/orders' }]} title={o.id} status={<Status m={ORDER_STATUS} v={o.status} />}
        sub={<><Link className="rl" to={`/app/crm/accounts/${o.accountId}`}>{accountName(d, o.accountId)}</Link> · từ <Link className="rl" to={`/app/erp/quotes/${o.quoteId}`}>{o.quoteId}</Link> · {dt(o.createdAt)}</>}
        actions={editable && o.status !== 'completed' && o.status !== 'cancelled' && <>
          {o.status === 'open' && <Btn onClick={() => run(() => setOrderStatus(o.id, 'in_progress'), 'Đã chuyển sang Đang triển khai')}>Bắt đầu triển khai</Btn>}
          <Btn kind="danger" onClick={async () => { if (invs.some((i) => invoiceBalance(i, d.payments).paid > 0)) { toast('Đơn đã có thanh toán, không thể huỷ.', 'danger'); return; } if (await confirmDialog({ title: `Huỷ ${o.id}?`, confirm: 'Huỷ đơn', danger: true })) run(() => setOrderStatus(o.id, 'cancelled'), 'Đã huỷ đơn bán'); }}>Huỷ đơn</Btn>
        </>} />
      <div className="kpis">
        <Kpi label="Giá trị đơn" value={short(o.total)} sub="Chưa gồm thuế" />
        <Kpi label="Đã xuất công nợ" value={short(invs.reduce((a, i) => a + i.amount, 0))} sub={`${invs.length}/${o.milestones.length} đợt`} />
        <Kpi label="Đã thu" value={short(paid)} sub={`${Math.round((paid / o.total) * 100)}% giá trị đơn`} />
        <Kpi label="Còn phải thu" value={short(invs.reduce((a, i) => a + invoiceBalance(i, d.payments).remaining, 0))} to={`/app/erp/receivables?q=${o.id}`} />
      </div>
      <div className="dgrid">
        <div className="stack">
          <Card pad={false} title="Đợt thanh toán">
            <table className="tbl"><thead><tr><th>Đợt</th><th className="num">Tỷ lệ</th><th className="num">Số tiền</th><th>Hạn</th><th>Công nợ</th><th /></tr></thead><tbody>
              {o.milestones.map((m, i) => { const inv = invs.find((x) => x.id === m.invoiceId); return (
                <tr key={m.name}><td>{m.name}</td><td className="num">{m.pct}%</td><td className="num">{vnd(Math.round((o.total * m.pct) / 100))}</td><td>{dt(m.due)}</td>
                  <td>{inv ? <><Link className="id" to={`/app/erp/receivables/${inv.id}`}>{inv.id}</Link> <Status m={INVOICE_STATE} v={invoiceState(inv, d.payments, T)} /></> : <span className="note">Chưa xuất</span>}</td>
                  <td className="actions">{!inv && editable && o.status !== 'cancelled' && <button className="link" onClick={async () => { if (await confirmDialog({ title: `Tạo công nợ ${m.name}?`, body: `${vnd(Math.round((o.total * m.pct) / 100))} · hạn ${dt(m.due)}`, confirm: 'Tạo công nợ' })) run(() => issueMilestoneInvoice(o.id, i), (r) => `Đã tạo ${r.id}`); }}>Tạo công nợ</button>}</td></tr>); })}
            </tbody></table>
          </Card>
          {q && <Card pad={false} title="Hạng mục"><table className="tbl"><thead><tr><th>Mô tả</th><th className="num">SL</th><th className="num">Thành tiền</th></tr></thead><tbody>{q.lines.map((l) => <tr key={l.id}><td>{l.description}</td><td className="num">{l.qty} {l.unit}</td><td className="num">{vnd(Math.round(l.qty * l.price * (1 - l.discountPct / 100)))}</td></tr>)}</tbody><tfoot><tr><td colSpan={2} className="num"><b>Tổng</b></td><td className="num"><b>{vnd(quoteTotals(q).total)}</b></td></tr></tfoot></table></Card>}
        </div>
        <div className="stack">
          <Card title="Chi tiết"><DL items={[['Khách hàng', accountName(d, o.accountId)], ['Phụ trách', <Owner key="o" id={o.ownerId} />], ['Điều khoản', q?.paymentTerms], ['Khách chấp nhận', q?.acceptance ? `${q.acceptance.by} · ${dt(q.acceptance.at)}` : '—']]} /></Card>
          <Card title="Chăm sóc sau bán">{d.tickets.filter((t) => t.orderId === o.id).map((t) => <p key={t.id}><Link className="rl" to={`/app/erp/tickets/${t.id}`}>{t.id}</Link> <span className="note">· {t.subject}</span></p>)}<Link className="btn ghost" to={`/app/erp/tickets?new=${o.accountId}&order=${o.id}`}>Tạo yêu cầu hỗ trợ</Link></Card>
          <Card title="Lịch sử"><History id={o.id} extraIds={invs.map((i) => i.id)} /></Card>
        </div>
      </div>
    </>
  );
}

/* ------------------------------------------------ Receivables */
export function PaymentDrawer({ invoiceId, open, onClose }: { invoiceId: string; open: boolean; onClose: () => void }) {
  const d = useDb();
  const inv = d.invoices.find((i) => i.id === invoiceId);
  if (!inv) return null;
  const { remaining } = invoiceBalance(inv, d.payments);
  return (
    <FormDrawer open={open} onClose={onClose} title={`Ghi nhận thanh toán · ${inv.id}`} submitLabel="Ghi nhận"
      sub={<>Còn phải thu <b>{vnd(remaining)}</b>. Chỉ ghi nhận khoản tiền đã đối chiếu với sao kê ngân hàng hoặc phiếu thu.</>}
      fields={[
        { name: 'amount', label: 'Số tiền (₫)', type: 'money', required: true, hint: 'Có thể ghi nhận một phần' },
        { name: 'date', label: 'Ngày nhận tiền', type: 'date', required: true },
        { name: 'method', label: 'Hình thức', type: 'select', required: true, options: [{ value: 'bank_transfer', label: 'Chuyển khoản' }, { value: 'cash', label: 'Tiền mặt' }] },
        { name: 'reference', label: 'Số chứng từ / UNC', placeholder: 'UNC 1209-001' },
        { name: 'note', label: 'Ghi chú', type: 'textarea' },
      ]}
      initial={{ amount: remaining, date: today(), method: 'bank_transfer', reference: '', note: '' }}
      validate={(v) => validatePayment(d, { invoiceId, amount: Number(v.amount), date: String(v.date), method: String(v.method) })}
      onSubmit={(v) => { const r = recordPayment({ invoiceId, amount: Number(v.amount), date: String(v.date), method: v.method as Payment['method'], reference: String(v.reference || '') || undefined, note: String(v.note || '') || undefined }); toast(r.remaining === 0 ? `Đã ghi nhận thanh toán thủ công. ${inv.id} đã thu đủ.` : `Đã ghi nhận thanh toán thủ công. Còn phải thu ${vnd(r.remaining)}.`); }} />
  );
}

export function ReceivablesPage() {
  const d = useDb();
  const loading = useLoading();
  const T = today();
  const [pay, setPay] = useState<string | null>(null);
  const open = d.invoices.filter((i) => !['paid', 'cancelled'].includes(invoiceState(i, d.payments, T)));
  const sum = (l: typeof open) => l.reduce((a, i) => a + invoiceBalance(i, d.payments).remaining, 0);
  const buckets = (['current', '1-30', '31-60', '60+'] as const).map((b) => ({ b, list: open.filter((i) => agingBucket(i, T) === b) }));
  return (
    <>
      <Header crumbs={['ERP Lite']} title="Công nợ phải thu" sub="Theo dõi hoá đơn theo hạn và ghi nhận các khoản khách đã thanh toán." />
      <div className="kpis">
        <Kpi label="Tổng còn phải thu" value={short(sum(open))} sub={`${open.length} hoá đơn`} to="/app/erp/receivables?state=" />
        <Kpi label="Quá hạn" value={short(sum(open.filter((i) => invoiceState(i, d.payments, T) === 'overdue')))} sub={`${open.filter((i) => invoiceState(i, d.payments, T) === 'overdue').length} hoá đơn`} to="/app/erp/receivables?state=overdue" tone="danger" />
        <Kpi label="Đến hạn trong 7 ngày" value={short(sum(open.filter((i) => ['due_soon', 'partial'].includes(invoiceState(i, d.payments, T)))))} to="/app/erp/receivables?state=due_soon" tone="warn" />
        <Kpi label="Đã thu 30 ngày" value={short(d.payments.filter((p) => p.date >= new Date(Date.now() - 30 * 864e5).toISOString().slice(0, 10)).reduce((a, p) => a + p.amount, 0))} to="/app/erp/payments" />
      </div>
      <Card title="Tuổi nợ" className="mb">
        <BarList items={buckets.map(({ b, list }) => ({ label: { current: 'Trong hạn', '1-30': 'Quá hạn 1–30 ngày', '31-60': 'Quá hạn 31–60 ngày', '60+': 'Quá hạn > 60 ngày' }[b], value: sum(list), sub: `${list.length} hoá đơn`, to: `/app/erp/receivables?aging=${b}` }))} format={short} />
      </Card>
      <div style={{ height: 20 }} />
      <DataTable rows={d.invoices} loading={loading} rowTo={(i) => `/app/erp/receivables/${i.id}`} initialSort={{ key: 'due', dir: 'asc' }} search={(i) => `${i.id} ${i.description} ${accountName(d, i.accountId)} ${i.orderId ?? ''}`}
        filters={[
          { key: 'state', label: 'Trạng thái', options: opts(INVOICE_STATE), test: (i, v) => invoiceState(i, d.payments, T) === v || (v === 'due_soon' && invoiceState(i, d.payments, T) === 'partial') },
          { key: 'aging', label: 'Tuổi nợ', options: [{ value: 'current', label: 'Trong hạn' }, { value: '1-30', label: '1–30 ngày' }, { value: '31-60', label: '31–60 ngày' }, { value: '60+', label: '> 60 ngày' }], test: (i, v) => invoiceBalance(i, d.payments).remaining > 0 && agingBucket(i, T) === v },
          { key: 'account', label: 'Khách hàng', options: accountOptions(d).filter((a) => d.invoices.some((i) => i.accountId === a.value)), test: (i, v) => i.accountId === v },
        ]}
        cols={[
          { key: 'id', label: 'Hoá đơn', sort: (i) => i.id, render: (i) => <><Link className="id" to={`/app/erp/receivables/${i.id}`}>{i.id}</Link><small>{i.description}</small></> },
          { key: 'acc', label: 'Khách hàng', sort: (i) => accountName(d, i.accountId), render: (i) => accountName(d, i.accountId) },
          { key: 'due', label: 'Hạn', sort: (i) => i.dueDate, render: (i) => dt(i.dueDate) },
          { key: 'state', label: 'Trạng thái', sort: (i) => invoiceState(i, d.payments, T), render: (i) => <Status m={INVOICE_STATE} v={invoiceState(i, d.payments, T)} /> },
          { key: 'amount', label: 'Giá trị', num: true, sort: (i) => i.amount, render: (i) => vnd(i.amount) },
          { key: 'rem', label: 'Còn phải thu', num: true, sort: (i) => invoiceBalance(i, d.payments).remaining, render: (i) => <b>{vnd(invoiceBalance(i, d.payments).remaining)}</b> },
          { key: 'act', label: '', render: (i) => can(d, 'erp.payment') && invoiceBalance(i, d.payments).remaining > 0 && <button className="link" onClick={() => setPay(i.id)}>Ghi nhận thu</button> },
        ]} />
      {pay && <PaymentDrawer invoiceId={pay} open onClose={() => setPay(null)} />}
    </>
  );
}

export function InvoiceDetail() {
  const { id } = useParams();
  const d = useDb();
  const nav = useNavigate();
  const [pay, setPay] = useState(false);
  const inv = d.invoices.find((i) => i.id === id);
  if (!inv) return <NotFoundCard what="hoá đơn" back="/app/erp/receivables" />;
  const T = today();
  const { paid, remaining } = invoiceBalance(inv, d.payments);
  const st = invoiceState(inv, d.payments, T);
  const pays = d.payments.filter((p) => p.invoiceId === inv.id);
  return (
    <>
      <Header crumbs={['ERP Lite', { label: 'Công nợ', to: '/app/erp/receivables' }]} title={inv.id} status={<Status m={INVOICE_STATE} v={st} />}
        sub={<><Link className="rl" to={`/app/crm/accounts/${inv.accountId}`}>{accountName(d, inv.accountId)}</Link> · {inv.description}</>}
        actions={<>
          {remaining > 0 && can(d, 'ai.use') && <Btn icon="sparkles" onClick={() => { const m = run(() => createDraft('payment_reminder', { type: 'invoice', id: inv.id })); if (m) nav(`/app/ai/compose/${m.id}`); }}>Soạn thư nhắc</Btn>}
          {remaining > 0 && can(d, 'erp.payment') && <Btn kind="primary" onClick={() => setPay(true)}>Ghi nhận thanh toán</Btn>}
        </>} />
      <div className="kpis">
        <Kpi label="Giá trị" value={vnd(inv.amount)} />
        <Kpi label="Đã thu" value={vnd(paid)} sub={`${Math.round((paid / inv.amount) * 100)}%`} />
        <Kpi label="Còn phải thu" value={vnd(remaining)} tone={st === 'overdue' ? 'danger' : undefined} sub={st === 'overdue' ? `Quá hạn từ ${dt(inv.dueDate)}` : `Hạn ${dt(inv.dueDate)}`} />
      </div>
      <div className="dgrid">
        <Card pad={false} title="Lịch sử thanh toán">
          <table className="tbl"><thead><tr><th>Phiếu</th><th>Ngày nhận</th><th>Hình thức</th><th>Chứng từ</th><th className="num">Số tiền</th><th>Người ghi nhận</th><th /></tr></thead><tbody>
            {pays.map((p) => <tr key={p.id} data-reversed={p.reversedBy ? 'true' : undefined} style={p.reversedBy ? { color: 'var(--kk-text-muted)' } : undefined}><td>{p.id}{p.reversedBy && <span className="tag-rev">Đã đảo · {p.reversedBy}</span>}{p.reversalOf && <span className="tag-rev">Bút toán đảo</span>}</td><td>{dt(p.date)}</td><td>{p.method === 'cash' ? 'Tiền mặt' : 'Chuyển khoản'}</td><td>{p.reference ?? '—'}{p.note && <small>{p.note}</small>}</td><td className="num">{vnd(p.amount)}</td><td>{userName(d, p.recordedBy)}<small>{dtt(p.recordedAt)}</small></td>
              <td className="actions">{can(d, 'erp.payment') && !p.reversalOf && !p.reversedBy && <button className="link" style={{ color: 'var(--kk-danger)' }} onClick={async () => { const r = await confirmDialog({ title: `Đảo bút toán ${p.id}?`, body: `Tạo một bút toán âm ${vnd(-p.amount)} liên kết với ${p.id}. Phiếu gốc vẫn được giữ, không bị xoá.`, input: { label: 'Lý do đảo (ví dụ: ghi nhận nhầm hoá đơn, ngân hàng hoàn tiền)', required: true }, danger: true, confirm: 'Đảo bút toán' }); if (r) run(() => reversePayment(p.id, r), 'Đã đảo bút toán, số còn phải thu đã cập nhật'); }}>Đảo bút toán</button>}</td></tr>)}
          </tbody></table>
          {!pays.length && <p className="note" style={{ padding: 20 }}>Chưa có khoản thanh toán nào được ghi nhận.</p>}
        </Card>
        <div className="stack">
          <Card title="Chi tiết"><DL items={[['Khách hàng', accountName(d, inv.accountId)], ['Đơn bán', inv.orderId ? <Link className="rl" to={`/app/erp/orders/${inv.orderId}`}>{inv.orderId}</Link> : '—'], ['Ngày xuất', dt(inv.issueDate)], ['Hạn thanh toán', dt(inv.dueDate)]]} /></Card>
          <Card title="Lịch sử"><History type="invoice" id={inv.id} /></Card>
        </div>
      </div>
      <PaymentDrawer invoiceId={inv.id} open={pay} onClose={() => setPay(false)} />
    </>
  );
}

export function PaymentsPage() {
  const d = useDb();
  const loading = useLoading();
  return (
    <>
      <Header crumbs={['ERP Lite']} title="Lịch sử thanh toán" sub="Các khoản thu đã được kế toán đối chiếu và ghi nhận thủ công. Ghi nhận sai được đảo bằng bút toán âm, không xoá." />
      <DataTable rows={d.payments} loading={loading} initialSort={{ key: 'date', dir: 'desc' }} search={(p) => `${p.id} ${p.invoiceId} ${p.reference ?? ''} ${accountName(d, d.invoices.find((i) => i.id === p.invoiceId)?.accountId)}`}
        filters={[{ key: 'method', label: 'Hình thức', options: [{ value: 'bank_transfer', label: 'Chuyển khoản' }, { value: 'cash', label: 'Tiền mặt' }], test: (p, v) => p.method === v }]}
        cols={[
          { key: 'id', label: 'Phiếu', sort: (p) => p.id, render: (p) => <>{p.id}{p.reversedBy && <span className="tag-rev">Đã đảo</span>}{p.reversalOf && <span className="tag-rev">Đảo {p.reversalOf}</span>}</> },
          { key: 'inv', label: 'Hoá đơn', sort: (p) => p.invoiceId, render: (p) => <><Link className="id" to={`/app/erp/receivables/${p.invoiceId}`}>{p.invoiceId}</Link><small>{accountName(d, d.invoices.find((i) => i.id === p.invoiceId)?.accountId)}</small></> },
          { key: 'date', label: 'Ngày nhận', sort: (p) => p.date, render: (p) => dt(p.date) },
          { key: 'method', label: 'Hình thức', render: (p) => (p.method === 'cash' ? 'Tiền mặt' : 'Chuyển khoản') },
          { key: 'ref', label: 'Chứng từ', render: (p) => p.reference ?? '—' },
          { key: 'amount', label: 'Số tiền', num: true, sort: (p) => p.amount, render: (p) => vnd(p.amount) },
          { key: 'by', label: 'Ghi nhận bởi', render: (p) => <Owner id={p.recordedBy} /> },
        ]} empty={{ title: 'Chưa có thanh toán', body: 'Ghi nhận thanh toán từ màn hình Công nợ.' }} />
    </>
  );
}

/* ------------------------------------------------ Tickets */
export function TicketsPage() {
  const d = useDb();
  const loading = useLoading();
  const nav = useNavigate();
  const [sp, setSp] = useSearchParams();
  const [add, setAdd] = useState<string | null>(null);
  useEffect(() => { if (sp.get('new')) setAdd(sp.get('new')); }, [sp]);
  const now = nowISO();
  const support = d.users.filter((u) => ['r-support', 'r-owner', 'r-sales-mgr'].includes(u.roleId)).map((u) => ({ value: u.id, label: u.name }));
  return (
    <>
      <Header crumbs={['ERP Lite']} title="Chăm sóc khách hàng" sub="Yêu cầu hỗ trợ sau bán, theo dõi SLA và lịch sử xử lý." actions={<Btn kind="primary" icon="inbox" onClick={() => setAdd('1')}>Tạo yêu cầu</Btn>} />
      <DataTable rows={d.tickets} loading={loading} rowTo={(t) => `/app/erp/tickets/${t.id}`} initialSort={{ key: 'sla', dir: 'asc' }} search={(t) => `${t.id} ${t.subject} ${accountName(d, t.accountId)}`}
        filters={[
          { key: 'status', label: 'Trạng thái', options: opts(TICKET_STATUS), test: (t, v) => t.status === v },
          { key: 'priority', label: 'Ưu tiên', options: opts(PRIORITY), test: (t, v) => t.priority === v },
          { key: 'sla', label: 'SLA', options: [{ value: 'breach', label: 'Quá SLA' }, { value: 'open', label: 'Đang mở' }], test: (t, v) => !['resolved', 'closed'].includes(t.status) && (v === 'open' || t.slaDue < now) },
          { key: 'owner', label: 'Người xử lý', options: support, test: (t, v) => t.ownerId === v },
        ]}
        cols={[
          { key: 'id', label: 'Mã', sort: (t) => t.id, render: (t) => <Link className="id" to={`/app/erp/tickets/${t.id}`}>{t.id}</Link> },
          { key: 'subject', label: 'Tiêu đề', sort: (t) => t.subject, render: (t) => <><b>{t.subject}</b><small>{accountName(d, t.accountId)}</small></> },
          { key: 'priority', label: 'Ưu tiên', sort: (t) => ['low', 'medium', 'high', 'urgent'].indexOf(t.priority), render: (t) => <Status m={PRIORITY} v={t.priority} /> },
          { key: 'status', label: 'Trạng thái', sort: (t) => t.status, render: (t) => <Status m={TICKET_STATUS} v={t.status} /> },
          { key: 'sla', label: 'Hạn SLA', sort: (t) => (['resolved', 'closed'].includes(t.status) ? 'z' : t.slaDue), render: (t) => (['resolved', 'closed'].includes(t.status) ? <span className="note">—</span> : <span style={{ color: t.slaDue < now ? 'var(--kk-danger)' : undefined }}>{dtt(t.slaDue)}{t.slaDue < now && <small>Quá SLA</small>}</span>) },
          { key: 'owner', label: 'Người xử lý', sort: (t) => userName(d, t.ownerId), render: (t) => <Owner id={t.ownerId} /> },
        ]} />
      <FormDrawer open={!!add} onClose={() => { setAdd(null); if (sp.get('new')) setSp({}, { replace: true }); }} title="Tạo yêu cầu hỗ trợ"
        fields={[
          { name: 'accountId', label: 'Khách hàng', type: 'select', options: accountOptions(d), required: true, full: true },
          { name: 'subject', label: 'Tiêu đề', required: true, full: true }, { name: 'description', label: 'Mô tả', type: 'textarea' },
          { name: 'priority', label: 'Ưu tiên', type: 'select', options: opts(PRIORITY), required: true, hint: 'SLA: Khẩn 4h · Cao 8h · TB 48h · Thấp 72h' },
          { name: 'channel', label: 'Kênh', type: 'select', required: true, options: [{ value: 'email', label: 'Email' }, { value: 'phone', label: 'Điện thoại' }, { value: 'portal', label: 'Cổng khách hàng' }, { value: 'chat', label: 'Chat' }] },
          { name: 'ownerId', label: 'Người xử lý', type: 'select', options: support, required: true },
        ]}
        initial={{ accountId: add && add !== '1' ? add : '', subject: '', description: '', priority: 'medium', channel: 'email', ownerId: support[0]?.value ?? d.currentUserId }}
        onSubmit={(v) => { const t = saveTicket({ ...(v as unknown as Ticket), orderId: sp.get('order') ?? undefined }); toast(`Đã tạo ${t.id}`); nav(`/app/erp/tickets/${t.id}`); }} />
    </>
  );
}

export function TicketDetail() {
  const { id } = useParams();
  const d = useDb();
  const [text, setText] = useState('');
  const [internal, setInternal] = useState(true);
  const t = d.tickets.find((x) => x.id === id);
  if (!t) return <NotFoundCard what="yêu cầu hỗ trợ" back="/app/erp/tickets" />;
  const now = nowISO();
  const support = d.users.filter((u) => ['r-support', 'r-owner', 'r-sales-mgr'].includes(u.roleId));
  const closed = ['resolved', 'closed'].includes(t.status);
  return (
    <>
      <Header crumbs={['ERP Lite', { label: 'Chăm sóc khách hàng', to: '/app/erp/tickets' }]} title={`${t.id} · ${t.subject}`} status={<><Status m={TICKET_STATUS} v={t.status} /><Status m={PRIORITY} v={t.priority} /></>}
        sub={<><Link className="rl" to={`/app/crm/accounts/${t.accountId}`}>{accountName(d, t.accountId)}</Link> · tạo {dtt(t.createdAt)}</>}
        actions={<>
          {!closed && <Btn onClick={() => run(() => saveTicket({ ...t, status: 'waiting' }), 'Đã chuyển sang Chờ khách')} disabled={t.status === 'waiting'}>Chờ khách</Btn>}
          {!closed && <Btn kind="primary" icon="check" onClick={async () => { const r = await confirmDialog({ title: 'Đánh dấu đã giải quyết?', input: { label: 'Cách giải quyết', required: true, multiline: true } }); if (r) { run(() => commentTicket(t.id, `Giải quyết: ${r}`, false)); run(() => saveTicket({ ...t, status: 'resolved' }), 'Đã giải quyết yêu cầu'); } }}>Đã giải quyết</Btn>}
          {t.status === 'resolved' && <Btn onClick={() => run(() => saveTicket({ ...t, status: 'closed' }), 'Đã đóng yêu cầu')}>Đóng</Btn>}
          {closed && <Btn onClick={() => run(() => saveTicket({ ...t, status: 'in_progress' }), 'Đã mở lại yêu cầu')}>Mở lại</Btn>}
        </>} />
      {!closed && t.slaDue < now && <div className="banner danger"><span className="ic">!</span><div><b>Quá hạn SLA</b>Hạn xử lý {dtt(t.slaDue)}. Ưu tiên phản hồi khách hàng.</div></div>}
      <div className="dgrid">
        <div className="stack">
          <Card title="Mô tả"><p style={{ font: '400 14.5px/1.6 var(--font-app)' }}>{t.description || '—'}</p></Card>
          <Card title="Trao đổi & ghi chú">
            <div className="timeline">
              {t.comments.map((c, i) => <div className="tl" key={i}><span className={`tl-ic ${c.internal ? '' : 'success'}`}>{c.internal ? '🔒' : '↩'}</span><div><b>{userName(d, c.by)} {c.internal ? <Pill tone="neutral" dot={false}>Nội bộ</Pill> : <Pill tone="info" dot={false}>Phản hồi khách</Pill>}</b><p style={{ margin: '4px 0' }}>{c.text}</p><span>{dtt(c.at)}</span></div></div>)}
              {!t.comments.length && <p className="note">Chưa có trao đổi.</p>}
            </div>
            <form className="stack" style={{ gap: 8, marginTop: 16 }} onSubmit={(e) => { e.preventDefault(); if (run(() => commentTicket(t.id, text, internal), internal ? 'Đã thêm ghi chú nội bộ' : 'Đã lưu nội dung phản hồi') !== undefined) setText(''); }}>
              <textarea className="input" style={{ height: 80, padding: 10 }} aria-label="Nội dung" value={text} onChange={(e) => setText(e.target.value)} placeholder={internal ? 'Ghi chú cho đội nội bộ…' : 'Nội dung đã trao đổi với khách…'} />
              <div className="row" style={{ justifyContent: 'space-between' }}>
                <label className="chkline row" style={{ gap: 6 }}><input type="checkbox" checked={internal} onChange={(e) => setInternal(e.target.checked)} /> Ghi chú nội bộ</label>
                <Btn kind="primary" type="submit" disabled={!text.trim()}>{internal ? 'Thêm ghi chú' : 'Lưu phản hồi'}</Btn>
              </div>
              {!internal && <p className="note">Lưu lại nội dung đã phản hồi khách qua điện thoại/email. Để gửi email từ SotaSync, dùng AI › Soạn email.</p>}
            </form>
          </Card>
        </div>
        <div className="stack">
          <Card title="Xử lý">
            <div className="stack" style={{ gap: 10 }}>
              <label className="field"><span className="note">Người xử lý</span><select className="input" value={t.ownerId} onChange={(e) => run(() => saveTicket({ ...t, ownerId: e.target.value }), 'Đã đổi người xử lý')}>{support.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</select></label>
              <label className="field"><span className="note">Ưu tiên</span><select className="input" value={t.priority} onChange={(e) => run(() => saveTicket({ ...t, priority: e.target.value as Ticket['priority'] }), 'Đã đổi mức ưu tiên')}>{opts(PRIORITY).map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</select></label>
            </div>
          </Card>
          <Card title="Chi tiết"><DL items={[['Khách hàng', accountName(d, t.accountId)], ['Kênh', { email: 'Email', phone: 'Điện thoại', portal: 'Cổng khách hàng', chat: 'Chat' }[t.channel]], ['Hạn SLA', dtt(t.slaDue)], ['Đơn bán', t.orderId ? <Link className="rl" to={`/app/erp/orders/${t.orderId}`}>{t.orderId}</Link> : '—']]} /></Card>
          <Card title="Lịch sử"><History type="ticket" id={t.id} /></Card>
        </div>
      </div>
    </>
  );
}
