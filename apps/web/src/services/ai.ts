/**
 * AI & automation (mock adapter). Drafts are composed from approved templates + record data; a model provider can replace
 * composeDraft() later. Every outbound message goes draft → human review → recipient verification → explicit confirmation →
 * send queue. Delivery requires a connected email integration; without it messages stay in the queue and are never shown as sent.
 */
import type { Db } from '../data/seed';
import type { Message, RelatedRef, AiSuggestion, AiRun, Suppression } from '../domain/types';
import { EMAIL_RE, invoiceBalance, invoiceState, quoteTotals, daysBetween } from '../domain/rules';
import { accountName, assertCan, audit, fail, me, notify, userName } from './core';
import { nextId, nowISO, today, update } from './store';

const fmt = (n: number) => n.toLocaleString('vi-VN') + ' ₫';
export type Template = 'quote_send' | 'payment_reminder' | 'follow_up' | 'admission_advice' | 'docs_reminder';
export const TEMPLATES: Record<Template, { label: string; module: 'erp' | 'crm' | 'edu' }> = {
  quote_send: { label: 'Gửi báo giá', module: 'erp' },
  payment_reminder: { label: 'Nhắc thanh toán', module: 'erp' },
  follow_up: { label: 'Theo dõi sau trao đổi', module: 'crm' },
  admission_advice: { label: 'Tư vấn tuyển sinh', module: 'edu' },
  docs_reminder: { label: 'Nhắc bổ sung giấy tờ', module: 'edu' },
};
export const emailIntegrationConnected = (d: Db) => d.integrations.find((i) => i.id === 'in-email')?.status === 'connected';

