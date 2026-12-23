/**
 * Seed dataset for a new workspace. Canonical records (Thép Đại Việt, BG-2026-0142, INV-2026-0388…, Trần Khánh Linh)
 * come from the Figma frames; the rest is generated deterministically so every module shares one consistent dataset.
 */
import type { AiRun, ApiKey, ErpPolicy, Suppression, Webhook,
  Account, Activity, AiSettings, AiSuggestion, Application, Approval, AuditEvent, AutomationRule, Contact, Department, Employee,
  Inquiry, Integration, Invoice, Lead, LeaveRequest, Message, Notification, Opportunity, Payment, Position, Preferences, Product,
  Program, Quote, Role, SalesOrder, Tenant, Ticket, User, Counselor,
} from '../../domain/types';
import { addDays, at, initialsOf, int, pick, rng, slug, todayISO } from './util';
import { quoteTotals } from '../../domain/rules';

export interface Db {
  version: number; seededOn: string; currentUserId: string; workspace: 'business' | 'education';
  tenant: Tenant; eduTenant: Tenant; preferences: Preferences;
  roles: Role[]; users: User[]; notifications: Notification[]; audit: AuditEvent[]; integrations: Integration[];
  leads: Lead[]; accounts: Account[]; contacts: Contact[]; opportunities: Opportunity[]; activities: Activity[];
  products: Product[]; quotes: Quote[]; approvals: Approval[]; orders: SalesOrder[]; invoices: Invoice[]; payments: Payment[]; tickets: Ticket[];
  departments: Department[]; positions: Position[]; employees: Employee[]; leaves: LeaveRequest[];
  programs: Program[]; inquiries: Inquiry[]; applications: Application[]; counselors: Counselor[];
  messages: Message[]; suggestions: AiSuggestion[]; automations: AutomationRule[]; aiSettings: AiSettings;
  policy: ErpPolicy;
  suppressions: Suppression[]; apiKeys: ApiKey[]; webhooks: Webhook[]; aiRuns: AiRun[];
  counters: Record<string, number>;
}
export const DB_VERSION = 5;

