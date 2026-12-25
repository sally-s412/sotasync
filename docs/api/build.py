"""Build docs/api/index.html from packages/contracts/openapi/*.yaml.

Run from the repo root:  python3 docs/api/build.py
"""
import glob, json, os, re, yaml

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
SPEC = os.path.join(ROOT, 'packages/contracts/openapi')
METHODS = ('get', 'post', 'patch', 'put', 'delete')

VI = {
 'registerAccount': 'Đăng ký tài khoản', 'loginAccount': 'Đăng nhập bằng email và mật khẩu', 'logoutAccount': 'Đăng xuất, thu hồi phiên hiện tại',
 'listWorkspaces': 'Các workspace mà tài khoản đang là thành viên', 'createWorkspace': 'Tạo workspace: tổ chức đầu tiên trên Vercel, hoặc khi bật ALLOW_WORKSPACE_CREATION',
 'selectWorkspace': 'Chọn workspace, nhận phiên gắn với workspace đó', 'listWorkspaceMembers': 'Danh sách thành viên (owner/admin)',
 'setWorkspaceMember': 'Thêm hoặc đổi vai trò một tài khoản đã đăng ký (owner/admin)', 'setWorkspaceModules': 'Bật/tắt phân hệ của workspace',
 'getWorkspaceSettings': 'Cài đặt kiểm soát của workspace', 'updateWorkspaceSettings': 'Đổi cài đặt kiểm soát (có ghi audit)',
 'getMe': 'Người dùng hiện tại, vai trò và danh sách quyền',
 'listCustomers': 'Danh sách khách hàng', 'createCustomer': 'Tạo khách hàng', 'getCustomer': 'Chi tiết khách hàng (đầu trang 360)', 'updateCustomer': 'Sửa khách hàng',
 'listLeads': 'Danh sách khách hàng tiềm năng', 'createLead': 'Tạo khách hàng tiềm năng', 'getLead': 'Chi tiết khách hàng tiềm năng',
 'updateLead': 'Sửa (không cho khi đã chuyển đổi hoặc đã loại)', 'qualifyLead': 'Đánh giá đạt: new → qualified',
 'disqualifyLead': 'Loại (bắt buộc lý do)', 'convertLead': 'Chuyển đổi thành khách hàng, có thể kèm cơ hội',
 'listOpportunitys': 'Danh sách cơ hội', 'createOpportunity': 'Tạo cơ hội', 'getOpportunity': 'Chi tiết cơ hội', 'updateOpportunity': 'Sửa cơ hội, đổi giai đoạn, thắng/thua',
 'listActivitys': 'Danh sách hoạt động, lịch hẹn, nhiệm vụ', 'createActivity': 'Tạo hoạt động', 'getActivity': 'Chi tiết hoạt động', 'updateActivity': 'Sửa hoạt động, đánh dấu xong/huỷ',
 'listContacts': 'Danh sách người liên hệ', 'createContact': 'Tạo người liên hệ', 'getContact': 'Chi tiết người liên hệ', 'updateContact': 'Sửa người liên hệ',
 'getCustomerTimeline': 'Lịch sử CRM của khách hàng, mới nhất trước',
 'listProducts': 'Danh mục sản phẩm & dịch vụ', 'createProduct': 'Tạo sản phẩm', 'getProduct': 'Chi tiết sản phẩm', 'updateProduct': 'Sửa sản phẩm, ngừng bán',
 'listQuotations': 'Danh sách báo giá', 'createQuotation': 'Tạo báo giá nháp', 'getQuotation': 'Chi tiết báo giá: dòng, tổng, lịch sử',
 'updateQuotation': 'Sửa báo giá nháp hoặc đang được yêu cầu sửa', 'submitQuotation': 'Gửi duyệt', 'approveQuotation': 'Duyệt (người duyệt khác người lập)',
 'requestQuotationChanges': 'Yêu cầu sửa (bắt buộc lý do)', 'markQuotationSent': 'Ghi nhận đã gửi báo giá cho khách',
 'recordQuotationResponse': 'Ghi nhận khách chấp nhận/từ chối, kèm bằng chứng', 'verifyQuotationResponse': 'Xác minh bằng chứng chấp nhận (người thứ hai)',
 'expireQuotation': 'Ghi nhận báo giá hết hạn', 'recordQuotationContract': 'Ghi nhận hợp đồng cho báo giá đã chấp nhận',
 'createSalesOrderFromQuotation': 'Tạo đơn hàng nháp từ báo giá đã chấp nhận', 'listSalesOrders': 'Danh sách đơn hàng', 'getSalesOrder': 'Chi tiết đơn hàng',
 'listInvoices': 'Danh sách hoá đơn (công nợ)', 'createInvoice': 'Lập hoá đơn theo đơn hàng', 'getInvoice': 'Chi tiết hoá đơn và các khoản thanh toán',
 'cancelInvoice': 'Huỷ hoá đơn chưa có thanh toán', 'recordPayment': 'Ghi nhận thanh toán đã xác nhận', 'reversePayment': 'Đảo thanh toán bằng bút toán âm (giữ bản gốc)',
 'listTickets': 'Danh sách yêu cầu hỗ trợ', 'createTicket': 'Tạo yêu cầu hỗ trợ', 'getTicket': 'Chi tiết yêu cầu, dòng thời gian và SLA',
 'ticketAction': 'Thao tác: reply (có thể kèm email), note, transition, assign, reprioritize', 'getSlaPolicy': 'Mức SLA theo ưu tiên', 'updateSlaPolicy': 'Đổi mức SLA',
 'listEmails': 'Danh sách email (lọc theo trạng thái, bản ghi liên quan)', 'sendEmail': 'Gửi email: ghi vào hàng đợi và gửi ngay',
 'getEmail': 'Chi tiết email và trạng thái gửi', 'retryEmail': 'Gửi lại email lỗi', 'getEmailSettings': 'Đã cấu hình nhà cung cấp chưa (không trả khoá)',
 'listSuppressions': 'Danh sách địa chỉ bị chặn', 'addSuppression': 'Chặn một địa chỉ', 'liftSuppression': 'Bỏ chặn (giữ lịch sử)',
 'getAiSettings': 'Cài đặt AI của workspace', 'updateAiSettings': 'Bật/tắt AI, hạn mức lượt/ngày', 'listAiRuns': 'Các lượt chạy AI',
 'startAiRun': 'Bắt đầu lượt AI: tóm tắt, soạn email, gợi ý bước tiếp', 'getAiRun': 'Chi tiết lượt chạy và các lần gọi công cụ', 'cancelAiRun': 'Huỷ lượt chạy',
 'aiRunCallback': 'Dịch vụ AI gửi kết quả về (ký HMAC)', 'callAiTool': 'Dịch vụ AI gọi công cụ đọc dữ liệu (token công cụ + uỷ quyền theo lượt)',
 'listAiApprovals': 'Email do AI đề xuất đang chờ duyệt', 'approveAiAction': 'Duyệt và gửi (có thể sửa trước)', 'rejectAiAction': 'Từ chối (bắt buộc lý do)',
 'listApiKeys': 'Danh sách khoá API', 'createApiKey': 'Tạo khoá API (bí mật chỉ hiện một lần)', 'revokeApiKey': 'Thu hồi khoá',
 'listWebhooks': 'Danh sách webhook', 'createWebhook': 'Tạo webhook (bí mật ký chỉ hiện một lần)', 'updateWebhook': 'Sửa, bật/tắt webhook',
 'testWebhook': 'Gửi thử một sự kiện', 'listWebhookDeliveries': 'Lịch sử gửi của webhook', 'retryWebhookDelivery': 'Gửi lại một lần gửi lỗi',
 'getJobsOverview': 'Tình trạng tác vụ nền: hàng đợi email, webhook, AI', 'getDashboard': 'Số liệu tổng quan theo quyền của người xem',
}
# Contract operations with no route in apps/api yet.
NOT_BUILT: set = set()

