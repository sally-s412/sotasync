/** ERP Lite operations: catalog, quotes, approvals, customer acceptance, sales orders, receivables, manual payments, tickets.
 * No tax or accounting postings are computed here — amounts are quote totals agreed with the customer. */
import type { Db } from '../data/seed';
import type { EvidenceType, ErpPolicy, Invoice, Payment, Product, Quote, QuoteLine, SalesOrder, Ticket } from '../domain/types';
import { addBusinessHours, canCreateOrder, invoiceBalance, orderPrerequisites, quoteNeedsApproval, quoteTotals } from '../domain/rules';
import { assertCan, audit, can, fail, notify, userName } from './core';
import { addDays } from '../data/seed/util';
import { nextId, nowISO, today, uid, update } from './store';

const fmt = (n: number) => n.toLocaleString('vi-VN') + ' ₫';
const year = () => today().slice(0, 4);

/* ---------- Catalog ---------- */
export function saveProduct(v: Partial<Product> & Pick<Product, 'name' | 'sku' | 'price' | 'unit' | 'type' | 'category'>) {
  return update((d) => {
    assertCan(d, 'erp.edit');
    if (!v.name.trim()) fail('Nhập tên sản phẩm/dịch vụ');
    if (!/^[A-Z0-9-]{3,20}$/.test(v.sku)) fail('Mã SKU gồm 3–20 ký tự in hoa, số hoặc dấu gạch');
    if (d.products.some((p) => p.sku === v.sku && p.id !== v.id)) fail('Mã SKU đã tồn tại');
    if (!(v.price >= 0)) fail('Đơn giá không hợp lệ');
    if (v.id) {
      const p = d.products.find((x) => x.id === v.id) ?? fail('Không tìm thấy sản phẩm');
      Object.assign(p, v);
      audit(d, 'product', p.id, 'Cập nhật sản phẩm', p.sku);
      return p;
    }
    const p: Product = { active: true, description: '', ...v, id: uid('p') } as Product;
    d.products.unshift(p);
    audit(d, 'product', p.id, 'Thêm sản phẩm', p.sku);
    return p;
  });
}
export function toggleProduct(id: string) {
  update((d) => { assertCan(d, 'erp.edit'); const p = d.products.find((x) => x.id === id) ?? fail('Không tìm thấy'); p.active = !p.active; audit(d, 'product', id, p.active ? 'Mở bán lại' : 'Ngừng bán'); });
}

/* ---------- Quotes ---------- */
export type QuoteDraft = Pick<Quote, 'title' | 'accountId' | 'validUntil' | 'paymentTerms' | 'lines'> & Partial<Pick<Quote, 'id' | 'contactId' | 'opportunityId' | 'notes' | 'ownerId'>>;
export function validateQuote(q: QuoteDraft) {
  const e: Record<string, string> = {};
  if (!q.title?.trim()) e.title = 'Nhập tiêu đề báo giá';
  if (!q.accountId) e.accountId = 'Chọn khách hàng';
  if (!q.validUntil) e.validUntil = 'Chọn ngày hiệu lực';
  else if (q.validUntil < today()) e.validUntil = 'Ngày hiệu lực phải từ hôm nay trở đi';
  if (!q.paymentTerms?.trim()) e.paymentTerms = 'Nhập điều khoản thanh toán';
  if (!q.lines.length) e.lines = 'Thêm ít nhất một dòng';
  q.lines.forEach((l, i) => {
    if (!l.description.trim()) e[`line${i}`] = 'Nhập mô tả';
    else if (!(l.qty > 0)) e[`line${i}`] = 'Số lượng phải > 0';
    else if (!(l.price >= 0)) e[`line${i}`] = 'Đơn giá không hợp lệ';
    else if (l.discountPct < 0 || l.discountPct > 50) e[`line${i}`] = 'Chiết khấu 0–50%';
  });
  return e;
}
export const newLine = (p?: Product): QuoteLine => ({ id: uid('ln'), productId: p?.id, description: p?.name ?? '', unit: p?.unit ?? 'gói', qty: 1, price: p?.price ?? 0, discountPct: 0 });

