import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { call, dropDatabase, key, ownerUrl, setupDatabase, sql, startApi, stopApi } from './helpers.mjs';
const one = async (q) => { const r = await sql(ownerUrl, q); return String(Object.values(r[0] ?? {})[0] ?? ''); };
import { team } from './erp-helpers.mjs';

before(async () => { await setupDatabase(); await startApi({ ALLOW_WORKSPACE_CREATION: 'true' }); });
after(async () => { await stopApi(); await dropDatabase(); });
const imp = (token, kind, body, k = key()) => call(`/imports/${kind}`, { method: 'POST', token, body, headers: k ? { 'Idempotency-Key': k } : {} });

describe('imports', () => {
  test('customers: dry run reports every bad row; a clean file is created all at once', async () => {
    const t = await team('imp-cus');
    const rows = [
      { name: 'Công ty Ánh Dương', industry: 'Bán lẻ', taxCode: '0312345678', city: 'TP.HCM', contactName: 'Lê Bình', contactEmail: 'binh@anhduong.example', contactPhone: '0903 111 222', ownerEmail: t.sales.email },
      { name: 'X', industry: '' },
      { name: 'Trùng MST', industry: 'Giáo dục', taxCode: '0101234567' },
      { name: 'Trùng trong tệp', industry: 'Y tế', taxCode: '0312345678', contactEmail: 'không-phải-email' },
    ];
    const dry = await imp(t.sales.token, 'customers', { rows, dryRun: true }, null);
    assert.equal(dry.status, 200, JSON.stringify(dry.body));
    assert.equal(dry.body.valid, 1);
    const errs = dry.body.errors.map((e) => `${e.row}:${e.field}`).sort();
    assert.deepEqual(errs, ['1:industry', '1:name', '2:taxCode', '3:contactEmail', '3:contactName', '3:taxCode']);
    const bad = await imp(t.sales.token, 'customers', { rows });
    assert.equal(bad.status, 422); assert.ok(bad.body.errors.some((e) => e.field === 'rows[2].taxCode'));
    assert.equal(await one(`select count(*) from "Customer" where "tenantId"='${t.owner.tenantId}'`), '1');
    const ok = await imp(t.sales.token, 'customers', { rows: [rows[0], { name: 'Nhà sách Minh Khai', industry: 'Bán lẻ' }] });
    assert.equal(ok.status, 200, JSON.stringify(ok.body)); assert.equal(ok.body.created, 2);
    assert.equal(await one(`select "ownerId" from "Customer" where name='Công ty Ánh Dương'`), t.sales.memberId);
    assert.equal(await one(`select count(*) from "AuditEvent" where action='customer.created' and "tenantId"='${t.owner.tenantId}' and after->>'source'='import'`), '2');
    assert.equal((await imp(t.viewer.token, 'customers', { rows, dryRun: true }, null)).status, 403);
  });
  test('products: price as text, SKU normalised and unique; only owners and admins', async () => {
    const t = await team('imp-prd');
    const rows = [{ sku: 'svc-a', name: 'Tư vấn triển khai', type: 'service', unit: 'gói', unitPrice: '50.000.000' }, { sku: 'SVC-A', name: 'Trùng', unit: 'gói', unitPrice: 1 }, { sku: 'HW-1', name: 'Máy chủ', type: 'thiết bị', unit: 'cái', unitPrice: 'mười' }];
    assert.equal((await imp(t.sales.token, 'products', { rows, dryRun: true }, null)).status, 403);
    const dry = await imp(t.owner.token, 'products', { rows, dryRun: true }, null);
    assert.deepEqual(dry.body.errors.map((e) => `${e.row}:${e.field}`).sort(), ['1:sku', '2:type', '2:unitPrice']);
    const ok = await imp(t.owner.token, 'products', { rows: [rows[0]] });
    assert.equal(ok.body.created, 1);
    assert.equal(await one(`select sku || ':' || "unitPrice" from "Product" where "tenantId"='${t.owner.tenantId}'`), 'SVC-A:50000000');
  });
  test('employees: departments created by name, manager by email, duplicate emails refused; replay is idempotent', async () => {
    const t = await team('imp-emp');
    await call(`/workspaces/${t.owner.tenantId}/modules`, { method: 'PATCH', token: t.owner.userToken, body: { modules: ['crm', 'sales', 'hrm'] } });
    await call('/hr/me', { token: t.owner.token }); // creates the owner's own profile
    const rows = [
      { fullName: 'Phạm Thu', email: 'thu@acme.example', department: 'Kế toán', jobTitle: 'Kế toán trưởng', managerEmail: t.owner.email, startDate: '2026-01-05', annualLeaveDays: '14' },
      { fullName: 'Đỗ Hải', email: 'hai@acme.example', department: 'kế toán', annualLeaveDays: '12,5' },
    ];
    const k = key();
    const ok = await imp(t.owner.token, 'employees', { rows }, k);
    assert.equal(ok.status, 200, JSON.stringify(ok.body));
    assert.equal(ok.body.created, 2); assert.deepEqual(ok.body.departmentsCreated, ['Kế toán']);
    assert.equal(await one(`select count(*) from "Department" where "tenantId"='${t.owner.tenantId}'`), '1');
    assert.equal(await one(`select "annualLeaveDays"::text from "Employee" where email='hai@acme.example'`), '12.5');
    assert.ok((await one(`select "managerId" from "Employee" where email='thu@acme.example'`)).startsWith('emp_'));
    assert.equal((await imp(t.owner.token, 'employees', { rows }, k)).body.created, 2); // replay
    assert.equal(await one(`select count(*) from "Employee" where "tenantId"='${t.owner.tenantId}' and email like '%@acme.example'`), '2');
    const dup = await imp(t.owner.token, 'employees', { rows: [{ fullName: 'Lặp', email: 'THU@acme.example' }, { fullName: 'Sai quản lý', managerEmail: 'ai@đó.example' }], dryRun: true }, null);
    assert.deepEqual(dup.body.errors.map((e) => `${e.row}:${e.field}`), ['0:email', '1:managerEmail']);
    assert.equal((await imp(t.owner.token, 'nothing', { rows }, null)).status, 404);
    assert.equal((await imp(t.owner.token, 'employees', { rows: [] }, null)).status, 422);
  });
});
