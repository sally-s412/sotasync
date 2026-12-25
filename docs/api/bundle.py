"""Bundle packages/contracts/openapi/*.yaml into one OpenAPI 3.1 file for Swagger UI / SwaggerHub,
and write docs/api/swagger.html (Swagger UI with the bundle inlined).

Run from the repo root:  python3 docs/api/bundle.py
"""
import json, os, runpy

HERE = os.path.dirname(os.path.abspath(__file__))
B = runpy.run_path(os.path.join(HERE, 'build.py'))  # also refreshes index.html
DOCS, VI, NOT_BUILT, GROUPS, group_of = B['DOCS'], B['VI'], B['NOT_BUILT'], B['GROUPS'], B['group_of']
GNAME = {g[0]: g[1] for g in GROUPS}

owners = {}
for f, d in DOCS.items():
    for n in ((d.get('components') or {}).get('schemas') or {}):
        owners.setdefault(n, set()).add(f)
def sname(f, n):
    return n if len(owners[n]) == 1 else f.split('.')[0].replace('-', '_') + '_' + n

schemas = {}
def fix(node, cur):
    if isinstance(node, list):
        return [fix(x, cur) for x in node]
    if not isinstance(node, dict):
        return node
    if '$ref' in node:
        ref = node['$ref']; fp, _, frag = ref.partition('#')
        f = os.path.basename(fp) if fp else cur
        parts = frag.strip('/').split('/')
        if parts[:2] == ['components', 'schemas']:
            n = sname(f, parts[2])
            if n not in schemas:
                schemas[n] = None
                schemas[n] = fix(DOCS[f]['components']['schemas'][parts[2]], f)
            return {'$ref': '#/components/schemas/' + n}
        t = DOCS[f]
        for p in parts:
            t = t[p]
        return fix(t, f)
    return {k: fix(v, cur) for k, v in node.items() if k not in ('examples', 'example')}

paths, used = {}, set()
for f, d in sorted(DOCS.items()):
    for path, item in (d.get('paths') or {}).items():
        out = paths.setdefault(path, {})
        for m, o in item.items():
            if m == 'parameters':
                out['parameters'] = fix(o, f); continue
            o = fix(o, f)
            oid = o.get('operationId')
            g = GNAME[group_of(path)]; used.add(g)
            en = o.pop('summary', '')
            o['summary'] = ('[Chưa có] ' if oid in NOT_BUILT else '') + (VI.get(oid) or en)
            desc = [x for x in [en, o.get('description', '').strip()] if x]
            if o.get('x-kimkim-permission'):
                desc.insert(0, f"Quyền: `{o['x-kimkim-permission']}`")
            if oid in NOT_BUILT:
                desc.insert(0, '**Chưa có trên máy chủ** — mới có trong contract.')
            o['description'] = '\n\n'.join(desc)
            o['tags'] = [g]
            out[m] = o

def simple(method, path, vi, desc, auth=False, sec=None):
    g = GNAME[group_of(path)]; used.add(g)
    op = {'tags': [g], 'summary': vi, 'description': desc, 'responses': {'200': {'description': 'OK'}}}
    op['security'] = sec if sec is not None else ([] if not auth else [{'bearerAuth': []}])
    paths.setdefault(path, {})[method] = op
simple('get', '/auth/sso/providers', 'Các nhà cung cấp đăng nhập một lần đang bật', 'Không cần đăng nhập.')
sso_p = [{'in': 'path', 'name': 'provider', 'required': True, 'schema': {'type': 'string', 'enum': ['google', 'microsoft']}}]
simple('get', '/auth/sso/{provider}/start', 'Bắt đầu đăng nhập với Google hoặc Microsoft (chuyển hướng)',
       'Mở bằng trình duyệt, không gọi bằng "Try it out". Trả 302 tới trang đăng nhập của nhà cung cấp (OpenID Connect, PKCE S256, state, nonce trong cookie httpOnly 10 phút).')
paths['/auth/sso/{provider}/start']['get'].update(parameters=sso_p, responses={'302': {'description': 'Chuyển tới nhà cung cấp; nhà cung cấp chưa cấu hình thì về /auth/callback?error=failed'}})
simple('get', '/auth/sso/{provider}/callback', 'Nhà cung cấp quay về sau khi đăng nhập (chuyển hướng)',
       'Do Google / Microsoft gọi. Đổi code lấy ID token, kiểm issuer, audience, hạn, nonce; chỉ nhận email đã xác minh; tìm, liên kết theo email hoặc tạo tài khoản; rồi 302 về /auth/callback?code=… (mã dùng một lần, 2 phút).')