export function createSeed(now = new Date()): Db {
  const T = todayISO(now);
  const D = (n: number) => addDays(T, n);
  const r = rng(20261209);

  /* ---------- Platform: roles & users ---------- */
  const ALL: Role['permissions'] = ['crm.view', 'crm.edit', 'crm.assign', 'erp.view', 'erp.edit', 'erp.approve', 'erp.payment', 'erp.verify', 'hrm.view', 'hrm.edit', 'hrm.approve', 'dash.exec', 'dash.finance', 'ai.use', 'ai.send', 'ai.settings', 'edu.view', 'edu.edit', 'edu.assign', 'admin.users', 'admin.roles', 'admin.settings', 'admin.audit'];
  const roles: Role[] = [
    { id: 'r-owner', name: 'Chủ sở hữu', description: 'Toàn quyền trên không gian làm việc, bao gồm quản trị và phê duyệt.', permissions: ALL, system: true },
    { id: 'r-admin', name: 'Quản trị hệ thống', description: 'Quản lý người dùng, vai trò, cấu hình và nhật ký.', permissions: ['admin.users', 'admin.roles', 'admin.settings', 'admin.audit', 'ai.settings', 'crm.view', 'erp.view', 'hrm.view', 'edu.view'], system: true },
    { id: 'r-sales-mgr', name: 'Trưởng nhóm kinh doanh', description: 'Quản lý pipeline, phân công và tạo báo giá cho cả nhóm.', permissions: ['crm.view', 'crm.edit', 'crm.assign', 'erp.view', 'erp.edit', 'erp.verify', 'ai.use', 'ai.send', 'dash.exec'] },
    { id: 'r-sales', name: 'Nhân viên kinh doanh', description: 'Làm việc với lead, cơ hội, khách hàng và báo giá của mình.', permissions: ['crm.view', 'crm.edit', 'erp.view', 'erp.edit', 'ai.use', 'ai.send'] },
    { id: 'r-finance', name: 'Kế toán', description: 'Theo dõi công nợ, ghi nhận thanh toán và báo cáo tài chính.', permissions: ['erp.view', 'erp.payment', 'erp.verify', 'dash.finance', 'crm.view', 'ai.use'] },
    { id: 'r-support', name: 'Chăm sóc khách hàng', description: 'Xử lý yêu cầu hỗ trợ và trao đổi với khách hàng.', permissions: ['crm.view', 'erp.view', 'ai.use', 'ai.send'] },
    { id: 'r-hr', name: 'Nhân sự', description: 'Quản lý hồ sơ nhân viên, cơ cấu tổ chức và nghỉ phép.', permissions: ['hrm.view', 'hrm.edit', 'hrm.approve', 'ai.use'] },
    { id: 'r-adm-lead', name: 'Trưởng nhóm tuyển sinh', description: 'Phân công tư vấn viên, theo dõi pipeline và báo cáo tuyển sinh.', permissions: ['edu.view', 'edu.edit', 'edu.assign', 'ai.use', 'ai.send', 'dash.exec'] },
    { id: 'r-counselor', name: 'Tư vấn viên tuyển sinh', description: 'Tư vấn thí sinh được giao, cập nhật hồ sơ và trao đổi.', permissions: ['edu.view', 'edu.edit', 'ai.use', 'ai.send'] },
  ];

  /* ---------- HRM: departments, positions, employees ---------- */
  const departments: Department[] = [
    { id: 'dp-bod', name: 'Ban điều hành', code: 'BOD', description: 'Điều hành chung và chiến lược.' },
    { id: 'dp-sal', name: 'Kinh doanh', code: 'SAL', parentId: 'dp-bod', description: 'Bán hàng B2B và quản lý khách hàng.' },
    { id: 'dp-cs', name: 'Chăm sóc khách hàng', code: 'CS', parentId: 'dp-bod', description: 'Hỗ trợ sau bán và thành công khách hàng.' },
    { id: 'dp-fin', name: 'Tài chính – Kế toán', code: 'FIN', parentId: 'dp-bod', description: 'Công nợ, thanh toán và báo cáo tài chính.' },
    { id: 'dp-ops', name: 'Vận hành & Triển khai', code: 'OPS', parentId: 'dp-bod', description: 'Triển khai dự án cho khách hàng.' },
    { id: 'dp-tech', name: 'Công nghệ', code: 'TECH', parentId: 'dp-bod', description: 'Phát triển sản phẩm và hạ tầng.' },
    { id: 'dp-hr', name: 'Nhân sự', code: 'HR', parentId: 'dp-bod', description: 'Tuyển dụng, nhân sự và văn hoá.' },
    { id: 'dp-adm', name: 'Tuyển sinh', code: 'ADM', parentId: 'dp-bod', description: 'Tư vấn và tuyển sinh cho khối giáo dục.' },
  ];
  const positions: Position[] = [
    ['ps-ceo', 'Tổng giám đốc', 'dp-bod', 'executive'], ['ps-coo', 'Giám đốc vận hành', 'dp-bod', 'director'],
    ['ps-sal-head', 'Trưởng phòng Kinh doanh', 'dp-sal', 'manager'], ['ps-sal-lead', 'Trưởng nhóm Sales', 'dp-sal', 'lead'], ['ps-sal', 'Chuyên viên Sales', 'dp-sal', 'staff'],
    ['ps-cs-lead', 'Trưởng nhóm CSKH', 'dp-cs', 'lead'], ['ps-cs', 'Chuyên viên CSKH', 'dp-cs', 'staff'],
    ['ps-cfo', 'Kế toán trưởng', 'dp-fin', 'manager'], ['ps-ar', 'Kế toán công nợ', 'dp-fin', 'staff'],
    ['ps-ops-head', 'Trưởng phòng Triển khai', 'dp-ops', 'manager'], ['ps-impl', 'Kỹ sư triển khai', 'dp-ops', 'senior'],
    ['ps-cto', 'Giám đốc công nghệ', 'dp-tech', 'director'], ['ps-dev', 'Kỹ sư phần mềm', 'dp-tech', 'senior'], ['ps-qa', 'Kỹ sư kiểm thử', 'dp-tech', 'staff'],
    ['ps-hr-head', 'Trưởng phòng Nhân sự', 'dp-hr', 'manager'], ['ps-hr', 'Chuyên viên Nhân sự', 'dp-hr', 'staff'],
    ['ps-adm-head', 'Trưởng nhóm Tuyển sinh', 'dp-adm', 'lead'], ['ps-counselor', 'Tư vấn viên tuyển sinh', 'dp-adm', 'staff'],
  ].map(([id, title, departmentId, level]) => ({ id, title, departmentId, level } as Position));

  type E = [string, string, string, string, string | undefined, 'male' | 'female', Employee['status']?, Employee['type']?];
  const EMP: E[] = [
    ['e-kim', 'KimKim', 'dp-bod', 'ps-ceo', undefined, 'female'],
    ['e-thanh', 'Võ Đức Thành', 'dp-bod', 'ps-coo', 'e-kim', 'male'],
    ['e-dung', 'Lương Tiến Dũng', 'dp-sal', 'ps-sal-head', 'e-thanh', 'male'],
    ['e-son', 'Nguyễn Ngọc Sơn', 'dp-sal', 'ps-sal-lead', 'e-dung', 'male'],
    ['e-linh', 'Quách Linh', 'dp-sal', 'ps-sal', 'e-son', 'female'],
    ['e-bao', 'Trần Bảo', 'dp-sal', 'ps-sal', 'e-son', 'male', 'on_leave'],
    ['e-thuy', 'Phan Thu Thuỷ', 'dp-sal', 'ps-sal', 'e-son', 'female'],
    ['e-khoa', 'Đặng Minh Khoa', 'dp-sal', 'ps-sal', 'e-dung', 'male', 'probation'],
    ['e-hang', 'Lý Thu Hằng', 'dp-cs', 'ps-cs-lead', 'e-thanh', 'female'],
    ['e-viet', 'Mai Quốc Việt', 'dp-cs', 'ps-cs', 'e-hang', 'male'],
    ['e-trinh', 'Hồ Ngọc Trinh', 'dp-cs', 'ps-cs', 'e-hang', 'female'],
    ['e-loan', 'Đỗ Thị Loan', 'dp-fin', 'ps-cfo', 'e-kim', 'female'],
    ['e-chau', 'Hoàng Minh Châu', 'dp-fin', 'ps-ar', 'e-loan', 'female'],
    ['e-phuc', 'Cao Văn Phúc', 'dp-fin', 'ps-ar', 'e-loan', 'male', 'active', 'part_time'],
    ['e-quang', 'Bùi Quang Lợi', 'dp-ops', 'ps-ops-head', 'e-thanh', 'male'],
    ['e-huy', 'Đinh Gia Huy', 'dp-ops', 'ps-impl', 'e-quang', 'male'],
    ['e-tam', 'Lâm Minh Tâm', 'dp-ops', 'ps-impl', 'e-quang', 'male'],
    ['e-yen', 'Trương Hải Yến', 'dp-ops', 'ps-impl', 'e-quang', 'female', 'active', 'contract'],
    ['e-phong', 'Tạ Hữu Phong', 'dp-tech', 'ps-cto', 'e-kim', 'male'],
    ['e-nam', 'Kiều Văn Nam', 'dp-tech', 'ps-dev', 'e-phong', 'male'],
    ['e-ha', 'Vương Thu Hà', 'dp-tech', 'ps-dev', 'e-phong', 'female'],
    ['e-duc', 'Ninh Trọng Đức', 'dp-tech', 'ps-dev', 'e-phong', 'male'],
    ['e-vy', 'Châu Tường Vy', 'dp-tech', 'ps-qa', 'e-phong', 'female'],
    ['e-long', 'Mạc Thành Long', 'dp-tech', 'ps-dev', 'e-phong', 'male', 'active', 'intern'],
    ['e-mai', 'Bùi Thanh Mai', 'dp-hr', 'ps-hr-head', 'e-kim', 'female'],
    ['e-thao', 'Ông Phương Thảo', 'dp-hr', 'ps-hr', 'e-mai', 'female'],
    ['e-ngoc', 'Phạm Bích Ngọc', 'dp-adm', 'ps-adm-head', 'e-thanh', 'female'],
    ['e-an', 'Nguyễn An', 'dp-adm', 'ps-counselor', 'e-ngoc', 'male'],
    ['e-bhan', 'Lê Bảo Hân', 'dp-adm', 'ps-counselor', 'e-ngoc', 'female'],
    ['e-dminh', 'Trần Đức Minh', 'dp-adm', 'ps-counselor', 'e-ngoc', 'male'],
    ['e-giang', 'Lại Hương Giang', 'dp-adm', 'ps-counselor', 'e-ngoc', 'female', 'probation'],
    ['e-tuan', 'Dương Anh Tuấn', 'dp-sal', 'ps-sal', 'e-son', 'male', 'resigned'],
  ];
  const employees: Employee[] = EMP.map(([id, name, departmentId, positionId, managerId, gender, status = 'active', type = 'full_time'], i) => ({
    id, code: `NV-${String(i + 1).padStart(3, '0')}`, name, departmentId, positionId, managerId, gender, status, type,
    email: `${slug(name).split('.').slice(-1)[0]}.${slug(name).split('.')[0]}@sotasync.vn`,
    phone: `09${int(r, 0, 9)}${int(r, 1000000, 9999999)}`.replace(/^(\d{4})(\d{3})(\d{3})$/, '$1 $2 $3'),
    startDate: D(-int(r, 120, 2400)), location: departmentId === 'dp-adm' ? 'TP.HCM' : pick(r, ['Hà Nội', 'Hà Nội', 'TP.HCM', 'Hải Phòng'] as const),
    dob: `${int(r, 1975, 2003)}-${String(int(r, 1, 12)).padStart(2, '0')}-${String(int(r, 1, 28)).padStart(2, '0')}`,
    leaveBalance: int(r, 3, 14), initials: initialsOf(name),
  }));
  employees.find((e) => e.id === 'e-kim')!.email = 'kimkim@sotasync.vn';
  for (const d of departments) d.headId = { 'dp-bod': 'e-kim', 'dp-sal': 'e-dung', 'dp-cs': 'e-hang', 'dp-fin': 'e-loan', 'dp-ops': 'e-quang', 'dp-tech': 'e-phong', 'dp-hr': 'e-mai', 'dp-adm': 'e-ngoc' }[d.id];

  const U = (id: string, empId: string, roleId: string, title: string, ws: User['workspace'], status: User['status'] = 'active'): User => {
    const e = employees.find((x) => x.id === empId)!;
    return { id, name: e.name, email: e.email, initials: e.initials, roleId, title, employeeId: empId, status, workspace: ws, lastActive: at(D(-int(r, 0, 3)), '08:' + String(int(r, 10, 59))) };
  };
  const users: User[] = [
    U('u-kim', 'e-kim', 'r-owner', 'CEO', ['business', 'education']),
    U('u-son', 'e-son', 'r-sales-mgr', 'Trưởng nhóm Sales', ['business']),
    U('u-linh', 'e-linh', 'r-sales', 'Chuyên viên Sales', ['business']),
    U('u-bao', 'e-bao', 'r-sales', 'Chuyên viên Sales', ['business']),
    U('u-thuy', 'e-thuy', 'r-sales', 'Chuyên viên Sales', ['business']),
    U('u-chau', 'e-chau', 'r-finance', 'Kế toán công nợ', ['business']),
    U('u-hang', 'e-hang', 'r-support', 'Trưởng nhóm CSKH', ['business']),
    U('u-viet', 'e-viet', 'r-support', 'Chuyên viên CSKH', ['business']),
    U('u-mai', 'e-mai', 'r-hr', 'Trưởng phòng Nhân sự', ['business', 'education']),
    U('u-phong', 'e-phong', 'r-admin', 'Giám đốc công nghệ', ['business', 'education']),
    U('u-ngoc', 'e-ngoc', 'r-adm-lead', 'Trưởng nhóm Tuyển sinh', ['education']),
    U('u-an', 'e-an', 'r-counselor', 'Tư vấn viên tuyển sinh', ['education']),
    U('u-bhan', 'e-bhan', 'r-counselor', 'Tư vấn viên tuyển sinh', ['education']),
    U('u-dminh', 'e-dminh', 'r-counselor', 'Tư vấn viên tuyển sinh', ['education']),
    U('u-giang', 'e-giang', 'r-counselor', 'Tư vấn viên tuyển sinh', ['education'], 'invited'),
  ];
  const SALES = ['u-son', 'u-linh', 'u-bao', 'u-thuy'];

  /* ---------- CRM: accounts, contacts ---------- */
  type A = [string, string, string, string, Account['tier'], Account['type'], string, number?];
  const ACC: A[] = [
    ['a-thep', 'Công ty CP Thép Đại Việt', 'Sản xuất', 'Hải Phòng', 'strategic', 'customer', 'u-son', 1200],
    ['a-hungthinh', 'Chuỗi bán lẻ Hưng Thịnh Mart', 'Bán lẻ', 'Hà Nội', 'growth', 'prospect', 'u-linh', 640],
    ['a-htland', 'Hưng Thịnh Land', 'Bất động sản', 'Hà Nội', 'growth', 'customer', 'u-linh', 320],
    ['a-hoabinh', 'Trường Đại học Hòa Bình', 'Giáo dục', 'Hà Nội', 'strategic', 'customer', 'u-linh', 900],
    ['a-saomai', 'Vận tải Sao Mai', 'Logistics', 'Đà Nẵng', 'strategic', 'customer', 'u-linh', 450],
    ['a-tamduc', 'Bệnh viện Đa khoa Tâm Đức', 'Y tế', 'Hà Nội', 'strategic', 'customer', 'u-son', 1500],
    ['a-vietuc', 'Học viện Ngoại ngữ Việt Úc', 'Giáo dục', 'TP.HCM', 'growth', 'customer', 'u-bao', 180],
    ['a-kimngan', 'Hệ thống Nha khoa Kim Ngân', 'Y tế', 'Hà Nội', 'standard', 'prospect', 'u-linh', 140],
    ['a-minhphat', 'Công ty TNHH Bao bì Minh Phát', 'Sản xuất', 'Bình Dương', 'growth', 'prospect', 'u-son', 380],
    ['a-anhduong', 'Trường Liên cấp Ánh Dương', 'Giáo dục', 'Đà Nẵng', 'standard', 'prospect', 'u-bao', 120],
    ['a-ankhang', 'Hệ thống Nhà thuốc An Khang', 'Y tế', 'TP.HCM', 'growth', 'prospect', 'u-bao', 760],
    ['a-haiau', 'Logistics Hải Âu', 'Logistics', 'Hải Phòng', 'growth', 'prospect', 'u-linh', 260],
    ['a-phugia', 'Quỹ Tín dụng Phú Gia', 'Tài chính', 'Cần Thơ', 'growth', 'prospect', 'u-bao', 210],
    ['a-vietnet', 'Vietnet Media', 'Truyền thông', 'TP.HCM', 'standard', 'customer', 'u-thuy', 90],
    ['a-dongduong', 'Dược phẩm Đông Dương', 'Y tế', 'Hà Nội', 'growth', 'customer', 'u-thuy', 540],
    ['a-namviet', 'Cảng Nam Việt', 'Logistics', 'Bà Rịa – Vũng Tàu', 'strategic', 'prospect', 'u-son', 1100],
    ['a-thanhcong', 'Dệt may Thành Công Phát', 'Sản xuất', 'Long An', 'growth', 'customer', 'u-thuy', 820],
    ['a-gocviet', 'Chuỗi cà phê Góc Việt', 'F&B', 'TP.HCM', 'standard', 'prospect', 'u-linh', 300],
  ];
  const accounts: Account[] = ACC.map(([id, name, industry, city, tier, type, ownerId, emp]) => ({
    id, name, industry, city, tier, type, ownerId, employees: emp, createdAt: D(-int(r, 30, 700)),
    taxCode: `0${int(r, 100000000, 999999999)}`, phone: `0${int(r, 20, 29)}${int(r, 1000000, 9999999)}`,
    website: `${slug(name.replace(/^(Công ty (CP|TNHH)|Hệ thống|Chuỗi( bán lẻ| cà phê)?|Trường|Bệnh viện|Học viện|Quỹ)\s+/i, '')).replace(/\./g, '')}.vn`,
  }));
  accounts[0].taxCode = '0201234567';
  const domainOf = (accId: string) => accounts.find((a) => a.id === accId)!.website!;
  const FIRST = ['Phạm Thu Hà', 'Đặng Văn Hùng', 'Trịnh Mai Lan', 'Nguyễn Quốc Anh', 'Lê Hoài Nam', 'Vũ Thị Hương', 'Trần Minh Đức', 'Đỗ Hải Yến', 'Hoàng Gia Khánh', 'Bùi Thanh Tùng', 'Ngô Phương Linh', 'Phạm Văn Toàn', 'Lý Hồng Nhung', 'Tô Quang Vinh', 'Kiều Thanh Vân', 'Đinh Hoàng Long'];
  const TITLES = ['Giám đốc', 'Trưởng phòng Mua hàng', 'Kế toán trưởng', 'Giám đốc vận hành', 'Trưởng phòng CNTT', 'Phó giám đốc'];
  const contacts: Contact[] = [];
  accounts.forEach((a, ai) => {
    const n = a.id === 'a-thep' ? 3 : int(r, 1, 3);
    for (let k = 0; k < n; k++) {
      const name = a.id === 'a-thep' ? ['Phạm Thu Hà', 'Đặng Văn Hùng', 'Trịnh Mai Lan'][k] : FIRST[(ai * 3 + k * 5) % FIRST.length];
      const title = a.id === 'a-thep' ? ['Trưởng phòng Mua hàng', 'Giám đốc sản xuất', 'Kế toán trưởng'][k] : TITLES[(ai + k) % TITLES.length];
      const local = a.id === 'a-thep' && k === 0 ? 'phamthuha' : slug(name).split('.').slice(-1)[0] + '.' + slug(name).split('.')[0];
      contacts.push({ id: `c-${a.id.slice(2)}-${k + 1}`, accountId: a.id, name, title, email: `${local}@${domainOf(a.id)}`, phone: `09${int(r, 0, 9)} ${int(r, 100, 999)} ${int(r, 100, 999)}`, primary: k === 0, ownerId: a.ownerId, createdAt: a.createdAt });
    }
  });
  const primaryContact = (accId: string) => contacts.find((c) => c.accountId === accId && c.primary)!;

  /* ---------- CRM: opportunities (B01) ---------- */
  type O = [string, string, string, Opportunity['stage'], number, string, number, string?];
  const OPP: O[] = [
    ['o-kimngan', 'Phần mềm quản lý chuỗi phòng khám', 'a-kimngan', 'qualification', 0.9, 'u-linh', 20, 'Gọi lại xác nhận nhu cầu'],
    ['o-minhphat', 'Số hoá quy trình sản xuất bao bì', 'a-minhphat', 'qualification', 1.4, 'u-son', 45],
    ['o-anhduong', 'Quản lý tuyển sinh liên cấp', 'a-anhduong', 'qualification', 0.6, 'u-bao', 30, 'Hẹn demo'],
    ['o-ankhang', 'CRM & chăm sóc khách hàng nhà thuốc', 'a-ankhang', 'needs', 2.6, 'u-bao', 25, 'Soạn báo giá'],
    ['o-haiau', 'Quản lý vận tải và kho bãi', 'a-haiau', 'needs', 1.8, 'u-linh', 35, 'Khảo sát hiện trạng'],
    ['o-thep', 'Quản lý sản xuất và kho', 'a-thep', 'proposal', 3.2, 'u-son', 14, 'Chờ duyệt báo giá BG-2026-0142'],
    ['o-hungthinh', 'ERP bán lẻ đa cửa hàng', 'a-hungthinh', 'proposal', 2.1, 'u-linh', 20],
    ['o-hoabinh', 'Quản trị đào tạo & tuyển sinh', 'a-hoabinh', 'negotiation', 4.8, 'u-linh', 10, 'Họp chốt điều khoản'],
    ['o-phugia', 'CRM tín dụng vi mô', 'a-phugia', 'negotiation', 2.9, 'u-bao', 12, 'Khách đang xem hợp đồng'],
    ['o-saomai', 'Triển khai giai đoạn 2', 'a-saomai', 'won', 5.4, 'u-linh', -11],
    ['o-tamduc', 'Hệ thống chăm sóc bệnh nhân', 'a-tamduc', 'won', 3.6, 'u-son', -18],
    ['o-namviet', 'Cổng thông tin khách hàng cảng', 'a-namviet', 'needs', 3.9, 'u-son', 40],
    ['o-gocviet', 'Quản lý chuỗi cửa hàng F&B', 'a-gocviet', 'qualification', 0.8, 'u-linh', 50],
    ['o-thanhcong', 'Mở rộng phân hệ nhân sự', 'a-thanhcong', 'won', 1.2, 'u-thuy', -40],
    ['o-dongduong', 'Gia hạn và mở rộng CRM', 'a-dongduong', 'proposal', 1.6, 'u-thuy', 18],
    ['o-vietuc', 'Gia hạn hỗ trợ kỹ thuật 2027', 'a-vietuc', 'won', 0.67, 'u-bao', -30],
    ['o-vietnet', 'Quy trình duyệt chi phí', 'a-vietnet', 'lost', 0.4, 'u-thuy', -20],
  ];
  const PROB = { qualification: 10, needs: 30, proposal: 50, negotiation: 75, won: 100, lost: 0 };
  const opportunities: Opportunity[] = OPP.map(([id, name, accountId, stage, ty, ownerId, closeIn, nextStep]) => ({
    id, name, accountId, contactId: primaryContact(accountId).id, stage, value: Math.round(ty * 1e9), probability: PROB[stage],
    closeDate: D(closeIn), ownerId, createdAt: D(-int(r, 20, 90)), nextStep, source: pick(r, ['Giới thiệu', 'Biểu mẫu web', 'Hội thảo', 'Gọi ra'] as const),
    lostReason: stage === 'lost' ? 'Khách chọn giải pháp nội bộ' : undefined,
  }));

  /* ---------- CRM: leads ---------- */
  const leads: Lead[] = [
    { id: 'l-goxanh', company: 'Công ty TNHH Gỗ Việt Xanh', contactName: 'Đỗ Minh Quân', email: 'quan.do@goxanh.vn', phone: '0903 112 457', source: 'Biểu mẫu web', industry: 'Sản xuất', city: 'Bình Dương', status: 'new', ownerId: 'u-linh', estValue: 900_000_000, score: 72, createdAt: at(T, '08:12') },
    { id: 'l-hongphuc', company: 'Phòng khám Đa khoa Hồng Phúc', contactName: 'Lê Thu Trang', email: 'trang.le@hongphuc.vn', phone: '0912 668 210', source: 'Hội thảo Chuyển đổi số 2026', industry: 'Y tế', city: 'Hà Nội', status: 'new', ownerId: 'u-bao', estValue: 650_000_000, score: 64, createdAt: at(D(-1), '16:40') },
    { id: 'l-toanthang', company: 'Cơ khí Chính xác Toàn Thắng', contactName: 'Phan Quốc Bảo', email: 'bao.phan@toanthang.vn', phone: '0938 554 019', source: 'Giới thiệu', industry: 'Sản xuất', city: 'Đồng Nai', status: 'contacted', ownerId: 'u-son', estValue: 1_400_000_000, score: 81, createdAt: at(D(-1), '10:05') },
    { id: 'l-mocan', company: 'Nội thất Mộc An', contactName: 'Vũ Hải Yến', email: 'yen.vu@mocan.vn', phone: '0987 220 341', source: 'Biểu mẫu web', industry: 'Bán lẻ', city: 'TP.HCM', status: 'contacted', ownerId: 'u-linh', estValue: 450_000_000, score: 58, createdAt: at(D(-2), '14:22') },
  ];
  const LCOS = ['Thực phẩm Sạch Bình Minh', 'Xây dựng Hoàng Long', 'Trung tâm Anh ngữ Sunrise', 'Phân bón Nông Việt', 'Khách sạn Biển Xanh', 'Nhựa Kỹ thuật Tân Phú', 'Thời trang Linh Lan', 'Điện máy Phương Nam', 'Phòng khám Nhi An Tâm', 'Kho vận Bắc Trung', 'Giày da Hưng Phát', 'Trường Mầm non Hoa Sen', 'Siêu thị Mini Ngày Mới', 'In ấn Sao Việt', 'Thiết bị y tế Minh Tâm', 'Du lịch Hành Trình Việt', 'Gạch men Đất Việt', 'Dịch vụ Vệ sinh Sạch Sẽ', 'Nông sản Cao Nguyên', 'Ô tô Thành Đạt'];
  const LIND = ['Thực phẩm', 'Xây dựng', 'Giáo dục', 'Nông nghiệp', 'Khách sạn', 'Sản xuất', 'Bán lẻ', 'Bán lẻ', 'Y tế', 'Logistics', 'Sản xuất', 'Giáo dục', 'Bán lẻ', 'Dịch vụ', 'Y tế', 'Du lịch', 'Sản xuất', 'Dịch vụ', 'Nông nghiệp', 'Bán lẻ'];
  const LNAMES = ['Nguyễn Hoàng Phúc', 'Trần Thị Mỹ', 'Lê Đức Anh', 'Phạm Ngọc Hân', 'Võ Thành Trung', 'Đặng Thuỳ Dung', 'Bùi Minh Hiếu', 'Hồ Thị Ngân', 'Dương Quốc Cường', 'Lâm Bảo Ngọc'];
  LCOS.forEach((co, i) => {
    const status = (['new', 'new', 'contacted', 'contacted', 'qualified', 'disqualified'] as const)[i % 6];
    const name = LNAMES[i % LNAMES.length];
    leads.push({
      id: `l-g${i + 1}`, company: co, contactName: name, title: pick(r, TITLES), email: `${slug(name).split('.').slice(-1)[0]}@${slug(co).replace(/\./g, '')}.vn`,
      phone: `09${int(r, 0, 9)} ${int(r, 100, 999)} ${int(r, 100, 999)}`, source: pick(r, ['Biểu mẫu web', 'Giới thiệu', 'Hội thảo Chuyển đổi số 2026', 'Gọi ra', 'LinkedIn'] as const),
      industry: LIND[i], city: pick(r, ['Hà Nội', 'TP.HCM', 'Đà Nẵng', 'Cần Thơ', 'Hải Phòng', 'Bình Dương'] as const), status, ownerId: pick(r, SALES),
      estValue: int(r, 3, 30) * 100_000_000, score: int(r, 25, 92), createdAt: at(D(-int(r, 2, 45)), `${int(r, 8, 17)}:${String(int(r, 0, 59)).padStart(2, '0')}`),
      disqualifyReason: status === 'disqualified' ? 'Ngân sách chưa phù hợp trong năm nay' : undefined,
    });
  });

  /* ---------- ERP: product catalog ---------- */
  const products: Product[] = [
    ['p-impl-mfg', 'SVC-IMPL-MFG', 'Triển khai phân hệ Sản xuất và Kho', 'service', 'gói', 1_800_000_000, 'Triển khai'],
    ['p-sub-user', 'SUB-USER-12M', 'Thuê bao người dùng 12 tháng', 'subscription', 'người dùng', 6_000_000, 'Thuê bao'],
    ['p-int-scale', 'SVC-INT-IOT', 'Tích hợp cân điện tử và máy quét mã vạch', 'service', 'gói', 320_000_000, 'Tích hợp'],
    ['p-train-site', 'TRN-ONSITE', 'Đào tạo người dùng cuối tại chỗ', 'training', 'buổi', 17_000_000, 'Đào tạo'],
    ['p-impl-crm', 'SVC-IMPL-CRM', 'Triển khai CRM & Customer 360', 'service', 'gói', 450_000_000, 'Triển khai'],
    ['p-impl-erp', 'SVC-IMPL-ERP', 'Triển khai ERP Lite (báo giá → công nợ)', 'service', 'gói', 680_000_000, 'Triển khai'],
    ['p-impl-hrm', 'SVC-IMPL-HRM', 'Triển khai HRM Lite', 'service', 'gói', 260_000_000, 'Triển khai'],
    ['p-impl-edu', 'SVC-IMPL-EDU', 'Triển khai Admissions CRM', 'service', 'gói', 390_000_000, 'Triển khai'],
    ['p-ai-pack', 'SUB-AI-12M', 'Gói AI & Tự động hoá 12 tháng', 'subscription', 'gói', 240_000_000, 'Thuê bao'],
    ['p-support-prem', 'SUB-SUP-PREM', 'Hỗ trợ kỹ thuật Premium 12 tháng', 'subscription', 'năm', 180_000_000, 'Hỗ trợ'],
    ['p-consult', 'SVC-CONSULT', 'Tư vấn quy trình (ngày công)', 'service', 'ngày công', 12_000_000, 'Tư vấn'],
    ['p-train-admin', 'TRN-ADMIN', 'Đào tạo quản trị hệ thống', 'training', 'khoá', 35_000_000, 'Đào tạo'],
    ['p-data-mig', 'SVC-DATA-MIG', 'Chuyển đổi dữ liệu từ hệ thống cũ', 'service', 'gói', 150_000_000, 'Triển khai'],
    ['p-tablet', 'HW-TAB-10', 'Máy tính bảng nhập liệu kho 10"', 'hardware', 'thiết bị', 9_500_000, 'Thiết bị'],
    ['p-scanner', 'HW-SCAN-2D', 'Máy quét mã vạch 2D', 'hardware', 'thiết bị', 4_200_000, 'Thiết bị'],
    ['p-legacy', 'SVC-LEGACY-OP', 'Vận hành hệ thống cũ (ngừng bán)', 'service', 'tháng', 25_000_000, 'Hỗ trợ'],
  ].map(([id, sku, name, type, unit, price, category]) => ({ id, sku, name, type, unit, price, category, active: id !== 'p-legacy', description: `${name}. Phạm vi và điều kiện chi tiết theo phụ lục hợp đồng.` } as Product));

  /* ---------- ERP: quotes, approvals, orders, invoices ---------- */
  const L = (productId: string, qty: number, discountPct: number, description?: string) => {
    const p = products.find((x) => x.id === productId)!;
    return { id: `${productId}-${qty}-${discountPct}`, productId, description: description ?? p.name, unit: p.unit, qty, price: p.price, discountPct };
  };
  const quotes: Quote[] = [
    { id: 'BG-2026-0142', title: 'Quản lý sản xuất và kho', opportunityId: 'o-thep', accountId: 'a-thep', contactId: 'c-thep-1', ownerId: 'u-son', status: 'pending', version: 1,
      lines: [L('p-impl-mfg', 1, 10), L('p-sub-user', 220, 15), L('p-int-scale', 1, 10), L('p-train-site', 10, 0, 'Đào tạo người dùng cuối tại 2 nhà máy')],
      validUntil: D(6), paymentTerms: '40% khi ký, 40% khi go-live, 20% sau nghiệm thu', createdAt: at(D(-8), '16:10'), approverId: 'u-kim',
      notes: 'Khách cam kết thuê bao 3 năm nên đề nghị chiết khấu 15% phần thuê bao người dùng.' },
    { id: 'BG-2026-0139', title: 'ERP bán lẻ đa cửa hàng', opportunityId: 'o-hungthinh', accountId: 'a-hungthinh', contactId: primaryContact('a-hungthinh').id, ownerId: 'u-linh', status: 'changes', version: 1,
      lines: [L('p-impl-erp', 1, 12), L('p-sub-user', 150, 10), L('p-data-mig', 1, 0)], validUntil: D(10), paymentTerms: '50% khi ký, 50% khi go-live', createdAt: at(D(-12), '10:20'), approverId: 'u-kim',
      decision: { by: 'u-kim', at: at(D(-9), '15:02'), note: 'Chiết khấu triển khai 12% vượt chính sách. Đề xuất tối đa 8% hoặc bổ sung cam kết 24 tháng.' } },
    { id: 'BG-2026-0151', title: 'CRM chuỗi nhà thuốc', opportunityId: 'o-ankhang', accountId: 'a-ankhang', contactId: primaryContact('a-ankhang').id, ownerId: 'u-bao', status: 'draft', version: 1,
      lines: [L('p-impl-crm', 1, 5), L('p-sub-user', 120, 5)], validUntil: D(21), paymentTerms: '50% khi ký, 50% khi go-live', createdAt: at(D(-1), '17:30') },
    { id: 'BG-2026-0149', title: 'Gia hạn và mở rộng CRM', opportunityId: 'o-dongduong', accountId: 'a-dongduong', contactId: primaryContact('a-dongduong').id, ownerId: 'u-thuy', status: 'sent', version: 2,
      lines: [L('p-sub-user', 80, 5), L('p-ai-pack', 1, 0), L('p-support-prem', 1, 0)], validUntil: D(14), paymentTerms: '100% khi ký', createdAt: at(D(-6), '09:15'), approverId: 'u-son',
      decision: { by: 'u-son', at: at(D(-5), '11:00') }, sentAt: at(D(-5), '14:30') },
    { id: 'BG-2026-0145', title: 'Cổng thông tin khách hàng cảng', opportunityId: 'o-namviet', accountId: 'a-namviet', contactId: primaryContact('a-namviet').id, ownerId: 'u-son', status: 'approved', version: 1,
      lines: [L('p-impl-crm', 1, 8), L('p-consult', 40, 0), L('p-sub-user', 200, 10)], validUntil: D(18), paymentTerms: '40% khi ký, 40% khi go-live, 20% sau nghiệm thu', createdAt: at(D(-4), '14:00'), approverId: 'u-kim',
      decision: { by: 'u-kim', at: at(D(-3), '09:40') } },
    { id: 'BG-2026-0131', title: 'Triển khai giai đoạn 2', opportunityId: 'o-saomai', accountId: 'a-saomai', contactId: primaryContact('a-saomai').id, ownerId: 'u-linh', status: 'accepted', version: 1,
      lines: [L('p-impl-erp', 1, 5), L('p-sub-user', 300, 10), L('p-train-site', 20, 0), L('p-data-mig', 1, 0), L('p-int-scale', 3, 5), { id: 'ln-sm-custom', description: 'Tuỳ biến quy trình điều phối vận tải', unit: 'gói', qty: 1, price: 1_732_000_000, discountPct: 0 }], validUntil: D(-5), paymentTerms: '30% khi ký, 40% khi go-live, 30% sau nghiệm thu', createdAt: at(D(-30), '10:00'), approverId: 'u-kim',
      decision: { by: 'u-kim', at: at(D(-28), '16:00') }, sentAt: at(D(-27), '09:00'), acceptance: { at: at(D(-11), '10:30'), by: 'Giám đốc Vận tải Sao Mai', channel: 'Hợp đồng đã ký', recordedBy: 'u-linh', recordedAt: at(D(-11), '10:40'), evidence: { type: 'signed_document', ref: 'HĐ-SM-2026-014.pdf' }, verification: 'verified', verifiedBy: 'u-chau', verifiedAt: at(D(-11), '10:55') },
      contract: { number: 'HĐ-SM-2026-014', signedAt: D(-11), recordedBy: 'u-linh', recordedAt: at(D(-11), '10:45') }, orderId: 'SO-2026-0049' },
    { id: 'BG-2026-0118', title: 'Đào tạo quản lý cấp trung', opportunityId: 'o-hoabinh', accountId: 'a-hoabinh', contactId: primaryContact('a-hoabinh').id, ownerId: 'u-linh', status: 'accepted', version: 1,
      lines: [L('p-train-admin', 10, 0), L('p-consult', 25, 10)], validUntil: D(-20), paymentTerms: '100% sau nghiệm thu', createdAt: at(D(-45), '10:00'), approverId: 'u-son',
      decision: { by: 'u-son', at: at(D(-44), '15:00') }, sentAt: at(D(-43), '09:00'), acceptance: { at: at(D(-35), '11:00'), by: 'Phòng Đào tạo ĐH Hòa Bình', channel: 'Email xác nhận', recordedBy: 'u-linh', recordedAt: at(D(-35), '11:10'), evidence: { type: 'customer_email', ref: 'Email 18/11 từ daotao@hoabinh.edu.vn' }, verification: 'verified', verifiedBy: 'u-son', verifiedAt: at(D(-35), '14:00') },
      contract: { number: 'HĐ-HB-2026-031', signedAt: D(-35), recordedBy: 'u-linh', recordedAt: at(D(-35), '14:20') }, orderId: 'SO-2026-0041' },
    { id: 'BG-2026-0104', title: 'Quy trình duyệt chi phí', opportunityId: 'o-vietnet', accountId: 'a-vietnet', contactId: primaryContact('a-vietnet').id, ownerId: 'u-thuy', status: 'declined', version: 1,
      lines: [L('p-impl-erp', 1, 20)], validUntil: D(-25), paymentTerms: '100% khi ký', createdAt: at(D(-50), '10:00'), approverId: 'u-kim', decision: { by: 'u-kim', at: at(D(-49), '10:00') }, sentAt: at(D(-48), '10:00') },
  ];
  const approvals: Approval[] = [
    { id: 'AP-0142', kind: 'quote', refId: 'BG-2026-0142', title: 'Báo giá BG-2026-0142 · chiết khấu 15%', requesterId: 'u-son', approverId: 'u-kim', status: 'pending', createdAt: at(D(-1), '09:30'), amount: 3_200_000_000, note: quotes[0].notes },
    { id: 'AP-0139', kind: 'quote', refId: 'BG-2026-0139', title: 'Báo giá BG-2026-0139 · chiết khấu 12%', requesterId: 'u-linh', approverId: 'u-kim', status: 'changes', createdAt: at(D(-10), '11:00'), amount: 0, decidedAt: at(D(-9), '15:02'), reason: quotes[1].decision!.note },
    { id: 'AP-0145', kind: 'quote', refId: 'BG-2026-0145', title: 'Báo giá BG-2026-0145', requesterId: 'u-son', approverId: 'u-kim', status: 'approved', createdAt: at(D(-4), '14:10'), amount: 0, decidedAt: at(D(-3), '09:40') },
  ];
  const orders: SalesOrder[] = [
    { id: 'SO-2026-0049', quoteId: 'BG-2026-0131', accountId: 'a-saomai', ownerId: 'u-linh', status: 'in_progress', total: 0, createdAt: at(D(-11), '11:00'),
      milestones: [{ name: 'Đợt 1 · 30% khi ký', pct: 30, invoiceId: 'INV-2026-0415', due: D(11) }, { name: 'Đợt 2 · 40% khi go-live', pct: 40, due: D(70) }, { name: 'Đợt 3 · 30% sau nghiệm thu', pct: 30, due: D(120) }] },
    { id: 'SO-2026-0041', quoteId: 'BG-2026-0118', accountId: 'a-hoabinh', ownerId: 'u-linh', status: 'completed', total: 0, createdAt: at(D(-35), '15:00'),
      milestones: [{ name: 'Thanh toán 100% sau nghiệm thu', pct: 100, invoiceId: 'INV-2026-0412', due: D(6) }] },
  ];
  const invoices: Invoice[] = [
    { id: 'INV-2026-0388', accountId: 'a-htland', description: 'Tư vấn quy trình tháng 9', amount: 120_000_000, issueDate: D(-39), dueDate: D(-15) },
    { id: 'INV-2026-0389', accountId: 'a-htland', description: 'Đào tạo kế toán nội bộ', amount: 104_000_000, issueDate: D(-39), dueDate: D(-15) },
    { id: 'INV-2026-0390', accountId: 'a-htland', description: 'Hỗ trợ vận hành tháng 10', amount: 88_000_000, issueDate: D(-39), dueDate: D(-15) },
    { id: 'INV-2026-0409', accountId: 'a-vietuc', description: 'Gia hạn hỗ trợ kỹ thuật 2027', amount: 670_000_000, issueDate: D(-20), dueDate: D(1) },
    { id: 'INV-2026-0412', orderId: 'SO-2026-0041', accountId: 'a-hoabinh', description: 'Đào tạo quản lý cấp trung · BG-2026-0118', amount: 620_000_000, issueDate: D(-24), dueDate: D(6) },
    { id: 'INV-2026-0415', orderId: 'SO-2026-0049', accountId: 'a-saomai', description: 'Triển khai giai đoạn 2 · đợt 1', amount: 1_620_000_000, issueDate: D(-11), dueDate: D(11) },
    { id: 'INV-2026-0371', accountId: 'a-tamduc', description: 'Thuê bao quý IV', amount: 540_000_000, issueDate: D(-60), dueDate: D(-30) },
    { id: 'INV-2026-0366', accountId: 'a-thanhcong', description: 'Triển khai HRM Lite · đợt cuối', amount: 312_000_000, issueDate: D(-70), dueDate: D(-40) },
    { id: 'INV-2026-0402', accountId: 'a-dongduong', description: 'Thuê bao CRM tháng 11', amount: 86_000_000, issueDate: D(-25), dueDate: D(-5) },
    { id: 'INV-2026-0398', accountId: 'a-vietnet', description: 'Tư vấn quy trình', amount: 48_000_000, issueDate: D(-80), dueDate: D(-66) },
  ];
  const payments: Payment[] = [
    { id: 'PT-2026-0301', invoiceId: 'INV-2026-0371', amount: 540_000_000, date: D(-31), method: 'bank_transfer', reference: 'UNC 1029-445', recordedBy: 'u-chau', recordedAt: at(D(-31), '15:00') },
    { id: 'PT-2026-0302', invoiceId: 'INV-2026-0366', amount: 200_000_000, date: D(-38), method: 'bank_transfer', reference: 'UNC 0927-118', recordedBy: 'u-chau', recordedAt: at(D(-38), '10:00') },
    { id: 'PT-2026-0303', invoiceId: 'INV-2026-0402', amount: 40_000_000, date: D(-3), method: 'bank_transfer', reference: 'UNC 1206-073', note: 'Khách chuyển một phần', recordedBy: 'u-chau', recordedAt: at(D(-3), '09:20') },
    { id: 'PT-2026-0304', invoiceId: 'INV-2026-0398', amount: 48_000_000, date: D(-60), method: 'cash', recordedBy: 'u-chau', recordedAt: at(D(-60), '09:20') },
  ];

  /* ---------- Customer care tickets ---------- */
  const tickets: Ticket[] = [
    { id: 'TK-2026-0218', accountId: 'a-saomai', subject: 'Không xuất được báo cáo chuyến xe tháng 11', description: 'Báo cáo tổng hợp chuyến xe tháng 11 báo lỗi khi xuất Excel với hơn 5.000 dòng.', priority: 'high', status: 'in_progress', ownerId: 'u-hang', channel: 'email', createdAt: at(D(0), '07:45'), slaDue: at(D(0), '15:45'), orderId: 'SO-2026-0049',
      comments: [{ at: at(D(0), '08:10'), by: 'u-hang', text: 'Đã tái hiện lỗi, chuyển đội kỹ thuật kiểm tra giới hạn xuất file.', internal: true }] },
    { id: 'TK-2026-0217', accountId: 'a-tamduc', subject: 'Yêu cầu thêm 5 tài khoản người dùng', description: 'Khoa Dược cần thêm 5 tài khoản cho nhân viên mới.', priority: 'medium', status: 'open', ownerId: 'u-hang', channel: 'portal', createdAt: at(D(-1), '10:00'), slaDue: at(D(1), '10:00'), comments: [] },
    { id: 'TK-2026-0215', accountId: 'a-hoabinh', subject: 'Hướng dẫn phân quyền phòng ban', description: 'Cần hướng dẫn cấu hình quyền xem dữ liệu theo khoa.', priority: 'low', status: 'in_progress', ownerId: 'u-viet', channel: 'phone', createdAt: at(D(-2), '09:00'), slaDue: at(D(0), '07:00'), comments: [{ at: at(D(-1), '14:00'), by: 'u-viet', text: 'Đã gửi tài liệu hướng dẫn, chờ khách xác nhận.' }] },
    { id: 'TK-2026-0214', accountId: 'a-dongduong', subject: 'Đồng bộ danh mục sản phẩm bị trùng', description: 'Một số mã sản phẩm xuất hiện hai lần sau khi nhập file.', priority: 'medium', status: 'waiting', ownerId: 'u-viet', channel: 'email', createdAt: at(D(-3), '11:30'), slaDue: at(D(1), '11:30'), comments: [] },
    { id: 'TK-2026-0211', accountId: 'a-thanhcong', subject: 'Cấu hình ca làm việc cho xưởng 2', description: 'Xưởng 2 áp dụng 3 ca, cần cấu hình lịch làm việc.', priority: 'medium', status: 'resolved', ownerId: 'u-hang', channel: 'chat', createdAt: at(D(-6), '13:00'), slaDue: at(D(-4), '13:00'), comments: [{ at: at(D(-5), '10:00'), by: 'u-hang', text: 'Đã cấu hình và hướng dẫn quản đốc.' }] },
    { id: 'TK-2026-0209', accountId: 'a-vietuc', subject: 'Không nhận được email thông báo hoá đơn', description: 'Kế toán Việt Úc không nhận email thông báo hoá đơn tháng này.', priority: 'high', status: 'open', ownerId: 'u-viet', channel: 'phone', createdAt: at(D(0), '09:05'), slaDue: at(D(0), '17:05'), comments: [] },
    { id: 'TK-2026-0206', accountId: 'a-saomai', subject: 'Đào tạo bổ sung cho điều phối viên mới', description: 'Có 6 điều phối viên mới cần đào tạo sử dụng.', priority: 'low', status: 'closed', ownerId: 'u-hang', channel: 'email', createdAt: at(D(-12), '09:00'), slaDue: at(D(-9), '09:00'), comments: [] },
    { id: 'TK-2026-0203', accountId: 'a-tamduc', subject: 'Lỗi hiển thị lịch hẹn trên di động', description: 'Lịch hẹn không hiển thị đúng múi giờ trên ứng dụng di động.', priority: 'urgent', status: 'resolved', ownerId: 'u-viet', channel: 'portal', createdAt: at(D(-14), '08:00'), slaDue: at(D(-14), '12:00'), comments: [] },
  ];

  /* ---------- Activities ---------- */
  const activities: Activity[] = [
    { id: 'act-1', type: 'call', subject: 'Gọi lại xác nhận nhu cầu Nha khoa Kim Ngân', due: T, time: '10:00', done: false, ownerId: 'u-linh', related: { type: 'opportunity', id: 'o-kimngan' }, createdAt: D(-2) },
    { id: 'act-2', type: 'meeting', subject: 'Họp chốt điều khoản với ĐH Hòa Bình', due: D(-1), time: '14:00', done: true, ownerId: 'u-linh', related: { type: 'opportunity', id: 'o-hoabinh' }, createdAt: D(-6), outcome: 'Khách đồng ý tiến độ, chờ pháp chế duyệt hợp đồng.' },
    { id: 'act-3', type: 'task', subject: 'Soạn báo giá cho Nhà thuốc An Khang', due: D(-5), done: false, ownerId: 'u-bao', related: { type: 'opportunity', id: 'o-ankhang' }, createdAt: D(-9) },
    { id: 'act-4', type: 'meeting', subject: 'Khảo sát hiện trạng kho Hải Âu', due: D(-3), time: '09:00', done: true, ownerId: 'u-linh', related: { type: 'opportunity', id: 'o-haiau' }, createdAt: D(-8), outcome: '3 kho, 40 người dùng, cần tích hợp cân.' },
    { id: 'act-5', type: 'email', subject: 'Gửi tài liệu giới thiệu cho Gỗ Việt Xanh', due: T, done: false, ownerId: 'u-linh', related: { type: 'lead', id: 'l-goxanh' }, createdAt: T },
    { id: 'act-6', type: 'meeting', subject: 'Khảo sát hiện trạng nhà máy Thép Đại Việt', due: D(-12), time: '09:00', done: true, ownerId: 'u-son', related: { type: 'opportunity', id: 'o-thep' }, createdAt: D(-15), outcome: '2 nhà máy, 220 người dùng, cần tích hợp cân điện tử.' },
    { id: 'act-7', type: 'call', subject: 'Gọi Hưng Thịnh Land về công nợ', due: T, time: '16:30', done: false, ownerId: 'u-chau', related: { type: 'account', id: 'a-htland' }, createdAt: D(-1) },
    { id: 'act-8', type: 'meeting', subject: 'Duyệt kế hoạch Q1 với Bùi Quang Lợi', due: T, time: '09:30', done: false, ownerId: 'u-kim', createdAt: D(-3) },
    { id: 'act-9', type: 'meeting', subject: 'Họp giao ban tuần', due: T, time: '14:00', done: false, ownerId: 'u-kim', createdAt: D(-7) },
    { id: 'act-10', type: 'call', subject: 'Theo dõi phản hồi hợp đồng Phú Gia', due: D(1), time: '10:30', done: false, ownerId: 'u-bao', related: { type: 'opportunity', id: 'o-phugia' }, createdAt: D(-1) },
    { id: 'act-11', type: 'meeting', subject: 'Demo sản phẩm cho Trường Ánh Dương', due: D(2), time: '15:00', done: false, ownerId: 'u-bao', related: { type: 'opportunity', id: 'o-anhduong' }, createdAt: D(-4) },
    { id: 'act-12', type: 'call', subject: 'Gọi Cơ khí Toàn Thắng xác định quy mô', due: D(1), time: '09:00', done: false, ownerId: 'u-son', related: { type: 'lead', id: 'l-toanthang' }, createdAt: D(-1) },
    { id: 'act-13', type: 'task', subject: 'Chuẩn bị đề xuất Cảng Nam Việt', due: D(3), done: false, ownerId: 'u-son', related: { type: 'opportunity', id: 'o-namviet' }, createdAt: D(-2) },
    { id: 'act-14', type: 'note', subject: 'Minh Phát chưa có ngân sách quý này', due: D(-6), done: true, ownerId: 'u-son', related: { type: 'opportunity', id: 'o-minhphat' }, createdAt: D(-6) },
    { id: 'act-15', type: 'meeting', subject: 'Workshop quy trình với Dược Đông Dương', due: D(4), time: '13:30', done: false, ownerId: 'u-thuy', related: { type: 'opportunity', id: 'o-dongduong' }, createdAt: D(-2) },
    { id: 'act-16', type: 'call', subject: 'Chăm sóc sau go-live Sao Mai', due: D(5), time: '11:00', done: false, ownerId: 'u-linh', related: { type: 'account', id: 'a-saomai' }, createdAt: D(-1) },
  ];

  /* ---------- HRM: leave ---------- */
  const leaves: LeaveRequest[] = [
    { id: 'LV-2026-0091', employeeId: 'e-bao', type: 'annual', from: D(-2), to: D(-1), days: 2, reason: 'Việc gia đình', status: 'pending', approverId: 'e-son', createdAt: at(D(-4), '09:00') },
    { id: 'LV-2026-0090', employeeId: 'e-nam', type: 'sick', from: D(-6), to: D(-6), days: 1, reason: 'Ốm', status: 'approved', approverId: 'e-phong', createdAt: at(D(-6), '07:30'), decidedAt: at(D(-6), '08:10') },
    { id: 'LV-2026-0089', employeeId: 'e-trinh', type: 'annual', from: D(8), to: D(10), days: 3, reason: 'Du lịch cùng gia đình', status: 'pending', approverId: 'e-hang', createdAt: at(D(-1), '15:00') },
    { id: 'LV-2026-0088', employeeId: 'e-ha', type: 'personal', from: D(3), to: D(3), days: 1, reason: 'Làm thủ tục giấy tờ', status: 'pending', approverId: 'e-phong', createdAt: at(D(-1), '11:00') },
    { id: 'LV-2026-0087', employeeId: 'e-huy', type: 'annual', from: D(14), to: D(18), days: 5, reason: 'Nghỉ cuối năm', status: 'pending', approverId: 'e-quang', createdAt: at(D(-2), '10:00') },
    { id: 'LV-2026-0085', employeeId: 'e-viet', type: 'annual', from: D(-20), to: D(-19), days: 2, reason: 'Việc cá nhân', status: 'approved', approverId: 'e-hang', createdAt: at(D(-25), '10:00'), decidedAt: at(D(-24), '09:00') },
    { id: 'LV-2026-0083', employeeId: 'e-long', type: 'unpaid', from: D(-15), to: D(-13), days: 3, reason: 'Thi cuối kỳ', status: 'approved', approverId: 'e-phong', createdAt: at(D(-22), '10:00'), decidedAt: at(D(-21), '09:00') },
    { id: 'LV-2026-0081', employeeId: 'e-khoa', type: 'annual', from: D(-30), to: D(-29), days: 2, reason: 'Về quê', status: 'rejected', approverId: 'e-dung', createdAt: at(D(-35), '10:00'), decidedAt: at(D(-34), '09:00'), decisionNote: 'Nhân viên thử việc chưa có phép năm.' },
  ];

  /* ---------- Education ---------- */
  const programs: Program[] = [
    ['pg-it', 'CNTT', 'Công nghệ thông tin', 'Khoa Kỹ thuật', 120, 32_000_000],
    ['pg-ba', 'QTKD', 'Quản trị kinh doanh', 'Khoa Kinh tế', 100, 28_000_000],
    ['pg-ba-hq', 'QTKD-CLC', 'QTKD chất lượng cao', 'Khoa Kinh tế', 40, 45_000_000],
    ['pg-gd', 'TKĐH', 'Thiết kế đồ hoạ', 'Khoa Nghệ thuật', 60, 30_000_000],
    ['pg-en', 'NNA', 'Ngôn ngữ Anh', 'Khoa Ngoại ngữ', 80, 27_000_000],
    ['pg-mkt', 'MKT', 'Marketing', 'Khoa Kinh tế', 70, 29_000_000],
    ['pg-acc', 'KT', 'Kế toán', 'Khoa Kinh tế', 60, 26_000_000],
    ['pg-hos', 'QTKS', 'Quản trị khách sạn', 'Khoa Du lịch', 50, 30_000_000],
  ].map(([id, code, name, faculty, quota, tuition]) => ({ id, code, name, faculty, quota, tuition, duration: '3 năm', intake: 'Đợt 1/2027', active: true, description: `Chương trình ${name} hệ cao đẳng chính quy, ${String(faculty).toLowerCase()}.` } as Program));
  const counselors: Counselor[] = [{ userId: 'u-an', group: 'Nhóm ngành Kinh tế', capacity: 30 }, { userId: 'u-bhan', group: 'Nhóm ngành Kinh tế', capacity: 30 }, { userId: 'u-dminh', group: 'Nhóm ngành Kỹ thuật', capacity: 30 }, { userId: 'u-giang', group: 'Nhóm ngành Nghệ thuật & Ngoại ngữ', capacity: 20 }];
  type Q = [string, string, string, string, string, Inquiry['stage'], string | undefined, string, number?];
  const INQ: Q[] = [
    ['q-linh', 'Trần Khánh Linh', 'Biểu mẫu web', 'TP.HCM', 'pg-ba-hq', 'new', undefined, 'THPT Nguyễn Thị Minh Khai', 0],
    ['q-quan', 'Lê Minh Quân', 'Ngày hội tư vấn', 'Đồng Nai', 'pg-it', 'new', 'u-bhan', 'THPT Ngô Quyền', -1],
    ['q-mai', 'Võ Thị Mai', 'Email', 'Bình Dương', 'pg-gd', 'new', 'u-an', 'THPT Trịnh Hoài Đức', 0],
    ['q-huy', 'Phạm Quốc Huy', 'Ngày hội tư vấn', 'TP.HCM', 'pg-it', 'contacted', 'u-an', 'THPT Gia Định', -3],
    ['q-nhi', 'Đỗ Thảo Nhi', 'Biểu mẫu web', 'Long An', 'pg-en', 'contacted', 'u-bhan', 'THPT Tân An', -4],
    ['q-chau', 'Ngô Bảo Châu', 'Email', 'TP.HCM', 'pg-gd', 'advising', 'u-an', 'THPT Lê Quý Đôn', -6],
    ['q-bao', 'Hoàng Gia Bảo', 'Ngày hội tư vấn', 'Bình Dương', 'pg-ba', 'advising', 'u-bhan', 'THPT Bình Phú', -8],
    ['q-myanh', 'Trịnh Mỹ Anh', 'Biểu mẫu web', 'TP.HCM', 'pg-mkt', 'interested', 'u-an', 'THPT Marie Curie', -10],
    ['q-long', 'Bùi Đức Long', 'Ngày hội tư vấn', 'Tây Ninh', 'pg-it', 'interested', 'u-bhan', 'THPT Hoàng Lê Kha', -11],
    ['q-vy', 'Nguyễn Hà Vy', 'Biểu mẫu web', 'TP.HCM', 'pg-ba-hq', 'applied', 'u-an', 'THPT Bùi Thị Xuân', -20],
    ['q-kiet', 'Phan Tuấn Kiệt', 'Ngày hội tư vấn', 'TP.HCM', 'pg-it', 'applied', 'u-bhan', 'THPT Trần Phú', -18],
  ];
  const SN = ['Nguyễn Thanh Tâm', 'Lê Quỳnh Như', 'Phạm Gia Huy', 'Trần Ngọc Ánh', 'Võ Minh Khôi', 'Đặng Thu Uyên', 'Huỳnh Tấn Phát', 'Bùi Khánh Vy', 'Lý Hoàng Nam', 'Mai Phương Thảo', 'Tạ Quốc Bảo', 'Châu Ngọc Hân', 'Dương Thành Đạt', 'Hồ Bảo Trân', 'Kiều Minh Trí', 'Lâm Gia Hân', 'Ông Đức Thịnh', 'Phan Ngọc Diệp', 'Quách Tuấn Anh', 'Thái Mỹ Duyên', 'Văn Công Hậu', 'Vũ Hà My', 'Đoàn Nhật Minh', 'Giang Thảo Vy', 'Hà Quang Vinh', 'Khúc Bảo Ngọc', 'La Minh Hoàng', 'Mạc Thuỳ Linh', 'Nghiêm Đức Tài', 'Âu Yến Nhi'];
  const SCHOOLS = ['THPT Nguyễn Hữu Huân', 'THPT Lê Hồng Phong', 'THPT Nguyễn Du', 'THPT Phú Nhuận', 'THPT Thủ Đức', 'THPT Dĩ An', 'THPT Biên Hoà', 'THPT Châu Thành'];
  SN.forEach((name, i) => {
    const stage = (['new', 'new', 'contacted', 'contacted', 'advising', 'interested', 'applied', 'closed'] as const)[i % 8];
    INQ.push([`q-g${i + 1}`, name, pick(r, ['Biểu mẫu web', 'Ngày hội tư vấn', 'Email', 'Facebook', 'Giới thiệu'] as const), pick(r, ['TP.HCM', 'Bình Dương', 'Đồng Nai', 'Long An', 'Tây Ninh', 'Bà Rịa – Vũng Tàu'] as const), pick(r, programs.map((p) => p.id)), stage, stage === 'new' && i % 3 === 0 ? undefined : pick(r, ['u-an', 'u-bhan', 'u-dminh'] as const), pick(r, SCHOOLS), -int(r, 1, 40)]);
  });
  const inquiries: Inquiry[] = INQ.map(([id, name, source, city, programId, stage, counselorId, school, ago = 0], i) => ({
    id, code: `TQ-2027-${String(id === 'q-linh' ? 318 : 280 + i).padStart(4, '0')}`, name, email: `${slug(name).split('.').slice(-1)[0]}.${slug(name).split('.')[0]}${i}@gmail.com`.replace(/(\D)\d+@/, id === 'q-linh' ? '$1@' : '$&'),
    phone: `09${int(r, 0, 9)} ${int(r, 100, 999)} ${int(r, 100, 999)}`, school, gradYear: 2027, city, source, programId, interests: programId ? [programId] : [], stage, counselorId,
    createdAt: id === 'q-linh' ? at(T, '09:42') : at(D(ago), `${int(r, 8, 20)}:${String(int(r, 0, 59)).padStart(2, '0')}`),
    lastContactAt: stage !== 'new' ? at(D(Math.min(0, ago + int(r, 0, 3))), '10:00') : undefined, consent: true,
    guardian: { name: `${['Nguyễn', 'Trần', 'Lê', 'Phạm'][i % 4]} Văn ${['Hùng', 'Dũng', 'Thắng', 'Tài'][i % 4]}`, relation: i % 2 ? 'Bố' : 'Mẹ', phone: `09${int(r, 0, 9)} ${int(r, 100, 999)} ${int(r, 100, 999)}` },
    notes: id === 'q-linh' ? 'Quan tâm học bổng đầu vào. Dữ liệu thí sinh chỉ hiển thị cho tư vấn viên được giao.' : undefined,
    closeReason: stage === 'closed' ? 'Thí sinh chọn trường khác' : undefined,
  }));
  inquiries.find((q) => q.id === 'q-linh')!.email = 'khanhlinh.tran@gmail.com';
  const DOCS = (all: boolean, missingEnglish = false) => [
    { name: 'Học bạ THPT (bản sao)', required: true, received: all || r() > 0.3 },
    { name: 'CCCD (bản sao)', required: true, received: true },
    { name: 'Ảnh 3x4', required: true, received: all || r() > 0.2 },
    { name: 'Chứng chỉ tiếng Anh (nếu có)', required: false, received: !missingEnglish && r() > 0.5 },
  ];
  const applications: Application[] = inquiries.filter((q) => q.stage === 'applied').map((q, i) => {
    const docs = DOCS(q.id === 'q-vy', q.id === 'q-kiet');
    const complete = docs.filter((d) => d.required).every((d) => d.received);
    return {
      id: q.id === 'q-vy' ? 'APP-2027-0138' : q.id === 'q-kiet' ? 'APP-2027-0141' : `APP-2027-${String(120 + i).padStart(4, '0')}`,
      inquiryId: q.id, programId: q.programId!, status: complete ? (i % 3 === 0 ? 'under_review' : 'submitted') : 'missing_docs', docs,
      submittedAt: at(D(-int(r, 1, 15)), '10:00'), createdAt: at(D(-int(r, 16, 25)), '10:00'), intake: 'Đợt 1/2027',
    } as Application;
  });

  /* ---------- AI & communication ---------- */
  const messages: Message[] = [
    { id: 'MSG-2026-2218', channel: 'email', to: { name: 'Phòng Kế toán Việt Úc', email: `ketoan@${domainOf('a-vietuc')}` }, subject: 'Nhắc thanh toán INV-2026-0409', body: ['Kính gửi Phòng Kế toán,', 'SotaSync xin nhắc hoá đơn INV-2026-0409 đến hạn thanh toán.', 'Trân trọng.'], editedParagraphs: [], status: 'queued', related: { type: 'invoice', id: 'INV-2026-0409' }, createdBy: 'u-chau', createdAt: at(D(-1), '09:00'), aiGenerated: true, template: 'payment_reminder', reviewedBy: 'u-chau', verifiedBy: 'u-chau', queuedAt: at(D(-1), '09:12'), checks: [] },
    { id: 'MSG-2026-2217', channel: 'email', to: { name: 'Phạm Văn Toàn', email: `toan.pham@${domainOf('a-dongduong')}` }, subject: 'Báo giá BG-2026-0149 · Gia hạn và mở rộng CRM', body: ['Kính gửi anh Toàn,', 'Chúng tôi gửi kèm báo giá BG-2026-0149.', 'Trân trọng.'], editedParagraphs: [1], status: 'queued', related: { type: 'quote', id: 'BG-2026-0149' }, createdBy: 'u-thuy', createdAt: at(D(-5), '14:00'), aiGenerated: true, template: 'quote_send', reviewedBy: 'u-thuy', verifiedBy: 'u-thuy', queuedAt: at(D(-5), '14:30'), checks: [] },
    { id: 'MSG-2026-2216', channel: 'email', to: { name: 'Lê Hoài Nam', email: `nam.le@${domainOf('a-haiau')}` }, subject: 'Xác nhận lịch khảo sát kho', body: ['Chào anh Nam,', 'Xác nhận lịch khảo sát kho.', 'Trân trọng.'], editedParagraphs: [], status: 'failed', related: { type: 'opportunity', id: 'o-haiau' }, createdBy: 'u-linh', createdAt: at(D(-4), '16:00'), aiGenerated: true, template: 'follow_up', reviewedBy: 'u-linh', verifiedBy: 'u-linh', queuedAt: at(D(-4), '16:05'), checks: [] },
  ];
  const suggestions: AiSuggestion[] = [
    { id: 'sg-1', kind: 'follow_up', title: 'Báo giá BG-2026-0142 chờ duyệt 1 ngày', detail: 'Duyệt sớm để Sales gửi khách trước hạn hiệu lực.', related: { type: 'quote', id: 'BG-2026-0142' }, status: 'open', createdAt: at(T, '08:00'), confidence: 'high', source: 'Quy tắc: báo giá chờ duyệt > 24 giờ' },
    { id: 'sg-2', kind: 'reminder', title: '3 hoá đơn của Hưng Thịnh Land quá hạn', detail: 'Soạn thư nhắc theo mẫu đã duyệt và gửi sau khi kế toán xem lại.', related: { type: 'account', id: 'a-htland' }, status: 'open', createdAt: at(T, '08:00'), confidence: 'high', source: 'Dựa trên 3 hoá đơn và lịch sử thanh toán 6 tháng' },
    { id: 'sg-3', kind: 'risk', title: 'Minh Phát chưa có hoạt động 6 ngày', detail: 'Cơ hội 1,4 tỷ có nguy cơ nguội. Đề xuất gọi lại trong tuần.', related: { type: 'opportunity', id: 'o-minhphat' }, status: 'open', createdAt: at(D(-1), '08:00'), confidence: 'medium', source: 'Quy tắc: không có hoạt động > 5 ngày' },
    { id: 'sg-4', kind: 'assignment', title: 'Phân công Trần Khánh Linh cho Nguyễn An', detail: 'Nhóm ngành Kinh tế, Nguyễn An đang phụ trách ít thí sinh hơn.', related: { type: 'inquiry', id: 'q-linh' }, status: 'open', createdAt: at(T, '09:45'), confidence: 'medium', source: 'Quy tắc phân công theo khối lượng' },
    { id: 'sg-5', kind: 'summary', title: 'Tóm tắt Customer 360 · Thép Đại Việt', detail: 'Khách chiến lược, 1 báo giá chờ duyệt 3,2 tỷ, không có công nợ quá hạn, 0 ticket mở.', related: { type: 'account', id: 'a-thep' }, status: 'open', createdAt: at(T, '08:00'), confidence: 'high', source: 'Tổng hợp từ CRM và ERP' },
  ];
  const automations: AutomationRule[] = [
    { id: 'au-1', name: 'Nhắc báo giá chưa phản hồi', trigger: 'Báo giá đã gửi', condition: 'Khách chưa phản hồi sau 3 ngày', action: 'AI soạn email nhắc, Sales xem lại trước khi gửi', enabled: true, requiresApproval: true, module: 'erp' },
    { id: 'au-2', name: 'Cảnh báo cơ hội nguội', trigger: 'Hằng ngày 08:00', condition: 'Cơ hội không có hoạt động > 5 ngày', action: 'Tạo gợi ý trên Trang cá nhân của người phụ trách', enabled: true, requiresApproval: false, module: 'crm' },
    { id: 'au-3', name: 'Nhắc công nợ quá hạn', trigger: 'Hoá đơn quá hạn', condition: 'Quá hạn > 7 ngày', action: 'AI soạn thư nhắc, Kế toán duyệt trước khi gửi', enabled: true, requiresApproval: true, module: 'erp' },
    { id: 'au-4', name: 'Gợi ý phân công thắc mắc', trigger: 'Thắc mắc mới', condition: 'Chưa phân công sau 2 giờ', action: 'Gợi ý tư vấn viên theo nhóm ngành và khối lượng', enabled: true, requiresApproval: true, module: 'edu' },
    { id: 'au-5', name: 'Nhắc bổ sung giấy tờ', trigger: 'Hồ sơ thiếu giấy tờ', condition: 'Sau 3 ngày chưa bổ sung', action: 'AI soạn email nhắc, tư vấn viên duyệt trước khi gửi', enabled: false, requiresApproval: true, module: 'edu' },
    { id: 'au-6', name: 'Thông báo đơn nghỉ chờ duyệt', trigger: 'Đơn nghỉ mới', condition: 'Chưa duyệt sau 24 giờ', action: 'Nhắc quản lý trực tiếp', enabled: true, requiresApproval: false, module: 'hrm' },
  ];

  /* ---------- Notifications & audit ---------- */
  const notifications: Notification[] = [
    { id: 'n-1', at: at(D(-1), '09:30'), title: 'Báo giá chờ bạn duyệt', body: 'Nguyễn Ngọc Sơn gửi duyệt BG-2026-0142 · 3,2 tỷ ₫', link: '/app/erp/approvals/AP-0142', read: false, kind: 'approval', userId: 'u-kim' },
    { id: 'n-2', at: at(T, '07:45'), title: 'Ticket ưu tiên cao', body: 'TK-2026-0218 · Vận tải Sao Mai · SLA còn 8 giờ', link: '/app/erp/tickets/TK-2026-0218', read: false, kind: 'task' },
    { id: 'n-3', at: at(T, '09:42'), title: 'Thắc mắc mới chưa phân công', body: 'Trần Khánh Linh · QTKD chất lượng cao', link: '/app/edu/inquiries/q-linh', read: false, kind: 'task' },
    { id: 'n-4', at: at(D(-1), '15:00'), title: 'Đơn nghỉ phép chờ duyệt', body: 'Hồ Ngọc Trinh · 3 ngày', link: '/app/hrm/leave', read: true, kind: 'approval' },
    { id: 'n-5', at: at(D(-4), '16:06'), title: 'Gửi email không thành công', body: 'MSG-2026-2216 tới Logistics Hải Âu bị máy chủ thư từ chối', link: '/app/ai/queue', read: false, kind: 'ai' },
  ];
  const audit: AuditEvent[] = [
    { id: 'au-e1', at: at(D(-8), '16:10'), actorId: 'u-son', action: 'Tạo báo giá', entity: 'quote', refId: 'BG-2026-0142' },
    { id: 'au-e2', at: at(D(-1), '09:30'), actorId: 'u-son', action: 'Gửi duyệt báo giá', entity: 'quote', refId: 'BG-2026-0142', detail: 'Chiết khấu thuê bao 15% vượt chính sách 10%' },
    { id: 'au-e3', at: at(D(-9), '15:02'), actorId: 'u-kim', action: 'Yêu cầu sửa báo giá', entity: 'quote', refId: 'BG-2026-0139' },
    { id: 'au-e4', at: at(D(-3), '09:20'), actorId: 'u-chau', action: 'Ghi nhận thanh toán 40.000.000 ₫', entity: 'invoice', refId: 'INV-2026-0402' },
    { id: 'au-e5', at: at(D(-4), '16:06'), actorId: 'system', action: 'Máy chủ thư từ chối MSG-2026-2216', entity: 'message', refId: 'MSG-2026-2216' },
    { id: 'au-e6', at: at(D(-5), '14:30'), actorId: 'u-thuy', action: 'Xác nhận gửi email', entity: 'message', refId: 'MSG-2026-2217' },
    { id: 'au-e7', at: at(T, '09:42'), actorId: 'system', action: 'Tạo thắc mắc từ biểu mẫu web', entity: 'inquiry', refId: 'q-linh' },
    { id: 'au-e8', at: at(D(-2), '10:00'), actorId: 'u-phong', action: 'Mời người dùng Lại Hương Giang', entity: 'user', refId: 'u-giang' },
  ];
  const integrations: Integration[] = [
    { id: 'in-email', name: 'Máy chủ email (SMTP / API)', category: 'email', status: 'not_connected', description: 'Gửi email từ SotaSync bằng tên miền của doanh nghiệp. Email chỉ được gửi sau khi kết nối và xác minh tên miền.' },
    { id: 'in-google', name: 'Google Workspace', category: 'identity', status: 'not_connected', description: 'Đăng nhập một lần và đồng bộ lịch.' },
    { id: 'in-m365', name: 'Microsoft 365', category: 'calendar', status: 'not_connected', description: 'Đồng bộ lịch họp và danh bạ Outlook.' },
    { id: 'in-zalo', name: 'Zalo OA', category: 'messaging', status: 'not_connected', description: 'Nhắn tin chăm sóc khách hàng qua Zalo Official Account.' },
    { id: 'in-misa', name: 'Phần mềm kế toán', category: 'accounting', status: 'not_connected', description: 'Đồng bộ hoá đơn và thanh toán với phần mềm kế toán.' },
    { id: 'in-drive', name: 'Lưu trữ tài liệu', category: 'storage', status: 'not_connected', description: 'Lưu file đính kèm báo giá và hồ sơ vào kho tài liệu của doanh nghiệp.' },
  ];

  for (const o of orders) o.total = quoteTotals(quotes.find((q) => q.id === o.quoteId)!).total;
  for (const a of approvals) a.amount = quoteTotals(quotes.find((q) => q.id === a.refId)!).total;

  return {
    version: DB_VERSION, seededOn: T, currentUserId: 'u-kim', workspace: 'business',
    tenant: { name: 'Công ty CP Công nghệ Sao Việt', legalName: 'Công ty Cổ phần Công nghệ Sao Việt', taxCode: '0109876543', address: 'Tầng 9, 18 Phạm Hùng, Nam Từ Liêm, Hà Nội', phone: '024 3 999 8888', email: 'lienhe@saoviet.vn', timezone: 'Asia/Ho_Chi_Minh', currency: 'VND', locale: 'vi', fiscalYearStart: '01-01', industry: 'Dịch vụ công nghệ' },
    eduTenant: { name: 'Trường Cao đẳng Sao Việt', legalName: 'Trường Cao đẳng Sao Việt', taxCode: '0312345678', address: '120 Nguyễn Văn Trỗi, Phú Nhuận, TP.HCM', phone: '028 3 888 7777', email: 'tuyensinh@cdsaoviet.edu.vn', timezone: 'Asia/Ho_Chi_Minh', currency: 'VND', locale: 'vi', fiscalYearStart: '09-01', industry: 'Giáo dục' },
    preferences: { density: 'comfortable', emailDigest: true, notifyApprovals: true, notifyMentions: true, landingModule: 'home' },
    roles, users, notifications, audit, integrations, leads, accounts, contacts, opportunities, activities, products, quotes, approvals, orders, invoices, payments, tickets,
    departments, positions, employees, leaves, programs, inquiries, applications, counselors, messages, suggestions, automations,
    policy: {
      contractRule: 'above_threshold', contractThreshold: 50_000_000,
      sla: { urgent: { response: 1, resolve: 4 }, high: { response: 2, resolve: 8 }, medium: { response: 8, resolve: 48 }, low: { response: 24, resolve: 72 } },
      businessHours: { start: '08:00', end: '17:30', workdays: [1, 2, 3, 4, 5] }, pauseWhenWaiting: true,
    },
    aiSettings: { tone: 'formal', language: 'vi', signature: 'Trân trọng,\n{tên người gửi}\n{chức danh} · {công ty}', requireReview: true, allowedDomainsOnly: true, dataScopes: { crm: true, erp: true, hrm: false, edu: true } },
    suppressions: [
      { email: `ketoan.cu@${domainOf('a-saomai')}`, reason: 'bounce', note: 'Hộp thư không tồn tại (người nhận đã nghỉ việc)', at: at(D(-20), '09:12'), by: 'u-chau' },
      { email: `marketing@${domainOf('a-dongduong')}`, reason: 'unsubscribe', note: 'Khách yêu cầu ngừng nhận email giới thiệu', at: at(D(-9), '15:40'), by: 'u-son' },
    ],
    apiKeys: [
      { id: 'key-1', name: 'Đồng bộ kế toán nội bộ', prefix: 'ss_demo_', last4: '7Q2k', scopes: ['erp.read'], createdBy: 'u-kim', createdAt: at(D(-30), '10:00'), lastUsedAt: at(D(-1), '23:00') },
      { id: 'key-2', name: 'Báo cáo BI (đã thay)', prefix: 'ss_demo_', last4: 'b81Z', scopes: ['crm.read', 'erp.read'], createdBy: 'u-kim', createdAt: at(D(-90), '14:00'), revokedAt: at(D(-31), '09:00'), revokedBy: 'u-kim' },
    ],
    webhooks: [],
    aiRuns: [
      { id: 'RUN-2026-0412', automationId: 'au-1', title: 'Nhắc báo giá BG-2026-0149 chưa phản hồi', trigger: 'Báo giá đã gửi · khách chưa phản hồi sau 3 ngày', requestedBy: 'u-thuy', createdAt: at(D(0), '08:00'), updatedAt: at(D(0), '08:02'), status: 'waiting_approval', related: { type: 'quote', id: 'BG-2026-0149' },
        steps: [{ name: 'Đọc báo giá và lịch sử trao đổi', status: 'done' }, { name: 'Soạn email nhắc theo mẫu đã duyệt', status: 'done', detail: 'Bản nháp tiếng Việt, giọng trang trọng' }, { name: 'Đưa email vào hàng đợi gửi', status: 'waiting', sensitive: true, detail: 'Gửi tới khách hàng bên ngoài — cần người duyệt' }] },
      { id: 'RUN-2026-0411', automationId: 'au-3', title: 'Nhắc công nợ INV-2026-0402 quá hạn', trigger: 'Hoá đơn quá hạn > 7 ngày', requestedBy: 'u-chau', createdAt: at(D(-1), '08:00'), updatedAt: at(D(-1), '09:10'), status: 'completed', related: { type: 'invoice', id: 'INV-2026-0402' },
        steps: [{ name: 'Đọc hoá đơn và lịch sử thanh toán', status: 'done' }, { name: 'Soạn thư nhắc công nợ', status: 'done' }, { name: 'Đưa thư vào hàng đợi gửi', status: 'done', sensitive: true, decidedBy: 'u-chau', decidedAt: at(D(-1), '09:10'), detail: 'Đã vào hàng đợi — chưa có xác nhận giao nhận' }] },
      { id: 'RUN-2026-0410', automationId: 'au-2', title: 'Rà soát cơ hội không có hoạt động', trigger: 'Hằng ngày 08:00', requestedBy: 'u-son', createdAt: at(D(-1), '08:00'), updatedAt: at(D(-1), '08:01'), status: 'failed', error: 'Hết thời gian chờ khi đọc dữ liệu CRM. Chưa có bước nào thay đổi dữ liệu.',
        steps: [{ name: 'Đọc danh sách cơ hội đang mở', status: 'failed', detail: 'Hết thời gian chờ' }, { name: 'Tạo gợi ý cho người phụ trách', status: 'skipped' }] },
      { id: 'RUN-2026-0409', automationId: 'au-4', title: 'Gợi ý phân công thắc mắc mới', trigger: 'Thắc mắc chưa phân công sau 2 giờ', requestedBy: 'u-kim', createdAt: at(D(-2), '14:00'), updatedAt: at(D(-2), '14:20'), status: 'cancelled', related: { type: 'inquiry', id: 'q-linh' },
        steps: [{ name: 'Đọc thắc mắc và nhóm ngành', status: 'done' }, { name: 'Phân công tư vấn viên', status: 'rejected', sensitive: true, decidedBy: 'u-kim', decidedAt: at(D(-2), '14:20'), note: 'Đã phân công thủ công' }] },
    ],
    counters: { run: 412, key: 2, hook: 0, quote: 151, order: 56, invoice: 430, payment: 304, ticket: 218, lead: 0, account: 0, contact: 0, opp: 0, activity: 16, msg: 2218, leave: 91, emp: employees.length, inquiry: 330, app: 142, approval: 0, product: 0, user: 0, role: 0, audit: 8, notif: 5, sg: 5 },
  };
}