GROUPS = [
 ('nen-tang', 'Đăng nhập & workspace', 'Tài khoản, phiên, workspace, thành viên, phân hệ, cài đặt.'),
 ('crm', 'CRM', 'Khách hàng, khách hàng tiềm năng, cơ hội, hoạt động.'),
 ('san-pham', 'Sản phẩm', 'Danh mục sản phẩm và dịch vụ.'),
 ('bao-gia', 'Báo giá & đơn hàng', 'Lập, duyệt, gửi, phản hồi của khách, xác minh, hợp đồng, đơn hàng.'),
 ('hoa-don', 'Hoá đơn & thanh toán', 'Hoá đơn theo đơn hàng, thanh toán, đảo thanh toán.'),
 ('cskh', 'Chăm sóc khách hàng', 'Yêu cầu hỗ trợ và SLA.'),
 ('email', 'Email', 'Hàng đợi gửi và danh sách chặn.'),
 ('ai', 'AI', 'Phía nền tảng: lượt chạy, công cụ, callback, duyệt email.'),
 ('tich-hop', 'Tích hợp', 'Khoá API, webhook, tác vụ nền.'),
 ('dashboard', 'Dashboard', 'Số liệu tổng quan.'),
 ('nhan-su', 'Nhân sự', 'Nhân viên, phòng ban, chấm công, nghỉ phép (phân hệ hrm).'),
 ('he-thong', 'Hệ thống', 'Kiểm tra sức khoẻ và tác vụ định kỳ.'),
]
def group_of(path):
    p = path.split('/')[1].split(':')[0].split('{')[0]
    return {'auth': 'nen-tang', 'workspaces': 'nen-tang', 'invitations': 'nen-tang', 'notifications': 'nen-tang', 'imports': 'nen-tang', 'comments': 'nen-tang', 'workspace-settings': 'nen-tang', 'me': 'nen-tang',
            'customers': 'crm', 'leads': 'crm', 'opportunities': 'crm', 'activities': 'crm', 'contacts': 'crm',
            'products': 'san-pham', 'quotations': 'bao-gia', 'sales-orders': 'bao-gia', 'invoices': 'hoa-don', 'payments': 'hoa-don',
            'tickets': 'cskh', 'care': 'cskh', 'emails': 'email', 'email': 'email', 'ai': 'ai', 'integrations': 'tich-hop',
            'dashboard': 'dashboard', 'hr': 'nhan-su'}.get(p, 'he-thong')