paths['/auth/sso/{provider}/callback']['get'].update(parameters=sso_p + [{'in': 'query', 'name': 'code', 'schema': {'type': 'string'}}, {'in': 'query', 'name': 'state', 'schema': {'type': 'string'}}, {'in': 'query', 'name': 'error', 'schema': {'type': 'string'}}],
       responses={'302': {'description': '/auth/callback?code=… hoặc ?error=access_denied | failed'}})
simple('post', '/auth/sso/exchange', 'Đổi mã dùng một lần lấy phiên đăng nhập',
       'Body `{"code"}` từ /auth/callback. Mã dùng một lần. Không tạo hay tham gia workspace. Lỗi: `SSO_CODE_INVALID` (400), `SSO_EMAIL_UNVERIFIED` (403), `SSO_FAILED` (400).')
paths['/auth/sso/exchange']['post'].update(
  requestBody={'required': True, 'content': {'application/json': {'schema': {'type': 'object', 'required': ['code'], 'properties': {'code': {'type': 'string', 'maxLength': 200}}, 'additionalProperties': False}}}},
  responses={'200': {'description': 'Phiên đăng nhập', 'content': {'application/json': {'schema': {'type': 'object', 'properties': {
    'token': {'type': 'string'}, 'expiresAt': {'type': 'string', 'format': 'date-time'}, 'displayName': {'type': 'string'}, 'email': {'type': 'string'},
    'linked': {'type': 'boolean', 'description': 'Vừa liên kết với tài khoản mật khẩu cùng email'}, 'created': {'type': 'boolean', 'description': 'Vừa tạo tài khoản mới'}}}}}},
    '400': {'description': 'SSO_CODE_INVALID hoặc SSO_FAILED'}, '403': {'description': 'SSO_EMAIL_UNVERIFIED'}})
# Workspace invitations (members page): link valid 7 days, single use; only the token's SHA-256 is stored.
J = lambda schema: {'content': {'application/json': {'schema': schema}}}
ws_p = [{'in': 'path', 'name': 'id', 'required': True, 'schema': {'type': 'string'}}]
inv_row = {'type': 'object', 'properties': {'id': {'type': 'string'}, 'email': {'type': 'string'}, 'role': {'type': 'string'}, 'status': {'type': 'string', 'enum': ['pending', 'expired']},
  'invitedBy': {'type': 'string'}, 'createdAt': {'type': 'string', 'format': 'date-time'}, 'expiresAt': {'type': 'string', 'format': 'date-time'}}}
role_enum = {'type': 'string', 'enum': ['admin', 'sales', 'approver', 'finance', 'support', 'viewer']}
simple('get', '/notifications', 'Thông báo của tôi (chuông)', 'Việc đang chờ tôi theo nhóm (duyệt báo giá, duyệt nghỉ phép, hoạt động, yêu cầu hỗ trợ) chia Quá hạn / Hôm nay / Sắp tới, và các thay đổi người khác làm trên hồ sơ của tôi trong 30 ngày. `pending` + `unread` là số trên chuông.', auth=True)
simple('patch', '/notifications/settings', 'Bật / tắt email thông báo của tôi', 'Thân: `{ "email": true | false }`. Mặc định bật. Chỉ ảnh hưởng tới chính người gọi.', auth=True)
simple('post', '/notifications/seen', 'Đánh dấu đã xem thông báo', 'Gọi khi mở chuông: các cập nhật trước thời điểm này không còn tính là chưa đọc.', auth=True)
simple('post', '/imports/{kind}', 'Nhập dữ liệu hàng loạt (khách hàng, sản phẩm, nhân viên)',
       'Thân: `{ "rows": [ { …trường theo tên API… } ], "dryRun": true | false }`, tối đa 1.000 dòng. `dryRun: true` kiểm tra mọi dòng và trả `errors[]` (`row` tính từ 0, `field`, `message`) mà không ghi. '
       'Chạy thật cần `Idempotency-Key`; chỉ ghi khi mọi dòng hợp lệ (ngược lại 422 với `rows[i].field`), mỗi bản ghi một sự kiện nhật ký. '
       'customers (quyền customer:write): name, industry, taxCode, city, contactName, contactEmail, contactPhone, contactJobTitle, ownerEmail. '
       'products (product:write): sku, name, type, unit, unitPrice (số hoặc "50.000.000"), description. '
       'employees (hr:manage): fullName, email, phone, jobTitle, department (tên; chưa có thì tạo), managerEmail, startDate, annualLeaveDays.', auth=True)
