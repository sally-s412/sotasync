/**
 * Mock adapters for the Production platform screens (login, recovery, invitations, workspaces, modules).
 * Used only in the `api-mock` build for UI development and QA before the endpoints exist; never in `api` mode.
 * All accounts and organisations are synthetic (example.com). State lives in sessionStorage so a reload keeps it.
 *
 * Fixture accounts (password for all: Sotasync-2026):
 *   an@example.com     owner of ws-sao-mai (crm, sales, care), sales in ws-ha-long (crm)
 *   viewer@example.com viewer in ws-sao-mai
 *   new@example.com    no workspace yet (→ onboarding)
 * Tokens: reset `rst-valid` (an@), `rst-expired`; invitations `inv-new`, `inv-existing`, `inv-expired`, `inv-used`.
 * Third-party sign-in is simulated by /auth/sso-sim (api-mock only) with the synthetic SSO_IDENTITIES below.
 */
import { session } from '../../../lib/storage';
import { ApiError, defaultMessage } from '../errors';
import { readSession, writeSession } from '../session-store';
import { SSO_PROVIDERS, type AccountPort, type Actor, type Invitation, type MemberRole, type ModuleKey, type SessionPort, type SsoProvider, type WorkspaceSummary } from '../ports';

const KEY = 'ss-mock-platform';
const PASSWORD = 'Sotasync-2026';
interface Acc { id: string; email: string; displayName: string; password: string }
interface Ws { id: string; name: string; modules: ModuleKey[]; members: { accountId: string; role: string }[] }
interface Inv { token: string; workspaceId: string; email: string; role: string; inviter: string; status: Invitation['status'] }
interface State { accounts: Acc[]; workspaces: Ws[]; invitations: Inv[]; resets: Record<string, { accountId: string; expired: boolean; used?: boolean }>; created: Record<string, string>; failures: number; sso?: Record<string, { email: string; name: string; verified: boolean; invite?: string }> }

const seed = (): State => ({
  accounts: [
    { id: 'u-kim', email: 'an@example.com', displayName: 'Nguyễn An', password: PASSWORD },
    { id: 'acc-viewer', email: 'viewer@example.com', displayName: 'Trần Bình', password: PASSWORD },
    { id: 'acc-new', email: 'new@example.com', displayName: 'Lê Chi', password: PASSWORD },
  ],
  workspaces: [
    { id: 'ws-sao-mai', name: 'Sao Mai Trading', modules: ['crm', 'sales', 'care'], members: [{ accountId: 'u-kim', role: 'owner' }, { accountId: 'acc-viewer', role: 'viewer' }] },
    { id: 'ws-ha-long', name: 'Hạ Long Logistics', modules: ['crm'], members: [{ accountId: 'u-kim', role: 'sales' }] },
    { id: 'ws-da-nang', name: 'Đà Nẵng Office', modules: ['crm', 'sales'], members: [] },
  ],
  invitations: [
    { token: 'inv-new', workspaceId: 'ws-sao-mai', email: 'moi@example.com', role: 'sales', inviter: 'Nguyễn An', status: 'pending' },
    { token: 'inv-existing', workspaceId: 'ws-da-nang', email: 'an@example.com', role: 'admin', inviter: 'Phạm Dung', status: 'pending' },
    { token: 'inv-expired', workspaceId: 'ws-sao-mai', email: 'cu@example.com', role: 'viewer', inviter: 'Nguyễn An', status: 'expired' },
    { token: 'inv-used', workspaceId: 'ws-sao-mai', email: 'viewer@example.com', role: 'viewer', inviter: 'Nguyễn An', status: 'accepted' },
  ],
  resets: { 'rst-valid': { accountId: 'u-kim', expired: false }, 'rst-expired': { accountId: 'u-kim', expired: true } },
  created: {},
  failures: 0,
});
const load = (): State => { try { return (JSON.parse(session.get(KEY) ?? 'null') as State | null) ?? seed(); } catch { return seed(); } };
const save = (s: State) => session.set(KEY, JSON.stringify(s));
const delay = <T,>(fn: () => T, ms = 220): Promise<T> => new Promise((res, rej) => setTimeout(() => { try { res(fn()); } catch (e) { rej(e); } }, ms));
const err = (kind: ConstructorParameters<typeof ApiError>[0], status: number, code?: string, message = defaultMessage(kind), fields: Record<string, string> = {}) => new ApiError(kind, message, status, code, fields);
const hours = (h: number) => new Date(Date.now() + h * 3600_000).toISOString();

