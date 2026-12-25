/**
 * Sales orders, invoices and payments for api mode. Payments record money the accountant has already confirmed;
 * SotaSync does not move money. Corrections are reversals (a negative entry); nothing is edited or deleted.
 */
import { useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Btn, Card, Pill } from '../components/ui/primitives';
import { DL, DataTable, FormDrawer, Kpi, confirmDialog, toast } from '../components/kit/kit';
import { dt, dtt, vnd } from '../components/kit/format';
import { Header, Status } from '../features/shared';
import { sessionPort } from '../services/data';
import { invalidate, useQuery } from '../services/data/hooks';
import { ApiError } from '../services/data/errors';
import { newRequestKey } from '../services/data/http/client';
import { salesApi, VND, type Invoice, type Payment } from '../services/data/http/sales';
import { ConflictBanner, ErrorState, LoadingState } from './states';
import type { Tone } from '../components/ui/primitives';
import { today } from './QuotationsApi';
import { DocumentActions } from './DocumentActions';

const ORDER_STATE: Record<string, { label: string; tone: Tone }> = { draft: { label: 'Nháp', tone: 'neutral' }, confirmed: { label: 'Đã xác nhận', tone: 'success' } };
const INV_STATE: Record<string, { label: string; tone: Tone }> = {
  open: { label: 'Chưa đến hạn', tone: 'neutral' }, due_soon: { label: 'Sắp đến hạn', tone: 'warning' }, partial: { label: 'Thu một phần', tone: 'info' },
  overdue: { label: 'Quá hạn', tone: 'danger' }, paid: { label: 'Đã thu đủ', tone: 'success' }, cancelled: { label: 'Đã huỷ', tone: 'neutral' },
};
const METHOD: Record<string, string> = { bank_transfer: 'Chuyển khoản', cash: 'Tiền mặt' };
const outstanding = (i: Invoice) => i.status !== 'cancelled' && i.remaining.amount > 0;
const usePerms = () => useQuery('session:me', () => sessionPort.me()).data?.permissions ?? [];
/** One request key per open form, so a retry after an unknown outcome replays instead of duplicating. */
function useKey() { const [k, setK] = useState(newRequestKey); return [k, () => setK(newRequestKey())] as const; }

/* ------------------------------------------------ Orders */
export function OrdersApiPage() {
  const list = useQuery('sales:orders', () => salesApi.orders());
  return (
    <>
      <Header crumbs={['ERP Lite']} title="Đơn bán" sub="Đơn bán nháp được tạo từ báo giá khách đã chấp nhận, đã xác minh và có hợp đồng." />
      {list.error ? <ErrorState error={list.error} retry={list.refetch} /> : (
        <DataTable rows={list.data?.items ?? []} loading={list.loading} rowTo={(o) => `/app/sales/orders/${o.id}`} initialSort={{ key: 'number', dir: 'desc' }}
          exportAs={{ file: 'don-ban', cols: [{ label: 'Số đơn', value: (o) => o.number }, { label: 'Khách hàng', value: (o) => o.customer.name },
            { label: 'Trạng thái', value: (o) => ORDER_STATE[o.status]?.label ?? o.status }, { label: 'Giá trị (₫)', value: (o) => o.grandTotal.amount }] }}
          search={(o) => `${o.number} ${o.customer.name}`}
          cols={[
            { key: 'number', label: 'Số đơn', sort: (o) => o.number, render: (o) => <Link className="id" to={`/app/sales/orders/${o.id}`}>{o.number}</Link> },
            { key: 'cust', label: 'Khách hàng', sort: (o) => o.customer.name, render: (o) => <b>{o.customer.name}</b> },
            { key: 'status', label: 'Trạng thái', render: (o) => <Status m={ORDER_STATE} v={o.status} /> },
            { key: 'total', label: 'Giá trị', num: true, sort: (o) => o.grandTotal.amount, render: (o) => vnd(o.grandTotal.amount) },
          ]}
          empty={{ title: 'Chưa có đơn bán', body: 'Tạo đơn bán từ một báo giá đã được khách chấp nhận.' }} />
      )}
    </>
  );
}