export function saveQuote(q: QuoteDraft) {
  return update((d) => {
    assertCan(d, 'erp.edit');
    const errs = validateQuote(q);
    if (Object.keys(errs).length) fail(Object.values(errs)[0]);
    if (q.id) {
      const x = d.quotes.find((y) => y.id === q.id) ?? fail('Không tìm thấy báo giá');
      if (!['draft', 'changes'].includes(x.status)) fail('Chỉ sửa được báo giá ở trạng thái Nháp hoặc Cần sửa.');
      const wasChanges = x.status === 'changes';
      Object.assign(x, q);
      if (wasChanges) { x.version += 1; x.status = 'draft'; }
      audit(d, 'quote', x.id, wasChanges ? `Sửa báo giá · phiên bản ${x.version}` : 'Cập nhật báo giá');
      return x;
    }
    const x: Quote = { ownerId: d.currentUserId, ...q, id: nextId(d, 'quote', `BG-${year()}-`), status: 'draft', version: 1, createdAt: nowISO() };
    d.quotes.unshift(x);
    audit(d, 'quote', x.id, 'Tạo báo giá', `${x.title} · ${fmt(quoteTotals(x).total)}`);
    return x;
  });
}
function approverFor(d: Db) { return d.users.find((u) => u.roleId === 'r-owner')!.id; }

