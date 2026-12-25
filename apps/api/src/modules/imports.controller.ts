/**
 * Bulk import from a spreadsheet: customers, products, employees. The web app reads the file and sends rows
 * with API field names; every row is checked with the same rules as a single create.
 * All-or-nothing: `dryRun: true` reports every row's errors without writing; a real run writes nothing unless
 * every row is valid (422 with `rows[i].field` errors otherwise). One audit event per created record.
 */
import { Body, Controller, HttpCode, Param, Post, Req } from '@nestjs/common';
import type { Request } from 'express';
import { audit } from '../platform/audit.js';
import { requireTenant, type TenantCtx } from '../platform/auth.js';
import { withTenant, type Tx } from '../platform/db.js';
import { idempotent } from '../platform/idempotency.js';
import { newId } from '../platform/ids.js';
import type { FieldError } from '../platform/problem.js';
import { problems } from '../platform/problem.js';
import { idempotencyKey, V } from '../platform/validate.js';
import { readContact, readTax } from './customers.controller.js';
import { readPrice, readSku, TYPES } from './products.controller.js';
import { readEmployee, syncMembers } from './hrm.controller.js';

const MAX_ROWS = 1000;
type Row = Record<string, unknown>;
type RowError = { row: number; field: string; message: string };
type Plan = { errors: RowError[]; write: (tx: Tx) => Promise<{ created: number; departmentsCreated: string[] }> };

const KINDS = {
  customers: { permission: 'customer:write', module: 'crm' },
  products: { permission: 'product:write', module: 'sales' },
  employees: { permission: 'hr:manage', module: 'hrm' },
} as const;
type Kind = keyof typeof KINDS;

/** Blank cells count as not given. */
const clean = (r: Row): Row => Object.fromEntries(Object.entries(r).filter(([, v]) => v !== null && v !== undefined && !(typeof v === 'string' && v.trim() === '')).map(([k, v]) => [k, typeof v === 'string' ? v.trim() : v]));
/** "50.000.000", "50,000,000 ₫", 50000000 → 50000000; anything else → NaN. */
const money = (v: unknown) => (typeof v === 'number' ? v : typeof v === 'string' && /^[\d\s.,]+(₫|đ|vnd)?$/i.test(v.trim()) ? Number(v.replace(/[^\d]/g, '')) : NaN);
const decimal = (v: unknown) => (typeof v === 'number' ? v : typeof v === 'string' && /^\d+([.,]\d+)?$/.test(v.trim()) ? Number(v.replace(',', '.')) : NaN);
const key = (s: string) => s.trim().toLowerCase();

async function memberEmails(tx: Tx, tenantId: string) {
  const ms = await tx.membership.findMany({ where: { tenantId, active: true } });
  const us = ms.length ? await tx.user.findMany({ where: { id: { in: ms.map((m) => m.userId) } } }) : [];
  const email = new Map(us.map((u) => [u.id, u.email.toLowerCase()]));
  return new Map(ms.map((m) => [email.get(m.userId) ?? '', m.id]));
}

function collect(errors: RowError[], i: number, v: V, rename: Record<string, string> = {}) {
  for (const e of v.errors) errors.push({ row: i, field: rename[e.field] ?? e.field, message: e.message });
}

async function planCustomers(tx: Tx, c: TenantCtx, rows: Row[]): Promise<Plan> {
  const errors: RowError[] = [];
  const owners = await memberEmails(tx, c.tenantId);
  const taken = new Set((await tx.customer.findMany({ where: { taxCode: { not: null } }, select: { taxCode: true } })).map((x) => x.taxCode!));
  const seen = new Map<string, number>();
  const inputs = rows.map((raw, i) => {
    const r = clean(raw);
    const hasContact = ['contactName', 'contactEmail', 'contactPhone', 'contactJobTitle'].some((k) => k in r);
    const v = new V({ name: r.name, taxCode: r.taxCode === undefined ? undefined : String(r.taxCode), industry: r.industry, city: r.city,
      ...(hasContact ? { primaryContact: { fullName: r.contactName, email: r.contactEmail, phone: r.contactPhone === undefined ? undefined : String(r.contactPhone), jobTitle: r.contactJobTitle } } : {}) });
    const name = v.str('name', { required: true, min: 2, max: 200 });
    const taxCode = readTax(v) ?? null;
    const industry = v.str('industry', { required: true, min: 1, max: 100 });
    const city = v.str('city', { max: 100, nullable: true }) ?? null;
    const primaryContact = readContact(v) ?? null;
    let ownerId = c.memberId;
    if (r.ownerEmail !== undefined) { const m = owners.get(key(String(r.ownerEmail))); if (m) ownerId = m; else v.fail('ownerEmail', 'unknown_owner', 'Không có thành viên đang hoạt động với email này.'); }
    if (taxCode && taken.has(taxCode)) v.fail('taxCode', 'CUSTOMER_TAX_CODE_EXISTS', 'Mã số thuế đã được dùng cho khách hàng khác.');
    if (taxCode && seen.has(taxCode)) v.fail('taxCode', 'duplicate', `Trùng mã số thuế với dòng ${seen.get(taxCode)! + 2}.`);
    if (taxCode) seen.set(taxCode, i);
    collect(errors, i, v, { 'primaryContact.fullName': 'contactName', 'primaryContact.email': 'contactEmail', 'primaryContact.phone': 'contactPhone', 'primaryContact.jobTitle': 'contactJobTitle' });
    return { name: name!, taxCode, industry: industry!, city, primaryContact, ownerId };
  });
  return {
    errors,
    write: async (t) => {
      const data = inputs.map((x) => ({ id: newId('cus'), tenantId: c.tenantId, ...x, primaryContact: x.primaryContact ?? undefined, pipelineStage: 'lead', createdById: c.memberId, updatedById: c.memberId }));
      await t.customer.createMany({ data });
      await t.auditEvent.createMany({ data: data.map((d) => ({ id: newId('aud'), tenantId: c.tenantId, actorUserId: c.userId, action: 'customer.created', entity: 'customer', entityId: d.id,
        after: { name: d.name, taxCode: d.taxCode, industry: d.industry, city: d.city, ownerId: d.ownerId, source: 'import' }, requestId: c.requestId || null })) });
      return { created: data.length, departmentsCreated: [] };
    },
  };
}