/** Compose a draft from record data. Returns recipient + subject + paragraphs. */
export function composeDraft(d: Db, template: Template, ref: RelatedRef) {
  const sender = me(d);
  const sign = `Trân trọng,\n${sender.name}\n${sender.title} · ${d.workspace === 'education' ? d.eduTenant.name : d.tenant.name}`;
  const formal = d.aiSettings.tone === 'formal';
  if (template === 'quote_send' && ref.type === 'quote') {
    const q = d.quotes.find((x) => x.id === ref.id) ?? fail('Không tìm thấy báo giá');
    const c = d.contacts.find((x) => x.id === q.contactId);
    const t = quoteTotals(q);
    const greet = c ? `${formal ? 'Kính gửi' : 'Chào'} ${c.title ? c.title.toLowerCase() + ' ' : ''}${c.name},` : `Kính gửi Quý khách,`;
    return { to: { name: c?.name ?? accountName(d, q.accountId), email: c?.email ?? '' }, subject: `Báo giá ${q.id} · ${q.title}`,
      body: [greet, `${d.tenant.name} gửi ${formal ? 'Quý công ty' : 'anh/chị'} báo giá ${q.id} cho hạng mục “${q.title}” với tổng giá trị ${fmt(t.total)} (đã gồm chiết khấu ${fmt(t.discount)}).`,
        `Điều khoản thanh toán: ${q.paymentTerms}. Báo giá có hiệu lực đến ngày ${q.validUntil.split('-').reverse().join('/')}.`,
        `Nếu cần điều chỉnh phạm vi hoặc lịch triển khai, ${formal ? 'Quý khách' : 'anh/chị'} vui lòng phản hồi email này để chúng tôi hỗ trợ.`, sign] };
  }
  if (template === 'payment_reminder' && (ref.type === 'invoice' || ref.type === 'account')) {
    const invs = ref.type === 'invoice' ? d.invoices.filter((i) => i.id === ref.id) : d.invoices.filter((i) => i.accountId === ref.id && ['overdue', 'due_soon', 'partial'].includes(invoiceState(i, d.payments, today())));
    if (!invs.length) fail('Không có hoá đơn cần nhắc');
    const accId = invs[0].accountId;
    const c = d.contacts.find((x) => x.accountId === accId && /kế toán/i.test(x.title)) ?? d.contacts.find((x) => x.accountId === accId && x.primary);
    const lines = invs.map((i) => `• ${i.id} · ${i.description} · còn ${fmt(invoiceBalance(i, d.payments).remaining)} · hạn ${i.dueDate.split('-').reverse().join('/')}`);
    return { to: { name: c?.name ?? accountName(d, accId), email: c?.email ?? '' }, subject: `Nhắc thanh toán · ${accountName(d, accId)}`,
      body: [`${formal ? 'Kính gửi' : 'Chào'} ${c?.name ?? 'Phòng Kế toán'},`, `${d.tenant.name} xin thông tin các khoản sau đang chờ thanh toán:`, lines.join('\n'),
        'Nếu Quý khách đã thanh toán, vui lòng bỏ qua email này và gửi giúp chúng tôi chứng từ để đối soát.', sign] };
  }
  if (template === 'follow_up' && (ref.type === 'opportunity' || ref.type === 'lead')) {
    const o = ref.type === 'opportunity' ? d.opportunities.find((x) => x.id === ref.id) : undefined;
    const l = ref.type === 'lead' ? d.leads.find((x) => x.id === ref.id) : undefined;
    const c = o ? d.contacts.find((x) => x.id === o.contactId) : undefined;
    const name = c?.name ?? l?.contactName ?? '';
    return { to: { name, email: c?.email ?? l?.email ?? '' }, subject: o ? `Trao đổi tiếp về ${o.name}` : `SotaSync · Tiếp nối trao đổi với ${l?.company}`,
      body: [`Chào ${name},`, `Cảm ơn ${formal ? 'Quý khách' : 'anh/chị'} đã dành thời gian trao đổi về ${o ? `“${o.name}”` : 'nhu cầu của doanh nghiệp'}.`,
        o?.nextStep ? `Bước tiếp theo chúng tôi đề xuất: ${o.nextStep.toLowerCase()}.` : 'Chúng tôi đề xuất một buổi demo 30 phút để làm rõ phạm vi.', 'Anh/chị có thể chọn thời gian phù hợp trong tuần này không?', sign] };
  }
  if ((template === 'admission_advice' || template === 'docs_reminder') && (ref.type === 'inquiry' || ref.type === 'application')) {
    const app = ref.type === 'application' ? d.applications.find((a) => a.id === ref.id) : undefined;
    const q = d.inquiries.find((x) => x.id === (app?.inquiryId ?? ref.id)) ?? fail('Không tìm thấy thí sinh');
    const p = d.programs.find((x) => x.id === (app?.programId ?? q.programId));
    const sch = d.eduTenant.name;
    if (template === 'docs_reminder') {
      const a = app ?? d.applications.find((x) => x.inquiryId === q.id);
      const missing = a?.docs.filter((x) => x.required && !x.received).map((x) => `• ${x.name}`) ?? [];
      return { to: { name: q.name, email: q.email }, subject: `${sch} · Bổ sung hồ sơ ${a?.id ?? ''}`.trim(),
        body: [`Chào ${q.name},`, `Hồ sơ đăng ký ngành ${p?.name ?? ''} của em còn thiếu các giấy tờ sau:`, missing.join('\n') || '• (không còn giấy tờ bắt buộc nào thiếu)', 'Em có thể nộp bản scan qua email này hoặc nộp trực tiếp tại phòng tuyển sinh.', sign] };
    }
    return { to: { name: q.name, email: q.email }, subject: `${sch} · Thông tin ngành ${p?.name ?? 'em quan tâm'}`,
      body: [`Chào ${q.name},`, `Cảm ơn em đã quan tâm tới ngành ${p?.name ?? ''} tại ${sch}.`,
        p ? `Chương trình ${p.duration}, chỉ tiêu ${p.quota} sinh viên cho ${p.intake}, học phí tham khảo ${fmt(p.tuition)}/năm.` : 'Nhà trường có nhiều ngành phù hợp với định hướng của em.',
        q.notes?.includes('học bổng') ? 'Về học bổng đầu vào, em có thể gửi kết quả học tập lớp 11–12 để được tư vấn mức xét phù hợp.' : 'Em có thể đặt lịch tư vấn trực tiếp hoặc trực tuyến với tư vấn viên.', sign] };
  }
  return fail('Mẫu không phù hợp với hồ sơ này');
}