schemas, ops = {}, []

def key_for(ref, cur):
    f, _, frag = ref.partition('#')
    f = os.path.basename(f) if f else cur
    return f, frag

def load(f):
    return yaml.safe_load(open(os.path.join(SPEC, f)))
DOCS = {os.path.basename(f): yaml.safe_load(open(f)) for f in glob.glob(os.path.join(SPEC, '*.yaml'))}

def resolve(node, cur, inline=False):
    """Inline parameters/responses refs; keep schema refs as {'$ref': 'file#Name'}."""
    if isinstance(node, list):
        return [resolve(x, cur) for x in node]
    if not isinstance(node, dict):
        return node
    if '$ref' in node:
        f, frag = key_for(node['$ref'], cur)
        parts = frag.strip('/').split('/')
        if parts[:2] == ['components', 'schemas']:
            k = f + '#' + parts[2]
            if k not in schemas:
                schemas[k] = None
                schemas[k] = resolve(DOCS[f]['components']['schemas'][parts[2]], f)
            return {'$ref': k}
        target = DOCS[f]
        for p in parts:
            target = target[p]
        return resolve(target, f)
    return {k: resolve(v, cur) for k, v in node.items() if k not in ('examples', 'example') and (not k.startswith('x-') or k == 'x-kimkim-permission')}

rbac = open(os.path.join(ROOT, 'apps/api/src/platform/rbac.ts')).read()
sets = {m[0]: m[1] for m in re.findall(r"const (\w+) = \[([^\]]*)\]", rbac)}
roles = {}
for role, body in re.findall(r"^  (\w+): \[(.*)\],$", rbac, re.M):
    perms = []
    for item in [x.strip() for x in body.split(',') if x.strip()]:
        perms += re.findall(r"'([^']+)'", sets[item[3:]]) if item.startswith('...') else re.findall(r"'([^']+)'", item)
    roles[role] = sorted(set(perms))
for role, name in re.findall(r"^  (\w+): ([A-Z]+),$", rbac, re.M):
    roles[role] = sorted(set(re.findall(r"'([^']+)'", sets[name])))
if False:
    roles['viewer'] = sorted(set(re.findall(r"'([^']+)'", sets.get('READ', ''))))

for f, d in sorted(DOCS.items()):
    for path, item in (d.get('paths') or {}).items():
        shared = item.get('parameters', [])
        for m, o in item.items():
            if m not in METHODS:
                continue
            o = resolve(o, f)
            params = [p for p in resolve(shared, f) + o.get('parameters', [])]
            body = None
            if o.get('requestBody'):
                c = o['requestBody'].get('content', {})
                body = next(iter(c.values()), {}).get('schema')
            resps = []
            for code, r in (o.get('responses') or {}).items():
                c = (r.get('content') or {})
                resps.append({'code': str(code), 'desc': r.get('description', ''), 'schema': next(iter(c.values()), {}).get('schema') if c else None})
            ops.append({'g': group_of(path), 'm': m.upper(), 'p': path, 'id': o.get('operationId'), 'vi': VI.get(o.get('operationId'), ''),
                        'en': o.get('summary', ''), 'desc': o.get('description', ''), 'perm': o.get('x-kimkim-permission', ''),
                        'built': o.get('operationId') not in NOT_BUILT, 'file': f,
                        'params': [{'n': p.get('name'), 'in': p.get('in'), 'req': bool(p.get('required')), 'd': p.get('description', ''), 's': p.get('schema')} for p in params],
                        'body': body, 'resps': resps})