function current(st: State) {
  const s = readSession();
  const acc = s && st.accounts.find((a) => a.email === s.email);
  if (!s || !acc) { writeSession(null); throw err('unauthorized', 401); }
  return { s, acc };
}
const summaries = (st: State, accountId: string): WorkspaceSummary[] =>
  st.workspaces.flatMap((w) => w.members.filter((m) => m.accountId === accountId).map((m) => ({ id: w.id, name: w.name, role: m.role, modules: [...w.modules] })));
const PERMS: Record<string, string[]> = {
  owner: ['lead:read', 'lead:write', 'workspace:manage'], admin: ['lead:read', 'lead:write', 'workspace:manage'],
  sales: ['lead:read', 'lead:write'], approver: ['lead:read'], finance: ['lead:read'], support: ['lead:read'], viewer: ['lead:read'],
};

export const mockSession: SessionPort = {
  login: (email, password) => delay(() => {
    const st = load();
    if (st.failures >= 5) throw err('rate_limited', 429, 'RATE_LIMITED');
    const acc = st.accounts.find((a) => a.email.toLowerCase() === email.toLowerCase());
    if (!acc || !acc.password || acc.password !== password) { st.failures++; save(st); throw err('unauthorized', 401, 'INVALID_CREDENTIALS', 'Email hoặc mật khẩu không đúng.'); }
    st.failures = 0; save(st);
    writeSession({ token: `mock-${acc.id}`, expiresAt: hours(5), displayName: acc.displayName, email: acc.email });
    return { email: acc.email, displayName: acc.displayName };
  }),
  ssoProviders: () => delay(() => [...SSO_PROVIDERS], 120),
  ssoStartUrl: (provider, inviteToken) => ({ href: `/auth/sso-sim/${provider}${inviteToken ? `?invite=${encodeURIComponent(inviteToken)}` : ''}`, external: false }),
  ssoComplete: (code) => delay(() => {
    const st = load(); const g = st.sso?.[code];
    if (!g) throw err('not_found', 400, 'SSO_CODE_INVALID');
    delete st.sso![code]; save(st); // single use
    if (!g.verified) throw err('forbidden', 403, 'SSO_EMAIL_UNVERIFIED');
    let acc = st.accounts.find((a) => a.email.toLowerCase() === g.email.toLowerCase());
    if (g.invite) {
      const i = st.invitations.find((x) => x.token === g.invite);
      if (!i || i.status !== 'pending') throw err('conflict', 409, 'INVITATION_NOT_PENDING', 'Lời mời này không còn hiệu lực.');
      if (i.email.toLowerCase() !== g.email.toLowerCase()) throw err('forbidden', 403, 'SSO_INVITE_EMAIL_MISMATCH');
      if (!acc) { acc = { id: `acc-${Date.now().toString(36)}`, email: i.email, displayName: g.name, password: '' }; st.accounts.push(acc); }
      st.workspaces.find((w) => w.id === i.workspaceId)!.members.push({ accountId: acc.id, role: i.role });
      i.status = 'accepted';
    }
    if (!acc) throw err('forbidden', 403, 'SSO_NO_ACCOUNT');
    st.failures = 0; save(st);
    writeSession({ token: `mock-${acc.id}`, expiresAt: hours(5), displayName: acc.displayName, email: acc.email });
    return { email: acc.email, displayName: acc.displayName };
  }, 400),
  logout: () => delay(() => { writeSession(null); }, 80),
  workspaces: () => delay(() => {
    const st = load(); const { s, acc } = current(st);
    return { account: { email: acc.email, displayName: acc.displayName }, selectedId: s.tenantId ?? null, items: summaries(st, acc.id) };
  }),
  select: (id) => delay(() => {
    const st = load(); const { s, acc } = current(st);
    const w = summaries(st, acc.id).find((x) => x.id === id);
    if (!w) throw err('forbidden', 403, 'NOT_A_MEMBER');
    writeSession({ ...s, tenantId: id, workspaceName: w.name, role: w.role, modules: w.modules });
  }),
  me: () => delay((): Actor => {
    const st = load(); const { s, acc } = current(st);
    return { id: acc.id, tenantId: s.tenantId ?? '', displayName: acc.displayName, permissions: PERMS[s.role ?? 'viewer'] ?? [], timeZone: 'Asia/Ho_Chi_Minh' };
  }, 120),
  createWorkspace: (name, requestKey) => delay(() => {
    const st = load(); const { acc } = current(st);
    const prev = st.created[requestKey];
    if (prev) { const w = st.workspaces.find((x) => x.id === prev)!; return { id: w.id, name: w.name }; }
    const n = name.trim();
    if (n.length < 2 || n.length > 100) throw err('validation', 422, 'VALIDATION_FAILED', 'Tên tổ chức cần từ 2 đến 100 ký tự.', { name: 'Tên tổ chức cần từ 2 đến 100 ký tự.' });
    const id = `ws-${Date.now().toString(36)}`;
    st.workspaces.push({ id, name: n, modules: ['crm'], members: [{ accountId: acc.id, role: 'owner' }] });
    st.created[requestKey] = id; save(st);
    return { id, name: n };
  }, 400),
  setModules: (id, modules) => delay(() => {
    const st = load(); const { s, acc } = current(st);
    const w = st.workspaces.find((x) => x.id === id);
    const role = w?.members.find((m) => m.accountId === acc.id)?.role;
    if (!w || !role) throw err('not_found', 404);
    if (role !== 'owner' && role !== 'admin') throw err('forbidden', 403);
    w.modules = MODULE_ORDER.filter((m) => modules.includes(m)); save(st);
    if (s.tenantId === id) writeSession({ ...s, modules: w.modules });
  }),
  invite: (id, email, role: MemberRole) => delay(() => {
    const st = load(); const { acc } = current(st);
    const w = st.workspaces.find((x) => x.id === id);
    if (!w?.members.some((m) => m.accountId === acc.id && (m.role === 'owner' || m.role === 'admin'))) throw err('forbidden', 403);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw err('validation', 422, 'VALIDATION_FAILED', 'Email không hợp lệ.', { email: 'Email không hợp lệ.' });
    st.invitations.push({ token: `inv-${Date.now().toString(36)}`, workspaceId: id, email, role, inviter: acc.displayName, status: 'pending' }); save(st);
  }),
};
const MODULE_ORDER: ModuleKey[] = ['crm', 'sales', 'care'];

