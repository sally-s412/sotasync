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