paths['/imports/{kind}']['post'].update(parameters=[{'in': 'path', 'name': 'kind', 'required': True, 'schema': {'type': 'string', 'enum': ['customers', 'products', 'employees']}}])
simple('get', '/comments', 'Bình luận của một bản ghi', 'Query: `entityType` (quotation, customer, opportunity, ticket), `entityId`. Cần quyền xem bản ghi đó. Bình luận đã xoá trả `deleted: true`, `body: null`.', auth=True)
simple('post', '/comments', 'Viết bình luận, có thể @nhắc tên', 'Thân: `{ "entityType", "entityId", "body" (≤ 4.000 ký tự), "mentions": [memberId…] (≤ 20) }`. Người được nhắc phải là thành viên đang hoạt động có quyền xem bản ghi; họ được báo trên chuông và qua email (chỉ tên bản ghi và liên kết, không kèm nội dung).', auth=True)
simple('delete', '/comments/{id}', 'Xoá bình luận của chính mình', 'Chỉ tác giả. Bình luận được giữ lại dưới dạng "đã xoá" (nội dung bị xoá), không xoá hẳn.', auth=True)
simple('get', '/comments/people', 'Danh sách đồng nghiệp để @nhắc', 'Thành viên đang hoạt động của workspace: `id`, `displayName`.', auth=True)
simple('get', '/hr/holidays', 'Ngày lễ của một năm', 'Query: `year` (mặc định năm nay). Mọi thành viên phân hệ Nhân sự đều xem được.', auth=True)
simple('post', '/hr/holidays', 'Thêm ngày lễ', 'Chỉ quản lý nhân sự. Thân: `{ "date": "YYYY-MM-DD", "name" }`. Trùng ngày → 409 `HOLIDAY_EXISTS`. Đơn nghỉ gửi sau đó không tính ngày lễ là ngày làm việc; đơn đã gửi giữ nguyên số ngày.', auth=True)
simple('post', '/hr/holidays/{year}/preset', 'Thêm các ngày lễ cố định của năm', 'Chỉ quản lý nhân sự. Thêm 1/1, 30/4, 1/5, 2/9 nếu chưa có; trả `{ added, items }`. Ngày lễ âm lịch và ngày nghỉ bù cần thêm tay.', auth=True)
simple('delete', '/hr/holidays/{id}', 'Xoá ngày lễ', 'Chỉ quản lý nhân sự.', auth=True)
simple('get', '/hr/calendar', 'Lịch nghỉ của nhóm theo tháng', 'Query: `month` = YYYY-MM. Trả ngày lễ, danh sách người và các đơn nghỉ đang chờ hoặc đã duyệt trong tháng. Quản lý nhân sự thấy mọi người; người khác thấy phòng ban của mình và cấp dưới trực tiếp. Loại nghỉ chỉ hiện với chính người đó, quản lý trực tiếp và quản lý nhân sự (`type: null` với người khác); lý do nghỉ không bao giờ trả ở đây.', auth=True)
simple('get', '/quotations/{id}/pdf', 'Tải báo giá dạng PDF', 'Cần quyền xem báo giá. Trả `application/pdf` (A4, phông tiếng Việt). Báo giá chưa duyệt được đóng dấu "Bản nháp".', auth=True)
simple('get', '/invoices/{id}/pdf', 'Tải đề nghị thanh toán dạng PDF', 'Cần quyền xem hoá đơn. Chứng từ nội bộ theo hoá đơn, ghi rõ không thay thế hoá đơn GTGT / hoá đơn điện tử.', auth=True)
simple('get', '/workspaces/{id}/invitations', 'Lời mời đang chờ của workspace', 'Chỉ Chủ sở hữu / Quản trị viên. Lời mời đã chấp nhận hoặc thu hồi không hiện.', auth=True)
paths['/workspaces/{id}/invitations']['get'].update(parameters=ws_p, responses={'200': {'description': 'Danh sách', **J({'type': 'object', 'properties': {'items': {'type': 'array', 'items': inv_row}}})}, '403': {'description': 'Không phải chủ sở hữu / quản trị'}, '404': {'description': 'Không phải thành viên'}})
simple('post', '/workspaces/{id}/invitations', 'Tạo liên kết mời thành viên',
       'Chỉ Chủ sở hữu / Quản trị viên; chỉ Chủ sở hữu mời được Quản trị viên. Trả `inviteUrl` **một lần duy nhất** (lưu SHA-256). Hiệu lực 7 ngày, dùng một lần. Mời lại cùng email thì liên kết cũ bị thu hồi. Chưa gửi email tự động: người mời tự gửi liên kết. Lỗi: `ALREADY_MEMBER` (409).', auth=True)