export function OrderApiDetail() {
  const { id = '' } = useParams();
  const nav = useNavigate();
  const perms = usePerms();
  const [add, setAdd] = useState(false);
  const [key, nextKey] = useKey();
  const o = useQuery(`sales:order:${id}`, () => salesApi.order(id));
  const inv = useQuery(`sales:invoices:order:${id}`, () => salesApi.invoices({ salesOrderId: id }));
  const invoiced = (inv.data?.items ?? []).filter((i) => i.status !== 'cancelled').reduce((s, i) => s + i.amount.amount, 0);
  const rest = (o.data?.grandTotal.amount ?? 0) - invoiced;
  const init = useMemo(() => ({ description: '', amount: rest > 0 ? rest : '', issueDate: today(), dueDate: '' }), [rest]);
  if (o.loading && !o.data) return <LoadingState rows={4} height={80} />;
  if (o.error) return <ErrorState error={o.error} retry={o.refetch} notFound={{ title: 'Không tìm thấy đơn bán', back: '/app/sales/orders', backLabel: 'Quay lại danh sách' }} />;
  const x = o.data!;
  const canInvoice = perms.includes('invoice:create') && rest > 0;
  return (
    <>
      <Header crumbs={['ERP Lite', { label: 'Đơn bán', to: '/app/sales/orders' }]} title={`${x.number} · ${x.customer.name}`} status={<Status m={ORDER_STATE} v={x.status} />}
        sub={<>Từ <Link className="rl" to={`/app/sales/quotations/${x.quotationId}`}>báo giá</Link> · tạo {dt(x.audit.createdAt)} bởi {x.audit.createdBy?.displayName ?? ''}</>}
        actions={canInvoice && <Btn kind="primary" icon="file" onClick={() => setAdd(true)}>Lập hoá đơn</Btn>} />
      <div className="kpis">
        <Kpi label="Giá trị đơn" value={vnd(x.grandTotal.amount)} />
        <Kpi label="Đã lập hoá đơn" value={vnd(invoiced)} />
        <Kpi label="Chưa lập hoá đơn" value={vnd(Math.max(rest, 0))} />
      </div>
      <div className="dgrid">
        <div className="stack">
          <Card pad={false} title="Hạng mục">
            <div className="tbl-wrap"><table className="tbl"><thead><tr><th>Mô tả</th><th className="num">SL</th><th>ĐVT</th><th className="num">Đơn giá</th><th className="num">CK</th><th className="num">Thành tiền</th></tr></thead><tbody>
              {x.lines.map((l) => <tr key={l.lineNo}><td>{l.description}</td><td className="num">{l.quantity}</td><td>{l.unit ?? ''}</td><td className="num">{vnd(l.unitPrice.amount)}</td><td className="num">{l.discountPercent}%</td><td className="num">{vnd(l.lineTotal.amount)}</td></tr>)}
            </tbody><tfoot><tr><td colSpan={5} className="num"><b>Tổng (chưa thuế)</b></td><td className="num"><b>{vnd(x.totals.grandTotal.amount)}</b></td></tr></tfoot></table></div>
          </Card>
          <Card pad={false} title="Hoá đơn của đơn bán">
            {inv.error ? <ErrorState error={inv.error} retry={inv.refetch} /> : (inv.data?.items.length ?? 0) === 0 ? <p className="note" style={{ padding: '0 22px 18px' }}>Chưa có hoá đơn.</p> : (
              <div className="tbl-wrap"><table className="tbl"><thead><tr><th>Số</th><th>Nội dung</th><th className="num">Số tiền</th><th className="num">Còn phải thu</th><th>Hạn</th><th>Trạng thái</th></tr></thead><tbody>
                {inv.data!.items.map((i) => <tr key={i.id}><td><Link className="id" to={`/app/sales/invoices/${i.id}`}>{i.number}</Link></td><td>{i.description}</td><td className="num">{vnd(i.amount.amount)}</td><td className="num">{i.cancellation ? '—' : vnd(i.remaining.amount)}</td><td>{dt(i.dueDate)}</td><td><Status m={INV_STATE} v={i.status} /></td></tr>)}
              </tbody></table></div>
            )}
          </Card>
        </div>
        <div className="stack">
          <Card title="Chi tiết"><DL items={[['Khách hàng', x.customer.name], ['Thanh toán', x.paymentTerms ?? '—'], ['Tiền tệ', x.currency], ['Phiên bản', String(x.version)]]} /></Card>
        </div>
      </div>
      <FormDrawer open={add} onClose={() => setAdd(false)} title="Lập hoá đơn" submitLabel="Lập hoá đơn"
        sub={`Tổng các hoá đơn không vượt giá trị đơn. Còn có thể lập: ${vnd(Math.max(rest, 0))}. Đây là chứng từ công nợ nội bộ, không phải hoá đơn điện tử.`}
        fields={[
          { name: 'description', label: 'Nội dung', required: true, full: true, placeholder: 'Đợt 1 · 50% khi ký' },
          { name: 'amount', label: 'Số tiền (₫)', type: 'money', required: true },
          { name: 'issueDate', label: 'Ngày lập', type: 'date', required: true },
          { name: 'dueDate', label: 'Hạn thanh toán', type: 'date', required: true },
        ]}
        initial={init}
        validate={(v) => {
          const e: Record<string, string> = {};
          const a = Number(v.amount);
          if (String(v.description ?? '').trim().length < 3) e.description = 'Nội dung cần ít nhất 3 ký tự';
          if (!(a > 0)) e.amount = 'Số tiền phải lớn hơn 0'; else if (a > rest) e.amount = `Tối đa ${vnd(rest)}`;
          if (String(v.issueDate) > today()) e.issueDate = 'Ngày lập không được ở tương lai';
          if (v.dueDate && String(v.dueDate) < String(v.issueDate)) e.dueDate = 'Hạn thanh toán không sớm hơn ngày lập';
          return e;
        }}
        onSubmit={async (v) => {
          const r = await salesApi.createInvoice({ salesOrderId: x.id, description: String(v.description).trim(), amount: VND(Number(v.amount)), issueDate: String(v.issueDate), dueDate: String(v.dueDate) }, key);
          nextKey(); invalidate('sales:'); toast(`Đã lập hoá đơn ${r.number}`); nav(`/app/sales/invoices/${r.id}`);
        }} />
    </>
  );
}

