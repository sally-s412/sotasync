/** Navigation map — single source for sidebar, breadcrumbs and role-aware visibility (FE simulation of permissions). */
import type { IconName } from '../design-system/Icon';
import type { Permission, Workspace } from '../domain/types';

export type NavLeaf = { label: string; to: string; perm?: Permission; badge?: 'approvals' | 'leave' | 'outbox' | 'inquiries' };
export type NavGroup = { id: string; label: string; icon: IconName; perm?: Permission; items: NavLeaf[] };

const AI: NavGroup = { id: 'ai', label: 'AI & Tự động hóa', icon: 'nav-ai', perm: 'ai.use', items: [
  { label: 'Trợ lý SotaSync', to: '/app/ai' },
  { label: 'Soạn email', to: '/app/ai/compose' },
  { label: 'Hàng đợi duyệt', to: '/app/ai/review', badge: 'outbox' },
  { label: 'Hàng đợi gửi', to: '/app/ai/outbox' },
  { label: 'Quy tắc tự động', to: '/app/ai/automations' },
  { label: 'Lượt chạy tự động', to: '/app/ai/runs' },
  { label: 'Lịch sử AI', to: '/app/ai/history' },
  { label: 'Cài đặt AI', to: '/app/ai/settings', perm: 'ai.settings' },
] };
const HRM: NavGroup = { id: 'hrm', label: 'HRM Lite', icon: 'nav-hrm', perm: 'hrm.view', items: [
  { label: 'Tổng quan nhân sự', to: '/app/hrm' },
  { label: 'Danh bạ nhân sự', to: '/app/hrm/employees' },
  { label: 'Phòng ban & vị trí', to: '/app/hrm/departments' },
  { label: 'Sơ đồ tổ chức', to: '/app/hrm/org' },
  { label: 'Nghỉ phép', to: '/app/hrm/leave', badge: 'leave' },
] };
const ADMIN: NavGroup = { id: 'admin', label: 'Quản trị hệ thống', icon: 'nav-admin', items: [
  { label: 'Thông tin đơn vị', to: '/app/admin/tenant', perm: 'admin.settings' },
  { label: 'Người dùng', to: '/app/admin/users', perm: 'admin.users' },
  { label: 'Vai trò & phân quyền', to: '/app/admin/roles', perm: 'admin.roles' },
  { label: 'Nhật ký kiểm toán', to: '/app/admin/audit', perm: 'admin.audit' },
  { label: 'Tích hợp', to: '/app/admin/integrations', perm: 'admin.settings' },
  { label: 'Nhà phát triển', to: '/app/admin/developers', perm: 'admin.settings' },
  { label: 'Cài đặt chung', to: '/app/admin/settings', perm: 'admin.settings' },
] };

export const NAV: Record<Workspace, NavGroup[]> = {
  business: [
    { id: 'crm', label: 'CRM', icon: 'nav-crm', perm: 'crm.view', items: [
      { label: 'Lead', to: '/app/crm/leads' },
      { label: 'Cơ hội bán hàng', to: '/app/crm/opportunities' },
      { label: 'Khách hàng', to: '/app/crm/accounts' },
      { label: 'Liên hệ', to: '/app/crm/contacts' },
      { label: 'Hoạt động & công việc', to: '/app/crm/activities' },
      { label: 'Lịch bán hàng', to: '/app/crm/calendar' },
      { label: 'Báo cáo CRM', to: '/app/crm/reports' },
    ] },
    { id: 'erp', label: 'ERP Lite', icon: 'nav-erp', perm: 'erp.view', items: [
      { label: 'Sản phẩm & dịch vụ', to: '/app/erp/products' },
      { label: 'Báo giá', to: '/app/erp/quotes' },
      { label: 'Duyệt báo giá', to: '/app/erp/approvals', badge: 'approvals' },
      { label: 'Đơn bán', to: '/app/erp/orders' },
      { label: 'Công nợ phải thu', to: '/app/erp/receivables' },
      { label: 'Lịch sử thanh toán', to: '/app/erp/payments' },
      { label: 'Chăm sóc khách hàng', to: '/app/erp/tickets' },
      { label: 'Cài đặt SLA', to: '/app/erp/sla' },
    ] },
    { id: 'dash', label: 'Dashboard', icon: 'nav-dashboard', items: [
      { label: 'Điều hành', to: '/app/dash/executive', perm: 'dash.exec' },
      { label: 'Bán hàng', to: '/app/dash/sales', perm: 'crm.view' },
      { label: 'Tài chính', to: '/app/dash/finance', perm: 'dash.finance' },
      { label: 'Vận hành & CSKH', to: '/app/dash/operations', perm: 'erp.view' },
      { label: 'Nhân sự', to: '/app/hrm', perm: 'hrm.view' },
    ] },
    HRM, AI, ADMIN,
  ],
  education: [
    { id: 'edu', label: 'Tuyển sinh', icon: 'graduation', perm: 'edu.view', items: [
      { label: 'Thắc mắc & thí sinh', to: '/app/edu/inquiries', badge: 'inquiries' },
      { label: 'Pipeline tuyển sinh', to: '/app/edu/pipeline' },
      { label: 'Hồ sơ đăng ký', to: '/app/edu/applications' },
      { label: 'Việc cần theo dõi', to: '/app/edu/follow-ups' },
      { label: 'Ngành đào tạo', to: '/app/edu/programs' },
    ] },
    { id: 'edash', label: 'Dashboard', icon: 'nav-dashboard', perm: 'edu.view', items: [
      { label: 'Dashboard tuyển sinh', to: '/app/edu/dashboard' },
      { label: 'Báo cáo tuyển sinh', to: '/app/edu/reports' },
    ] },
    HRM, AI, ADMIN,
  ],
};
export const homeOf = (ws: Workspace) => (ws === 'education' ? '/app/edu/workspace' : '/app');
