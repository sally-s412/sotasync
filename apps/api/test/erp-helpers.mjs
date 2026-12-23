import assert from 'node:assert/strict';
import { call, join, key, workspace } from './helpers.mjs';

export const future = (days = 30) => new Date(Date.now() + days * 864e5).toISOString().slice(0, 10);
export const H = (version, extra = {}) => ({ 'If-Match': `"${version}"`, ...extra });
export const vnd = (amount) => ({ amount, currency: 'VND' });
export const LINES = [
  { description: 'Triển khai gói chuẩn', unit: 'gói', quantity: 1, unitPrice: vnd(150000000) },
  { description: 'Thuê bao người dùng 12 tháng', unit: 'người dùng', quantity: 50, unitPrice: vnd(600000), discountPercent: 10 },
];

/** Workspace with an owner, a sales rep, an approver and a finance verifier, plus one customer. */
export async function team(name) {
  const owner = await workspace(name);
  const sales = await join(owner, `${name}-sales`, 'sales');
  const approver = await join(owner, `${name}-approver`, 'approver');
  const finance = await join(owner, `${name}-finance`, 'finance');
  const viewer = await join(owner, `${name}-viewer`, 'viewer');
  const cus = await call('/customers', { method: 'POST', token: sales.token, body: { name: 'Trường Đại học QA', industry: 'Giáo dục', ownerId: sales.memberId, taxCode: '0101234567' }, headers: { 'Idempotency-Key': key() } });
  assert.equal(cus.status, 201, JSON.stringify(cus.body));
  return { owner, sales, approver, finance, viewer, customerId: cus.body.id };
}
export async function draft(t, extra = {}) {
  const r = await call('/quotations', { method: 'POST', token: t.sales.token, body: { customerId: t.customerId, title: 'Triển khai ERP QA', validUntil: future(), paymentTerms: '50/50', lines: LINES, ...extra }, headers: { 'Idempotency-Key': key() } });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  return r.body;
}
export const act = (token, q, verb, body, headers = {}) => call(`/quotations/${q.id}:${verb}`, { method: 'POST', token, body, headers: H(q.version, headers) });
export async function step(token, q, verb, body) { const r = await act(token, q, verb, body); assert.equal(r.status, 200, `${verb}: ${JSON.stringify(r.body)}`); return r.body; }
export async function accepted(t) {
  let q = await draft(t);
  q = await step(t.sales.token, q, 'submit');
  q = await step(t.approver.token, q, 'approve', { note: 'OK' });
  q = await step(t.sales.token, q, 'mark-sent', { channel: 'email' });
  return step(t.sales.token, q, 'record-response', { decision: 'accepted', note: 'Khách đồng ý', evidenceUrl: 'https://drive.example/po-123.pdf' });
}


/** Team with a draft sales order of 177,000,000 VND (verified acceptance + contract). */
export async function withOrder(name) {
  const t = await team(name);
  let q = await accepted(t);
  q = await step(t.sales.token, q, 'record-contract', { number: `HD-${name}`, documentUrl: 'https://drive.example/hd.pdf' });
  q = await step(t.finance.token, q, 'verify-response', { decision: 'verified' });
  const o = await call(`/quotations/${q.id}:create-order`, { method: 'POST', token: t.sales.token, body: { contractId: q.contract.id }, headers: H(q.version, { 'Idempotency-Key': key() }) });
  assert.equal(o.status, 201, JSON.stringify(o.body));
  return { ...t, order: o.body };
}