/* ------------------------------------------------ Invoices */
export function InvoicesApiPage() {
  const list = useQuery('sales:invoices', () => salesApi.invoices());
  const rows = list.data?.items ?? [];
  const open = rows.filter(outstanding);
  const overdue = rows.filter((i) => i.status === 'overdue');
  return (
    <>
      <Header crumbs={['ERP Lite']} title="Công nợ phải thu" sub="Hoá đơn lập từ đơn bán và các khoản thu đã được kế toán xác nhận. SotaSync không chuyển tiền." />
      {!list.error && <div className="kpis">
        <Kpi label="Còn phải thu" value={vnd(open.reduce((s, i) => s + i.remaining.amount, 0))} sub={`${open.length} hoá đơn`} />
        <Kpi label="Quá hạn" value={vnd(overdue.reduce((s, i) => s + i.remaining.amount, 0))} sub={`${overdue.length} hoá đơn`} tone={overdue.length ? 'danger' : undefined} />
        <Kpi label="Đã thu" value={vnd(rows.filter((i) => i.status !== 'cancelled').reduce((s, i) => s + i.paid.amount, 0))} />
      </div>}
      {list.error ? <ErrorState error={list.error} retry={list.refetch} /> : (
        <DataTable rows={rows} loading={list.loading} rowTo={(i) => `/app/sales/invoices/${i.id}`} initialSort={{ key: 'due', dir: 'asc' }}
          exportAs={{ file: 'hoa-don', cols: [{ label: 'Số hoá đơn', value: (i) => i.number }, { label: 'Đơn bán', value: (i) => i.salesOrder.number }, { label: 'Khách hàng', value: (i) => i.customer.name },
            { label: 'Nội dung', value: (i) => i.description }, { label: 'Số tiền (₫)', value: (i) => i.amount.amount }, { label: 'Còn phải thu (₫)', value: (i) => (i.cancellation ? 0 : i.remaining.amount) },
            { label: 'Hạn', value: (i) => i.dueDate }, { label: 'Trạng thái', value: (i) => INV_STATE[i.status]?.label ?? i.status }] }}
          search={(i) => `${i.number} ${i.customer.name} ${i.salesOrder.number} ${i.description}`}
          filters={[{ key: 'status', label: 'Trạng thái', options: [{ value: 'outstanding', label: 'Còn phải thu' }, ...Object.entries(INV_STATE).map(([value, s]) => ({ value, label: s.label }))], test: (i, v) => (v === 'outstanding' ? outstanding(i) : i.status === v) }]}
          cols={[
            { key: 'number', label: 'Số hoá đơn', sort: (i) => i.number, render: (i) => <><Link className="id" to={`/app/sales/invoices/${i.id}`}>{i.number}</Link><small>{i.salesOrder.number}</small></> },
            { key: 'cust', label: 'Khách hàng', sort: (i) => i.customer.name, render: (i) => <><b>{i.customer.name}</b><small>{i.description}</small></> },
            { key: 'amount', label: 'Số tiền', num: true, sort: (i) => i.amount.amount, render: (i) => vnd(i.amount.amount), hideSm: true },
            { key: 'remaining', label: 'Còn phải thu', num: true, sort: (i) => (i.cancellation ? -1 : i.remaining.amount), render: (i) => (i.cancellation ? '—' : vnd(i.remaining.amount)) },
            { key: 'due', label: 'Hạn', sort: (i) => i.dueDate, render: (i) => dt(i.dueDate) },
            { key: 'status', label: 'Trạng thái', sort: (i) => i.status, render: (i) => <Status m={INV_STATE} v={i.status} /> },
          ]}
          empty={{ title: 'Chưa có hoá đơn', body: 'Lập hoá đơn từ một đơn bán.' }} />
      )}
    </>
  );
}

