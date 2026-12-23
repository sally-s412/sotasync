/** Pure business rules shared by screens and services. No UI, no storage. */
import type { Invoice, Payment, Quote, QuoteLine, OppStage, LeaveRequest, Application, ErpPolicy } from './types';

export const lineTotal = (l: QuoteLine) => Math.round(l.qty * l.price * (1 - l.discountPct / 100));
export const lineGross = (l: QuoteLine) => Math.round(l.qty * l.price);
export function quoteTotals(q: Pick<Quote, 'lines'>) {
  const subtotal = q.lines.reduce((a, l) => a + lineGross(l), 0);
  const total = q.lines.reduce((a, l) => a + lineTotal(l), 0);
  const discount = subtotal - total;
  const maxDiscount = Math.max(0, ...q.lines.map((l) => l.discountPct));
  return { subtotal, discount, total, maxDiscount };
}
/** Approval policy (configurable later from Settings): quotes need approval when any line discount > 10% or total ≥ 1 tỷ. */
export const APPROVAL_POLICY = { maxDiscountPct: 10, amount: 1_000_000_000 };
export function quoteNeedsApproval(q: Pick<Quote, 'lines'>) {
  const t = quoteTotals(q);
  return t.maxDiscount > APPROVAL_POLICY.maxDiscountPct || t.total >= APPROVAL_POLICY.amount;
}
/** Sales Order prerequisites (PO register Q4 + Q5 proposals): internal approval, customer acceptance with evidence,
 * independent verification of that evidence, and a contract when the tenant rule requires one. */
export const contractRequired = (q: Pick<Quote, 'lines'>, p: Pick<ErpPolicy, 'contractRule' | 'contractThreshold'>) =>
  p.contractRule === 'always' || (p.contractRule === 'above_threshold' && quoteTotals(q).total >= p.contractThreshold);
export function orderPrerequisites(q: Quote, p: Pick<ErpPolicy, 'contractRule' | 'contractThreshold'>) {
  const needContract = contractRequired(q, p);
  return [
    { key: 'approved', label: 'Duyệt nội bộ', ok: !!q.decision && !['pending', 'changes', 'rejected', 'draft'].includes(q.status) },
    { key: 'accepted', label: 'Khách chấp nhận, có bằng chứng', ok: q.status === 'accepted' && !!q.acceptance?.evidence },
    { key: 'verified', label: 'Bằng chứng đã được người khác xác minh', ok: q.acceptance?.verification === 'verified' },
    { key: 'contract', label: needContract ? 'Hợp đồng đã ghi nhận' : 'Hợp đồng (không bắt buộc với giá trị này)', ok: !needContract || !!q.contract, optional: !needContract },
    { key: 'no_order', label: 'Chưa có đơn bán', ok: !q.orderId },
  ];
}
export const canCreateOrder = (q: Quote, p: Pick<ErpPolicy, 'contractRule' | 'contractThreshold'>) => orderPrerequisites(q, p).every((x) => x.ok);

export function invoiceBalance(inv: Invoice, payments: Payment[]) {
  const paid = payments.filter((p) => p.invoiceId === inv.id).reduce((a, p) => a + p.amount, 0);
  return { paid, remaining: Math.max(0, inv.amount - paid) };
}
export type InvoiceState = 'paid' | 'partial' | 'overdue' | 'due_soon' | 'open' | 'cancelled';
export function invoiceState(inv: Invoice, payments: Payment[], today: string): InvoiceState {
  if (inv.cancelled) return 'cancelled';
  const { paid, remaining } = invoiceBalance(inv, payments);
  if (remaining === 0) return 'paid';
  if (inv.dueDate < today) return 'overdue';
  if (daysBetween(today, inv.dueDate) <= 7) return paid > 0 ? 'partial' : 'due_soon';
  return paid > 0 ? 'partial' : 'open';
}
export function agingBucket(inv: Invoice, today: string): 'current' | '1-30' | '31-60' | '60+' {
  const d = daysBetween(inv.dueDate, today);
  if (d <= 0) return 'current';
  if (d <= 30) return '1-30';
  if (d <= 60) return '31-60';
  return '60+';
}
export function daysBetween(a: string, b: string) {
  return Math.round((Date.parse(b.slice(0, 10)) - Date.parse(a.slice(0, 10))) / 86_400_000);
}
export const STAGE_PROB: Record<OppStage, number> = { qualification: 10, needs: 30, proposal: 50, negotiation: 75, won: 100, lost: 0 };

/** Working days between two dates inclusive (Mon–Fri). */
export function workingDays(from: string, to: string) {
  let n = 0;
  for (let t = Date.parse(from); t <= Date.parse(to); t += 86_400_000) {
    const wd = new Date(t).getUTCDay();
    if (wd !== 0 && wd !== 6) n++;
  }
  return n;
}
export const leaveOverlaps = (a: Pick<LeaveRequest, 'from' | 'to'>, b: Pick<LeaveRequest, 'from' | 'to'>) => a.from <= b.to && b.from <= a.to;
export const appDocsComplete = (a: Application) => a.docs.filter((d) => d.required).every((d) => d.received);

export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i;
export const PHONE_RE = /^(\+84|0)\d{9,10}$/;
export const normPhone = (p: string) => p.replace(/[\s.-]/g, '');

/** Adds working hours inside business hours (start–end on workdays, 0 = Sunday). Used for SLA due times. */
export function addBusinessHours(from: Date, hours: number, bh: { start: string; end: string; workdays: number[] }): Date {
  const [sh, sm] = bh.start.split(':').map(Number); const [eh, em] = bh.end.split(':').map(Number);
  const startMin = sh * 60 + sm; const endMin = eh * 60 + em;
  if (!bh.workdays.length || endMin <= startMin) return new Date(from.getTime() + hours * 3600_000);
  const d = new Date(from); let left = Math.round(hours * 60);
  for (let guard = 0; left > 0 && guard < 2000; guard++) {
    const min = d.getHours() * 60 + d.getMinutes();
    if (!bh.workdays.includes(d.getDay()) || min >= endMin) { d.setDate(d.getDate() + 1); d.setHours(sh, sm, 0, 0); continue; }
    if (min < startMin) { d.setHours(sh, sm, 0, 0); continue; }
    const take = Math.min(left, endMin - min); d.setMinutes(d.getMinutes() + take); left -= take;
  }
  return d;
}
