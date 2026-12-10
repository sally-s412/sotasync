import type { ModuleKey } from '../services/data/ports';
/** Module catalogue shown in onboarding and entitlement admin (keys follow the platform contract). */
export const MODULE_INFO: Record<ModuleKey, { label: string; desc: string; home: string }> = {
  crm: { label: 'CRM', desc: 'Lead, khách hàng, cơ hội, hoạt động.', home: '/app/crm/leads' },
  sales: { label: 'Bán hàng', desc: 'Báo giá, phê duyệt, đơn bán, công nợ.', home: '/app/sales' },
  care: { label: 'Chăm sóc khách hàng', desc: 'Yêu cầu hỗ trợ và cam kết thời gian xử lý.', home: '/app/care' },
};