/** Submit: if policy requires approval, route to the approver; otherwise auto-approve with the rule recorded. */
export function submitQuote(id: string) {
  return update((d) => {
    assertCan(d, 'erp.edit');
    const q = d.quotes.find((x) => x.id === id) ?? fail('Không tìm thấy báo giá');
    if (q.status !== 'draft') fail('Chỉ gửi duyệt báo giá ở trạng thái Nháp.');
    const t = quoteTotals(q);
    if (quoteNeedsApproval(q)) {
      q.status = 'pending';
      q.approverId = approverFor(d);
      const ap = { id: `AP-${q.id.slice(-4)}${q.version > 1 ? `-v${q.version}` : ''}`, kind: 'quote' as const, refId: q.id, title: `Báo giá ${q.id} · chiết khấu tối đa ${t.maxDiscount}%`, requesterId: d.currentUserId, approverId: q.approverId, status: 'pending' as const, createdAt: nowISO(), amount: t.total, note: q.notes };
      d.approvals = d.approvals.filter((a) => a.id !== ap.id);
      d.approvals.unshift(ap);
      audit(d, 'quote', q.id, 'Gửi duyệt báo giá', `${fmt(t.total)} · chiết khấu tối đa ${t.maxDiscount}%`);
      notify(d, 'Báo giá chờ bạn duyệt', `${userName(d, d.currentUserId)} gửi duyệt ${q.id} · ${fmt(t.total)}`, `/app/erp/approvals/${ap.id}`, 'approval', q.approverId);
      return { quote: q, needsApproval: true };
    }
    q.status = 'approved';
    q.decision = { by: 'system', at: nowISO(), note: 'Trong chính sách: không cần duyệt' };
    audit(d, 'quote', q.id, 'Báo giá trong chính sách, tự động đủ điều kiện gửi khách', undefined, 'system');
    return { quote: q, needsApproval: false };
  });
}
export function decideQuote(approvalId: string, decision: 'approved' | 'rejected' | 'changes', note?: string) {
  return update((d) => {
    assertCan(d, 'erp.approve');
    const ap = d.approvals.find((a) => a.id === approvalId) ?? fail('Không tìm thấy yêu cầu duyệt');
    if (ap.status !== 'pending') fail('Yêu cầu này đã được xử lý.');
    if (decision !== 'approved' && !note?.trim()) fail(decision === 'rejected' ? 'Nhập lý do từ chối' : 'Nhập nội dung cần sửa');
    const q = d.quotes.find((x) => x.id === ap.refId) ?? fail('Không tìm thấy báo giá');
    ap.status = decision; ap.decidedAt = nowISO(); ap.reason = note;
    q.status = decision;
    q.decision = { by: d.currentUserId, at: nowISO(), note };
    const label = { approved: 'Duyệt báo giá', rejected: 'Từ chối báo giá', changes: 'Yêu cầu sửa báo giá' }[decision];
    audit(d, 'quote', q.id, label, note);
    notify(d, label, `${q.id} · ${userName(d, d.currentUserId)}${note ? `: ${note}` : ''}`, `/app/erp/quotes/${q.id}`, 'approval', q.ownerId);
    return q;
  });
}
/** Marks the quote as sent to the customer. Delivery itself happens via the email flow (AI outbox) or outside SotaSync. */
export function markQuoteSent(id: string, via: string) {
  return update((d) => {
    const q = d.quotes.find((x) => x.id === id) ?? fail('Không tìm thấy báo giá');
    if (q.status !== 'approved') fail('Báo giá cần được duyệt trước khi gửi khách.');
    q.status = 'sent'; q.sentAt = nowISO();
    audit(d, 'quote', id, 'Đánh dấu đã gửi khách', via);
    return q;
  });
}
export const EVIDENCE_LABEL: Record<EvidenceType, string> = {
  signed_document: 'Hợp đồng / tài liệu đã ký', customer_email: 'Email xác nhận của khách', purchase_order: 'Đơn đặt hàng (PO) của khách', authorized_confirmation: 'Xác nhận của người có thẩm quyền (điện thoại, họp, Zalo)',
};
type EvidenceInput = { type: EvidenceType; ref: string; note?: string };
function checkEvidence(ev?: EvidenceInput) {
  if (!ev?.type || !EVIDENCE_LABEL[ev.type]) fail('Chọn loại bằng chứng');
  if (!ev!.ref.trim()) fail('Nhập tham chiếu bằng chứng (tên tệp, số PO, tiêu đề email…)');
  if (ev!.type === 'authorized_confirmation' && !ev!.note?.trim()) fail('Ghi chú nội dung xác nhận (ai, khi nào, qua kênh nào)');
}
/** Records the customer's answer. "Accepted" needs evidence and starts as unverified (Q5 proposal). */
export function recordAcceptance(id: string, v: { accepted: boolean; by: string; channel: string; at: string; note?: string; evidence?: EvidenceInput }) {
  return update((d) => {
    assertCan(d, 'erp.edit');
    const q = d.quotes.find((x) => x.id === id) ?? fail('Không tìm thấy báo giá');
    if (!['sent', 'approved'].includes(q.status)) fail('Chỉ ghi nhận phản hồi cho báo giá đã duyệt/đã gửi.');
    if (!v.by.trim()) fail('Nhập người xác nhận phía khách hàng');
    if (v.at > today()) fail('Ngày xác nhận không được ở tương lai');
    if (v.accepted) {
      checkEvidence(v.evidence);
      q.status = 'accepted';
      q.acceptance = { at: v.at, by: v.by.trim(), channel: v.channel, recordedBy: d.currentUserId, recordedAt: nowISO(), evidence: { type: v.evidence!.type, ref: v.evidence!.ref.trim(), note: v.evidence!.note?.trim() || undefined }, verification: 'unverified' };
      audit(d, 'quote', id, 'Ghi nhận khách chấp nhận', `${v.by} · ${EVIDENCE_LABEL[v.evidence!.type]}: ${v.evidence!.ref.trim()}`);
      const verifiers = d.users.filter((u) => u.id !== d.currentUserId && u.id !== q.ownerId && u.status === 'active' && d.roles.find((r) => r.id === u.roleId)?.permissions.includes('erp.verify'));
      verifiers.forEach((u) => notify(d, 'Bằng chứng chấp nhận chờ xác minh', `${q.id} · ${v.by.trim()}`, `/app/erp/quotes/${q.id}`, 'approval', u.id));
    } else {
      if (!v.note?.trim()) fail('Nhập lý do khách từ chối');
      q.status = 'declined';
      audit(d, 'quote', id, 'Ghi nhận khách từ chối', v.note);
      const o = d.opportunities.find((x) => x.id === q.opportunityId);
      if (o && !['won', 'lost'].includes(o.stage)) o.stage = 'negotiation';
    }
    return q;
  });
}
/** After a rejected verification the recorder adds new evidence; the old evidence stays in the history. */
export function resubmitEvidence(id: string, ev: EvidenceInput) {
  return update((d) => {
    assertCan(d, 'erp.edit');
    const q = d.quotes.find((x) => x.id === id) ?? fail('Không tìm thấy báo giá');
    if (q.status !== 'accepted' || q.acceptance?.verification !== 'rejected') fail('Chỉ bổ sung bằng chứng khi bằng chứng trước bị từ chối.');
    checkEvidence(ev);
    q.acceptance = { ...q.acceptance!, recordedBy: d.currentUserId, recordedAt: nowISO(), evidence: { type: ev.type, ref: ev.ref.trim(), note: ev.note?.trim() || undefined }, verification: 'unverified', verifiedBy: undefined, verifiedAt: undefined, verifyNote: undefined };
    audit(d, 'quote', id, 'Bổ sung bằng chứng chấp nhận', `${EVIDENCE_LABEL[ev.type]}: ${ev.ref.trim()}`);
    return q;
  });
}
/** Independent check by someone other than the recorder and the quote owner. */
export function canVerifyAcceptance(d: Db, q: Quote) {
  return can(d, 'erp.verify') && q.acceptance?.verification === 'unverified' && d.currentUserId !== q.acceptance.recordedBy && d.currentUserId !== q.ownerId;
}
export function verifyAcceptance(id: string, decision: 'verified' | 'rejected', note?: string) {
  return update((d) => {
    assertCan(d, 'erp.verify');
    const q = d.quotes.find((x) => x.id === id) ?? fail('Không tìm thấy báo giá');
    const a = q.acceptance;
    if (!a || a.verification !== 'unverified') return fail('Không có bằng chứng nào đang chờ xác minh.');
    if (d.currentUserId === a.recordedBy || d.currentUserId === q.ownerId) fail('Người ghi nhận hoặc người phụ trách báo giá không được tự xác minh.');
    if (decision === 'rejected' && !note?.trim()) fail('Nhập lý do từ chối bằng chứng');
    Object.assign(a, { verification: decision, verifiedBy: d.currentUserId, verifiedAt: nowISO(), verifyNote: note?.trim() || undefined });
    audit(d, 'quote', id, decision === 'verified' ? 'Xác minh bằng chứng chấp nhận' : 'Từ chối bằng chứng chấp nhận', note);
    notify(d, decision === 'verified' ? 'Bằng chứng đã được xác minh' : 'Bằng chứng bị từ chối', `${q.id}${note ? ` · ${note}` : ''}`, `/app/erp/quotes/${q.id}`, 'approval', a.recordedBy);
    return q;
  });
}
export function recordContract(id: string, v: { number: string; signedAt: string }) {
  return update((d) => {
    assertCan(d, 'erp.edit');
    const q = d.quotes.find((x) => x.id === id) ?? fail('Không tìm thấy báo giá');
    if (q.status !== 'accepted') fail('Ghi nhận hợp đồng sau khi khách chấp nhận báo giá.');
    if (q.contract) fail(`Báo giá đã có hợp đồng ${q.contract.number}`);
    if (!v.number.trim()) fail('Nhập số hợp đồng');
    if (!v.signedAt || v.signedAt > today()) fail('Ngày ký không hợp lệ');
    q.contract = { number: v.number.trim(), signedAt: v.signedAt, recordedBy: d.currentUserId, recordedAt: nowISO() };
    audit(d, 'quote', id, 'Ghi nhận hợp đồng', `${q.contract.number} · ký ${v.signedAt}`);
    return q;
  });
}
export function savePolicy(patch: Partial<ErpPolicy>) {
  update((d) => {
    assertCan(d, 'admin.settings');
    const next = { ...d.policy, ...patch };
    if (!(next.contractThreshold >= 0)) fail('Ngưỡng giá trị không hợp lệ');
    for (const [k, s] of Object.entries(next.sla)) if (!(s.response > 0 && s.resolve >= s.response)) fail(`SLA mức ${k}: thời gian xử lý phải ≥ thời gian phản hồi và > 0`);
    if (!/^\d{2}:\d{2}$/.test(next.businessHours.start) || !/^\d{2}:\d{2}$/.test(next.businessHours.end) || next.businessHours.start >= next.businessHours.end) fail('Giờ làm việc không hợp lệ');
    if (!next.businessHours.workdays.length) fail('Chọn ít nhất một ngày làm việc');
    d.policy = next;
    audit(d, 'settings', 'policy', 'Cập nhật chính sách', Object.keys(patch).join(', '));
  });
}
/** Quote → Sales Order (+ first-milestone invoice). Milestones are parsed from "40% khi ký, 40% …" terms. */
export function parseMilestones(terms: string) {
  const parts = terms.split(/[,;]/).map((s) => s.trim()).filter(Boolean);
  const ms = parts.map((p) => { const m = p.match(/(\d{1,3})\s*%\s*(.*)/); return m ? { pct: +m[1], name: `${m[1]}% ${m[2]}`.trim() } : null; }).filter(Boolean) as { pct: number; name: string }[];
  const sum = ms.reduce((a, m) => a + m.pct, 0);
  return sum === 100 ? ms : [{ pct: 100, name: 'Thanh toán 100%' }];
}
export function createOrder(quoteId: string) {
  return update((d) => {
    assertCan(d, 'erp.edit');
    const q = d.quotes.find((x) => x.id === quoteId) ?? fail('Không tìm thấy báo giá');
    if (!canCreateOrder(q, d.policy)) fail(q.orderId ? `Báo giá đã có đơn bán ${q.orderId}` : `Chưa đủ điều kiện tạo đơn bán: ${orderPrerequisites(q, d.policy).filter((x) => !x.ok).map((x) => x.label.toLowerCase()).join('; ')}.`);
    const total = quoteTotals(q).total;
    const ms = parseMilestones(q.paymentTerms);
    const so: SalesOrder = { id: nextId(d, 'order', `SO-${year()}-`), quoteId, accountId: q.accountId, ownerId: q.ownerId, status: 'open', total, createdAt: nowISO(),
      milestones: ms.map((m, i) => ({ name: `Đợt ${i + 1} · ${m.name}`, pct: m.pct, due: addDays(today(), 14 + i * 45) })) };
    const inv: Invoice = { id: nextId(d, 'invoice', `INV-${year()}-`), orderId: so.id, accountId: q.accountId, description: `${q.title} · ${so.milestones[0].name}`, amount: Math.round(total * so.milestones[0].pct / 100), issueDate: today(), dueDate: so.milestones[0].due };
    so.milestones[0].invoiceId = inv.id;
    d.orders.unshift(so); d.invoices.unshift(inv);
    q.orderId = so.id;
    const o = d.opportunities.find((x) => x.id === q.opportunityId);
    if (o) { o.stage = 'won'; o.probability = 100; }
    const acc = d.accounts.find((a) => a.id === q.accountId); if (acc) acc.type = 'customer';
    audit(d, 'order', so.id, 'Tạo đơn bán từ báo giá', q.id);
    audit(d, 'invoice', inv.id, 'Tạo công nợ đợt 1', `${fmt(inv.amount)} · hạn ${inv.dueDate}`);
    return { order: so, invoice: inv };
  });
}
export function issueMilestoneInvoice(orderId: string, idx: number) {
  return update((d) => {
    assertCan(d, 'erp.edit');
    const so = d.orders.find((x) => x.id === orderId) ?? fail('Không tìm thấy đơn bán');
    const m = so.milestones[idx] ?? fail('Không tìm thấy đợt');
    if (m.invoiceId) fail('Đợt này đã có công nợ');
    if (so.milestones.slice(0, idx).some((x) => !x.invoiceId)) fail('Tạo công nợ cho các đợt trước trước.');
    const inv: Invoice = { id: nextId(d, 'invoice', `INV-${year()}-`), orderId, accountId: so.accountId, description: `${so.id} · ${m.name}`, amount: Math.round(so.total * m.pct / 100), issueDate: today(), dueDate: m.due };
    m.invoiceId = inv.id; d.invoices.unshift(inv);
    if (so.status === 'open') so.status = 'in_progress';
    audit(d, 'invoice', inv.id, `Tạo công nợ ${m.name}`, fmt(inv.amount));
    return inv;
  });
}
export function setOrderStatus(id: string, status: SalesOrder['status']) {
  update((d) => { assertCan(d, 'erp.edit'); const so = d.orders.find((x) => x.id === id) ?? fail('Không tìm thấy'); so.status = status; audit(d, 'order', id, 'Cập nhật trạng thái đơn bán', status); });
}

