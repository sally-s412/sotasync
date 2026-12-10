/**
 * Account recovery + invitation adapter. Paths follow the SotaSync v1 conventions; the endpoints are proposed in
 * docs/architecture/first-crm-integration-contract.md (P0-G1..G3) and do not exist in KimKim-ERP-API yet, so
 * against today's API these calls fail with an honest error state, never a fake success.
 */
import type { AccountPort, Invitation } from '../ports';
import { ApiError } from '../errors';
import { request } from './client';

/** A 404/405 on a collection endpoint means the server does not offer the feature yet: say so instead of "not found". */
const UNAVAILABLE = 'Chức năng này chưa khả dụng trên máy chủ. Vui lòng liên hệ quản trị viên.';
const feature = <T,>(p: Promise<T>) => p.catch((e: unknown) => {
  if (e instanceof ApiError && (e.status === 404 || e.status === 405)) throw new ApiError('server', UNAVAILABLE, e.status, 'FEATURE_UNAVAILABLE');
  throw e;
});

const enc = encodeURIComponent;
export const httpAccount: AccountPort = {
  requestPasswordReset: (email) => feature(request<void>('/auth/password-resets', { method: 'POST', body: { email }, auth: false })),
  checkResetToken: (token) => request<{ email: string }>(`/auth/password-resets/${enc(token)}`, { auth: false }),
  resetPassword: (token, password) => request<void>(`/auth/password-resets/${enc(token)}:complete`, { method: 'POST', body: { password }, auth: false }),
  getInvitation: (token) => request<Invitation>(`/invitations/${enc(token)}`, { auth: false }),
  acceptInvitation: (token, input) => request<void>(`/invitations/${enc(token)}:accept`, { method: 'POST', body: input }),
  signup: (input) => feature(request<void>('/auth/signups', { method: 'POST', body: input, auth: false })),
  verifyEmail: (token) => request<{ email: string }>(`/auth/email-verifications/${enc(token)}:complete`, { method: 'POST', auth: false }),
  resendVerification: (email) => feature(request<void>('/auth/email-verifications', { method: 'POST', body: { email }, auth: false })),
};
