import { useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import type { EvidenceType, Product, QuoteLine } from '../../domain/types';
import { PRODUCT_TYPE, QUOTE_STATUS } from '../../domain/labels';
import { APPROVAL_POLICY, canCreateOrder, contractRequired, lineGross, lineTotal, orderPrerequisites, quoteNeedsApproval, quoteTotals } from '../../domain/rules';
import { useDb, today } from '../../services/store';
import { accountName, can, userName } from '../../services/core';
import { EVIDENCE_LABEL, canVerifyAcceptance, createOrder, decideQuote, markQuoteSent, newLine, recordAcceptance, recordContract, resubmitEvidence, saveProduct, verifyAcceptance, saveQuote, submitQuote, toggleProduct, validateQuote, type QuoteDraft } from '../../services/erp';
import { createDraft } from '../../services/ai';
import { Btn, Card, Field, Pill } from '../../components/ui/primitives';
import { DL, DataTable, FormDrawer, History, NotFoundCard, confirmDialog, run, toast, useLoading } from '../../components/kit/kit';
import { dt, dtt, short, vnd } from '../../components/kit/format';
import { Header, Owner, Status, accountOptions, opts } from '../shared';
import { addDays } from '../../data/seed/util';
import { Icon } from '../../design-system/Icon';

/* ------------------------------------------------ Catalog */
export function ProductsPage() {
  const d = useDb();
  const loading = useLoading();
  const [edit, setEdit] = useState<Partial<Product> | null>(null);
  const editable = can(d, 'erp.edit');
  return (
    <>
      <Header crumbs={['ERP Lite']} title="Sản phẩm & dịch vụ" sub="Danh mục dùng để lập báo giá. Giá chưa bao gồm thuế; thuế được xác định trên hoá đơn theo quy định."
        actions={editable && <Btn kind="primary" icon="layers" onClick={() => setEdit({})}>Thêm sản phẩm</Btn>} />
      <DataTable rows={d.products} loading={loading} initialSort={{ key: 'name', dir: 'asc' }} search={(p) => `${p.name} ${p.sku} ${p.category}`}
        filters={[{ key: 'type', label: 'Loại', options: opts(PRODUCT_TYPE), test: (p, v) => p.type === v }, { key: 'active', label: 'Trạng thái', options: [{ value: '1', label: 'Đang bán' }, { value: '0', label: 'Ngừng bán' }], test: (p, v) => String(Number(p.active)) === v }]}
        cols={[
          { key: 'sku', label: 'SKU', sort: (p) => p.sku, render: (p) => <code>{p.sku}</code> },
          { key: 'name', label: 'Tên', sort: (p) => p.name, render: (p) => <><b>{p.name}</b><small>{p.category}</small></> },
          { key: 'type', label: 'Loại', sort: (p) => p.type, render: (p) => PRODUCT_TYPE[p.type] },
          { key: 'price', label: 'Đơn giá', num: true, sort: (p) => p.price, render: (p) => <>{vnd(p.price)}<small>/{p.unit}</small></> },
          { key: 'used', label: 'Trong báo giá', num: true, sort: (p) => d.quotes.filter((q) => q.lines.some((l) => l.productId === p.id)).length, render: (p) => d.quotes.filter((q) => q.lines.some((l) => l.productId === p.id)).length },
          { key: 'active', label: 'Trạng thái', sort: (p) => Number(p.active), render: (p) => <Pill tone={p.active ? 'success' : 'neutral'}>{p.active ? 'Đang bán' : 'Ngừng bán'}</Pill> },
          { key: 'act', label: '', render: (p) => editable && <span className="row" style={{ gap: 10, justifyContent: 'flex-end' }}><button className="link" onClick={() => setEdit(p)}>Sửa</button><button className="link" onClick={() => run(() => toggleProduct(p.id), p.active ? 'Đã ngừng bán' : 'Đã mở bán lại')}>{p.active ? 'Ngừng bán' : 'Mở bán'}</button></span> },
        ]} />
      <FormDrawer open={!!edit} onClose={() => setEdit(null)} title={edit?.id ? 'Sửa sản phẩm' : 'Thêm sản phẩm'}
        fields={[
          { name: 'name', label: 'Tên', required: true, full: true }, { name: 'sku', label: 'SKU', required: true, placeholder: 'SVC-IMPL-CRM', hint: 'Chữ in hoa, số, dấu gạch' },
          { name: 'type', label: 'Loại', type: 'select', options: opts(PRODUCT_TYPE), required: true }, { name: 'category', label: 'Nhóm', required: true },
          { name: 'unit', label: 'Đơn vị tính', required: true }, { name: 'price', label: 'Đơn giá (₫)', type: 'money', required: true }, { name: 'description', label: 'Mô tả', type: 'textarea' },
        ]}
        initial={{ name: '', sku: '', type: 'service', category: '', unit: 'gói', price: '', description: '', ...edit }}
        onSubmit={(v) => { saveProduct({ ...(edit ?? {}), ...(v as unknown as Product), sku: String(v.sku).toUpperCase(), price: Number(v.price) }); toast(edit?.id ? 'Đã cập nhật sản phẩm' : 'Đã thêm sản phẩm'); }} />
    </>
  );
}

/* ------------------------------------------------ Quote list */
export function QuotesPage() {
  const d = useDb();
  const loading = useLoading();
  const nav = useNavigate();
  return (
    <>
      <Header crumbs={['ERP Lite']} title="Báo giá" sub="Báo giá → Duyệt nội bộ → Gửi khách → Khách chấp nhận → Đơn bán."
        actions={can(d, 'erp.edit') && <Btn kind="primary" icon="file" onClick={() => nav('/app/erp/quotes/new')}>Tạo báo giá</Btn>} />
      <DataTable rows={d.quotes} loading={loading} rowTo={(q) => `/app/erp/quotes/${q.id}`} initialSort={{ key: 'created', dir: 'desc' }}
        search={(q) => `${q.id} ${q.title} ${accountName(d, q.accountId)}`}
        filters={[{ key: 'status', label: 'Trạng thái', options: opts(QUOTE_STATUS), test: (q, v) => q.status === v }, { key: 'owner', label: 'Người lập', options: d.users.filter((u) => d.quotes.some((q) => q.ownerId === u.id)).map((u) => ({ value: u.id, label: u.name })), test: (q, v) => q.ownerId === v }]}
        cols={[
          { key: 'id', label: 'Số báo giá', sort: (q) => q.id, render: (q) => <><Link className="id" to={`/app/erp/quotes/${q.id}`}>{q.id}</Link><small>v{q.version}</small></> },
          { key: 'acc', label: 'Khách hàng', sort: (q) => accountName(d, q.accountId), render: (q) => <><b>{accountName(d, q.accountId)}</b><small>{q.title}</small></> },
          { key: 'status', label: 'Trạng thái', sort: (q) => q.status, render: (q) => <Status m={QUOTE_STATUS} v={q.status} /> },
          { key: 'total', label: 'Tổng', num: true, sort: (q) => quoteTotals(q).total, render: (q) => vnd(quoteTotals(q).total) },
          { key: 'valid', label: 'Hiệu lực đến', sort: (q) => q.validUntil, render: (q) => <span style={{ color: q.validUntil < today() && !['accepted', 'declined'].includes(q.status) ? 'var(--kk-danger)' : undefined }}>{dt(q.validUntil)}</span> },
          { key: 'owner', label: 'Người lập', sort: (q) => userName(d, q.ownerId), render: (q) => <Owner id={q.ownerId} /> },
          { key: 'created', label: 'Ngày lập', sort: (q) => q.createdAt, render: (q) => dt(q.createdAt) },
        ]}
        empty={{ title: 'Chưa có báo giá', body: 'Tạo báo giá từ một cơ hội hoặc khách hàng.' }} />
    </>
  );
}

/* ------------------------------------------------ Quote builder */
export function QuoteBuilder() {
  const { id } = useParams();
  const [sp] = useSearchParams();
  const d = useDb();
  const nav = useNavigate();
  const existing = id ? d.quotes.find((q) => q.id === id) : undefined;
  const opp = d.opportunities.find((o) => o.id === sp.get('opp'));
  const [q, setQ] = useState<QuoteDraft>(() => existing ? structuredClone(existing) : {
    title: opp?.name ?? '', accountId: opp?.accountId ?? sp.get('account') ?? '', contactId: opp?.contactId, opportunityId: opp?.id,
    validUntil: addDays(today(), 30), paymentTerms: '50% khi ký, 50% khi nghiệm thu', lines: [newLine()], notes: '',
  });
  const [errs, setErrs] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  if (id && !existing) return <NotFoundCard what="báo giá" back="/app/erp/quotes" />;
  if (existing && !['draft', 'changes'].includes(existing.status)) return <NotFoundCard what="bản nháp có thể sửa" back={`/app/erp/quotes/${existing.id}`} />;
  const t = quoteTotals(q);
  const needs = quoteNeedsApproval(q);
  const products = d.products.filter((p) => p.active);
  const set = (p: Partial<QuoteDraft>) => setQ((x) => ({ ...x, ...p }));
  const setLine = (i: number, p: Partial<QuoteLine>) => set({ lines: q.lines.map((l, j) => (j === i ? { ...l, ...p } : l)) });
  const save = async (submit: boolean) => {
    const e = validateQuote(q); setErrs(e);
    if (Object.keys(e).length) { toast('Vui lòng kiểm tra các trường được đánh dấu', 'danger'); return; }
    setBusy(true); await new Promise((r) => setTimeout(r, 250)); setBusy(false);
    const saved = run(() => saveQuote(q));
    if (!saved) return;
    if (submit) { const r = run(() => submitQuote(saved.id)); if (r) toast(r.needsApproval ? `Đã gửi duyệt ${saved.id}` : `${saved.id} trong chính sách, sẵn sàng gửi khách`); }
    else toast(`Đã lưu nháp ${saved.id}`);
    nav(`/app/erp/quotes/${saved.id}`);
  };
  const contacts = d.contacts.filter((c) => c.accountId === q.accountId);
  return (
    <>
      <Header crumbs={['ERP Lite', { label: 'Báo giá', to: '/app/erp/quotes' }]} title={existing ? `Sửa ${existing.id}` : 'Tạo báo giá'} status={existing ? <Status m={QUOTE_STATUS} v={existing.status} /> : undefined}
        sub={existing?.status === 'changes' ? `Yêu cầu sửa: ${existing.decision?.note ?? ''}` : 'Giá chưa gồm thuế; thuế được xác định khi xuất hoá đơn.'}
        actions={<><Btn onClick={() => nav(-1)}>Huỷ</Btn><Btn onClick={() => save(false)} disabled={busy}>Lưu nháp</Btn><Btn kind="primary" onClick={() => save(true)} disabled={busy}>{needs ? 'Lưu & gửi duyệt' : 'Lưu & hoàn tất'}</Btn></>} />
      <div className="dgrid">
        <div className="stack">
          <Card title="Thông tin chung">
            <div className="form-grid">
              <div className="full"><Field label="Tiêu đề *" error={errs.title} htmlFor="q-title"><input id="q-title" value={q.title} onChange={(e) => set({ title: e.target.value })} /></Field></div>
              <Field label="Khách hàng *" error={errs.accountId} htmlFor="q-acc"><select id="q-acc" value={q.accountId} disabled={!!existing} onChange={(e) => set({ accountId: e.target.value, contactId: d.contacts.find((c) => c.accountId === e.target.value && c.primary)?.id, opportunityId: undefined })}><option value="">— Chọn —</option>{accountOptions(d).map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</select></Field>
              <Field label="Người nhận" htmlFor="q-ct"><select id="q-ct" value={q.contactId ?? ''} onChange={(e) => set({ contactId: e.target.value || undefined })}><option value="">— Chọn —</option>{contacts.map((c) => <option key={c.id} value={c.id}>{c.name} · {c.title}</option>)}</select></Field>
              <Field label="Cơ hội" htmlFor="q-op"><select id="q-op" value={q.opportunityId ?? ''} onChange={(e) => set({ opportunityId: e.target.value || undefined })}><option value="">— Không gắn —</option>{d.opportunities.filter((o) => o.accountId === q.accountId).map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}</select></Field>
              <Field label="Hiệu lực đến *" error={errs.validUntil} htmlFor="q-vu"><input id="q-vu" type="date" value={q.validUntil} min={today()} onChange={(e) => set({ validUntil: e.target.value })} /></Field>
              <div className="full"><Field label="Điều khoản thanh toán *" error={errs.paymentTerms} hint="Viết theo dạng “40% khi ký, 40% khi go-live, 20% sau nghiệm thu” để tự tạo các đợt công nợ." htmlFor="q-pt"><input id="q-pt" value={q.paymentTerms} onChange={(e) => set({ paymentTerms: e.target.value })} /></Field></div>
            </div>
          </Card>
          <Card pad={false} title="Hạng mục" extra={<Btn kind="ghost" onClick={() => set({ lines: [...q.lines, newLine()] })}>Thêm dòng</Btn>}>
            {errs.lines && <p className="form-err" style={{ margin: '0 22px 10px' }}>{errs.lines}</p>}
            <div className="tbl-wrap"><table className="tbl qlines"><thead><tr><th style={{ minWidth: 260 }}>Sản phẩm / mô tả</th><th className="num">SL</th><th>ĐVT</th><th className="num">Đơn giá</th><th className="num">CK %</th><th className="num">Thành tiền</th><th /></tr></thead><tbody>
              {q.lines.map((l, i) => (
                <tr key={l.id}>
                  <td className="ql-prod">
                    <select className="input" aria-label="Sản phẩm" value={l.productId ?? ''} onChange={(e) => { const p = products.find((x) => x.id === e.target.value); setLine(i, p ? { productId: p.id, description: p.name, unit: p.unit, price: p.price } : { productId: undefined }); }}><option value="">Hạng mục tuỳ chỉnh</option>{products.map((p) => <option key={p.id} value={p.id}>{p.sku} · {p.name}</option>)}</select>
                    <input className="input" style={{ marginTop: 6 }} aria-label="Mô tả" value={l.description} onChange={(e) => setLine(i, { description: e.target.value })} />
                    {errs[`line${i}`] && <p className="field-err">{errs[`line${i}`]}</p>}
                  </td>
                  <td className="num" data-label="SL"><input className="input" style={{ width: 80, textAlign: 'right' }} type="number" min={0} aria-label="Số lượng" value={l.qty} onChange={(e) => setLine(i, { qty: Number(e.target.value) })} /></td>
                  <td data-label="ĐVT"><input className="input" style={{ width: 90 }} aria-label="Đơn vị" value={l.unit} onChange={(e) => setLine(i, { unit: e.target.value })} /></td>
                  <td className="num" data-label="Đơn giá"><input className="input" style={{ width: 140, textAlign: 'right' }} inputMode="numeric" aria-label="Đơn giá" value={l.price.toLocaleString('vi-VN')} onChange={(e) => setLine(i, { price: Number(e.target.value.replace(/\D/g, '') || 0) })} /></td>
                  <td className="num" data-label="CK %"><input className="input" style={{ width: 70, textAlign: 'right', borderColor: l.discountPct > APPROVAL_POLICY.maxDiscountPct ? 'var(--kk-warning)' : undefined }} type="number" min={0} max={50} aria-label="Chiết khấu" value={l.discountPct} onChange={(e) => setLine(i, { discountPct: Number(e.target.value) })} /></td>
                  <td className="num ql-total" data-label="Thành tiền"><b>{vnd(lineTotal(l))}</b>{l.discountPct > 0 && <small>{vnd(lineGross(l))}</small>}</td>
                  <td className="ql-del"><button className="link" aria-label="Xoá dòng" onClick={() => set({ lines: q.lines.filter((_, j) => j !== i) })} disabled={q.lines.length === 1}><Icon name="x" size={14} /></button></td>
                </tr>
              ))}
            </tbody></table></div>
          </Card>
          <Card title="Ghi chú nội bộ"><Field label="Lý do chiết khấu / ghi chú cho người duyệt" htmlFor="q-n"><textarea id="q-n" rows={3} value={q.notes ?? ''} onChange={(e) => set({ notes: e.target.value })} /></Field></Card>
        </div>
        <div className="stack" style={{ position: 'sticky', top: 88 }}>
          <Card title="Tổng cộng">
            <DL items={[['Tạm tính', vnd(t.subtotal)], ['Chiết khấu', `− ${vnd(t.discount)}`], ['Tổng (chưa thuế)', <b key="t" style={{ fontSize: 18 }}>{vnd(t.total)}</b>]]} />
          </Card>
          <div className={`banner ${needs ? 'warn' : 'success'}`} style={{ marginBottom: 0 }}><span className="ic">{needs ? '!' : '✓'}</span><div><b>{needs ? 'Cần duyệt nội bộ' : 'Trong chính sách'}</b>
            {needs ? `Chiết khấu dòng > ${APPROVAL_POLICY.maxDiscountPct}% hoặc tổng ≥ ${short(APPROVAL_POLICY.amount)} cần Chủ sở hữu duyệt.` : 'Báo giá có thể gửi khách ngay sau khi lưu.'}</div></div>
        </div>
      </div>
    </>
  );
}

/* ------------------------------------------------ Quote detail */
export function QuoteDetail() {
  const { id } = useParams();
  const d = useDb();
  const nav = useNavigate();
  const [acc, setAcc] = useState<null | boolean>(null);
  const [evi, setEvi] = useState(false);
  const [ctr, setCtr] = useState(false);
  const q = d.quotes.find((x) => x.id === id);
  if (!q) return <NotFoundCard what="báo giá" back="/app/erp/quotes" />;
  const t = quoteTotals(q);
  const contact = d.contacts.find((c) => c.id === q.contactId);
  const ap = d.approvals.find((a) => a.refId === q.id && a.status === 'pending');
  const editable = can(d, 'erp.edit');
  const steps = [
    { k: 'Lập báo giá', done: true, at: q.createdAt },
    { k: 'Duyệt nội bộ', done: !!q.decision && q.status !== 'changes' && q.status !== 'rejected', at: q.decision?.at, cur: q.status === 'pending' },
    { k: 'Gửi khách', done: !!q.sentAt || q.status === 'accepted', at: q.sentAt },
    { k: 'Khách chấp nhận', done: q.status === 'accepted', at: q.acceptance?.at },
    { k: 'Xác minh bằng chứng', done: q.acceptance?.verification === 'verified', at: q.acceptance?.verification === 'verified' ? q.acceptance.verifiedAt : undefined, cur: q.status === 'accepted' && q.acceptance?.verification !== 'verified' },
    { k: 'Đơn bán', done: !!q.orderId },
  ];
  const prereq = orderPrerequisites(q, d.policy);
  const orderReady = canCreateOrder(q, d.policy);
  const verifyable = canVerifyAcceptance(d, q);
  const ver = q.acceptance?.verification;
  const verify = async (k: 'verified' | 'rejected') => {
    const r = await confirmDialog({ title: k === 'verified' ? 'Xác minh bằng chứng chấp nhận?' : 'Từ chối bằng chứng?', body: q.acceptance?.evidence ? `${EVIDENCE_LABEL[q.acceptance.evidence.type]} · ${q.acceptance.evidence.ref}` : '', confirm: k === 'verified' ? 'Xác minh' : 'Từ chối', danger: k === 'rejected', input: { label: k === 'verified' ? 'Ghi chú (không bắt buộc)' : 'Lý do từ chối', required: k === 'rejected', multiline: true } });
    if (r === false) return;
    run(() => verifyAcceptance(q.id, k, r || undefined), k === 'verified' ? 'Đã xác minh bằng chứng' : 'Đã từ chối bằng chứng');
  };
  const rounds = d.approvals.filter((a) => a.kind === 'quote' && a.refId === q.id).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  const evidenceFields = [
    { name: 'type', label: 'Loại bằng chứng', type: 'select' as const, required: true, full: true, options: (Object.keys(EVIDENCE_LABEL) as EvidenceType[]).map((k) => ({ value: k, label: EVIDENCE_LABEL[k] })) },
    { name: 'ref', label: 'Tham chiếu', required: true, full: true, hint: 'Tên tệp, số PO, tiêu đề email hoặc mã hợp đồng' },
    { name: 'enote', label: 'Ghi chú', type: 'textarea' as const, full: true, hint: 'Bắt buộc với xác nhận qua điện thoại / họp / Zalo' },
  ];
  const evidenceValidate = (v: Record<string, unknown>): Record<string, string> => (v.type === 'authorized_confirmation' && !String(v.enote ?? '').trim() ? { enote: 'Ghi lại ai xác nhận, khi nào, qua kênh nào' } : {});
  const draftEmail = () => { const m = run(() => createDraft('quote_send', { type: 'quote', id: q.id })); if (m) nav(`/app/ai/compose/${m.id}`); };
  return (
    <>
      <Header crumbs={['ERP Lite', { label: 'Báo giá', to: '/app/erp/quotes' }]} title={`${q.id} · ${q.title}`} status={<Status m={QUOTE_STATUS} v={q.status} />}
        sub={<><Link className="rl" to={`/app/crm/accounts/${q.accountId}`}>{accountName(d, q.accountId)}</Link> · v{q.version} · lập bởi {userName(d, q.ownerId)} {dt(q.createdAt)}</>}
        actions={<>
          {editable && ['draft', 'changes'].includes(q.status) && <Btn onClick={() => nav(`/app/erp/quotes/${q.id}/edit`)}>Sửa</Btn>}
          {editable && q.status === 'draft' && <Btn kind="primary" onClick={() => { const r = run(() => submitQuote(q.id)); if (r) toast(r.needsApproval ? 'Đã gửi duyệt' : 'Trong chính sách, sẵn sàng gửi khách'); }}>{quoteNeedsApproval(q) ? 'Gửi duyệt' : 'Hoàn tất'}</Btn>}
          {ap && can(d, 'erp.approve') && <Btn kind="primary" onClick={() => nav(`/app/erp/approvals/${ap.id}`)}>Mở yêu cầu duyệt</Btn>}
          {q.status === 'approved' && can(d, 'ai.use') && <Btn kind="primary" icon="sparkles" onClick={draftEmail}>Soạn email gửi khách</Btn>}
          {q.status === 'approved' && editable && <Btn onClick={async () => { const r = await confirmDialog({ title: 'Đánh dấu đã gửi khách', body: 'Dùng khi báo giá đã được gửi ngoài SotaSync (email cá nhân, bản in, Zalo…).', input: { label: 'Kênh gửi', required: true, options: ['Email ngoài hệ thống', 'Bản in trực tiếp', 'Zalo', 'Khác'].map((x) => ({ value: x, label: x })) } }); if (r) run(() => markQuoteSent(q.id, r), 'Đã đánh dấu đã gửi khách'); }}>Đã gửi ngoài hệ thống</Btn>}
          {['sent', 'approved'].includes(q.status) && editable && <><Btn onClick={() => setAcc(false)}>Khách từ chối</Btn><Btn kind="primary" onClick={() => setAcc(true)}>Ghi nhận khách chấp nhận</Btn></>}
          {verifyable && <><Btn kind="danger" onClick={() => verify('rejected')}>Từ chối bằng chứng</Btn><Btn kind="primary" icon="check" onClick={() => verify('verified')}>Xác minh bằng chứng</Btn></>}
          {q.status === 'accepted' && ver === 'rejected' && editable && <Btn kind="primary" onClick={() => setEvi(true)}>Bổ sung bằng chứng</Btn>}
          {q.status === 'accepted' && !q.contract && !q.orderId && editable && <Btn onClick={() => setCtr(true)}>Ghi nhận hợp đồng</Btn>}
          {q.status === 'accepted' && !q.orderId && editable && !orderReady && <Btn disabled title="Chưa đủ điều kiện, xem danh sách điều kiện">Tạo đơn bán</Btn>}
          {orderReady && editable && <Btn kind="primary" icon="arrow-right" onClick={async () => { if (await confirmDialog({ title: 'Tạo đơn bán?', body: `Tạo đơn bán ${vnd(t.total)} và công nợ đợt 1 theo điều khoản “${q.paymentTerms}”.`, confirm: 'Tạo đơn bán' })) { const r = run(() => createOrder(q.id)); if (r) { toast(`Đã tạo ${r.order.id} và ${r.invoice.id}`); nav(`/app/erp/orders/${r.order.id}`); } } }}>Tạo đơn bán</Btn>}
          {q.orderId && <Btn kind="primary" onClick={() => nav(`/app/erp/orders/${q.orderId}`)}>Xem {q.orderId}</Btn>}
        </>} />
      <ol className="flow">{steps.map((s) => <li key={s.k} className={s.done ? 'done' : s.cur ? 'cur' : ''}><b>{s.k}</b><span>{s.at ? dt(s.at) : s.cur ? 'Đang chờ' : '—'}</span></li>)}</ol>
      {q.status === 'changes' && <div className="banner warn"><span className="ic">!</span><div><b>Người duyệt yêu cầu sửa · {userName(d, q.decision?.by)}</b>{q.decision?.note}</div></div>}
      {q.status === 'rejected' && <div className="banner danger"><span className="ic">!</span><div><b>Báo giá bị từ chối</b>{q.decision?.note}</div></div>}
      {q.status === 'accepted' && ver === 'unverified' && <div className="banner" data-state="acceptance-unverified"><span className="ic">⏳</span><div><b>Bằng chứng chấp nhận chờ xác minh</b>{verifyable ? 'Bạn có thể xác minh: kiểm tra bằng chứng khớp với báo giá và người xác nhận có thẩm quyền.' : 'Cần một người có quyền xác minh (mặc định: Trưởng nhóm kinh doanh, Kế toán, Ban giám đốc), khác người ghi nhận và người phụ trách, xác minh trước khi tạo đơn bán.'}</div></div>}
      {q.status === 'accepted' && ver === 'rejected' && <div className="banner danger" data-state="acceptance-rejected"><span className="ic">!</span><div><b>Bằng chứng bị từ chối · {userName(d, q.acceptance?.verifiedBy)}</b>{q.acceptance?.verifyNote} — bổ sung bằng chứng mới để tiếp tục.</div></div>}
      {q.status === 'pending' && <div className="banner"><span className="ic">⏳</span><div><b>Đang chờ {userName(d, q.approverId)} duyệt</b>Chiết khấu tối đa {t.maxDiscount}% · Tổng {vnd(t.total)}</div></div>}
      <div className="dgrid">
        <div className="stack">
          <Card pad={false} title="Hạng mục">
            <div className="tbl-wrap"><table className="tbl"><thead><tr><th>Mô tả</th><th className="num">SL</th><th>ĐVT</th><th className="num">Đơn giá</th><th className="num">CK</th><th className="num">Thành tiền</th></tr></thead><tbody>
              {q.lines.map((l) => <tr key={l.id}><td>{l.description}</td><td className="num">{l.qty}</td><td>{l.unit}</td><td className="num">{vnd(l.price)}</td><td className="num" style={{ color: l.discountPct > APPROVAL_POLICY.maxDiscountPct ? 'var(--kk-warning)' : undefined }}>{l.discountPct}%</td><td className="num">{vnd(lineTotal(l))}</td></tr>)}
            </tbody><tfoot><tr><td colSpan={5} className="num">Tạm tính</td><td className="num">{vnd(t.subtotal)}</td></tr><tr><td colSpan={5} className="num">Chiết khấu</td><td className="num">− {vnd(t.discount)}</td></tr><tr><td colSpan={5} className="num"><b>Tổng (chưa thuế)</b></td><td className="num"><b>{vnd(t.total)}</b></td></tr></tfoot></table></div>
          </Card>
          {q.notes && <Card title="Ghi chú nội bộ"><p>{q.notes}</p></Card>}
        </div>
        <div className="stack">
          {['approved', 'sent', 'accepted'].includes(q.status) && !q.orderId && <Card title="Điều kiện tạo đơn bán"><ul className="checklist" data-state="order-prereq">{prereq.map((x) => <li key={x.key} className={x.ok ? 'ok' : 'no'}><span aria-hidden>{x.ok ? '✓' : '○'}</span>{x.label}</li>)}</ul>
            <p className="note">{contractRequired(q, d.policy) ? `Giá trị ${vnd(t.total)} cần hợp đồng theo cài đặt (${d.policy.contractRule === 'always' ? 'luôn bắt buộc' : `từ ${short(d.policy.contractThreshold)}`}).` : 'Giá trị này không bắt buộc hợp đồng theo cài đặt hiện tại.'}</p></Card>}
          <Card title="Lịch sử phê duyệt">{rounds.length ? <ol className="rounds" data-state="approval-history">{rounds.map((a, i) => <li key={a.id}><b>Lượt {i + 1} · {a.id}</b><span>Gửi bởi {userName(d, a.requesterId)} · {dtt(a.createdAt)}</span><span><Status m={{ pending: { label: 'Chờ duyệt', tone: 'info' }, approved: { label: 'Đã duyệt', tone: 'success' }, changes: { label: 'Yêu cầu sửa', tone: 'warning' }, rejected: { label: 'Từ chối', tone: 'danger' } }} v={a.status} /> {a.decidedAt ? `${userName(d, a.approverId)} · ${dtt(a.decidedAt)}` : `chờ ${userName(d, a.approverId)}`}</span>{a.reason && <small>“{a.reason}”</small>}</li>)}</ol>
            : q.decision?.by === 'system' ? <p className="note">Trong chính sách nên không cần duyệt · {dtt(q.decision.at)}</p> : q.decision ? <p className="note">Duyệt bởi {userName(d, q.decision.by)} · {dtt(q.decision.at)}</p> : <p className="note">Chưa gửi duyệt.</p>}</Card>
          <Card title="Chi tiết"><DL items={[['Khách hàng', <Link key="a" className="rl" to={`/app/crm/accounts/${q.accountId}`}>{accountName(d, q.accountId)}</Link>], ['Người nhận', contact ? <Link className="rl" to={`/app/crm/contacts/${contact.id}`}>{contact.name}</Link> : '—'], ['Cơ hội', q.opportunityId ? <Link className="rl" to={`/app/crm/opportunities/${q.opportunityId}`}>{d.opportunities.find((o) => o.id === q.opportunityId)?.name}</Link> : '—'], ['Hiệu lực đến', dt(q.validUntil)], ['Thanh toán', q.paymentTerms], ['Người duyệt', q.decision ? `${userName(d, q.decision.by)} · ${dtt(q.decision.at)}` : q.approverId ? userName(d, q.approverId) : '—'], ['Khách chấp nhận', q.acceptance ? `${q.acceptance.by} · ${q.acceptance.channel} · ${dt(q.acceptance.at)}` : '—'], ['Bằng chứng', q.acceptance?.evidence ? <span key="ev">{EVIDENCE_LABEL[q.acceptance.evidence.type]} · {q.acceptance.evidence.ref}{q.acceptance.evidence.note && <small>{q.acceptance.evidence.note}</small>}</span> : '—'], ['Xác minh', !q.acceptance ? '—' : ver === 'verified' ? `Đã xác minh · ${userName(d, q.acceptance.verifiedBy)} · ${dtt(q.acceptance.verifiedAt!)}` : ver === 'rejected' ? `Bị từ chối · ${userName(d, q.acceptance.verifiedBy)}` : ver === 'unverified' ? 'Chờ xác minh' : '—'], ['Hợp đồng', q.contract ? `${q.contract.number} · ký ${dt(q.contract.signedAt)}` : '—']]} /></Card>
          <Card title="Email liên quan">{d.messages.filter((m) => m.related.type === 'quote' && m.related.id === q.id).map((m) => <p key={m.id}><Link className="rl" to={`/app/ai/outbox/${m.id}`}>{m.id}</Link> <span className="note">· {m.to.email}</span></p>)}{!d.messages.some((m) => m.related.type === 'quote' && m.related.id === q.id) && <p className="note">Chưa có email.</p>}</Card>
          <Card title="Lịch sử"><History id={q.id} extraIds={q.orderId ? [q.orderId] : []} /></Card>
        </div>
      </div>
      <FormDrawer open={acc !== null} onClose={() => setAcc(null)} title={acc ? 'Ghi nhận khách chấp nhận' : 'Ghi nhận khách từ chối'} submitLabel="Ghi nhận"
        sub="Ghi lại xác nhận đã nhận được từ khách hàng. SotaSync không tự thu thập chữ ký."
        fields={[{ name: 'by', label: 'Người xác nhận phía khách', required: true, full: true }, { name: 'channel', label: 'Hình thức', type: 'select', required: true, options: ['Hợp đồng đã ký', 'Email xác nhận', 'Đơn đặt hàng (PO)', 'Xác nhận qua điện thoại'].map((x) => ({ value: x, label: x })) }, { name: 'at', label: 'Ngày xác nhận', type: 'date', required: true, max: undefined }, ...(acc ? evidenceFields : [{ name: 'note', label: 'Lý do từ chối', type: 'textarea' as const, required: true }])]}
        initial={{ by: contact ? `${contact.name} · ${contact.title}` : '', channel: 'Email xác nhận', at: today(), note: '', type: 'customer_email', ref: '', enote: '' }}
        validate={acc ? evidenceValidate : undefined}
        onSubmit={(v) => { recordAcceptance(q.id, { accepted: !!acc, by: String(v.by), channel: String(v.channel), at: String(v.at), note: String(v.note ?? ''), evidence: acc ? { type: v.type as EvidenceType, ref: String(v.ref ?? ''), note: String(v.enote ?? '') } : undefined }); toast(acc ? 'Đã ghi nhận khách chấp nhận. Bằng chứng đang chờ người khác xác minh.' : 'Đã ghi nhận khách từ chối'); }} />
      <FormDrawer open={evi} onClose={() => setEvi(false)} title="Bổ sung bằng chứng" submitLabel="Gửi xác minh" sub="Bằng chứng cũ vẫn được giữ trong lịch sử." fields={evidenceFields} initial={{ type: 'signed_document', ref: '', enote: '' }} validate={evidenceValidate}
        onSubmit={(v) => { resubmitEvidence(q.id, { type: v.type as EvidenceType, ref: String(v.ref ?? ''), note: String(v.enote ?? '') }); toast('Đã bổ sung bằng chứng, chờ xác minh'); }} />
      <FormDrawer open={ctr} onClose={() => setCtr(false)} title="Ghi nhận hợp đồng" submitLabel="Ghi nhận" sub="Lưu số hợp đồng đã ký với khách. SotaSync không tạo hay ký hợp đồng."
        fields={[{ name: 'number', label: 'Số hợp đồng', required: true, full: true }, { name: 'signedAt', label: 'Ngày ký', type: 'date', required: true }]} initial={{ number: '', signedAt: today() }}
        onSubmit={(v) => { recordContract(q.id, { number: String(v.number), signedAt: String(v.signedAt) }); toast('Đã ghi nhận hợp đồng'); }} />
    </>
  );
}

/* ------------------------------------------------ Approval inbox */
export function ApprovalsPage() {
  const d = useDb();
  const loading = useLoading();
  const rows = d.approvals;
  return (
    <>
      <Header crumbs={['ERP Lite']} title="Duyệt báo giá" sub={`Chính sách: cần duyệt khi chiết khấu dòng > ${APPROVAL_POLICY.maxDiscountPct}% hoặc tổng ≥ ${short(APPROVAL_POLICY.amount)}.`} />
      <DataTable rows={rows} loading={loading} rowTo={(a) => `/app/erp/approvals/${a.id}`} initialSort={{ key: 'created', dir: 'desc' }} search={(a) => `${a.title} ${a.refId}`}
        filters={[{ key: 'status', label: 'Trạng thái', options: [{ value: 'pending', label: 'Chờ duyệt' }, { value: 'approved', label: 'Đã duyệt' }, { value: 'changes', label: 'Yêu cầu sửa' }, { value: 'rejected', label: 'Từ chối' }], test: (a, v) => a.status === v }, { key: 'mine', label: 'Phạm vi', options: [{ value: 'me', label: 'Chờ tôi duyệt' }], test: (a) => a.approverId === d.currentUserId && a.status === 'pending' }]}
        cols={[
          { key: 'title', label: 'Yêu cầu', sort: (a) => a.title, render: (a) => { const q = d.quotes.find((x) => x.id === a.refId); return <><Link className="id" to={`/app/erp/approvals/${a.id}`}>{a.title}</Link><small>{q ? accountName(d, q.accountId) : ''}</small></>; } },
          { key: 'req', label: 'Người gửi', render: (a) => <Owner id={a.requesterId} /> },
          { key: 'amount', label: 'Giá trị', num: true, sort: (a) => a.amount ?? 0, render: (a) => vnd(a.amount ?? 0) },
          { key: 'status', label: 'Trạng thái', sort: (a) => a.status, render: (a) => <Status m={{ pending: { label: 'Chờ duyệt', tone: 'info' }, approved: { label: 'Đã duyệt', tone: 'success' }, changes: { label: 'Yêu cầu sửa', tone: 'warning' }, rejected: { label: 'Từ chối', tone: 'danger' } }} v={a.status} /> },
          { key: 'created', label: 'Gửi lúc', sort: (a) => a.createdAt, render: (a) => dtt(a.createdAt) },
        ]}
        empty={{ title: 'Không có yêu cầu duyệt', body: 'Báo giá vượt chính sách sẽ xuất hiện tại đây.' }} />
    </>
  );
}

export function ApprovalDetail() {
  const { id } = useParams();
  const d = useDb();
  const nav = useNavigate();
  const ap = d.approvals.find((a) => a.id === id);
  const q = useMemo(() => d.quotes.find((x) => x.id === ap?.refId), [d, ap]);
  if (!ap || !q) return <NotFoundCard what="yêu cầu duyệt" back="/app/erp/approvals" />;
  const t = quoteTotals(q);
  const canDecide = can(d, 'erp.approve') && ap.status === 'pending';
  const past = d.quotes.filter((x) => x.accountId === q.accountId && x.id !== q.id);
  const decide = async (k: 'approved' | 'rejected' | 'changes') => {
    const r = await confirmDialog({ title: { approved: 'Duyệt báo giá?', rejected: 'Từ chối báo giá?', changes: 'Yêu cầu sửa báo giá?' }[k], body: `${q.id} · ${vnd(t.total)}`, confirm: { approved: 'Duyệt', rejected: 'Từ chối', changes: 'Gửi yêu cầu sửa' }[k], danger: k === 'rejected', input: { label: k === 'approved' ? 'Ghi chú (không bắt buộc)' : k === 'rejected' ? 'Lý do từ chối' : 'Nội dung cần sửa', required: k !== 'approved', multiline: true } });
    if (r === false) return;
    if (run(() => decideQuote(ap.id, k, r || undefined), { approved: `Đã duyệt ${q.id}`, rejected: `Đã từ chối ${q.id}`, changes: `Đã yêu cầu sửa ${q.id}` }[k])) nav(`/app/erp/quotes/${q.id}`);
  };
  return (
    <>
      <Header crumbs={['ERP Lite', { label: 'Duyệt báo giá', to: '/app/erp/approvals' }]} title={ap.title} sub={`Gửi bởi ${userName(d, ap.requesterId)} · ${dtt(ap.createdAt)}`}
        status={<Status m={{ pending: { label: 'Chờ duyệt', tone: 'info' }, approved: { label: 'Đã duyệt', tone: 'success' }, changes: { label: 'Yêu cầu sửa', tone: 'warning' }, rejected: { label: 'Từ chối', tone: 'danger' } }} v={ap.status} />}
        actions={canDecide ? <><Btn kind="danger" onClick={() => decide('rejected')}>Từ chối</Btn><Btn onClick={() => decide('changes')}>Yêu cầu sửa</Btn><Btn kind="primary" icon="check" onClick={() => decide('approved')}>Duyệt</Btn></> : <Btn onClick={() => nav(`/app/erp/quotes/${q.id}`)}>Mở báo giá</Btn>} />
      {ap.status === 'pending' && !can(d, 'erp.approve') && <div className="banner"><span className="ic">i</span><div><b>Đang chờ {userName(d, ap.approverId)} duyệt</b>Vai trò của bạn không có quyền duyệt báo giá.</div></div>}
      <div className="dgrid">
        <div className="stack">
          <Card title="Vì sao cần duyệt">
            <div className="hlist">
              {q.lines.filter((l) => l.discountPct > APPROVAL_POLICY.maxDiscountPct).map((l) => <div key={l.id}><Pill tone="warning">CK {l.discountPct}%</Pill><span className="grow">{l.description}<small>Vượt mức {APPROVAL_POLICY.maxDiscountPct}% · giảm {vnd(lineGross(l) - lineTotal(l))}</small></span></div>)}
              {t.total >= APPROVAL_POLICY.amount && <div><Pill tone="info">Giá trị lớn</Pill><span className="grow">Tổng {vnd(t.total)}<small>Ngưỡng {vnd(APPROVAL_POLICY.amount)}</small></span></div>}
            </div>
            {ap.note && <div className="notebox" style={{ marginTop: 12 }}><small>Giải trình của người lập</small>{ap.note}</div>}
          </Card>
          <Card pad={false} title={`Hạng mục · ${q.id}`}><table className="tbl"><thead><tr><th>Mô tả</th><th className="num">SL</th><th className="num">Đơn giá</th><th className="num">CK</th><th className="num">Thành tiền</th></tr></thead><tbody>
            {q.lines.map((l) => <tr key={l.id}><td>{l.description}</td><td className="num">{l.qty}</td><td className="num">{vnd(l.price)}</td><td className="num">{l.discountPct}%</td><td className="num">{vnd(lineTotal(l))}</td></tr>)}
          </tbody></table></Card>
        </div>
        <div className="stack">
          <Card title="Tóm tắt"><DL items={[['Khách hàng', <Link key="a" className="rl" to={`/app/crm/accounts/${q.accountId}`}>{accountName(d, q.accountId)}</Link>], ['Tạm tính', vnd(t.subtotal)], ['Chiết khấu', vnd(t.discount)], ['Tổng', <b key="t">{vnd(t.total)}</b>], ['Thanh toán', q.paymentTerms], ['Hiệu lực', dt(q.validUntil)]]} /></Card>
          <Card title="Báo giá trước của khách">{past.length ? past.map((x) => <p key={x.id} style={{ marginBottom: 6 }}><Link className="rl" to={`/app/erp/quotes/${x.id}`}>{x.id}</Link> <span className="note">· {QUOTE_STATUS[x.status].label} · CK tối đa {quoteTotals(x).maxDiscount}%</span></p>) : <p className="note">Chưa có.</p>}</Card>
          <Card title="Lịch sử"><History id={q.id} /></Card>
        </div>
      </div>
    </>
  );
}