export function createDraft(template: Template, ref: RelatedRef) {
  return update((d) => {
    assertCan(d, 'ai.use');
    const c = composeDraft(d, template, ref);
    const m: Message = { id: nextId(d, 'msg', `MSG-${today().slice(0, 4)}-`), channel: 'email', to: c.to, subject: c.subject, body: c.body, editedParagraphs: [], status: 'draft', related: ref, createdBy: d.currentUserId, createdAt: nowISO(), aiGenerated: true, template, checks: [] };
    d.messages.unshift(m);
    audit(d, 'message', m.id, 'Trợ lý soạn bản nháp', `${TEMPLATES[template].label} · ${c.to.email || 'chưa có email'}`, 'ai');
    return m;
  });
}
export function editDraft(id: string, patch: { to?: Message['to']; subject?: string; body?: string[] }) {
  update((d) => {
    const m = d.messages.find((x) => x.id === id) ?? fail('Không tìm thấy bản nháp');
    if (['queued', 'cancelled'].includes(m.status)) fail('Không thể sửa email đã đưa vào hàng đợi.');
    if (patch.body) m.editedParagraphs = Array.from(new Set([...m.editedParagraphs, ...patch.body.map((p, i) => (p !== m.body[i] ? i : -1)).filter((i) => i >= 0)]));
    Object.assign(m, patch);
    m.status = 'draft'; m.checks = []; // any edit requires review + verification again
  });
}
export function markReviewed(id: string) {
  update((d) => {
    const m = d.messages.find((x) => x.id === id) ?? fail('Không tìm thấy');
    if (m.status !== 'draft') fail('Bản nháp đã được duyệt');
    if (m.body.some((p) => /\{.+\}|\[.+\]/.test(p))) fail('Còn trường chưa điền trong nội dung');
    m.status = 'reviewed'; m.reviewedBy = d.currentUserId;
    audit(d, 'message', id, 'Duyệt nội dung email');
  });
}
/** Recipient verification checks — all must pass before the send can be confirmed. */
export function recipientChecks(d: Db, m: Message) {
  const email = m.to.email.trim().toLowerCase();
  const domain = email.split('@')[1] ?? '';
  let known = false; let domainOk = true; let consent = true;
  if (['quote', 'invoice', 'account', 'opportunity'].includes(m.related.type)) {
    const accId = m.related.type === 'account' ? m.related.id : m.related.type === 'quote' ? d.quotes.find((q) => q.id === m.related.id)?.accountId : m.related.type === 'invoice' ? d.invoices.find((i) => i.id === m.related.id)?.accountId : d.opportunities.find((o) => o.id === m.related.id)?.accountId;
    const acc = d.accounts.find((a) => a.id === accId);
    known = d.contacts.some((c) => c.accountId === accId && c.email.toLowerCase() === email);
    domainOk = !d.aiSettings.allowedDomainsOnly || (!!acc?.website && domain === acc.website);
  } else if (m.related.type === 'lead') {
    known = d.leads.find((l) => l.id === m.related.id)?.email.toLowerCase() === email;
  } else if (m.related.type === 'inquiry' || m.related.type === 'application') {
    const qid = m.related.type === 'application' ? d.applications.find((a) => a.id === m.related.id)?.inquiryId : m.related.id;
    const q = d.inquiries.find((x) => x.id === qid);
    known = q?.email.toLowerCase() === email || q?.guardian?.email?.toLowerCase() === email;
    consent = !!q?.consent;
  }
  return [
    { id: 'format', label: 'Định dạng email hợp lệ', pass: EMAIL_RE.test(email), detail: email || 'Chưa có địa chỉ' },
    { id: 'known', label: 'Người nhận có trong hồ sơ liên quan', pass: known, detail: known ? 'Khớp với liên hệ đã lưu' : 'Không khớp liên hệ nào của hồ sơ này' },
    { id: 'domain', label: 'Tên miền khớp với khách hàng', pass: domainOk, detail: domainOk ? (domain || '—') : `${domain} khác tên miền đã lưu của khách hàng` },
    { id: 'consent', label: 'Có đồng ý nhận liên hệ', pass: consent, detail: consent ? 'Đã ghi nhận' : 'Chưa có đồng ý xử lý dữ liệu' },
    (() => { const s = d.suppressions.find((x) => x.email.toLowerCase() === email); return { id: 'suppression', label: 'Không nằm trong danh sách chặn gửi', pass: !s, detail: s ? `Bị chặn: ${SUPPRESSION_LABEL[s.reason]}${s.note ? ` · ${s.note}` : ''}` : 'Không bị chặn' }; })(),
    { id: 'content', label: 'Nội dung đã được người duyệt xem lại', pass: !!m.reviewedBy, detail: m.reviewedBy ? userName(d, m.reviewedBy) : 'Chưa duyệt' },
  ];
}
export function verifyRecipient(id: string) {
  return update((d) => {
    const m = d.messages.find((x) => x.id === id) ?? fail('Không tìm thấy');
    if (m.status !== 'reviewed') fail('Duyệt nội dung trước khi xác minh người nhận');
    m.checks = recipientChecks(d, m);
    const ok = m.checks.every((c) => c.pass);
    if (ok) { m.status = 'verified'; m.verifiedBy = d.currentUserId; }
    audit(d, 'message', id, ok ? 'Xác minh người nhận: đạt' : 'Xác minh người nhận: chưa đạt', m.checks.filter((c) => !c.pass).map((c) => c.label).join('; ') || m.to.email);
    return ok;
  });
}
/** Confirm send → the message enters the send queue. It is NOT reported as delivered. */
export function confirmSend(id: string) {
  return update((d) => {
    assertCan(d, 'ai.send');
    const m = d.messages.find((x) => x.id === id) ?? fail('Không tìm thấy');
    if (m.status !== 'verified') fail('Cần xác minh người nhận trước khi gửi');
    m.status = 'queued'; m.queuedAt = nowISO();
    audit(d, 'message', id, 'Xác nhận gửi · đưa vào hàng đợi', `${m.to.email} · ${m.subject}`);
    if (m.related.type === 'quote') {
      const q = d.quotes.find((x) => x.id === m.related.id);
      if (q && q.status === 'approved') { q.status = 'sent'; q.sentAt = nowISO(); audit(d, 'quote', q.id, 'Gửi báo giá cho khách qua email', m.id); }
    }
    return { connected: emailIntegrationConnected(d) };
  });
}
export function cancelMessage(id: string) {
  update((d) => {
    const m = d.messages.find((x) => x.id === id) ?? fail('Không tìm thấy');
    if (!['draft', 'reviewed', 'verified', 'queued', 'failed'].includes(m.status)) fail('Không thể huỷ');
    m.status = 'cancelled'; audit(d, 'message', id, 'Huỷ email');
  });
}
export function retryMessage(id: string) {
  update((d) => {
    const m = d.messages.find((x) => x.id === id) ?? fail('Không tìm thấy');
    if (m.status !== 'failed') fail('Chỉ thử lại email lỗi');
    m.status = 'draft'; m.checks = []; m.reviewedBy = undefined; m.verifiedBy = undefined;
    audit(d, 'message', id, 'Mở lại email lỗi để kiểm tra và gửi lại');
  });
}

