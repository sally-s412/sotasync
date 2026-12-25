import type { ModuleKey } from '../services/data/ports';
import { DATA_MODE } from '../services/data/mode';
/** Customers / quotations / orders / receivables screens exist only on the real backend (no mock adapter in api-mock builds). */
export const SALES_SCREENS = DATA_MODE === 'api';
/** Module catalogue shown in onboarding and entitlement admin (keys follow the platform contract). */
export const MODULE_INFO: Record<ModuleKey, { label: string; desc: string; home: string; value: string; uses: string[] }> = {
  crm: {
    label: 'CRM', desc: 'Lead, khách hàng, cơ hội, hoạt động.', home: '/app/crm/leads',
    value: 'Không bỏ lỡ khách hàng tiềm năng nào.',
    uses: ['Thu thập và phân loại lead', 'Giao lead cho nhân viên phụ trách', 'Theo dõi lịch sử liên hệ'],
  },
  sales: {
    label: 'ERP Lite', desc: 'Sản phẩm, báo giá, phê duyệt, đơn bán, công nợ.', home: '/app/sales/quotations',
    value: 'Từ báo giá đến đơn hàng, có kiểm soát.',
    uses: ['Lập và gửi báo giá', 'Phê duyệt trước khi gửi khách hàng', 'Theo dõi đơn hàng và thanh toán'],
  },
  care: {
    label: 'Chăm sóc khách hàng', desc: 'Yêu cầu hỗ trợ và cam kết thời gian xử lý.', home: '/app/care',
    value: 'Phản hồi khách hàng đúng hẹn.',
    uses: ['Tiếp nhận yêu cầu hỗ trợ', 'Giao việc và theo dõi tiến độ', 'Cam kết thời gian xử lý'],
  },
  hrm: {
    label: 'Nhân sự', desc: 'Nhân viên, phòng ban, chấm công, nghỉ phép.', home: '/app/hr/attendance',
    value: 'Quản lý đội ngũ gọn trong một nơi.',
    uses: ['Hồ sơ nhân viên và sơ đồ quản lý', 'Chấm công vào, ra trên web và điện thoại', 'Gửi và duyệt đơn nghỉ phép'],
  },
};