export function InvoiceApiDetail() {
  const { id = '' } = useParams();
  const perms = usePerms();
  const [pay, setPay] = useState(false);
  const [conflict, setConflict] = useState(false);
  const [key, nextKey] = useKey();
  const q = useQuery(`sales:invoice:${id}`, () => salesApi.invoice(id));
  const init = useMemo(() => ({ amount: q.data?.remaining.amount ?? '', receivedOn: today(), method: 'bank_transfer', reference: '', note: '' }), [q.data?.remaining.amount]);
  if (q.loading && !q.data) return <LoadingState rows={4} height={80} />;
  if (q.error) return <ErrorState error={q.error} retry={q.refetch} notFound={{ title: 'Không tìm thấy hoá đơn', back: '/app/sales/invoices', backLabel: 'Quay lại danh sách' }} />;
  const x = q.data!;
  const payments = x.payments ?? [];
  const canReverse = (p: Payment) => perms.includes('payment:record') && !p.reversalOf && !p.reversedBy;
  const fail = (e: unknown) => {
    if (e instanceof ApiError && e.kind === 'precondition') setConflict(true);
    else toast(e instanceof ApiError ? e.message : 'Không thể hoàn tất thao tác. Vui lòng thử lại.', 'danger');
  };
  const reverse = async (p: Payment) => {
    const r = await confirmDialog({ title: `Đảo phiếu thu ${p.number}?`, body: `Tạo một bút toán âm ${vnd(p.amount.amount)} trỏ về phiếu gốc. Phiếu gốc được giữ nguyên trong lịch sử.`, confirm: 'Đảo phiếu thu', danger: true, input: { label: 'Lý do đảo', required: true, multiline: true } });
    if (r === false) return;
    try { await salesApi.reversePayment(p.id, r, newRequestKey()); invalidate('sales:'); toast(`Đã đảo phiếu thu ${p.number}`); } catch (e) { fail(e); }
  };
  const cancel = async () => {
    const r = await confirmDialog({ title: `Huỷ hoá đơn ${x.number}?`, body: 'Hoá đơn đã huỷ vẫn được lưu cùng lý do. Số tiền được trả lại cho đơn bán để lập hoá đơn khác.', confirm: 'Huỷ hoá đơn', danger: true, input: { label: 'Lý do huỷ', required: true, multiline: true } });
    if (r === false) return;
    try { await salesApi.cancelInvoice(x.id, r, x.version); invalidate('sales:'); toast(`Đã huỷ hoá đơn ${x.number}`); } catch (e) { fail(e); }
  };
  return (
    <>
      <Header crumbs={['ERP Lite', { label: 'Công nợ phải thu', to: '/app/sales/invoices' }]} title={`${x.number} · ${x.customer.name}`} status={<Status m={INV_STATE} v={x.status} />}
        sub={<>{x.description} · đơn <Link className="rl" to={`/app/sales/orders/${x.salesOrder.id}`}>{x.salesOrder.number}</Link></>}
        actions={<>
          <DocumentActions kind="invoice" id={x.id} number={x.number} customerId={x.customer.id} subject={`Đề nghị thanh toán ${x.number}`}
            body={`Chúng tôi gửi kèm đề nghị thanh toán ${x.number} (${x.description}), số tiền ${vnd(x.remaining.amount)}, hạn thanh toán ${dt(x.dueDate)}.\n\nTrân trọng.`} />
          {x.allowedActions.includes('cancel') && perms.includes('invoice:create') && <Btn kind="danger" onClick={cancel}>Huỷ hoá đơn</Btn>}
          {x.allowedActions.includes('record_payment') && perms.includes('payment:record') && <Btn kind="primary" icon="check" onClick={() => setPay(true)}>Ghi nhận thanh toán</Btn>}
        </>} />
      {conflict && <ConflictBanner onReload={() => { setConflict(false); void q.refetch(); }} onDismiss={() => setConflict(false)} />}
      {x.cancellation && <div className="banner"><span className="ic">i</span><div><b>Đã huỷ · {x.cancellation.by.displayName} · {dtt(x.cancellation.at)}</b>{x.cancellation.reason}</div></div>}
      <div className="kpis">
        <Kpi label="Số tiền" value={vnd(x.amount.amount)} />
        <Kpi label="Đã thu" value={vnd(x.paid.amount)} />
        <Kpi label="Còn phải thu" value={x.cancellation ? '—' : vnd(x.remaining.amount)} tone={x.status === 'overdue' ? 'danger' : undefined} sub={x.cancellation ? 'Hoá đơn đã huỷ' : `Hạn ${dt(x.dueDate)}`} />
      </div>
      <div className="dgrid">
        <div className="stack">
          <Card pad={false} title="Phiếu thu">
            {payments.length === 0 ? <p className="note" style={{ padding: '0 22px 18px' }}>Chưa ghi nhận khoản thu nào.</p> : (
              <div className="tbl-wrap"><table className="tbl" data-state="payments"><thead><tr><th>Số</th><th>Ngày nhận</th><th>Hình thức</th><th className="num">Số tiền</th><th>Ghi nhận bởi</th><th /></tr></thead><tbody>
                {payments.map((p) => (
                  <tr key={p.id} style={p.reversedBy ? { opacity: 0.6 } : undefined}>
                    <td><b>{p.number}</b>{p.reversalOf ? <small><Pill tone="warning">Bút toán đảo</Pill></small> : p.reversedBy ? <small><Pill tone="neutral">Đã đảo</Pill></small> : null}</td>
                    <td>{dt(p.receivedOn)}</td>
                    <td>{METHOD[p.method]}{p.reference && <small>{p.reference}</small>}</td>
                    <td className="num" style={p.amount.amount < 0 ? { color: 'var(--kk-danger)' } : undefined}>{vnd(p.amount.amount)}</td>
                    <td>{p.recordedBy.displayName}<small>{dtt(p.recordedAt)}</small></td>
                    <td>{canReverse(p) && <button className="link" onClick={() => reverse(p)}>Đảo</button>}</td>
                  </tr>
                ))}
              </tbody></table></div>
            )}
          </Card>
        </div>
        <div className="stack">
          <Card title="Chi tiết"><DL items={[['Khách hàng', x.customer.name], ['Đơn bán', x.salesOrder.number], ['Ngày lập', dt(x.issueDate)], ['Hạn thanh toán', dt(x.dueDate)], ['Lập bởi', x.audit.createdBy?.displayName ?? '—'], ['Phiên bản', String(x.version)]]} /></Card>
          <p className="note">Sửa sai một khoản thu bằng cách đảo phiếu thu: hệ thống thêm một bút toán âm, không sửa hay xoá phiếu gốc.</p>
        </div>
      </div>
      <FormDrawer open={pay} onClose={() => setPay(false)} title="Ghi nhận thanh toán" submitLabel="Ghi nhận"
        sub={`Chỉ ghi nhận khoản tiền đã được xác nhận (sao kê ngân hàng, phiếu thu tiền mặt). Còn phải thu: ${vnd(x.remaining.amount)}.`}
        fields={[
          { name: 'amount', label: 'Số tiền (₫)', type: 'money', required: true },
          { name: 'receivedOn', label: 'Ngày nhận', type: 'date', required: true },
          { name: 'method', label: 'Hình thức', type: 'select', required: true, options: Object.entries(METHOD).map(([value, label]) => ({ value, label })) },
          { name: 'reference', label: 'Số tham chiếu', placeholder: 'Số UNC, số phiếu thu…' },
          { name: 'note', label: 'Ghi chú', type: 'textarea' },
        ]}
        initial={init}
        validate={(v) => {
          const e: Record<string, string> = {}; const a = Number(v.amount);
          if (!(a > 0)) e.amount = 'Số tiền phải lớn hơn 0'; else if (a > x.remaining.amount) e.amount = `Tối đa ${vnd(x.remaining.amount)}`;
          if (String(v.receivedOn) > today()) e.receivedOn = 'Ngày nhận không được ở tương lai';
          return e;
        }}
        onSubmit={async (v) => {
          const r = await salesApi.recordPayment(x.id, { amount: VND(Number(v.amount)), receivedOn: String(v.receivedOn), method: v.method as 'bank_transfer' | 'cash', reference: String(v.reference ?? '').trim() || null, note: String(v.note ?? '').trim() || null }, key);
          nextKey(); invalidate('sales:'); toast(`Đã ghi nhận phiếu thu ${r.payment.number}`);
        }} />
    </>
  );
}