/* ---------- Suggestions & automation rules (evaluated in the browser on demand) ---------- */
export function evaluateRules() {
  return update((d) => {
    const T = today();
    const out: Omit<AiSuggestion, 'id' | 'createdAt' | 'status'>[] = [];
    const on = (id: string) => d.automations.find((a) => a.id === id)?.enabled;
    if (on('au-2')) for (const o of d.opportunities.filter((x) => !['won', 'lost'].includes(x.stage))) {
      const last = d.activities.filter((a) => a.related?.type === 'opportunity' && a.related.id === o.id).map((a) => a.due).sort().pop() ?? o.createdAt;
      const idle = daysBetween(last, T);
      if (idle > 5) out.push({ kind: 'risk', title: `${accountName(d, o.accountId)} chưa có hoạt động ${idle} ngày`, detail: `Cơ hội ${fmt(o.value)} · ${o.name}. Đề xuất liên hệ lại.`, related: { type: 'opportunity', id: o.id }, confidence: 'medium', source: 'Quy tắc: không có hoạt động > 5 ngày' });
    }
    if (on('au-3')) for (const i of d.invoices.filter((x) => invoiceState(x, d.payments, T) === 'overdue' && daysBetween(x.dueDate, T) > 7))
      out.push({ kind: 'reminder', title: `${i.id} quá hạn ${daysBetween(i.dueDate, T)} ngày`, detail: `${accountName(d, i.accountId)} · còn ${fmt(invoiceBalance(i, d.payments).remaining)}. Soạn thư nhắc để kế toán duyệt.`, related: { type: 'invoice', id: i.id }, confidence: 'high', source: 'Quy tắc: quá hạn > 7 ngày' });
    if (on('au-4')) for (const q of d.inquiries.filter((x) => !x.counselorId && x.stage === 'new'))
      out.push({ kind: 'assignment', title: `Phân công tư vấn viên cho ${q.name}`, detail: `${q.code} · ${d.programs.find((p) => p.id === q.programId)?.name ?? 'chưa chọn ngành'}`, related: { type: 'inquiry', id: q.id }, confidence: 'medium', source: 'Quy tắc: chưa phân công' });
    if (on('au-1')) for (const q of d.quotes.filter((x) => x.status === 'sent' && x.sentAt && daysBetween(x.sentAt, T) >= 3))
      out.push({ kind: 'follow_up', title: `${q.id} đã gửi ${daysBetween(q.sentAt!, T)} ngày chưa phản hồi`, detail: `${accountName(d, q.accountId)} · ${q.title}`, related: { type: 'quote', id: q.id }, confidence: 'high', source: 'Quy tắc: báo giá chưa phản hồi > 3 ngày' });
    let added = 0;
    for (const s of out) {
      if (d.suggestions.some((x) => x.status === 'open' && x.related?.id === s.related?.id && x.kind === s.kind)) continue;
      d.suggestions.unshift({ ...s, id: nextId(d, 'sg', 'sg-'), createdAt: nowISO(), status: 'open' }); added++;
    }
    audit(d, 'ai', 'rules', 'Đánh giá quy tắc tự động', `${added} gợi ý mới`, 'system');
    return added;
  });
}
export function resolveSuggestion(id: string, status: 'accepted' | 'dismissed') {
  update((d) => { const s = d.suggestions.find((x) => x.id === id) ?? fail('Không tìm thấy'); s.status = status; audit(d, 'ai', id, status === 'accepted' ? 'Chấp nhận gợi ý' : 'Bỏ qua gợi ý', s.title); });
}
export function toggleAutomation(id: string) {
  update((d) => { assertCan(d, 'ai.settings'); const a = d.automations.find((x) => x.id === id) ?? fail('Không tìm thấy'); a.enabled = !a.enabled; audit(d, 'ai', id, a.enabled ? 'Bật quy tắc' : 'Tắt quy tắc', a.name); });
}
export function saveAiSettings(patch: Partial<Db['aiSettings']>) {
  update((d) => { assertCan(d, 'ai.settings'); Object.assign(d.aiSettings, patch); audit(d, 'settings', 'ai', 'Cập nhật cài đặt AI'); });
}

