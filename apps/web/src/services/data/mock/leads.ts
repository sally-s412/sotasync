/**
 * Mock adapter: the same LeadsPort implemented over the Demo's browser store (services/crm.ts).
 * Used by the Demo once its lead screens move onto the port (BE-01); also the reference for port conformance.
 * It never performs network calls and is never used in api mode.
 */
import type { Lead } from '../../../domain/types';
import { getDb } from '../../store';
import { userName } from '../../core';
import { createLead, updateLead, validateLead, type LeadInput } from '../../crm';
import { ServiceError } from '../../core';
import { ApiError } from '../errors';
import type { LeadRecord, LeadsPort } from '../ports';

const versions = new Map<string, number>();
const toRecord = (l: Lead): LeadRecord => ({
  id: l.id, company: l.company, contactName: l.contactName, jobTitle: l.title ?? null, email: l.email || null, phone: l.phone || null,
  source: l.source, status: l.status, owner: { id: l.ownerId, name: userName(getDb(), l.ownerId) }, notes: l.notes ?? null,
  disqualifyReason: l.disqualifyReason ?? null, convertedCustomerId: l.convertedTo?.accountId ?? null, createdAt: l.createdAt,
  updatedAt: l.createdAt, updatedBy: '', version: versions.get(l.id) ?? 1,
});
const wrap = <T,>(fn: () => T): Promise<T> => {
  try { return Promise.resolve(fn()); }
  catch (e) { return Promise.reject(e instanceof ServiceError ? new ApiError('conflict', e.message) : e); }
};
const seen = new Map<string, string>();

export const mockLeads: LeadsPort = {
  list: ({ q, status }) => wrap(() => {
    const t = q?.toLowerCase();
    const items = getDb().leads.filter((l) => (!status || l.status === status) && (!t || `${l.company} ${l.contactName} ${l.email}`.toLowerCase().includes(t))).map(toRecord);
    return { items, nextCursor: null, hasMore: false };
  }),
  get: (id) => wrap(() => { const l = getDb().leads.find((x) => x.id === id); if (!l) throw new ApiError('not_found', 'Không tìm thấy lead'); return toRecord(l); }),
  create: (d, key) => wrap(() => {
    const prev = seen.get(key);
    if (prev) return toRecord(getDb().leads.find((l) => l.id === prev)!);
    const input = { company: d.company, contactName: d.contactName, title: d.jobTitle ?? undefined, email: d.email ?? '', phone: d.phone ?? '', source: d.source, ownerId: d.ownerId, notes: d.notes ?? undefined, industry: 'Khác', city: '', estValue: 0 } as LeadInput;
    const errors = validateLead(input);
    if (Object.keys(errors).length) throw new ApiError('validation', 'Vui lòng kiểm tra lại thông tin đã nhập.', 422, 'VALIDATION_FAILED', errors);
    const l = createLead(input); seen.set(key, l.id); return toRecord(l);
  }),
  update: (id, p, version) => wrap(() => {
    const cur = versions.get(id) ?? 1;
    if (cur !== version) throw new ApiError('precondition', 'Bản ghi vừa được người khác cập nhật. Hãy tải lại để xem phiên bản mới nhất.', 412);
    const patch: Partial<Lead> = {};
    if (p.company !== undefined) patch.company = p.company;
    if (p.contactName !== undefined) patch.contactName = p.contactName;
    if (p.jobTitle !== undefined) patch.title = p.jobTitle ?? undefined;
    if (p.email !== undefined) patch.email = p.email ?? '';
    if (p.phone !== undefined) patch.phone = p.phone ?? '';
    if (p.source !== undefined) patch.source = p.source;
    if (p.ownerId !== undefined) patch.ownerId = p.ownerId;
    if (p.notes !== undefined) patch.notes = p.notes ?? undefined;
    const l = updateLead(id, patch); versions.set(id, cur + 1); return toRecord(l);
  }),
};