async function planProducts(tx: Tx, c: TenantCtx, rows: Row[]): Promise<Plan> {
  const errors: RowError[] = [];
  const taken = new Set((await tx.product.findMany({ select: { sku: true } })).map((x) => x.sku));
  const seen = new Map<string, number>();
  const inputs = rows.map((raw, i) => {
    const r = clean(raw);
    const price = money(r.unitPrice);
    const v = new V({ sku: r.sku === undefined ? undefined : String(r.sku), name: r.name, type: r.type ?? 'service', unit: r.unit,
      unitPrice: r.unitPrice === undefined ? undefined : { amount: Number.isFinite(price) ? price : -1, currency: 'VND' }, description: r.description });
    const sku = readSku(v, true);
    const name = v.str('name', { required: true, min: 2, max: 200 });
    const type = v.oneOf('type', TYPES);
    const unit = v.str('unit', { required: true, min: 1, max: 30 });
    const unitPrice = readPrice(v, true);
    const description = v.str('description', { max: 2000, nullable: true }) ?? null;
    if (sku && taken.has(sku)) v.fail('sku', 'PRODUCT_SKU_EXISTS', 'SKU đã tồn tại trong không gian làm việc.');
    if (sku && seen.has(sku)) v.fail('sku', 'duplicate', `Trùng SKU với dòng ${seen.get(sku)! + 2}.`);
    if (sku) seen.set(sku, i);
    collect(errors, i, v, { 'unitPrice.amount': 'unitPrice', 'unitPrice.currency': 'unitPrice' });
    return { sku: sku!, name: name!, type: type!, unit: unit!, unitPrice: unitPrice ?? 0, description };
  });
  return {
    errors,
    write: async (t) => {
      const data = inputs.map((x) => ({ id: newId('prd'), tenantId: c.tenantId, sku: x.sku, name: x.name, type: x.type, unit: x.unit, currency: 'VND', unitPrice: BigInt(x.unitPrice),
        description: x.description, createdById: c.memberId, updatedById: c.memberId }));
      await t.product.createMany({ data });
      await t.auditEvent.createMany({ data: data.map((d, i) => ({ id: newId('aud'), tenantId: c.tenantId, actorUserId: c.userId, action: 'product.created', entity: 'product', entityId: d.id,
        after: { ...inputs[i], source: 'import' }, requestId: c.requestId || null })) });
      return { created: data.length, departmentsCreated: [] };
    },
  };
}

