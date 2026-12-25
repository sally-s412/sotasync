import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join as pjoin } from 'node:path';
import { after, before, describe, test } from 'node:test';
import { apiBase, call, dropDatabase, key, ownerUrl, setupDatabase, sql, startApi, stopApi } from './helpers.mjs';
import { draft, future, team, withOrder } from './erp-helpers.mjs';

const sent = [];
const provider = createServer((req, res) => {
  let b = ''; req.on('data', (d) => (b += d)); req.on('end', () => { sent.push(JSON.parse(b || '{}')); res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify({ id: `prov_${sent.length}` })); });
});
const dir = mkdtempSync(pjoin(tmpdir(), 'ss-pdf-'));
const textOf = (bytes) => { const f = pjoin(dir, `${Math.random().toString(36).slice(2)}.pdf`); writeFileSync(f, bytes); return execFileSync('pdftotext', ['-layout', f, '-']).toString(); };
const pdf = async (path, token) => { const r = await fetch(apiBase() + path, { headers: { Authorization: `Bearer ${token}` } }); return { status: r.status, type: r.headers.get('content-type'), disp: r.headers.get('content-disposition'), bytes: new Uint8Array(await r.arrayBuffer()) }; };

before(async () => { await new Promise((r) => provider.listen(0, '127.0.0.1', r)); await setupDatabase(); await startApi({ ALLOW_WORKSPACE_CREATION: 'true' }); });
after(async () => { await stopApi(); await dropDatabase(); provider.close(); for (const k of ['EMAIL_PROVIDER', 'EMAIL_API_KEY', 'EMAIL_FROM', 'EMAIL_API_URL']) delete process.env[k]; });

describe('printable documents', () => {
  test('quotation PDF: Vietnamese text, lines and totals; draft stamp; access follows the record', async () => {
    const t = await team('pdf1');
    const q = await draft(t, { title: 'Triển khai phần mềm quản lý — giai đoạn đầu' });
    const r = await pdf(`/quotations/${q.id}/pdf`, t.viewer.token);
    assert.equal(r.status, 200); assert.equal(r.type, 'application/pdf');
    assert.match(r.disp, new RegExp(`attachment; filename="bao-gia-${q.number}\\.pdf"`));
    assert.equal(new TextDecoder().decode(r.bytes.slice(0, 5)), '%PDF-');
    const txt = textOf(r.bytes);
    for (const s of ['BÁO GIÁ', q.number, 'Triển khai phần mềm quản lý', 'Bản nháp', 'Tổng cộng', 'KÍNH GỬI', 'MST: 0101234567']) assert.ok(txt.includes(s), `missing "${s}" in:\n${txt}`);
    assert.ok(txt.includes(new Intl.NumberFormat('vi-VN').format(q.totals.grandTotal.amount)), 'grand total missing');
    const other = await team('pdf1b');
    assert.equal((await pdf(`/quotations/${q.id}/pdf`, other.sales.token)).status, 404);
  });
  test('invoice PDF is a payment request that says it is not a VAT invoice', async () => {
    const t = await withOrder('pdf2');
    const inv = await call('/invoices', { method: 'POST', token: t.finance.token, headers: { 'Idempotency-Key': key() }, body: { salesOrderId: t.order.id, description: 'Đợt 1 · tạm ứng 50% khi ký hợp đồng', amount: { amount: 50000000, currency: 'VND' }, dueDate: future(20) } });
    assert.equal(inv.status, 201, JSON.stringify(inv.body));
    const r = await pdf(`/invoices/${inv.body.id}/pdf`, t.finance.token);
    assert.equal(r.status, 200);
    const txt = textOf(r.bytes);
    for (const s of ['ĐỀ NGHỊ THANH TOÁN', inv.body.number, 'không thay thế hoá đơn GTGT', 'Đợt 1 · tạm ứng 50%', '50.000.000', 'Còn phải thanh']) assert.ok(txt.includes(s), `missing "${s}" in:\n${txt}`);
  });
  test('email with the quotation PDF attached: snapshot stored and sent to the provider as base64', async () => {
    Object.assign(process.env, { EMAIL_PROVIDER: 'resend', EMAIL_API_KEY: 'test-key-not-secret', EMAIL_FROM: 'SotaSync QA <noreply@qa.sotasync.test>', EMAIL_API_URL: `http://127.0.0.1:${provider.address().port}/emails` });
    const t = await team('pdf3');
    const q = await draft(t);
    const bad = await call('/emails', { method: 'POST', token: t.sales.token, headers: { 'Idempotency-Key': key() }, body: { to: 'mua@khach.example', subject: 'x', body: 'y', entity: { type: 'customer', id: t.customerId }, attachPdf: true } });
    assert.equal(bad.status, 422);
    const r = await call('/emails', { method: 'POST', token: t.sales.token, headers: { 'Idempotency-Key': key() }, body: { to: 'mua@khach.example', toName: 'Anh Mua', subject: `Báo giá ${q.number}`, body: 'Kính gửi anh, gửi anh báo giá đính kèm.', entity: { type: 'quotation', id: q.id }, attachPdf: true } });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    assert.equal(r.body.status, 'sent'); assert.equal(r.body.attachment.name, `bao-gia-${q.number}.pdf`); assert.ok(r.body.attachment.size > 1000);
    const att = sent.at(-1).attachments;
    assert.equal(att.length, 1); assert.equal(att[0].filename, `bao-gia-${q.number}.pdf`);
    assert.ok(textOf(Buffer.from(att[0].content, 'base64')).includes('BÁO GIÁ'));
    const stored = await sql(ownerUrl, `select "attachmentName", octet_length(attachment) as n from "EmailMessage" where id='${r.body.id}'`);
    assert.equal(stored[0].attachmentName, `bao-gia-${q.number}.pdf`); assert.equal(Number(stored[0].n), r.body.attachment.size);
  });
});