/* ---------- Receivables & manual payments ---------- */
export function validatePayment(d: Db, v: { invoiceId: string; amount: number; date: string; method: string }) {
  const e: Record<string, string> = {};
  const inv = d.invoices.find((x) => x.id === v.invoiceId);
  if (!inv) { e.invoiceId = 'Chọn hoá đơn'; return e; }
  const { remaining } = invoiceBalance(inv, d.payments);
  if (!(v.amount > 0)) e.amount = 'Số tiền phải lớn hơn 0';
  else if (v.amount > remaining) e.amount = `Vượt số còn phải thu (${fmt(remaining)})`;
  if (!v.date) e.date = 'Chọn ngày nhận tiền';
  else if (v.date > today()) e.date = 'Ngày nhận tiền không được ở tương lai';
  return e;
}
/** Records a payment the accountant has already verified (bank statement / cash receipt). SotaSync does not process payments. */
export function recordPayment(v: Omit<Payment, 'id' | 'recordedAt' | 'recordedBy'>) {
  return update((d) => {
    assertCan(d, 'erp.payment');
    const e = validatePayment(d, v);
    if (Object.keys(e).length) fail(Object.values(e)[0]);
    const p: Payment = { ...v, id: nextId(d, 'payment', `PT-${year()}-`), recordedBy: d.currentUserId, recordedAt: nowISO() };
    d.payments.unshift(p);
    const inv = d.invoices.find((x) => x.id === v.invoiceId)!;
    const { remaining } = invoiceBalance(inv, d.payments);
    audit(d, 'invoice', inv.id, 'Ghi nhận thanh toán thủ công', `${fmt(v.amount)} · ${v.reference ?? (v.method === 'cash' ? 'Tiền mặt' : 'Chuyển khoản')} · còn ${fmt(remaining)}`);
    if (remaining === 0 && inv.orderId) {
      const so = d.orders.find((x) => x.id === inv.orderId);
      if (so && so.milestones.every((m) => m.invoiceId && invoiceBalance(d.invoices.find((i) => i.id === m.invoiceId)!, d.payments).remaining === 0)) so.status = 'completed';
    }
    return { payment: p, remaining };
  });
}
/** Reversal: never deletes. Adds a negative entry linked to the original, which stays visible as "reversed". */
export function reversePayment(id: string, reason: string) {
  return update((d) => {
    assertCan(d, 'erp.payment');
    if (!reason.trim()) fail('Nhập lý do đảo bút toán');
    const p = d.payments.find((x) => x.id === id) ?? fail('Không tìm thấy phiếu thu');
    if (p.reversalOf) fail('Không đảo một bút toán đảo.');
    if (p.reversedBy) fail(`Phiếu đã được đảo bởi ${p.reversedBy}`);
    const r: Payment = { id: nextId(d, 'payment', `PT-${year()}-`), invoiceId: p.invoiceId, amount: -p.amount, date: today(), method: p.method, reference: `Đảo ${p.id}`, note: reason.trim(), recordedBy: d.currentUserId, recordedAt: nowISO(), reversalOf: p.id };
    p.reversedBy = r.id;
    d.payments.unshift(r);
    const inv = d.invoices.find((x) => x.id === p.invoiceId)!;
    const { remaining } = invoiceBalance(inv, d.payments);
    audit(d, 'invoice', inv.id, 'Đảo bút toán thanh toán', `${p.id} → ${r.id} · ${fmt(-p.amount)} · ${reason.trim()} · còn ${fmt(remaining)}`);
    const so = inv.orderId ? d.orders.find((x) => x.id === inv.orderId) : undefined;
    if (so?.status === 'completed' && remaining > 0) { so.status = 'in_progress'; audit(d, 'order', so.id, 'Mở lại đơn bán do đảo thanh toán', r.id); }
    return { reversal: r, remaining };
  });
}