paths['/workspaces/{id}/invitations']['post'].update(parameters=ws_p,
  requestBody={'required': True, **J({'type': 'object', 'required': ['email', 'role'], 'properties': {'email': {'type': 'string', 'format': 'email'}, 'role': role_enum}})},
  responses={'201': {'description': 'Đã tạo', **J({'type': 'object', 'properties': {'id': {'type': 'string'}, 'email': {'type': 'string'}, 'role': {'type': 'string'}, 'status': {'type': 'string'},
    'expiresAt': {'type': 'string', 'format': 'date-time'}, 'inviteUrl': {'type': 'string'}, 'accountExists': {'type': 'boolean'}}})}, '403': {'description': 'Không có quyền'}, '409': {'description': 'ALREADY_MEMBER'}, '422': {'description': 'Dữ liệu không hợp lệ'}})
simple('post', '/workspaces/{id}/invitations/{invitationId}:revoke', 'Thu hồi lời mời', 'Chỉ Chủ sở hữu / Quản trị viên. Liên kết không dùng được nữa. Lỗi: `INVITATION_NOT_PENDING` (409).', auth=True)
paths['/workspaces/{id}/invitations/{invitationId}:revoke']['post'].update(parameters=ws_p + [{'in': 'path', 'name': 'invitationId', 'required': True, 'schema': {'type': 'string'}}])
tok_p = [{'in': 'path', 'name': 'token', 'required': True, 'schema': {'type': 'string'}, 'description': 'Mã trong liên kết mời (ssi_…), hoặc id lời mời (inv_…) khi người được mời đã đăng nhập.'}]
simple('get', '/invitations/{token}', 'Xem lời mời từ liên kết', 'Không cần đăng nhập. Trạng thái: pending, expired, accepted, revoked.')
paths['/invitations/{token}']['get'].update(parameters=tok_p, responses={'200': {'description': 'Lời mời', **J({'type': 'object', 'properties': {'workspaceName': {'type': 'string'}, 'inviterName': {'type': 'string'},
  'email': {'type': 'string'}, 'role': {'type': 'string'}, 'status': {'type': 'string', 'enum': ['pending', 'expired', 'accepted', 'revoked']}, 'accountExists': {'type': 'boolean'}}})}, '404': {'description': 'Không có lời mời'}})
simple('post', '/invitations/{token}:accept', 'Chấp nhận lời mời',
       'Email đã có tài khoản: cần đăng nhập đúng email được mời (`LOGIN_REQUIRED` 401, sai tài khoản 403); trả `{}`. Email mới: gửi `displayName` và `password` (12–128 ký tự), tạo tài khoản và trả phiên đăng nhập. Lỗi: `INVITATION_NOT_PENDING` (409).', sec=[{}, {'bearerAuth': []}])
paths['/invitations/{token}:accept']['post'].update(parameters=tok_p,
  requestBody={'required': False, **J({'type': 'object', 'properties': {'displayName': {'type': 'string', 'minLength': 2, 'maxLength': 100}, 'password': {'type': 'string', 'minLength': 12, 'maxLength': 128}}})},
  responses={'200': {'description': 'Đã tham gia; với tài khoản mới kèm phiên đăng nhập (token, expiresAt, displayName, email)'}, '401': {'description': 'LOGIN_REQUIRED'}, '403': {'description': 'Lời mời dành cho tài khoản khác'}, '404': {'description': 'Không có lời mời'}, '409': {'description': 'INVITATION_NOT_PENDING'}, '422': {'description': 'Thiếu họ tên hoặc mật khẩu yếu'}})