async function planEmployees(tx: Tx, c: TenantCtx, rows: Row[]): Promise<Plan> {
  const errors: RowError[] = [];
  await syncMembers(tx, c.tenantId); // members' own profiles first, so their emails count as taken
  const existing = await tx.employee.findMany({ where: { status: 'active' }, select: { id: true, email: true } });
  const byEmail = new Map(existing.filter((e) => e.email).map((e) => [key(e.email!), e.id]));
  const allEmails = new Set((await tx.employee.findMany({ where: { email: { not: null } }, select: { email: true } })).map((e) => key(e.email!)));
  const deps = new Map((await tx.department.findMany({ where: { archived: false } })).map((d) => [key(d.name), d.id]));
  const newDeps = new Map<string, string>(); // lower-case name → name as first written
  const seen = new Map<string, number>();
  const inputs: { data: Record<string, unknown>; department?: string; managerId: string | null }[] = [];
  for (const [i, raw] of rows.entries()) {
    const r = clean(raw);
    const leave = r.annualLeaveDays === undefined ? undefined : decimal(r.annualLeaveDays);
    const v = new V({ fullName: r.fullName, ...(r.email !== undefined ? { email: r.email } : {}), ...(r.phone !== undefined ? { phone: String(r.phone) } : {}),
      ...(r.jobTitle !== undefined ? { jobTitle: r.jobTitle } : {}), ...(r.startDate !== undefined ? { startDate: String(r.startDate) } : {}),
      ...(leave !== undefined ? { annualLeaveDays: Number.isFinite(leave) ? leave : -1 } : {}) });
    const data = await readEmployee(v, tx, c, null, true); // no department/manager/member here: no lookups inside
    const email = typeof data.email === 'string' ? data.email : null;
    if (email && allEmails.has(email)) v.fail('email', 'taken', 'Đã có hồ sơ nhân viên với email này.');
    if (email && seen.has(email)) v.fail('email', 'duplicate', `Trùng email với dòng ${seen.get(email)! + 2}.`);
    if (email) seen.set(email, i);
    let department: string | undefined;
    if (r.department !== undefined) {
      const d = String(r.department).trim();
      if (d.length > 100) v.fail('department', 'too_long', 'Tối đa 100 ký tự.');
      else { department = d; if (!deps.has(key(d)) && !newDeps.has(key(d))) newDeps.set(key(d), d); }
    }
    let managerId: string | null = null;
    if (r.managerEmail !== undefined) { managerId = byEmail.get(key(String(r.managerEmail))) ?? null; if (!managerId) v.fail('managerEmail', 'unknown', 'Không có nhân viên đang làm việc với email này.'); }
    collect(errors, i, v);
    inputs.push({ data, department, managerId });
  }
  return {
    errors,
    write: async (t) => {
      for (const [k, name] of newDeps) {
        const d = await t.department.create({ data: { id: newId('dep'), tenantId: c.tenantId, name } });
        deps.set(k, d.id);
        await audit(t, { tenantId: c.tenantId, actorUserId: c.userId, action: 'hr.department_created', entity: 'department', entityId: d.id, after: { name, source: 'import' }, requestId: c.requestId });
      }
      const data = inputs.map((x) => ({ id: newId('emp'), tenantId: c.tenantId, ...(x.data as { fullName: string }), departmentId: x.department ? deps.get(key(x.department))! : null, managerId: x.managerId }));
      await t.employee.createMany({ data });
      await t.auditEvent.createMany({ data: data.map((d) => ({ id: newId('aud'), tenantId: c.tenantId, actorUserId: c.userId, action: 'hr.employee_created', entity: 'employee', entityId: d.id,
        after: { fullName: d.fullName, email: (d as { email?: string | null }).email ?? null, departmentId: d.departmentId, managerId: d.managerId, source: 'import' }, requestId: c.requestId || null })) });
      return { created: data.length, departmentsCreated: [...newDeps.values()] };
    },
  };
}

const PLANNERS: Record<Kind, (tx: Tx, c: TenantCtx, rows: Row[]) => Promise<Plan>> = { customers: planCustomers, products: planProducts, employees: planEmployees };

@Controller('imports')
export class ImportsController {
  @Post(':kind')
  @HttpCode(200)
  async run(@Req() req: Request, @Param('kind') kind: string, @Body() body: unknown) {
    if (!(kind in KINDS)) throw problems.notFound('Loại dữ liệu nhập');
    const k = kind as Kind;
    const c = await requireTenant(req, KINDS[k]);
    const v = new V(body);
    const dryRun = v.has('dryRun') ? v.bool('dryRun') : false;
    const rows = v.obj.rows;
    if (!Array.isArray(rows) || !rows.length) v.fail('rows', 'required', 'Tệp không có dòng dữ liệu nào.');
    else if (rows.length > MAX_ROWS) v.fail('rows', 'too_many', `Tối đa ${MAX_ROWS} dòng mỗi lần nhập. Hãy chia nhỏ tệp.`);
    else if (rows.some((r) => typeof r !== 'object' || r === null || Array.isArray(r))) v.fail('rows', 'type', 'Mỗi dòng phải là một đối tượng.');
    const extra = Object.keys(v.obj).filter((x) => !['rows', 'dryRun'].includes(x));
    if (extra.length) v.fail(extra[0], 'unknown_field', 'Trường không được hỗ trợ.');
    v.done();
    const list = rows as Row[];
    if (dryRun) {
      return withTenant(c.tenantId, async (tx) => {
        const plan = await PLANNERS[k](tx, c, list);
        return { kind: k, dryRun: true, total: list.length, valid: list.length - new Set(plan.errors.map((e) => e.row)).size, errors: plan.errors, created: 0, departmentsCreated: [] };
      });
    }
    const ikey = idempotencyKey(req.header('idempotency-key'), true);
    const out = await idempotent<Record<string, unknown>>({ key: ikey, scope: `import.${k}:${c.tenantId}`, actorId: c.userId, fingerprint: list },
      (run) => withTenant(c.tenantId, run), async (tx) => {
        const plan = await PLANNERS[k](tx, c, list);
        if (plan.errors.length) throw problems.validation(plan.errors.map((e): FieldError => ({ field: `rows[${e.row}].${e.field}`, code: 'invalid', message: e.message })));
        const r = await plan.write(tx);
        return { status: 200, body: { kind: k, dryRun: false, total: list.length, valid: list.length, errors: [], ...r } };
      });
    return out.body;
  }
}