/** Grounded Q&A over the workspace data (intent matching). Returns null when the question is not understood. */
export function answer(d: Db, question: string): { text: string; links: { label: string; to: string }[] } | null {
  const q = question.toLowerCase().normalize('NFC');
  const T = today();
  const sc = d.aiSettings.dataScopes;
  const off = { text: 'Phạm vi dữ liệu này đang tắt trong Cài đặt AI.', links: [{ label: 'Mở Cài đặt AI', to: '/app/ai/settings' }] };
  if (/công nợ|quá hạn|phải thu|receivable|ticket|hỗ trợ|sla/.test(q) && !sc.erp) return off;
  if (/pipeline|cơ hội|doanh số|chốt/.test(q) && !sc.crm) return off;
  if (/tuyển sinh|thí sinh|hồ sơ|inquiry/.test(q) && !sc.edu) return off;
  if (/nhân sự|nghỉ phép|nhân viên|headcount/.test(q) && !sc.hrm) return off;
  if (/công nợ|quá hạn|phải thu|receivable/.test(q)) {
    const od = d.invoices.filter((i) => invoiceState(i, d.payments, T) === 'overdue');
    const sum = od.reduce((a, i) => a + invoiceBalance(i, d.payments).remaining, 0);
    return { text: `Có ${od.length} hoá đơn quá hạn, tổng còn phải thu ${fmt(sum)}. Lớn nhất: ${od.sort((a, b) => b.amount - a.amount).slice(0, 3).map((i) => `${i.id} (${accountName(d, i.accountId)})`).join(', ')}.`, links: [{ label: 'Mở Công nợ', to: '/app/erp/receivables?state=overdue' }] };
  }
  if (/duyệt|approval|chờ duyệt/.test(q)) {
    const p = d.approvals.filter((a) => a.status === 'pending');
    const lv = d.leaves.filter((l) => l.status === 'pending');
    return { text: `Đang chờ duyệt: ${p.length} báo giá và ${lv.length} đơn nghỉ phép.`, links: [{ label: 'Hộp duyệt báo giá', to: '/app/erp/approvals' }, { label: 'Đơn nghỉ', to: '/app/hrm/leave' }] };
  }
  if (/pipeline|cơ hội|doanh số|chốt/.test(q)) {
    const open = d.opportunities.filter((o) => !['won', 'lost'].includes(o.stage));
    const w = open.reduce((a, o) => a + o.value * o.probability / 100, 0);
    const soon = open.filter((o) => daysBetween(T, o.closeDate) <= 30);
    return { text: `Pipeline mở: ${open.length} cơ hội, tổng ${fmt(open.reduce((a, o) => a + o.value, 0))}, giá trị có trọng số ${fmt(Math.round(w))}. ${soon.length} cơ hội dự kiến chốt trong 30 ngày.`, links: [{ label: 'Mở Pipeline', to: '/app/crm/opportunities' }, { label: 'Dashboard bán hàng', to: '/app/dash/sales' }] };
  }
  if (/ticket|hỗ trợ|sla|chăm sóc/.test(q)) {
    const open = d.tickets.filter((t) => !['resolved', 'closed'].includes(t.status));
    const breach = open.filter((t) => t.slaDue < nowISO());
    return { text: `${open.length} yêu cầu hỗ trợ đang mở, ${breach.length} đã quá SLA.`, links: [{ label: 'Mở Chăm sóc khách hàng', to: '/app/erp/tickets' }] };
  }
  if (/tuyển sinh|thí sinh|hồ sơ|inquiry/.test(q)) {
    const un = d.inquiries.filter((x) => !x.counselorId).length;
    const miss = d.applications.filter((a) => a.status === 'missing_docs').length;
    return { text: `${d.inquiries.length} thí sinh trong pipeline, ${un} chưa phân công, ${miss} hồ sơ thiếu giấy tờ.`, links: [{ label: 'Thắc mắc & thí sinh', to: '/app/edu/inquiries' }, { label: 'Hồ sơ đăng ký', to: '/app/edu/applications' }] };
  }
  if (/nhân sự|nghỉ phép|nhân viên|headcount/.test(q)) {
    const act = d.employees.filter((e) => e.status !== 'resigned').length;
    const off = d.leaves.filter((l) => l.status === 'approved' && l.from <= T && l.to >= T).length;
    return { text: `${act} nhân sự đang làm việc, ${off} người nghỉ hôm nay.`, links: [{ label: 'Danh bạ nhân sự', to: '/app/hrm/employees' }] };
  }
  return null;
}
export const notifyQueued = (d: Db, m: Message) => notify(d, 'Email trong hàng đợi gửi', `${m.id} · ${m.to.email}`, `/app/ai/outbox/${m.id}`, 'ai');

