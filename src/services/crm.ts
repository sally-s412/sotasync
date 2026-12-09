/** CRM operations (mock adapter). Each mutation validates, writes, and records an audit event. */
import type { Activity, Lead, Opportunity, OppStage, Account, Contact } from '../domain/types';
import { EMAIL_RE, PHONE_RE, normPhone, STAGE_PROB } from '../domain/rules';
import { OPP_STAGE } from '../domain/labels';
import { assertCan, audit, fail, notify, userName } from './core';
import { nextId, nowISO, today, uid, update } from './store';

export type LeadInput = Pick<Lead, 'company' | 'contactName' | 'email' | 'phone' | 'source' | 'industry' | 'city' | 'ownerId' | 'estValue'> & { title?: string; notes?: string };

export function validateLead(v: Partial<LeadInput>) {
  const e: Record<string, string> = {};
  if (!v.company?.trim()) e.company = 'Nhập tên công ty';
  if (!v.contactName?.trim()) e.contactName = 'Nhập tên người liên hệ';
  if (!v.email?.trim() && !v.phone?.trim()) e.email = 'Cần ít nhất email hoặc số điện thoại';
  if (v.email && !EMAIL_RE.test(v.email)) e.email = 'Email không hợp lệ';
  if (v.phone && !PHONE_RE.test(normPhone(v.phone))) e.phone = 'Số điện thoại không hợp lệ (VD: 0903 112 457)';
  if (v.estValue != null && (isNaN(v.estValue) || v.estValue < 0)) e.estValue = 'Giá trị ước tính không hợp lệ';
  if (!v.ownerId) e.ownerId = 'Chọn người phụ trách';
  return e;
}

export function createLead(v: LeadInput) {
  return update((d) => {
    assertCan(d, 'crm.edit');
    const dup = d.leads.find((l) => (v.email && l.email.toLowerCase() === v.email.toLowerCase()) || (v.phone && normPhone(l.phone) === normPhone(v.phone)));
    if (dup) fail(`Đã có lead trùng email/số điện thoại: ${dup.contactName} · ${dup.company}`);
    const lead: Lead = { ...v, id: uid('l'), status: 'new', score: 50, createdAt: nowISO() };
    d.leads.unshift(lead);
    audit(d, 'lead', lead.id, 'Tạo lead', `${lead.contactName} · ${lead.company}`);
    if (v.ownerId !== d.currentUserId) notify(d, 'Lead mới được giao cho bạn', `${lead.contactName} · ${lead.company}`, `/app/crm/leads/${lead.id}`, 'task', v.ownerId);
    return lead;
  });
}
export function updateLead(id: string, patch: Partial<Lead>) {
  return update((d) => {
    assertCan(d, 'crm.edit');
    const l = d.leads.find((x) => x.id === id) ?? fail('Không tìm thấy lead');
    if (l.status === 'converted') fail('Lead đã chuyển đổi, hãy cập nhật trên khách hàng/cơ hội.');
    const before = l.ownerId;
    Object.assign(l, patch);
    if (patch.ownerId && patch.ownerId !== before) audit(d, 'lead', id, 'Đổi người phụ trách', `${userName(d, before)} → ${userName(d, patch.ownerId)}`);
    else if (patch.status) audit(d, 'lead', id, 'Cập nhật trạng thái lead', patch.status === 'disqualified' ? `Loại: ${patch.disqualifyReason ?? ''}` : undefined);
    else audit(d, 'lead', id, 'Cập nhật lead');
    return l;
  });
}
export function deleteLead(id: string) {
  update((d) => {
    assertCan(d, 'crm.edit');
    const l = d.leads.find((x) => x.id === id) ?? fail('Không tìm thấy lead');
    if (l.status === 'converted') fail('Không thể xoá lead đã chuyển đổi.');
    d.leads = d.leads.filter((x) => x.id !== id);
    d.activities = d.activities.filter((a) => !(a.related?.type === 'lead' && a.related.id === id));
    audit(d, 'lead', id, 'Xoá lead', `${l.contactName} · ${l.company}`);
  });
}

