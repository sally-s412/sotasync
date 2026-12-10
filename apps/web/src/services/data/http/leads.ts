import type { components as Crm } from '@sotasync/contracts/crm';
import type { LeadDraft, LeadPatch, LeadRecord, LeadsPort, PageResult } from '../ports';
import { request } from './client';

type ApiLead = Crm['schemas']['Lead'];
type ApiLeadPage = Crm['schemas']['LeadPage'];

const toRecord = (l: ApiLead): LeadRecord => ({
  id: l.id, company: l.companyName, contactName: l.contact?.fullName ?? '', jobTitle: l.contact?.jobTitle ?? null,
  email: l.contact?.email ?? null, phone: l.contact?.phone ?? null, source: l.source, status: l.status,
  owner: { id: l.owner.id, name: l.owner.displayName }, notes: l.notes ?? null, disqualifyReason: l.disqualifyReason ?? null,
  convertedCustomerId: l.convertedCustomerId ?? null, createdAt: l.audit.createdAt, updatedAt: l.audit.updatedAt,
  updatedBy: l.audit.updatedBy?.displayName ?? '', version: l.version,
});
const nn = (v: string | null | undefined) => (v && v.trim() ? v.trim() : null);
const contactOf = (d: LeadPatch) => ({ fullName: (d.contactName ?? '').trim(), email: nn(d.email), phone: nn(d.phone), jobTitle: nn(d.jobTitle) });

export const httpLeads: LeadsPort = {
  async list(p) {
    const r = await request<ApiLeadPage>('/leads', { query: { q: p.q, status: p.status, cursor: p.cursor, limit: p.limit ?? 50 } });
    return { items: r.items.map(toRecord), nextCursor: r.page.nextCursor ?? null, hasMore: r.page.hasMore } satisfies PageResult<LeadRecord>;
  },
  get: async (id) => toRecord(await request<ApiLead>(`/leads/${encodeURIComponent(id)}`)),
  create: async (d: LeadDraft, requestKey) => toRecord(await request<ApiLead>('/leads', {
    method: 'POST', idempotencyKey: requestKey,
    body: { companyName: d.company.trim(), contact: contactOf(d), source: d.source, ownerId: d.ownerId, notes: nn(d.notes) } satisfies Crm['schemas']['LeadInput'],
  })),
  async update(id, patch, version) {
    const body: Crm['schemas']['LeadPatch'] = {};
    if (patch.company !== undefined) body.companyName = patch.company.trim();
    if (patch.contactName !== undefined || patch.email !== undefined || patch.phone !== undefined || patch.jobTitle !== undefined) body.contact = contactOf(patch);
    if (patch.source !== undefined) body.source = patch.source;
    if (patch.ownerId !== undefined) body.ownerId = patch.ownerId;
    if (patch.notes !== undefined) body.notes = nn(patch.notes);
    return toRecord(await request<ApiLead>(`/leads/${encodeURIComponent(id)}`, { method: 'PATCH', body, ifMatchVersion: version }));
  },
};
