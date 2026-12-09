/** Education · Admissions CRM: inquiries, counselor assignment, program interest, applications. Not an LMS/SIS. */
import type { Application, Inquiry, InquiryStage, Program } from '../domain/types';
import { EMAIL_RE, PHONE_RE, normPhone, appDocsComplete } from '../domain/rules';
import { INQUIRY_STAGES } from '../domain/labels';
import { assertCan, audit, fail, notify, userName } from './core';
import { nextId, nowISO, today, uid, update } from './store';

export function validateInquiry(v: Partial<Inquiry>) {
  const e: Record<string, string> = {};
  if (!v.name?.trim()) e.name = 'Nhập họ tên thí sinh';
  if (!v.phone?.trim() && !v.email?.trim()) e.phone = 'Cần số điện thoại hoặc email';
  if (v.phone && !PHONE_RE.test(normPhone(v.phone))) e.phone = 'Số điện thoại không hợp lệ';
  if (v.email && !EMAIL_RE.test(v.email)) e.email = 'Email không hợp lệ';
  if (!v.consent) e.consent = 'Cần đồng ý xử lý dữ liệu cá nhân trước khi lưu';
  return e;
}
export function saveInquiry(v: Partial<Inquiry>) {
  return update((d) => {
    assertCan(d, 'edu.edit');
    const errs = validateInquiry(v);
    if (Object.keys(errs).length) fail(Object.values(errs)[0]);
    if (v.id) {
      const q = d.inquiries.find((x) => x.id === v.id) ?? fail('Không tìm thấy thí sinh');
      Object.assign(q, v); audit(d, 'inquiry', q.id, 'Cập nhật hồ sơ thí sinh'); return q;
    }
    const dup = d.inquiries.find((x) => (v.phone && normPhone(x.phone) === normPhone(v.phone)) || (v.email && x.email === v.email));
    if (dup) fail(`Thí sinh đã có trong hệ thống: ${dup.name} · ${dup.code}`);
    const q: Inquiry = { stage: 'new', gradYear: Number(today().slice(0, 4)) + 1, interests: v.programId ? [v.programId] : [], school: '', city: '', source: 'Nhập tay', email: '', phone: '', ...v, id: uid('q'), code: nextId(d, 'inquiry', `TQ-${Number(today().slice(0, 4)) + 1}-`), createdAt: nowISO() } as Inquiry;
    d.inquiries.unshift(q); audit(d, 'inquiry', q.id, 'Tạo thắc mắc', q.name); return q;
  });
}
export function assignCounselor(id: string, userId: string) {
  update((d) => {
    assertCan(d, 'edu.assign');
    const q = d.inquiries.find((x) => x.id === id) ?? fail('Không tìm thấy');
    const prev = q.counselorId;
    q.counselorId = userId;
    audit(d, 'inquiry', id, prev ? 'Đổi tư vấn viên' : 'Phân công tư vấn viên', `${prev ? userName(d, prev) + ' → ' : ''}${userName(d, userId)}`);
    notify(d, 'Thí sinh mới được giao', `${q.name} · ${q.code}`, `/app/edu/inquiries/${id}`, 'task', userId);
    d.suggestions.forEach((s) => { if (s.related?.type === 'inquiry' && s.related.id === id && s.kind === 'assignment') s.status = 'accepted'; });
  });
}
export function moveInquiry(id: string, stage: InquiryStage, reason?: string) {
  update((d) => {
    assertCan(d, 'edu.edit');
    const q = d.inquiries.find((x) => x.id === id) ?? fail('Không tìm thấy');
    if (q.stage === stage) return;
    if (stage === 'closed' && !reason?.trim()) fail('Nhập lý do không tiếp tục');
    if (stage === 'applied' && !d.applications.some((a) => a.inquiryId === id)) fail('Tạo hồ sơ đăng ký trước khi chuyển sang “Đã nộp hồ sơ”.');
    if (stage !== 'new' && !q.counselorId) fail('Phân công tư vấn viên trước.');
    const from = q.stage; q.stage = stage; q.lastContactAt = nowISO();
    if (stage === 'closed') q.closeReason = reason;
    const L = (s: InquiryStage) => INQUIRY_STAGES.find((x) => x.id === s)!.label;
    audit(d, 'inquiry', id, 'Chuyển giai đoạn', `${L(from)} → ${L(stage)}${reason ? ` · ${reason}` : ''}`);
  });
}
export function toggleInterest(id: string, programId: string) {
  update((d) => {
    const q = d.inquiries.find((x) => x.id === id) ?? fail('Không tìm thấy');
    q.interests = q.interests.includes(programId) ? q.interests.filter((p) => p !== programId) : [...q.interests, programId];
    if (!q.programId || !q.interests.includes(q.programId)) q.programId = q.interests[0];
    audit(d, 'inquiry', id, 'Cập nhật ngành quan tâm', q.interests.map((p) => d.programs.find((x) => x.id === p)?.code).join(', '));
  });
}
export function createApplication(inquiryId: string, programId: string) {
  return update((d) => {
    assertCan(d, 'edu.edit');
    const q = d.inquiries.find((x) => x.id === inquiryId) ?? fail('Không tìm thấy thí sinh');
    if (d.applications.some((a) => a.inquiryId === inquiryId && a.programId === programId && a.status !== 'withdrawn')) fail('Thí sinh đã có hồ sơ cho ngành này');
    const p = d.programs.find((x) => x.id === programId) ?? fail('Chọn ngành');
    const a: Application = { id: nextId(d, 'app', `APP-${p.intake.slice(-4)}-`), inquiryId, programId, status: 'draft', intake: p.intake, createdAt: nowISO(),
      docs: [{ name: 'Học bạ THPT (bản sao)', required: true, received: false }, { name: 'CCCD (bản sao)', required: true, received: false }, { name: 'Ảnh 3x4', required: true, received: false }, { name: 'Chứng chỉ tiếng Anh (nếu có)', required: false, received: false }] };
    d.applications.unshift(a);
    audit(d, 'application', a.id, 'Tạo hồ sơ đăng ký', `${q.name} · ${p.name}`);
    return a;
  });
}
export function toggleDoc(appId: string, idx: number) {
  update((d) => {
    const a = d.applications.find((x) => x.id === appId) ?? fail('Không tìm thấy hồ sơ');
    if (['offered', 'rejected', 'withdrawn'].includes(a.status)) fail('Hồ sơ đã có kết quả, không thể sửa giấy tờ.');
    a.docs[idx].received = !a.docs[idx].received;
    if (a.status === 'missing_docs' && appDocsComplete(a)) a.status = 'submitted';
    audit(d, 'application', appId, a.docs[idx].received ? 'Nhận giấy tờ' : 'Bỏ đánh dấu giấy tờ', a.docs[idx].name);
  });
}
const APP_FLOW: Record<string, Application['status'][]> = {
  draft: ['submitted', 'withdrawn'], submitted: ['under_review', 'missing_docs', 'withdrawn'], missing_docs: ['submitted', 'withdrawn'],
  under_review: ['offered', 'rejected', 'missing_docs'], offered: ['withdrawn'], rejected: [], withdrawn: [],
};
export const nextAppStatuses = (a: Application) => APP_FLOW[a.status] ?? [];
export function setApplicationStatus(id: string, status: Application['status'], note?: string) {
  update((d) => {
    assertCan(d, 'edu.edit');
    const a = d.applications.find((x) => x.id === id) ?? fail('Không tìm thấy hồ sơ');
    if (!nextAppStatuses(a).includes(status)) fail('Chuyển trạng thái không hợp lệ');
    if (['submitted', 'under_review', 'offered'].includes(status) && !appDocsComplete(a)) fail('Hồ sơ còn thiếu giấy tờ bắt buộc.');
    if (status === 'rejected' && !note?.trim()) fail('Nhập lý do');
    a.status = status;
    if (status === 'submitted' && !a.submittedAt) a.submittedAt = nowISO();
    const q = d.inquiries.find((x) => x.id === a.inquiryId);
    if (q && status === 'submitted' && q.stage !== 'applied') q.stage = 'applied';
    audit(d, 'application', id, 'Đổi trạng thái hồ sơ', `${status}${note ? ` · ${note}` : ''}`);
  });
}
export function saveProgram(v: Partial<Program> & Pick<Program, 'code' | 'name' | 'faculty' | 'quota' | 'tuition'>) {
  return update((d) => {
    assertCan(d, 'edu.assign');
    if (!v.name.trim()) fail('Nhập tên ngành');
    if (!/^[A-Z-]{2,10}$/.test(v.code)) fail('Mã ngành gồm 2–10 chữ in hoa');
    if (d.programs.some((p) => p.code === v.code && p.id !== v.id)) fail('Mã ngành đã tồn tại');
    if (!(v.quota > 0)) fail('Chỉ tiêu phải > 0');
    if (v.id) { const p = d.programs.find((x) => x.id === v.id) ?? fail('Không tìm thấy'); Object.assign(p, v); audit(d, 'program', p.id, 'Cập nhật ngành'); return p; }
    const p: Program = { duration: '3 năm', intake: `Đợt 1/${Number(today().slice(0, 4)) + 1}`, active: true, description: '', ...v, id: uid('pg') };
    d.programs.push(p); audit(d, 'program', p.id, 'Thêm ngành', p.name); return p;
  });
}