/** Lead → Qualification → Account + Contact + Opportunity. Reuses an existing account with the same name. */
export function convertLead(id: string, o: { opportunityName: string; value: number; closeDate: string }) {
  return update((d) => {
    assertCan(d, 'crm.edit');
    const l = d.leads.find((x) => x.id === id) ?? fail('Không tìm thấy lead');
    if (l.status !== 'qualified') fail('Chỉ chuyển đổi lead đã đủ điều kiện.');
    if (!o.opportunityName.trim()) fail('Nhập tên cơ hội');
    if (!(o.value > 0)) fail('Giá trị cơ hội phải lớn hơn 0');
    let acc = d.accounts.find((a) => a.name.toLowerCase() === l.company.toLowerCase());
    if (!acc) {
      acc = { id: uid('a'), name: l.company, industry: l.industry, city: l.city, ownerId: l.ownerId, tier: 'standard', type: 'prospect', createdAt: nowISO(), phone: l.phone };
      d.accounts.unshift(acc);
      audit(d, 'account', acc.id, 'Tạo khách hàng từ lead', l.company);
    }
    const contact: Contact = { id: uid('c'), accountId: acc.id, name: l.contactName, title: l.title ?? '', email: l.email, phone: l.phone, primary: !d.contacts.some((c) => c.accountId === acc!.id), ownerId: l.ownerId, createdAt: nowISO() };
    d.contacts.unshift(contact);
    const opp: Opportunity = { id: uid('o'), name: o.opportunityName.trim(), accountId: acc.id, contactId: contact.id, stage: 'qualification', value: o.value, probability: STAGE_PROB.qualification, closeDate: o.closeDate, ownerId: l.ownerId, source: l.source, createdAt: nowISO() };
    d.opportunities.unshift(opp);
    l.status = 'converted';
    l.convertedTo = { accountId: acc.id, contactId: contact.id, opportunityId: opp.id };
    d.activities.forEach((a) => { if (a.related?.type === 'lead' && a.related.id === id) a.related = { type: 'opportunity', id: opp.id }; });
    audit(d, 'lead', id, 'Chuyển đổi lead', `→ ${acc.name} · ${opp.name}`);
    return { account: acc, contact, opportunity: opp };
  });
}

export function saveAccount(v: Partial<Account> & Pick<Account, 'name' | 'industry' | 'city' | 'ownerId'>) {
  return update((d) => {
    assertCan(d, 'crm.edit');
    if (!v.name.trim()) fail('Nhập tên khách hàng');
    if (v.taxCode && !/^\d{10}(-\d{3})?$/.test(v.taxCode)) fail('Mã số thuế gồm 10 chữ số (hoặc 10-3)');
    if (d.accounts.some((a) => a.id !== v.id && a.name.toLowerCase() === v.name.trim().toLowerCase())) fail('Đã có khách hàng cùng tên');
    if (v.id) {
      const a = d.accounts.find((x) => x.id === v.id) ?? fail('Không tìm thấy khách hàng');
      Object.assign(a, v);
      audit(d, 'account', a.id, 'Cập nhật khách hàng');
      return a;
    }
    const a: Account = { tier: 'standard', type: 'prospect', createdAt: nowISO(), ...v, id: uid('a'), name: v.name.trim() } as Account;
    d.accounts.unshift(a);
    audit(d, 'account', a.id, 'Tạo khách hàng', a.name);
    return a;
  });
}
export function saveContact(v: Partial<Contact> & Pick<Contact, 'accountId' | 'name'>) {
  return update((d) => {
    assertCan(d, 'crm.edit');
    if (!v.name.trim()) fail('Nhập họ tên');
    if (v.email && !EMAIL_RE.test(v.email)) fail('Email không hợp lệ');
    if (v.phone && !PHONE_RE.test(normPhone(v.phone))) fail('Số điện thoại không hợp lệ');
    if (v.primary) d.contacts.forEach((c) => { if (c.accountId === v.accountId) c.primary = false; });
    if (v.id) {
      const c = d.contacts.find((x) => x.id === v.id) ?? fail('Không tìm thấy liên hệ');
      Object.assign(c, v);
      audit(d, 'contact', c.id, 'Cập nhật liên hệ');
      return c;
    }
    const acc = d.accounts.find((a) => a.id === v.accountId) ?? fail('Chọn khách hàng');
    const c: Contact = { title: '', email: '', phone: '', ownerId: acc.ownerId, createdAt: nowISO(), ...v, id: uid('c') } as Contact;
    d.contacts.unshift(c);
    audit(d, 'contact', c.id, 'Thêm liên hệ', `${c.name} · ${acc.name}`);
    return c;
  });
}
export function deleteContact(id: string) {
  update((d) => {
    assertCan(d, 'crm.edit');
    if (d.opportunities.some((o) => o.contactId === id && !['won', 'lost'].includes(o.stage))) fail('Liên hệ đang gắn với cơ hội mở. Đổi liên hệ của cơ hội trước khi xoá.');
    d.contacts = d.contacts.filter((c) => c.id !== id);
    audit(d, 'contact', id, 'Xoá liên hệ');
  });
}

