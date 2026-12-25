/**
 * Quotations for api mode: list, editor, and detail with the full workflow
 * (submit → approve / request changes → mark sent → customer response with evidence → second-person verification
 * → contract → draft sales order). Buttons come from the server's allowedActions / postApprovalActions, so the UI
 * never offers an action the backend would refuse. Every write sends If-Match; a 412 shows the conflict banner.
 */
import { useMemo, useState, type ReactNode } from 'react';
import { CommentsCard } from './CommentsApi';
import { DocumentActions } from './DocumentActions';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { Btn, Card, Field } from '../components/ui/primitives';
import { DL, DataTable, FormDrawer, confirmDialog, toast } from '../components/kit/kit';
import { dt, dtt, vnd } from '../components/kit/format';
import { Header, Status } from '../features/shared';
import { Icon } from '../design-system/Icon';
import { sessionPort } from '../services/data';
import { invalidate, useQuery } from '../services/data/hooks';
import { ApiError } from '../services/data/errors';
import { newRequestKey } from '../services/data/http/client';
import { salesApi, VND, type LineInput, type Quotation, type QuotationStatus, type DeliveryStatus } from '../services/data/http/sales';
import { ConflictBanner, ErrorState, LoadingState } from './states';
import type { Tone } from '../components/ui/primitives';

/* ------------------------------------------------ Labels */
const STATE: Record<string, { label: string; tone: Tone }> = {
  draft: { label: 'Nháp', tone: 'neutral' },
  pending_approval: { label: 'Chờ duyệt', tone: 'info' },
  changes_requested: { label: 'Cần sửa', tone: 'warning' },
  not_sent: { label: 'Đã duyệt', tone: 'success' },
  sent: { label: 'Đã gửi khách', tone: 'info' },
  accepted: { label: 'Khách chấp nhận', tone: 'success' },
  rejected: { label: 'Khách từ chối', tone: 'danger' },
  expired: { label: 'Hết hạn', tone: 'neutral' },
};
export const quotationState = (s: QuotationStatus, d?: DeliveryStatus) => (s === 'approved' && d ? d : s);
const ACTION_LABEL: Record<string, string> = {
  create: 'Lập báo giá', update: 'Cập nhật', submit: 'Gửi duyệt', approve: 'Duyệt', request_changes: 'Yêu cầu sửa', mark_sent: 'Ghi nhận đã gửi khách',
  record_response: 'Ghi nhận phản hồi của khách', verify_response: 'Xác minh bằng chứng', expire: 'Đánh dấu hết hạn', record_contract: 'Ghi nhận hợp đồng', create_order: 'Tạo đơn bán',
};
const CHANNELS = ['Email ngoài hệ thống', 'Bản in trực tiếp', 'Zalo', 'Khác'];
export const today = () => new Date().toLocaleDateString('en-CA');
const addDays = (n: number) => { const d = new Date(); d.setDate(d.getDate() + n); return d.toLocaleDateString('en-CA'); };
const HTTPS = /^https:\/\/\S+$/;
const lastOf = (q: Quotation, action: string) => [...q.history].reverse().find((h) => h.action === action);
const httpsErr = (k: string) => (v: Record<string, unknown>): Record<string, string> => (HTTPS.test(String(v[k] ?? '').trim()) ? {} : { [k]: 'Cần một đường dẫn https hợp lệ' });

/** Runs a workflow call: success toast + cache refresh; 412 → conflict banner; other errors → toast with the server's message. */
async function attempt<T>(fn: () => Promise<T>, success: string, onConflict: () => void): Promise<T | undefined> {
  try { const r = await fn(); invalidate('sales:'); toast(success); return r; }
  catch (e) {
    if (e instanceof ApiError && e.kind === 'precondition') { onConflict(); return undefined; }
    toast(e instanceof ApiError ? e.message : 'Không thể hoàn tất thao tác. Vui lòng thử lại.', 'danger');
    return undefined;
  }
}