/* ---------- Suppression list: addresses that must not receive email (bounce, complaint, unsubscribe, manual). */
export const SUPPRESSION_LABEL: Record<Suppression['reason'], string> = { bounce: 'Không gửi được (bounce)', complaint: 'Khách báo spam', unsubscribe: 'Khách huỷ đăng ký', manual: 'Chặn thủ công' };
export function addSuppression(v: { email: string; reason: Suppression['reason']; note?: string }) {
  return update((d) => {
    assertCan(d, 'ai.settings');
    const email = v.email.trim().toLowerCase();
    if (!EMAIL_RE.test(email)) fail('Email không hợp lệ');
    if (d.suppressions.some((s) => s.email.toLowerCase() === email)) fail('Email đã có trong danh sách chặn');
    d.suppressions.unshift({ email, reason: v.reason, note: v.note?.trim() || undefined, at: nowISO(), by: d.currentUserId });
    let held = 0;
    for (const m of d.messages) if (m.to.email.toLowerCase() === email && ['verified', 'reviewed', 'draft'].includes(m.status)) { if (m.status === 'verified') { m.status = 'reviewed'; m.checks = recipientChecks(d, m); } held++; }
    audit(d, 'settings', 'suppression', 'Thêm vào danh sách chặn gửi', `${email} · ${SUPPRESSION_LABEL[v.reason]}${held ? ` · ${held} email chưa gửi cần xác minh lại` : ''}`);
    return held;
  });
}
export function removeSuppression(email: string, reason: string) {
  update((d) => {
    assertCan(d, 'ai.settings');
    if (!reason.trim()) fail('Nhập lý do gỡ chặn');
    const s = d.suppressions.find((x) => x.email === email) ?? fail('Không tìm thấy');
    if (s.reason === 'complaint') fail('Không gỡ chặn địa chỉ đã báo spam.');
    d.suppressions = d.suppressions.filter((x) => x.email !== email);
    audit(d, 'settings', 'suppression', 'Gỡ khỏi danh sách chặn gửi', `${email} · ${reason.trim()}`);
  });
}