/* ---------- Customer care ---------- */
export function saveTicket(v: Partial<Ticket> & Pick<Ticket, 'accountId' | 'subject' | 'priority' | 'ownerId' | 'channel'>) {
  return update((d) => {
    if (!v.subject.trim()) fail('Nhập tiêu đề yêu cầu');
    if (v.id) {
      const t = d.tickets.find((x) => x.id === v.id) ?? fail('Không tìm thấy');
      const before = { ...t };
      Object.assign(t, v);
      if (before.status !== t.status) audit(d, 'ticket', t.id, 'Đổi trạng thái', `${before.status} → ${t.status}`);
      if (before.ownerId !== t.ownerId) audit(d, 'ticket', t.id, 'Đổi người xử lý', `${userName(d, before.ownerId)} → ${userName(d, t.ownerId)}`);
      if (before.priority !== t.priority) audit(d, 'ticket', t.id, 'Đổi mức ưu tiên', `${before.priority} → ${t.priority}`);
      return t;
    }
    const hours = d.policy.sla[v.priority as keyof typeof d.policy.sla].resolve;
    const due = addBusinessHours(new Date(), hours, d.policy.businessHours);
    const t: Ticket = { description: '', status: 'open', comments: [], createdAt: nowISO(), slaDue: due.toISOString().slice(0, 19), ...v, id: nextId(d, 'ticket', `TK-${year()}-`) } as Ticket;
    d.tickets.unshift(t);
    audit(d, 'ticket', t.id, 'Tạo yêu cầu hỗ trợ', t.subject);
    if (t.ownerId !== d.currentUserId) notify(d, 'Yêu cầu hỗ trợ mới', `${t.id} · ${t.subject}`, `/app/erp/tickets/${t.id}`, 'task', t.ownerId);
    return t;
  });
}
export function commentTicket(id: string, text: string, internal: boolean) {
  update((d) => {
    if (!text.trim()) fail('Nhập nội dung');
    const t = d.tickets.find((x) => x.id === id) ?? fail('Không tìm thấy');
    t.comments.push({ at: nowISO(), by: d.currentUserId, text: text.trim(), internal });
    if (t.status === 'open') t.status = 'in_progress';
    audit(d, 'ticket', id, internal ? 'Thêm ghi chú nội bộ' : 'Ghi nhận phản hồi khách hàng');
  });
}
export const canApprove = (d: Db) => can(d, 'erp.approve');