export const mockAccount: AccountPort = {
  requestPasswordReset: () => delay(() => undefined, 350),
  checkResetToken: (token) => delay(() => {
    const st = load(); const r = st.resets[token];
    if (!r || r.used) throw err('not_found', 404, 'RESET_TOKEN_INVALID');
    if (r.expired) throw err('conflict', 410, 'RESET_TOKEN_EXPIRED', 'Liên kết đặt lại mật khẩu đã hết hạn.');
    const email = st.accounts.find((a) => a.id === r.accountId)!.email;
    return { email: email.replace(/^(.).*(@.*)$/, '$1•••$2') };
  }),
  resetPassword: (token, password) => delay(() => {
    const st = load(); const r = st.resets[token];
    if (!r || r.used || r.expired) throw err('not_found', 404, 'RESET_TOKEN_INVALID');
    if (password.length < 10) throw err('validation', 422, 'WEAK_PASSWORD', 'Mật khẩu cần ít nhất 10 ký tự.', { password: 'Mật khẩu cần ít nhất 10 ký tự.' });
    st.accounts.find((a) => a.id === r.accountId)!.password = password; r.used = true; save(st);
  }),
  getInvitation: (token) => delay((): Invitation => {
    const st = load(); const i = st.invitations.find((x) => x.token === token);
    if (!i) throw err('not_found', 404, 'INVITATION_NOT_FOUND');
    const w = st.workspaces.find((x) => x.id === i.workspaceId)!;
    return { workspaceName: w.name, inviterName: i.inviter, email: i.email, role: i.role, status: i.status, accountExists: st.accounts.some((a) => a.email === i.email) };
  }),
  acceptInvitation: (token, input) => delay(() => {
    const st = load(); const i = st.invitations.find((x) => x.token === token);
    if (!i) throw err('not_found', 404, 'INVITATION_NOT_FOUND');
    if (i.status !== 'pending') throw err('conflict', 409, 'INVITATION_NOT_PENDING', 'Lời mời này không còn hiệu lực.');
    let acc = st.accounts.find((a) => a.email === i.email);
    if (acc) {
      const s = readSession();
      if (!s) throw err('unauthorized', 401, 'LOGIN_REQUIRED', 'Vui lòng đăng nhập bằng tài khoản được mời.');
      if (s.email !== acc.email) throw err('forbidden', 403, 'WRONG_ACCOUNT', 'Lời mời này dành cho một tài khoản khác.');
    } else {
      if (!input.displayName?.trim()) throw err('validation', 422, 'VALIDATION_FAILED', 'Nhập họ tên.', { displayName: 'Nhập họ tên.' });
      if ((input.password ?? '').length < 10) throw err('validation', 422, 'WEAK_PASSWORD', 'Mật khẩu cần ít nhất 10 ký tự.', { password: 'Mật khẩu cần ít nhất 10 ký tự.' });
      acc = { id: `acc-${Date.now().toString(36)}`, email: i.email, displayName: input.displayName.trim(), password: input.password! };
      st.accounts.push(acc);
      writeSession({ token: `mock-${acc.id}`, expiresAt: hours(5), displayName: acc.displayName, email: acc.email });
    }
    st.workspaces.find((w) => w.id === i.workspaceId)!.members.push({ accountId: acc.id, role: i.role });
    i.status = 'accepted'; save(st);
  }, 350),
};
/** Synthetic provider identities offered by the api-mock sign-in simulator. */
export const SSO_IDENTITIES = [
  { email: 'an@example.com', name: 'Nguyễn An', verified: true, note: 'Có tài khoản' },
  { email: 'moi@example.com', name: 'Võ Minh', verified: true, note: 'Được mời, chưa có tài khoản' },
  { email: 'khach@example.com', name: 'Đỗ Khoa', verified: true, note: 'Chưa có tài khoản' },
  { email: 'chua-xac-minh@example.com', name: 'Hồ Lan', verified: false, note: 'Email chưa xác minh' },
];
/** Simulated provider redirect (api-mock only): issues the one-time code the real server would put on /auth/callback. */
export function mockSsoAuthorize(provider: SsoProvider, email: string, invite?: string): string {
  const id = SSO_IDENTITIES.find((x) => x.email === email)!;
  const st = load(); const code = `sso-${provider}-${Math.random().toString(36).slice(2, 10)}`;
  st.sso = { ...(st.sso ?? {}), [code]: { email: id.email, name: id.name, verified: id.verified, invite } }; save(st);
  return code;
}
/** QA helper (api-mock only): restore fixtures. */
export const resetMockPlatform = () => session.remove(KEY);