export function saveOpportunity(v: Partial<Opportunity> & Pick<Opportunity, 'name' | 'accountId' | 'value' | 'closeDate' | 'ownerId'>) {
  return update((d) => {
    assertCan(d, 'crm.edit');
    if (!v.name.trim()) fail('Nhập tên cơ hội');
    if (!(v.value > 0)) fail('Giá trị phải lớn hơn 0');
    if (v.id) {
      const o = d.opportunities.find((x) => x.id === v.id) ?? fail('Không tìm thấy cơ hội');
      Object.assign(o, v);
      audit(d, 'opportunity', o.id, 'Cập nhật cơ hội');
      return o;
    }
    const o: Opportunity = { stage: 'qualification', probability: 10, createdAt: nowISO(), ...v, id: uid('o') } as Opportunity;
    d.opportunities.unshift(o);
    audit(d, 'opportunity', o.id, 'Tạo cơ hội', o.name);
    return o;
  });
}
/** Stage transitions. Won requires an accepted quote or explicit confirmation by the caller; Lost requires a reason. */
export function moveOpportunity(id: string, stage: OppStage, reason?: string) {
  return update((d) => {
    assertCan(d, 'crm.edit');
    const o = d.opportunities.find((x) => x.id === id) ?? fail('Không tìm thấy cơ hội');
    if (o.stage === stage) return o;
    if (stage === 'lost' && !reason?.trim()) fail('Nhập lý do thất bại');
    const from = o.stage;
    o.stage = stage;
    o.probability = STAGE_PROB[stage];
    if (stage === 'lost') o.lostReason = reason;
    if (stage === 'won') {
      const acc = d.accounts.find((a) => a.id === o.accountId);
      if (acc) acc.type = 'customer';
    }
    audit(d, 'opportunity', id, 'Chuyển giai đoạn', `${OPP_STAGE[from].label} → ${OPP_STAGE[stage].label}${reason ? ` · ${reason}` : ''}`);
    return o;
  });
}

export function saveActivity(v: Partial<Activity> & Pick<Activity, 'type' | 'subject' | 'due' | 'ownerId'>) {
  return update((d) => {
    if (!v.subject.trim()) fail('Nhập tiêu đề');
    if (!v.due) fail('Chọn ngày');
    if (v.id) {
      const a = d.activities.find((x) => x.id === v.id) ?? fail('Không tìm thấy hoạt động');
      Object.assign(a, v);
      return a;
    }
    const a: Activity = { done: false, createdAt: today(), ...v, id: nextId(d, 'activity', 'act-') } as Activity;
    d.activities.unshift(a);
    if (a.related) audit(d, a.related.type, a.related.id, `Thêm ${a.type === 'note' ? 'ghi chú' : 'hoạt động'}`, a.subject);
    return a;
  });
}
export function toggleActivity(id: string, outcome?: string) {
  update((d) => {
    const a = d.activities.find((x) => x.id === id) ?? fail('Không tìm thấy hoạt động');
    a.done = !a.done;
    if (outcome) a.outcome = outcome;
    if (a.related && a.done) audit(d, a.related.type, a.related.id, 'Hoàn thành hoạt động', a.subject);
  });
}
export function deleteActivity(id: string) { update((d) => { d.activities = d.activities.filter((a) => a.id !== id); }); }