# HRM Lite (module hrm). hr:self = every member; hr:manage = owner/admin; line managers decide their direct reports' leave.
idp = lambda n='id': [{'in': 'path', 'name': n, 'required': True, 'schema': {'type': 'string'}}]
obj = lambda props, req=None: {'type': 'object', 'properties': props, **({'required': req} if req else {})}
S, D, DT, I, B, N = {'type': 'string'}, {'type': 'string', 'format': 'date'}, {'type': 'string', 'format': 'date-time'}, {'type': 'integer'}, {'type': 'boolean'}, {'type': 'number'}
att = obj({'id': S, 'employeeId': S, 'employeeName': S, 'workDate': D, 'checkInAt': DT, 'checkOutAt': DT, 'checkInDevice': {'type': 'string', 'enum': ['web', 'mobile']}, 'checkOutDevice': S, 'note': S,
  'lateMinutes': I, 'earlyLeaveMinutes': I, 'workedMinutes': I, 'adjusted': B, 'adjustReason': S, 'version': I})
emp = obj({'id': S, 'memberId': S, 'fullName': S, 'email': S, 'jobTitle': S, 'departmentId': S, 'departmentName': S, 'managerId': S, 'managerName': S, 'status': {'type': 'string', 'enum': ['active', 'left']}, 'version': I,
  'phone': S, 'startDate': D, 'annualLeaveDays': N})
lv = obj({'id': S, 'employeeId': S, 'employeeName': S, 'type': {'type': 'string', 'enum': ['annual', 'sick', 'unpaid', 'other']}, 'startDate': D, 'endDate': D, 'halfDay': B, 'days': N, 'reason': S,
  'status': {'type': 'string', 'enum': ['pending', 'approved', 'rejected', 'cancelled']}, 'decidedBy': S, 'decidedAt': DT, 'decisionNote': S, 'createdAt': DT, 'version': I})
sett = obj({'workStart': {'type': 'string', 'pattern': '^\\d{2}:\\d{2}$'}, 'workEnd': S, 'workDays': {'type': 'array', 'items': {'type': 'integer', 'minimum': 1, 'maximum': 7}}, 'graceMinutes': I, 'version': I})
dep = obj({'id': S, 'name': S, 'archived': B, 'headcount': I, 'version': I})
items = lambda x: obj({'items': {'type': 'array', 'items': x}})
def hr(method, path, vi, desc, res=None, body=None, params=None, code='200'):
    simple(method, path, vi, desc, auth=True)
    op = paths[path][method]
    if params: op['parameters'] = params
    if body: op['requestBody'] = {'required': True, **J(body)}
    op['responses'] = {code: {'description': 'OK', **(J(res) if res else {})}, '403': {'description': 'MODULE_DISABLED hoặc không có quyền'}}
hr('get', '/hr/me', 'Chấm công hôm nay, phép năm và cài đặt của tôi', 'Quyền: `hr:self`. `?year=` đổi năm tính phép.',
   obj({'employee': emp, 'today': D, 'timeZone': S, 'settings': sett, 'attendance': att, 'leave': obj({'year': I, 'allowance': N, 'used': N, 'pending': N, 'remaining': N}), 'reports': I, 'canManage': B}),
   params=[{'in': 'query', 'name': 'year', 'schema': {'type': 'string'}}])
hr('post', '/hr/attendance:check-in', 'Chấm công vào', 'Quyền: `hr:self`, cần hồ sơ nhân viên gắn với tài khoản (`NOT_AN_EMPLOYEE` 409). Mỗi ngày một lần (`ALREADY_CHECKED_IN`). Chỉ ghi giờ và loại thiết bị, không lấy vị trí hay ảnh.', att, body=obj({'note': S}))
hr('post', '/hr/attendance:check-out', 'Chấm công ra', 'Quyền: `hr:self`. Lỗi: `NOT_CHECKED_IN`, `ALREADY_CHECKED_OUT` (409).', att, body=obj({'note': S}))
hr('get', '/hr/attendance', 'Bảng chấm công', 'Quyền: `hr:self`. Thấy của mình và nhân viên trực tiếp; `hr:manage` thấy tất cả. Mặc định tháng hiện tại, tối đa 93 ngày.',
   obj({'from': D, 'to': D, 'items': {'type': 'array', 'items': att}}), params=[{'in': 'query', 'name': n, 'schema': {'type': 'string'}} for n in ('from', 'to', 'employeeId')])