/* ---------- AI runs: each automation run is a list of steps; sensitive steps wait for a person. */
const touch = (r: AiRun) => { r.updatedAt = nowISO(); };
export function decideRunStep(id: string, approve: boolean, note?: string) {
  return update((d) => {
    assertCan(d, 'ai.send');
    const r = d.aiRuns.find((x) => x.id === id) ?? fail('Không tìm thấy lượt chạy');
    if (r.status !== 'waiting_approval') fail('Lượt chạy không chờ duyệt.');
    const s = r.steps.find((x) => x.status === 'waiting')!;
    if (!approve && !note?.trim()) fail('Nhập lý do từ chối');
    Object.assign(s, { status: approve ? 'done' : 'rejected', decidedBy: d.currentUserId, decidedAt: nowISO(), note: note?.trim() || undefined });
    if (approve && /hàng đợi/i.test(s.name)) s.detail = 'Đã vào hàng đợi — chưa có xác nhận giao nhận';
    r.steps.filter((x) => x.status === 'pending').forEach((x) => { x.status = approve ? 'done' : 'skipped'; });
    r.status = approve ? 'completed' : 'cancelled'; touch(r);
    audit(d, 'ai', r.id, approve ? 'Duyệt bước nhạy cảm' : 'Từ chối bước nhạy cảm', `${s.name}${note ? ` · ${note}` : ''}`);
    return r;
  });
}
export function cancelRun(id: string) {
  update((d) => {
    assertCan(d, 'ai.use');
    const r = d.aiRuns.find((x) => x.id === id) ?? fail('Không tìm thấy lượt chạy');
    if (!['queued', 'running', 'waiting_approval'].includes(r.status)) fail('Lượt chạy đã kết thúc.');
    r.steps.forEach((x) => { if (['pending', 'waiting', 'running'].includes(x.status)) x.status = 'skipped'; });
    r.status = 'cancelled'; touch(r);
    audit(d, 'ai', r.id, 'Huỷ lượt chạy', r.title);
  });
}
/** Retry creates a new run linked to the failed one; the failed run stays as it was. */
export function retryRun(id: string) {
  return update((d) => {
    assertCan(d, 'ai.use');
    const r = d.aiRuns.find((x) => x.id === id) ?? fail('Không tìm thấy lượt chạy');
    if (r.status !== 'failed') fail('Chỉ chạy lại lượt bị lỗi.');
    const n: AiRun = { ...structuredClone(r), id: nextId(d, 'run', `RUN-${new Date().getFullYear()}-`), requestedBy: d.currentUserId, createdAt: nowISO(), updatedAt: nowISO(), status: 'queued', error: undefined, retryOf: r.id, steps: r.steps.map((s) => ({ name: s.name, status: 'pending', sensitive: s.sensitive })) };
    d.aiRuns.unshift(n);
    audit(d, 'ai', n.id, 'Chạy lại', `từ ${r.id}`);
    return n;
  });
}