/* ------------------------------------------------ List */
export function QuotationsApiPage() {
  const nav = useNavigate();
  const me = useQuery('session:me', () => sessionPort.me());
  const list = useQuery('sales:quotations', () => salesApi.quotations());
  const canCreate = !!me.data?.permissions.includes('quotation:create');
  return (
    <>
      <Header crumbs={['ERP Lite']} title="Báo giá" sub="Báo giá → Duyệt nội bộ → Gửi khách → Khách chấp nhận → Đơn bán."
        actions={canCreate && <Btn kind="primary" icon="file" onClick={() => nav('/app/sales/quotations/new')}>Tạo báo giá</Btn>} />
      {list.error ? <ErrorState error={list.error} retry={list.refetch} /> : (
        <DataTable rows={list.data?.items ?? []} loading={list.loading} rowTo={(q) => `/app/sales/quotations/${q.id}`} initialSort={{ key: 'number', dir: 'desc' }}
          exportAs={{ file: 'bao-gia', cols: [{ label: 'Số báo giá', value: (q) => q.number }, { label: 'Khách hàng', value: (q) => q.customer.name }, { label: 'Tiêu đề', value: (q) => q.title },
            { label: 'Trạng thái', value: (q) => STATE[quotationState(q.status, q.deliveryStatus)]?.label ?? q.status }, { label: 'Tổng (₫)', value: (q) => q.grandTotal.amount },
            { label: 'Hiệu lực đến', value: (q) => q.validUntil }, { label: 'Phụ trách', value: (q) => q.owner.displayName }] }}
          search={(q) => `${q.number} ${q.title} ${q.customer.name}`}
          filters={[
            { key: 'state', label: 'Trạng thái', options: Object.entries(STATE).map(([value, x]) => ({ value, label: x.label })), test: (q, v) => quotationState(q.status, q.deliveryStatus) === v },
            { key: 'mine', label: 'Phạm vi', options: [{ value: 'me', label: 'Tôi phụ trách' }], test: (q) => q.owner.id === me.data?.id },
          ]}
          cols={[
            { key: 'number', label: 'Số báo giá', sort: (q) => q.number, render: (q) => <Link className="id" to={`/app/sales/quotations/${q.id}`}>{q.number}</Link> },
            { key: 'cust', label: 'Khách hàng', sort: (q) => q.customer.name, render: (q) => <><b>{q.customer.name}</b><small>{q.title}</small></> },
            { key: 'state', label: 'Trạng thái', sort: (q) => quotationState(q.status, q.deliveryStatus), render: (q) => <Status m={STATE} v={quotationState(q.status, q.deliveryStatus)} /> },
            { key: 'total', label: 'Tổng', num: true, sort: (q) => q.grandTotal.amount, render: (q) => vnd(q.grandTotal.amount) },
            { key: 'valid', label: 'Hiệu lực đến', sort: (q) => q.validUntil, render: (q) => dt(q.validUntil), hideSm: true },
            { key: 'owner', label: 'Phụ trách', sort: (q) => q.owner.displayName, render: (q) => q.owner.displayName },
          ]}
          empty={{ title: 'Chưa có báo giá', body: 'Tạo báo giá cho một khách hàng trong danh sách khách hàng.', action: canCreate && <Btn kind="primary" onClick={() => nav('/app/sales/quotations/new')}>Tạo báo giá</Btn> }} />
      )}
      {list.data?.page.hasMore && <p className="note">Đang hiển thị 100 báo giá mới nhất.</p>}
    </>
  );
}

/* ------------------------------------------------ Editor */
type DraftLine = LineInput & { k: string };
const blankLine = (): DraftLine => ({ k: crypto.randomUUID(), description: '', unit: 'gói', quantity: 1, unitPrice: VND(0), discountPercent: 0 });
const lineNet = (l: LineInput) => Math.round((l.quantity * l.unitPrice.amount * (100 - l.discountPercent)) / 100);
const lineGross = (l: LineInput) => Math.round(l.quantity * l.unitPrice.amount);

export function QuotationEditor() {
  const { id } = useParams();
  const existing = useQuery(id ? `sales:quotation:${id}` : null, () => salesApi.quotation(id!));
  if (id && existing.loading && !existing.data) return <LoadingState rows={4} height={64} />;
  if (id && existing.error) return <ErrorState error={existing.error} retry={existing.refetch} notFound={{ title: 'Không tìm thấy báo giá', back: '/app/sales/quotations', backLabel: 'Quay lại danh sách' }} />;
  return <EditorForm key={id ?? 'new'} existing={existing.data} />;
}