hr('post', '/hr/attendance', 'Bổ sung công cho một ngày', 'Quyền: `hr:manage`. Bắt buộc lý do. `ATTENDANCE_EXISTS` (409) nếu ngày đó đã có.', att, body=obj({'employeeId': S, 'workDate': D, 'checkInAt': DT, 'checkOutAt': DT, 'reason': S}, ['employeeId', 'workDate', 'reason']), code='201')
hr('patch', '/hr/attendance/{id}', 'Sửa chấm công', 'Quyền: `hr:manage`. Cần `If-Match`. Bắt buộc lý do; lý do và người sửa được lưu.', att, body=obj({'checkInAt': DT, 'checkOutAt': DT, 'reason': S}, ['reason']), params=idp())
hr('get', '/hr/settings', 'Giờ làm việc', 'Quyền: `hr:self`.', sett)
hr('patch', '/hr/settings', 'Đổi giờ làm việc', 'Quyền: `hr:manage`. Mặc định 08:30–17:30, thứ Hai đến thứ Sáu, cho phép muộn 5 phút (đề xuất, chưa phải chính sách đã duyệt).', sett, body=sett)
hr('get', '/hr/employees', 'Danh bạ nhân viên', 'Quyền: `hr:self`. Điện thoại, ngày vào làm, số ngày phép chỉ hiện cho `hr:manage` và chính người đó. `?status=active|left|all`.', items(emp), params=[{'in': 'query', 'name': 'status', 'schema': {'type': 'string'}}])
emp_in = obj({'fullName': S, 'memberId': S, 'email': S, 'phone': S, 'jobTitle': S, 'departmentId': S, 'managerId': S, 'startDate': D, 'annualLeaveDays': N, 'status': S})
hr('post', '/hr/employees', 'Thêm nhân viên', 'Quyền: `hr:manage`. `memberId` gắn với tài khoản thành viên để họ tự chấm công.', emp, body=emp_in, code='201')
hr('patch', '/hr/employees/{id}', 'Sửa hồ sơ nhân viên', 'Quyền: `hr:manage`. Cần `If-Match`. Không xoá: đặt `status: left`. Chặn vòng lặp quản lý.', emp, body=emp_in, params=idp())
hr('get', '/hr/departments', 'Phòng ban', 'Quyền: `hr:self`.', items(dep))
hr('post', '/hr/departments', 'Thêm phòng ban', 'Quyền: `hr:manage`. `DEPARTMENT_EXISTS` (409).', dep, body=obj({'name': S}, ['name']), code='201')
hr('patch', '/hr/departments/{id}', 'Đổi tên / ẩn phòng ban', 'Quyền: `hr:manage`. Chỉ ẩn được khi không còn nhân viên (`DEPARTMENT_NOT_EMPTY`).', dep, body=obj({'name': S, 'archived': B}), params=idp())
hr('get', '/hr/leave-requests', 'Đơn nghỉ', 'Quyền: `hr:self`. `scope=mine` (mặc định), `team` (nhân viên trực tiếp; `hr:manage` thấy mọi người), `all` (chỉ `hr:manage`).', items(lv),
   params=[{'in': 'query', 'name': n, 'schema': {'type': 'string'}} for n in ('scope', 'status')])
hr('post', '/hr/leave-requests', 'Gửi đơn nghỉ', 'Quyền: `hr:self`. Số ngày tính theo ngày làm việc. Phép năm không vượt số còn lại. Không trùng đơn khác (`LEAVE_OVERLAP`).', lv,
   body=obj({'type': S, 'startDate': D, 'endDate': D, 'halfDay': B, 'reason': S}, ['type', 'startDate', 'endDate']), code='201')
