/** Customer-facing labels and tones for statuses (VI source strings; EN via i18n). */
import type { Tone } from '../components/ui/primitives';
import type { ApplicationStatus, InquiryStage, LeadStatus, MessageStatus, OppStage, QuoteStatus, TicketStatus, ActivityType, LeaveType } from './types';
import type { InvoiceState } from './rules';

type L = { label: string; tone: Tone };
export const LEAD_STATUS: Record<LeadStatus, L> = {
  new: { label: 'Mới', tone: 'info' }, contacted: { label: 'Đã liên hệ', tone: 'ai' }, qualified: { label: 'Đủ điều kiện', tone: 'success' },
  disqualified: { label: 'Đã loại', tone: 'neutral' }, converted: { label: 'Đã chuyển đổi', tone: 'success' },
};
export const OPP_STAGES: { id: OppStage; label: string; color: string }[] = [
  { id: 'qualification', label: 'Tiềm năng', color: 'var(--kk-chart-3)' },
  { id: 'needs', label: 'Đã xác định nhu cầu', color: 'var(--kk-chart-2)' },
  { id: 'proposal', label: 'Báo giá', color: 'var(--kk-chart-5)' },
  { id: 'negotiation', label: 'Đàm phán', color: 'var(--kk-chart-6)' },
  { id: 'won', label: 'Thành công', color: 'var(--kk-chart-7)' },
  { id: 'lost', label: 'Thất bại', color: 'var(--kk-border-strong)' },
];
export const OPP_STAGE: Record<OppStage, L> = {
  qualification: { label: 'Tiềm năng', tone: 'neutral' }, needs: { label: 'Đã xác định nhu cầu', tone: 'info' }, proposal: { label: 'Báo giá', tone: 'ai' },
  negotiation: { label: 'Đàm phán', tone: 'warning' }, won: { label: 'Thành công', tone: 'success' }, lost: { label: 'Thất bại', tone: 'danger' },
};
export const QUOTE_STATUS: Record<QuoteStatus, L> = {
  draft: { label: 'Nháp', tone: 'neutral' }, pending: { label: 'Chờ duyệt', tone: 'info' }, changes: { label: 'Cần sửa', tone: 'warning' },
  approved: { label: 'Đã duyệt', tone: 'success' }, rejected: { label: 'Từ chối', tone: 'danger' }, sent: { label: 'Đã gửi khách', tone: 'ai' },
  accepted: { label: 'Khách chấp nhận', tone: 'success' }, declined: { label: 'Khách từ chối', tone: 'danger' }, expired: { label: 'Hết hiệu lực', tone: 'neutral' },
};
export const INVOICE_STATE: Record<InvoiceState, L> = {
  paid: { label: 'Đã thu đủ', tone: 'success' }, partial: { label: 'Thu một phần', tone: 'info' }, overdue: { label: 'Quá hạn', tone: 'danger' },
  due_soon: { label: 'Sắp đến hạn', tone: 'warning' }, open: { label: 'Trong hạn', tone: 'neutral' }, cancelled: { label: 'Đã huỷ', tone: 'neutral' },
};
export const TICKET_STATUS: Record<TicketStatus, L> = {
  open: { label: 'Mới', tone: 'info' }, in_progress: { label: 'Đang xử lý', tone: 'ai' }, waiting: { label: 'Chờ khách', tone: 'warning' },
  resolved: { label: 'Đã giải quyết', tone: 'success' }, closed: { label: 'Đã đóng', tone: 'neutral' },
};
export const PRIORITY: Record<string, L> = {
  low: { label: 'Thấp', tone: 'neutral' }, medium: { label: 'Trung bình', tone: 'info' }, high: { label: 'Cao', tone: 'warning' }, urgent: { label: 'Khẩn', tone: 'danger' },
};
export const ACTIVITY_TYPE: Record<ActivityType, { label: string; icon: 'clock' | 'users' | 'mail' | 'check' | 'file' }> = {
  call: { label: 'Cuộc gọi', icon: 'clock' }, meeting: { label: 'Cuộc họp', icon: 'users' }, email: { label: 'Email', icon: 'mail' },
  task: { label: 'Công việc', icon: 'check' }, note: { label: 'Ghi chú', icon: 'file' },
};
export const MESSAGE_STATUS: Record<MessageStatus, L> = {
  draft: { label: 'Bản nháp', tone: 'neutral' }, reviewed: { label: 'Đã duyệt nội dung', tone: 'info' }, verified: { label: 'Đã xác minh người nhận', tone: 'info' },
  queued: { label: 'Trong hàng đợi gửi', tone: 'ai' }, failed: { label: 'Gửi lỗi', tone: 'danger' }, cancelled: { label: 'Đã huỷ', tone: 'neutral' },
};
export const INQUIRY_STAGES: { id: InquiryStage; label: string; color: string }[] = [
  { id: 'new', label: 'Thắc mắc mới', color: 'var(--kk-chart-3)' },
  { id: 'contacted', label: 'Đã liên hệ', color: 'var(--kk-chart-2)' },
  { id: 'advising', label: 'Đang tư vấn', color: 'var(--kk-chart-5)' },
  { id: 'interested', label: 'Quan tâm ngành', color: 'var(--kk-chart-6)' },
  { id: 'applied', label: 'Đã nộp hồ sơ', color: 'var(--kk-chart-7)' },
  { id: 'closed', label: 'Không tiếp tục', color: 'var(--kk-border-strong)' },
];
export const APP_STATUS: Record<ApplicationStatus, L> = {
  draft: { label: 'Đang chuẩn bị', tone: 'neutral' }, submitted: { label: 'Đã nộp', tone: 'info' }, missing_docs: { label: 'Thiếu giấy tờ', tone: 'warning' },
  under_review: { label: 'Đang xét duyệt', tone: 'ai' }, offered: { label: 'Trúng tuyển', tone: 'success' }, rejected: { label: 'Không đạt', tone: 'danger' }, withdrawn: { label: 'Rút hồ sơ', tone: 'neutral' },
};
export const LEAVE_TYPE: Record<LeaveType, string> = { annual: 'Nghỉ phép năm', sick: 'Nghỉ ốm', unpaid: 'Nghỉ không lương', personal: 'Việc riêng' };
export const LEAVE_STATUS: Record<string, L> = {
  pending: { label: 'Chờ duyệt', tone: 'info' }, approved: { label: 'Đã duyệt', tone: 'success' }, rejected: { label: 'Từ chối', tone: 'danger' }, cancelled: { label: 'Đã huỷ', tone: 'neutral' },
};
export const EMP_STATUS: Record<string, L> = {
  active: { label: 'Đang làm việc', tone: 'success' }, probation: { label: 'Thử việc', tone: 'info' }, on_leave: { label: 'Đang nghỉ', tone: 'warning' }, resigned: { label: 'Đã nghỉ việc', tone: 'neutral' },
};
export const EMP_TYPE: Record<string, string> = { full_time: 'Toàn thời gian', part_time: 'Bán thời gian', contract: 'Hợp đồng', intern: 'Thực tập' };
export const LEVEL: Record<string, string> = { staff: 'Nhân viên', senior: 'Chuyên viên', lead: 'Trưởng nhóm', manager: 'Quản lý', director: 'Giám đốc', executive: 'Ban điều hành' };
export const ORDER_STATUS: Record<string, L> = {
  open: { label: 'Mới tạo', tone: 'info' }, in_progress: { label: 'Đang triển khai', tone: 'ai' }, completed: { label: 'Hoàn tất', tone: 'success' }, cancelled: { label: 'Đã huỷ', tone: 'neutral' },
};
export const PRODUCT_TYPE: Record<string, string> = { service: 'Dịch vụ', subscription: 'Thuê bao', training: 'Đào tạo', hardware: 'Thiết bị' };