extra = [
 ('GET', '/auth/sso/providers', 'Các nhà cung cấp đăng nhập một lần đang bật (Google, Microsoft)', '', 'nen-tang', 'Không cần đăng nhập. Chỉ liệt kê nhà cung cấp đã cấu hình GOOGLE_* / MICROSOFT_* CLIENT_ID và CLIENT_SECRET.'),
 ('GET', '/auth/sso/{provider}/start', 'Bắt đầu đăng nhập với Google hoặc Microsoft (chuyển hướng)', '', 'nen-tang', 'Trình duyệt mở trực tiếp; trả 302 tới trang đăng nhập của nhà cung cấp (OIDC, PKCE S256, state, nonce).'),
 ('GET', '/auth/sso/{provider}/callback', 'Nhà cung cấp quay về sau khi đăng nhập (chuyển hướng)', '', 'nen-tang', 'Đổi code lấy ID token, yêu cầu email đã xác minh, tìm / liên kết / tạo tài khoản, rồi 302 về /auth/callback?code=… (mã dùng một lần).'),
 ('POST', '/auth/sso/exchange', 'Đổi mã dùng một lần lấy phiên đăng nhập', '', 'nen-tang', 'Body {"code"}. Lỗi: SSO_CODE_INVALID, SSO_EMAIL_UNVERIFIED (403), SSO_FAILED. Không tạo hay tham gia workspace.'),
 ('GET', '/healthz', 'Tiến trình đang chạy', '', 'he-thong', 'Không cần đăng nhập. Trả 200 khi hàm chạy được.'),
 ('GET', '/readyz', 'Kết nối được cơ sở dữ liệu', '', 'he-thong', 'Không cần đăng nhập. Chạy SELECT 1; 503 khi DB không sẵn sàng.'),
 ('GET', '/docs', 'Swagger UI của API (có nút Try it out)', '', 'he-thong', 'Không cần đăng nhập. Tắt bằng API_DOCS=off.'),
 ('GET', '/openapi.json', 'Tài liệu OpenAPI 3.1 của API', '', 'he-thong', 'Không cần đăng nhập. Tắt bằng API_DOCS=off.'),
 ('GET', '/internal/cron/email', 'Gửi các email đến hạn thử lại', 'CRON_SECRET', 'he-thong', 'Chỉ dành cho Vercel Cron: Authorization: Bearer <CRON_SECRET>.'),
 ('GET', '/internal/cron/webhooks', 'Gửi các webhook đến hạn thử lại', 'CRON_SECRET', 'he-thong', 'Chỉ dành cho Vercel Cron: Authorization: Bearer <CRON_SECRET>.'),
]
for m, p, vi, perm, g, desc in extra:
    ops.append({'g': g, 'm': m, 'p': p, 'id': '', 'vi': vi, 'en': '', 'desc': desc, 'perm': perm, 'built': True, 'file': '', 'params': [], 'body': None, 'resps': [], 'nospec': True})

order = [g[0] for g in GROUPS]
ops.sort(key=lambda o: (order.index(o['g']), o['p'].split('/')[1], o['p'].count('/'), o['p'], METHODS.index(o['m'].lower())))
data = {'groups': [{'id': a, 'name': b, 'lede': c} for a, b, c in GROUPS], 'ops': ops, 'schemas': schemas, 'roles': roles}
blob = json.dumps(data, ensure_ascii=False, separators=(',', ':')).replace('</', '<\\/')
tpl = open(os.path.join(os.path.dirname(__file__), 'template.html'), encoding='utf-8').read()
open(os.path.join(os.path.dirname(__file__), 'index.html'), 'w', encoding='utf-8').write(tpl.replace('/*DATA*/null', blob))
print(len(ops), 'operations,', sum(o['built'] for o in ops), 'built,', len(schemas), 'schemas,', len(blob) // 1024, 'KB')