function EditorForm({ existing }: { existing?: Quotation }) {
  const nav = useNavigate();
  const [sp] = useSearchParams();
  const customers = useQuery('sales:customers', () => salesApi.customers());
  const catalog = useQuery('sales:products:active', () => salesApi.products({ active: 'true' }));
  const [f, setF] = useState(() => existing
    ? { customerId: existing.customer.id, title: existing.title, validUntil: existing.validUntil, paymentTerms: existing.paymentTerms ?? '', lines: existing.lines.map((l) => ({ ...l, k: crypto.randomUUID() })) as DraftLine[] }
    : { customerId: sp.get('customer') ?? '', title: '', validUntil: addDays(30), paymentTerms: '50% khi ký, 50% khi nghiệm thu', lines: [blankLine()] });
  const [errs, setErrs] = useState<Record<string, string>>({});
  const [formErr, setFormErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [conflict, setConflict] = useState(false);
  const [key] = useState(newRequestKey);
  if (existing && !existing.allowedActions.includes('edit')) {
    return <ErrorState error={new ApiError('forbidden', 'Báo giá này không sửa được ở trạng thái hiện tại.', 403)} />;
  }
  const set = (p: Partial<typeof f>) => setF((x) => ({ ...x, ...p }));
  const setLine = (i: number, p: Partial<DraftLine>) => set({ lines: f.lines.map((l, j) => (j === i ? { ...l, ...p } : l)) });
  const net = f.lines.reduce((s, l) => s + lineNet(l), 0);
  const gross = f.lines.reduce((s, l) => s + lineGross(l), 0);
  const validate = () => {
    const e: Record<string, string> = {};
    if (!f.customerId) e.customerId = 'Chọn khách hàng';
    if (f.title.trim().length < 3) e.title = 'Tiêu đề cần ít nhất 3 ký tự';
    if (!f.validUntil || f.validUntil < today()) e.validUntil = 'Ngày hiệu lực không được ở quá khứ';
    f.lines.forEach((l, i) => {
      if (!l.description.trim()) e[`lines[${i}].description`] = 'Nhập mô tả';
      if (!(l.quantity > 0)) e[`lines[${i}].quantity`] = 'Số lượng > 0';
      if (l.discountPercent < 0 || l.discountPercent > 100) e[`lines[${i}].discountPercent`] = '0–100%';
    });
    return e;
  };
  const save = async (submit: boolean) => {
    const e = validate(); setErrs(e);
    if (Object.keys(e).length) { setFormErr('Vui lòng kiểm tra các trường được đánh dấu.'); return; }
    setBusy(true); setFormErr('');
    const body = { customerId: f.customerId, title: f.title.trim(), validUntil: f.validUntil, paymentTerms: f.paymentTerms.trim() || null,
      lines: f.lines.map(({ k: _k, ...l }) => ({ productId: l.productId ?? null, description: l.description.trim(), unit: l.unit?.trim() || null, quantity: l.quantity, unitPrice: VND(l.unitPrice.amount), discountPercent: l.discountPercent })) };
    try {
      let q = existing
        ? await salesApi.updateQuotation(existing.id, { title: body.title, validUntil: body.validUntil, paymentTerms: body.paymentTerms, lines: body.lines }, existing.version)
        : await salesApi.createQuotation(body, key);
      if (submit) q = await salesApi.quotationAction(q.id, 'submit', q.version);
      invalidate('sales:');
      toast(submit ? `Đã gửi duyệt ${q.number}` : `Đã lưu ${q.number}`);
      nav(`/app/sales/quotations/${q.id}`, { replace: true });
    } catch (err) {
      if (err instanceof ApiError && err.kind === 'precondition') setConflict(true);
      else if (err instanceof ApiError) { setErrs(err.fields); setFormErr(err.message); }
      else setFormErr('Không thể lưu. Vui lòng thử lại.');
    } finally { setBusy(false); }
  };
  const custOptions = customers.data?.items ?? [];
  return (
    <>
      <Header crumbs={['ERP Lite', { label: 'Báo giá', to: '/app/sales/quotations' }]} title={existing ? `Sửa ${existing.number}` : 'Tạo báo giá'}
        status={existing ? <Status m={STATE} v={existing.status} /> : undefined}
        sub="Giá chưa gồm thuế; thuế được xác định khi xuất hoá đơn. Tổng tiền do máy chủ tính lại khi lưu."
        actions={<><Btn onClick={() => nav(-1)}>Huỷ</Btn><Btn onClick={() => save(false)} disabled={busy}>Lưu nháp</Btn><Btn kind="primary" onClick={() => save(true)} disabled={busy}>{busy ? 'Đang lưu…' : 'Lưu & gửi duyệt'}</Btn></>} />
      {conflict && <ConflictBanner onReload={() => { invalidate('sales:'); window.location.reload(); }} onDismiss={() => setConflict(false)} />}
      {formErr && <p className="form-err" role="alert">{formErr}</p>}
      <div className="dgrid">
        <div className="stack">
          <Card title="Thông tin chung">
            <div className="form-grid">
              <div className="full"><Field label="Tiêu đề *" error={errs.title} htmlFor="q-title"><input id="q-title" value={f.title} onChange={(e) => set({ title: e.target.value })} /></Field></div>
              <Field label="Khách hàng *" error={errs.customerId} htmlFor="q-cust">
                <select id="q-cust" value={f.customerId} disabled={!!existing} onChange={(e) => set({ customerId: e.target.value })}>
                  <option value="">— Chọn —</option>
                  {custOptions.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              </Field>
              <Field label="Hiệu lực đến *" error={errs.validUntil} htmlFor="q-valid"><input id="q-valid" type="date" min={today()} value={f.validUntil} onChange={(e) => set({ validUntil: e.target.value })} /></Field>
              <div className="full"><Field label="Điều khoản thanh toán" error={errs.paymentTerms} htmlFor="q-terms"><input id="q-terms" value={f.paymentTerms} onChange={(e) => set({ paymentTerms: e.target.value })} /></Field></div>
            </div>
            {!customers.loading && !custOptions.length && <p className="note">Chưa có khách hàng. <Link className="rl" to="/app/crm/customers">Thêm khách hàng</Link> trước khi lập báo giá.</p>}
          </Card>
          <Card pad={false} title="Hạng mục" extra={<Btn kind="ghost" onClick={() => set({ lines: [...f.lines, blankLine()] })}>Thêm dòng</Btn>}>
            {errs.lines && <p className="form-err" style={{ margin: '0 22px 10px' }}>{errs.lines}</p>}
            <div className="tbl-wrap"><table className="tbl qlines"><thead><tr><th style={{ minWidth: 260 }}>Mô tả</th><th className="num">SL</th><th>ĐVT</th><th className="num">Đơn giá</th><th className="num">CK %</th><th className="num">Thành tiền</th><th /></tr></thead><tbody>
              {f.lines.map((l, i) => (
                <tr key={l.k}>
                  <td className="ql-prod">
                    {(catalog.data?.items.length ?? 0) > 0 && (
                      <select className="input" style={{ marginBottom: 6 }} aria-label={`Sản phẩm dòng ${i + 1}`} value={l.productId ?? ''}
                        onChange={(e) => {
                          const p = catalog.data!.items.find((x) => x.id === e.target.value);
                          setLine(i, p ? { productId: p.id, description: p.name, unit: p.unit, unitPrice: VND(p.unitPrice.amount) } : { productId: null });
                        }}>
                        <option value="">— Nhập tự do —</option>
                        {catalog.data!.items.map((p) => <option key={p.id} value={p.id}>{p.sku} · {p.name}</option>)}
                      </select>
                    )}
                    {errs[`lines[${i}].productId`] && <p className="field-err">{errs[`lines[${i}].productId`]}</p>}
                    <input className="input" aria-label={`Mô tả dòng ${i + 1}`} value={l.description} onChange={(e) => setLine(i, { description: e.target.value })} />
                    {errs[`lines[${i}].description`] && <p className="field-err">{errs[`lines[${i}].description`]}</p>}
                  </td>
                  <td className="num" data-label="SL"><input className="input" style={{ width: 80, textAlign: 'right' }} type="number" min={0} step="any" aria-label={`Số lượng dòng ${i + 1}`} value={l.quantity} onChange={(e) => setLine(i, { quantity: Number(e.target.value) })} />{errs[`lines[${i}].quantity`] && <p className="field-err">{errs[`lines[${i}].quantity`]}</p>}</td>
                  <td data-label="ĐVT"><input className="input" style={{ width: 90 }} aria-label={`Đơn vị dòng ${i + 1}`} value={l.unit ?? ''} onChange={(e) => setLine(i, { unit: e.target.value })} /></td>
                  <td className="num" data-label="Đơn giá"><input className="input" style={{ width: 150, textAlign: 'right' }} inputMode="numeric" aria-label={`Đơn giá dòng ${i + 1}`} value={l.unitPrice.amount.toLocaleString('vi-VN')} onChange={(e) => setLine(i, { unitPrice: VND(Number(e.target.value.replace(/\D/g, '') || 0)) })} /></td>
                  <td className="num" data-label="CK %"><input className="input" style={{ width: 70, textAlign: 'right' }} type="number" min={0} max={100} aria-label={`Chiết khấu dòng ${i + 1}`} value={l.discountPercent} onChange={(e) => setLine(i, { discountPercent: Number(e.target.value) })} />{errs[`lines[${i}].discountPercent`] && <p className="field-err">{errs[`lines[${i}].discountPercent`]}</p>}</td>
                  <td className="num ql-total" data-label="Thành tiền"><b>{vnd(lineNet(l))}</b>{l.discountPercent > 0 && <small>{vnd(lineGross(l))}</small>}</td>
                  <td className="ql-del"><button className="link" aria-label={`Xoá dòng ${i + 1}`} onClick={() => set({ lines: f.lines.filter((_, j) => j !== i) })} disabled={f.lines.length === 1}><Icon name="x" size={14} /></button></td>
                </tr>
              ))}
            </tbody></table></div>
          </Card>
        </div>
        <div className="stack" style={{ position: 'sticky', top: 88 }}>
          <Card title="Tổng cộng (tạm tính)">
            <DL items={[['Tạm tính', vnd(gross)], ['Chiết khấu', `− ${vnd(gross - net)}`], ['Tổng (chưa thuế)', <b key="t" style={{ fontSize: 18 }}>{vnd(net)}</b>]]} />
          </Card>
          <div className="banner" style={{ marginBottom: 0 }}><span className="ic">i</span><div><b>Cần duyệt nội bộ</b>Mọi báo giá được một người có quyền duyệt kiểm tra trước khi gửi khách. Người lập không tự duyệt báo giá của mình.</div></div>
        </div>
      </div>
    </>
  );
}

/* ------------------------------------------------ Detail */
type Drawer = null | 'sent' | 'response' | 'contract';
export function QuotationApiDetail() {
  const { id = '' } = useParams();
  const nav = useNavigate();
  const [drawer, setDrawer] = useState<Drawer>(null);
  const [conflict, setConflict] = useState(false);
  const [orderKey, setOrderKey] = useState(newRequestKey);
  const q = useQuery(`sales:quotation:${id}`, () => salesApi.quotation(id));
  const initSent = useMemo(() => ({ channel: CHANNELS[0], note: '' }), []);
  const initResp = useMemo(() => ({ decision: 'accepted', note: '', evidenceUrl: '' }), []);
  const initCtr = useMemo(() => ({ number: '', documentUrl: '' }), []);
  if (q.loading && !q.data) return <LoadingState rows={4} height={80} />;
  if (q.error) return <ErrorState error={q.error} retry={q.refetch} notFound={{ title: 'Không tìm thấy báo giá', body: 'Báo giá có thể thuộc không gian làm việc khác hoặc bạn không có quyền xem.', back: '/app/sales/quotations', backLabel: 'Quay lại danh sách' }} />;
  const x = q.data!;
  const st = quotationState(x.status, x.deliveryStatus);
  const can = (a: string) => (x.allowedActions as string[]).includes(a) || (x.postApprovalActions ?? []).includes(a as never);
  const onConflict = () => setConflict(true);
  const act = (verb: Parameters<typeof salesApi.quotationAction>[1], body: Record<string, unknown>, success: string) =>
    attempt(() => salesApi.quotationAction(x.id, verb, x.version, body), success, onConflict);
  const ask = async (title: string, verb: Parameters<typeof salesApi.quotationAction>[1], success: string, input?: { label: string; required?: boolean; field?: string }, danger = false, confirm?: string) => {
    const r = await confirmDialog({ title, body: `${x.number} · ${vnd(x.totals.grandTotal.amount)}`, confirm: confirm ?? title.replace(/\?$/, ''), danger, input: input && { label: input.label, required: input.required, multiline: true } });
    if (r === false) return;
    await act(verb, input && (r || input.required) ? { [input.field ?? 'note']: r } : {}, success);
  };
  const verification = x.customerResponse?.verification;
  const steps = [
    { k: 'Lập báo giá', done: true, at: x.audit.createdAt },
    { k: 'Duyệt nội bộ', done: x.status === 'approved', cur: x.status === 'pending_approval', at: lastOf(x, 'approve')?.at },
    { k: 'Gửi khách', done: !!x.delivery, cur: st === 'not_sent', at: x.delivery?.at },
    { k: 'Khách chấp nhận', done: st === 'accepted', cur: st === 'sent', at: x.customerResponse?.decision === 'accepted' ? x.customerResponse.at : undefined },
    { k: 'Xác minh bằng chứng', done: verification?.status === 'verified', cur: verification?.status === 'awaiting', at: verification?.status === 'verified' ? verification.at : undefined },
    { k: 'Hợp đồng', done: !!x.contract, cur: st === 'accepted' && !x.contract, at: x.contract?.at },
    { k: 'Đơn bán', done: !!x.salesOrderId, at: lastOf(x, 'create_order')?.at },
  ];
  const actions: ReactNode[] = [];
  if (can('edit')) actions.push(<Btn key="edit" onClick={() => nav(`/app/sales/quotations/${x.id}/edit`)}>Sửa</Btn>);
  if (can('submit')) actions.push(<Btn key="submit" kind="primary" onClick={() => ask('Gửi duyệt?', 'submit', `Đã gửi duyệt ${x.number}`, { label: 'Ghi chú cho người duyệt (không bắt buộc)' }, false, 'Gửi duyệt')}>Gửi duyệt</Btn>);
  if (can('request_changes')) actions.push(<Btn key="rc" onClick={() => ask('Yêu cầu sửa báo giá?', 'request-changes', `Đã yêu cầu sửa ${x.number}`, { label: 'Nội dung cần sửa', required: true, field: 'reason' }, false, 'Gửi yêu cầu sửa')}>Yêu cầu sửa</Btn>);
  if (can('approve')) actions.push(<Btn key="ap" kind="primary" icon="check" onClick={() => ask('Duyệt báo giá?', 'approve', `Đã duyệt ${x.number}`, { label: 'Ghi chú (không bắt buộc)' }, false, 'Duyệt')}>Duyệt</Btn>);
  if (can('mark_sent')) actions.push(<Btn key="ms" kind="primary" onClick={() => setDrawer('sent')}>Ghi nhận đã gửi khách</Btn>);
  if (can('record_response')) actions.push(<Btn key="rr" kind="primary" onClick={() => setDrawer('response')}>Ghi nhận phản hồi của khách</Btn>);
  if (can('verify_response')) actions.push(
    <Btn key="vr-no" kind="danger" onClick={async () => {
      const r = await confirmDialog({ title: 'Từ chối bằng chứng?', body: x.customerResponse?.evidenceUrl, confirm: 'Từ chối', danger: true, input: { label: 'Lý do từ chối', required: true, multiline: true } });
      if (r !== false) await act('verify-response', { decision: 'rejected', note: r }, 'Đã từ chối bằng chứng. Báo giá quay về trạng thái đã gửi.');
    }}>Từ chối bằng chứng</Btn>,
    <Btn key="vr-ok" kind="primary" icon="check" onClick={async () => {
      const r = await confirmDialog({ title: 'Xác minh bằng chứng chấp nhận?', body: x.customerResponse?.evidenceUrl, confirm: 'Xác minh', input: { label: 'Ghi chú (không bắt buộc)', multiline: true } });
      if (r !== false) await act('verify-response', { decision: 'verified', ...(r ? { note: r } : {}) }, 'Đã xác minh bằng chứng');
    }}>Xác minh bằng chứng</Btn>);
  if (can('expire')) actions.push(<Btn key="ex" onClick={() => ask('Đánh dấu hết hạn?', 'expire', 'Đã đánh dấu báo giá hết hạn', undefined, true, 'Đánh dấu hết hạn')}>Đánh dấu hết hạn</Btn>);
  if (can('record_contract')) actions.push(<Btn key="ct" onClick={() => setDrawer('contract')}>Ghi nhận hợp đồng</Btn>);
  if (can('create_order') && x.contract) actions.push(<Btn key="co" kind="primary" icon="arrow-right" onClick={async () => {
    if (!(await confirmDialog({ title: 'Tạo đơn bán?', body: `Tạo đơn bán nháp ${vnd(x.totals.grandTotal.amount)} từ ${x.number} và hợp đồng ${x.contract!.number}.`, confirm: 'Tạo đơn bán' }))) return;
    const o = await attempt(() => salesApi.createOrder(x.id, x.contract!.id, x.version, orderKey), 'Đã tạo đơn bán', onConflict);
    if (o) { setOrderKey(newRequestKey()); nav(`/app/sales/orders/${o.id}`); }
  }}>Tạo đơn bán</Btn>);
  if (x.salesOrderId) actions.push(<Btn key="so" kind="primary" onClick={() => nav(`/app/sales/orders/${x.salesOrderId}`)}>Xem đơn bán</Btn>);
  actions.unshift(<DocumentActions key="doc" kind="quotation" id={x.id} number={x.number} customerId={x.customer.id} subject={`Báo giá ${x.number} · ${x.title}`}
    body={`Chúng tôi gửi kèm báo giá ${x.number} (${x.title}), có hiệu lực đến ${dt(x.validUntil)}. Anh/chị cần thêm thông tin xin vui lòng phản hồi email này.\n\nTrân trọng.`} />);
  const lastChanges = x.status === 'changes_requested' ? lastOf(x, 'request_changes') : undefined;
  const rejectedEvidence = st === 'sent' ? lastOf(x, 'verify_response') : undefined;
  return (
    <>
      <Header crumbs={['ERP Lite', { label: 'Báo giá', to: '/app/sales/quotations' }]} title={`${x.number} · ${x.title}`} status={<Status m={STATE} v={st} />}
        sub={<>{x.customer.name} · phụ trách {x.owner.displayName} · lập {dt(x.audit.createdAt)}</>}
        actions={actions.length ? <>{actions}</> : undefined} />
      {conflict && <ConflictBanner onReload={() => { setConflict(false); void q.refetch(); }} onDismiss={() => setConflict(false)} />}
      <ol className="flow">{steps.map((s) => <li key={s.k} className={s.done ? 'done' : s.cur ? 'cur' : ''}><b>{s.k}</b><span>{s.at ? dt(s.at) : s.cur ? 'Đang chờ' : '—'}</span></li>)}</ol>
      {lastChanges && <div className="banner warn"><span className="ic">!</span><div><b>Người duyệt yêu cầu sửa · {lastChanges.by.displayName}</b>{lastChanges.note}</div></div>}
      {x.status === 'pending_approval' && !can('approve') && <div className="banner"><span className="ic">⏳</span><div><b>Đang chờ duyệt</b>Một người có quyền duyệt, khác người lập báo giá, cần duyệt trước khi gửi khách.</div></div>}
      {verification?.status === 'awaiting' && <div className="banner" data-state="acceptance-unverified"><span className="ic">⏳</span><div><b>Bằng chứng chấp nhận chờ xác minh</b>{can('verify_response') ? 'Kiểm tra bằng chứng khớp với báo giá và người xác nhận phía khách có thẩm quyền.' : 'Một người có quyền xác minh, khác người ghi nhận và người phụ trách, cần xác minh trước khi tạo đơn bán.'}</div></div>}
      {rejectedEvidence && <div className="banner danger" data-state="acceptance-rejected"><span className="ic">!</span><div><b>Bằng chứng trước bị từ chối · {rejectedEvidence.by.displayName}</b>{rejectedEvidence.note} — ghi nhận lại phản hồi của khách với bằng chứng mới.</div></div>}
      {st === 'rejected' && <div className="banner danger"><span className="ic">!</span><div><b>Khách từ chối báo giá</b>{x.customerResponse?.note}</div></div>}
      <div className="dgrid">
        <div className="stack">
          <Card pad={false} title="Hạng mục">
            <div className="tbl-wrap"><table className="tbl"><thead><tr><th>Mô tả</th><th className="num">SL</th><th>ĐVT</th><th className="num">Đơn giá</th><th className="num">CK</th><th className="num">Thành tiền</th></tr></thead><tbody>
              {x.lines.map((l) => <tr key={l.lineNo}><td>{l.description}</td><td className="num">{l.quantity}</td><td>{l.unit ?? ''}</td><td className="num">{vnd(l.unitPrice.amount)}</td><td className="num">{l.discountPercent}%</td><td className="num">{vnd(l.lineTotal.amount)}</td></tr>)}
            </tbody><tfoot>
              <tr><td colSpan={5} className="num">Tạm tính</td><td className="num">{vnd(x.totals.subtotal.amount + x.totals.discountTotal.amount)}</td></tr>
              <tr><td colSpan={5} className="num">Chiết khấu</td><td className="num">− {vnd(x.totals.discountTotal.amount)}</td></tr>
              <tr><td colSpan={5} className="num"><b>Tổng (chưa thuế)</b></td><td className="num"><b>{vnd(x.totals.grandTotal.amount)}</b></td></tr>
            </tfoot></table></div>
          </Card>
          <Card title="Lịch sử">
            <ol className="rounds" data-state="quotation-history">{[...x.history].reverse().map((h, i) => (
              <li key={i}><b>{ACTION_LABEL[h.action] ?? h.action}</b><span>{h.by.displayName} · {dtt(h.at)}</span>{h.note && <small>“{h.note}”</small>}</li>
            ))}</ol>
          </Card>
          <CommentsCard entityType="quotation" entityId={id} />
        </div>
        <div className="stack">
          <Card title="Chi tiết"><DL items={[
            ['Khách hàng', x.customer.name], ['Hiệu lực đến', dt(x.validUntil)], ['Thanh toán', x.paymentTerms ?? '—'], ['Phụ trách', x.owner.displayName],
            ['Gửi khách', x.delivery ? `${x.delivery.channel} · ${x.delivery.by.displayName} · ${dt(x.delivery.at)}` : '—'],
            ['Phản hồi của khách', x.customerResponse ? `${x.customerResponse.decision === 'accepted' ? 'Chấp nhận' : 'Từ chối'} · ${x.customerResponse.note}` : '—'],
            ['Bằng chứng', x.customerResponse ? <a key="ev" className="rl" href={x.customerResponse.evidenceUrl} target="_blank" rel="noopener noreferrer">Mở bằng chứng</a> : '—'],
            ['Xác minh', !verification ? '—' : verification.status === 'verified' ? `Đã xác minh · ${verification.by?.displayName ?? ''} · ${dtt(verification.at)}` : 'Chờ xác minh'],
            ['Hợp đồng', x.contract ? <span key="ct">{x.contract.number} · <a className="rl" href={x.contract.documentUrl} target="_blank" rel="noopener noreferrer">tài liệu</a></span> : '—'],
            ['Đơn bán', x.salesOrderId ? <Link key="so" className="rl" to={`/app/sales/orders/${x.salesOrderId}`}>Xem đơn bán</Link> : '—'],
            ['Phiên bản', String(x.version)],
          ]} /></Card>
        </div>
      </div>
      <FormDrawer open={drawer === 'sent'} onClose={() => setDrawer(null)} title="Ghi nhận đã gửi khách" submitLabel="Ghi nhận"
        sub="Ghi lại việc báo giá đã được gửi cho khách bên ngoài SotaSync. SotaSync không gửi email thay bạn."
        fields={[{ name: 'channel', label: 'Kênh gửi', type: 'select', required: true, full: true, options: CHANNELS.map((c) => ({ value: c, label: c })) }, { name: 'note', label: 'Ghi chú', type: 'textarea' }]}
        initial={initSent}
        onSubmit={async (v) => { await salesApi.quotationAction(x.id, 'mark-sent', x.version, { channel: v.channel, note: String(v.note ?? '').trim() || null }); invalidate('sales:'); toast('Đã ghi nhận đã gửi khách'); }} />
      <FormDrawer open={drawer === 'response'} onClose={() => setDrawer(null)} title="Ghi nhận phản hồi của khách" submitLabel="Ghi nhận"
        sub="Đính kèm đường dẫn https tới bằng chứng (email xác nhận, PO, biên bản…) đã lưu trong kho tài liệu của doanh nghiệp. SotaSync không tự thu thập chữ ký."
        fields={[
          { name: 'decision', label: 'Phản hồi', type: 'select', required: true, full: true, options: [{ value: 'accepted', label: 'Khách chấp nhận' }, { value: 'rejected', label: 'Khách từ chối' }] },
          { name: 'note', label: 'Ai xác nhận, khi nào, qua kênh nào', type: 'textarea', required: true },
          { name: 'evidenceUrl', label: 'Đường dẫn bằng chứng (https)', required: true, full: true, placeholder: 'https://' },
        ]}
        initial={initResp} validate={httpsErr('evidenceUrl')}
        onSubmit={async (v) => { await salesApi.quotationAction(x.id, 'record-response', x.version, { decision: v.decision, note: String(v.note).trim(), evidenceUrl: String(v.evidenceUrl).trim() }); invalidate('sales:'); toast(v.decision === 'accepted' ? 'Đã ghi nhận khách chấp nhận. Bằng chứng chờ người khác xác minh.' : 'Đã ghi nhận khách từ chối'); }} />
      <FormDrawer open={drawer === 'contract'} onClose={() => setDrawer(null)} title="Ghi nhận hợp đồng" submitLabel="Ghi nhận" sub="Lưu số hợp đồng đã ký và đường dẫn tới bản lưu. SotaSync không tạo hay ký hợp đồng."
        fields={[{ name: 'number', label: 'Số hợp đồng', required: true, full: true }, { name: 'documentUrl', label: 'Đường dẫn tài liệu (https)', required: true, full: true, placeholder: 'https://' }]}
        initial={initCtr} validate={httpsErr('documentUrl')}
        onSubmit={async (v) => { await salesApi.quotationAction(x.id, 'record-contract', x.version, { number: String(v.number).trim(), documentUrl: String(v.documentUrl).trim() }); invalidate('sales:'); toast('Đã ghi nhận hợp đồng'); }} />
    </>
  );
}