hr('post', '/hr/leave-requests/{id}:approve', 'Duyệt đơn nghỉ', 'Quản lý trực tiếp hoặc `hr:manage`; không ai tự duyệt đơn của mình. `LEAVE_NOT_PENDING` (409).', lv, body=obj({'note': S}), params=idp())
hr('post', '/hr/leave-requests/{id}:reject', 'Từ chối đơn nghỉ', 'Như duyệt; bắt buộc `note`.', lv, body=obj({'note': S}, ['note']), params=idp())
hr('post', '/hr/leave-requests/{id}:cancel', 'Huỷ đơn nghỉ', 'Chỉ người gửi, khi đơn còn chờ duyệt.', lv, params=idp())
simple('get', '/healthz', 'Tiến trình đang chạy', 'Không cần đăng nhập.')
simple('get', '/readyz', 'Kết nối được cơ sở dữ liệu', 'Không cần đăng nhập. 503 khi DB không sẵn sàng.')
simple('get', '/docs', 'Trang Swagger UI này', 'Không cần đăng nhập. Tắt bằng `API_DOCS=off`.', sec=[])
simple('get', '/openapi.json', 'Tài liệu OpenAPI 3.1 của API', 'Không cần đăng nhập. Tắt bằng `API_DOCS=off`.', sec=[])
simple('get', '/internal/cron/email', 'Gửi các email đến hạn thử lại', 'Chỉ cho Vercel Cron: `Authorization: Bearer <CRON_SECRET>`.', sec=[{'cronSecret': []}])
simple('get', '/internal/cron/webhooks', 'Gửi các webhook đến hạn thử lại', 'Chỉ cho Vercel Cron: `Authorization: Bearer <CRON_SECRET>`.', sec=[{'cronSecret': []}])

common = DOCS['common.yaml']['info']['description']
spec = {
  'openapi': '3.1.0',
  'info': {'title': 'SotaSync API', 'version': '0.1.0',
           'description': 'REST API của bản thật SotaSync. Workspace lấy từ token; quyền kiểm tra ở máy chủ cho từng lời gọi. '
                          'Các endpoint gắn "[Chưa có]" mới có trong contract.\n\n'
                          '- Xác thực: `Authorization: Bearer <token>` (phiên sau `/auth/login` → `/workspaces/{id}/select`) hoặc khoá API `ssk_…`.\n'
                          '- Tạo mới gửi `Idempotency-Key` (UUID); sửa và chuyển trạng thái gửi `If-Match`.\n'
                          '- Chuyển trạng thái: `POST /tài-nguyên/{id}:hành-động`.\n'
                          '- Lỗi: `application/problem+json` có `code` ổn định.\n'
                          '- Tiền: số nguyên theo đơn vị nhỏ nhất + mã tiền tệ (VND: `1200000` = 1.200.000 ₫).\n'
                          '- Webhook: `lead.created`, `opportunity.stage_changed`, `ticket.created`, `payment.recorded`; chữ ký HMAC-SHA256 trong `X-SotaSync-Signature`.'},
  'servers': [{'url': '/api/v1', 'description': 'Cùng máy chủ với ứng dụng'}],
  'security': [{'bearerAuth': []}],
  'tags': [{'name': g[1], 'description': g[2]} for g in GROUPS if g[1] in used],
  'paths': dict(sorted(paths.items())),
  'components': {
    'securitySchemes': {
      'bearerAuth': {'type': 'http', 'scheme': 'bearer', 'description': 'Token phiên hoặc khoá API `ssk_…`.'},
      'cronSecret': {'type': 'http', 'scheme': 'bearer', 'description': 'CRON_SECRET của môi trường.'}},
    'schemas': dict(sorted(schemas.items()))},
}
s = json.dumps(spec, ensure_ascii=False, indent=1)
open(os.path.join(HERE, 'openapi.json'), 'w', encoding='utf-8').write(s + '\n')
tpl = open(os.path.join(HERE, 'swagger-template.html'), encoding='utf-8').read()
open(os.path.join(HERE, 'swagger.html'), 'w', encoding='utf-8').write(
    tpl.replace('/*SPEC*/null', json.dumps(spec, ensure_ascii=False, separators=(',', ':')).replace('</', '<\\/')))
# The API serves this spec at /api/v1/openapi.json and Swagger UI at /api/v1/docs.
api_mod = os.path.join(os.path.dirname(os.path.dirname(HERE)), 'apps/api/src/docs/openapi.ts')
os.makedirs(os.path.dirname(api_mod), exist_ok=True)
ts = ('// Generated by docs/api/bundle.py from packages/contracts/openapi. Do not edit.\n'
      'export const OPENAPI_SPEC: Record<string, unknown> = ' + json.dumps(spec, ensure_ascii=False, indent=1) + ';\n')
open(api_mod, 'w', encoding='utf-8').write(ts)
n = sum(1 for p in paths.values() for m in p if m != 'parameters')
print('bundle:', n, 'operations,', len(schemas), 'schemas,', len(s) // 1024, 'KB')
