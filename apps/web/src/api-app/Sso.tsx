/**
 * Third-party sign-in and sign-up (Google, Microsoft: Outlook / Microsoft 365, Apple). The OAuth dance runs on the server (state + PKCE,
 * verified email only); the browser only starts it, then trades the one-time code on /auth/callback for a session.
 * Providers come from the server: none configured means no buttons, never a pretend sign-in. Contract gap P0-G8.
 * PO decisions: a verified provider email links to an existing account (security email sent); anyone may register,
 * but a workspace opens only through an invitation.
 */
import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useI18n } from '../i18n';
import { session as store } from '../lib/storage';
import { sessionPort } from '../services/data';
import { clearCache, useQuery } from '../services/data/hooks';
import { ApiError } from '../services/data/errors';
import { SSO_NAME, SSO_PROVIDERS, type SsoFailure, type SsoProvider } from '../services/data/ports';
import { AuthLayout, Notice } from './AuthLayout';
import { LoadingState } from './states';

const CTX = 'ss-sso-ctx';
interface Ctx { provider: SsoProvider; next?: string; inviteToken?: string }
/** Only same-app paths survive the round trip (no open redirect). */
export const safeNext = (n?: string | null) => (n && n.startsWith('/') && !n.startsWith('//') && !n.includes('\\') ? n : undefined);
const isProvider = (p: string | null): p is SsoProvider => !!p && (SSO_PROVIDERS as string[]).includes(p);
const FAILURES: SsoFailure[] = ['cancelled', 'unverified', 'mismatch', 'rate_limited', 'failed'];
export const readFailure = (v: string | null): SsoFailure | null => (v ? (FAILURES as string[]).includes(v) ? v as SsoFailure : 'failed' : null);

export function GoogleMark({ size = 18 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden focusable="false">
      <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
      <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
      <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
      <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
    </svg>
  );
}
export function MicrosoftMark({ size = 18 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 21 21" aria-hidden focusable="false">
      <rect x="1" y="1" width="9" height="9" fill="#F25022" /><rect x="11" y="1" width="9" height="9" fill="#7FBA00" />
      <rect x="1" y="11" width="9" height="9" fill="#00A4EF" /><rect x="11" y="11" width="9" height="9" fill="#FFB900" />
    </svg>
  );
}
/** Apple logo in the current text colour (black on light, white on dark), as Apple's guidelines allow. */
export function AppleMark({ size = 18 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden focusable="false" fill="currentColor">
      <path d="M12.152 6.896c-.948 0-2.415-1.078-3.96-1.04-2.04.027-3.91 1.183-4.961 3.014-2.117 3.675-.546 9.103 1.519 12.09 1.013 1.454 2.208 3.09 3.792 3.039 1.52-.065 2.09-.987 3.935-.987 1.831 0 2.35.987 3.96.948 1.637-.026 2.676-1.48 3.676-2.948 1.156-1.688 1.636-3.325 1.662-3.415-.039-.013-3.182-1.221-3.22-4.857-.026-3.04 2.48-4.494 2.597-4.559-1.429-2.09-3.623-2.324-4.39-2.376-2-.156-3.675 1.09-4.61 1.09zM15.53 3.83c.843-1.012 1.4-2.427 1.245-3.83-1.207.052-2.662.805-3.532 1.818-.78.896-1.454 2.338-1.273 3.714 1.338.104 2.715-.688 3.559-1.701" />
    </svg>
  );
}
const MARK: Record<SsoProvider, typeof GoogleMark> = { google: GoogleMark, microsoft: MicrosoftMark, apple: AppleMark };

/** Provider buttons + "or" divider. Renders nothing until the server lists at least one provider. */
export function SsoOptions({ next, inviteToken, divider }: { next?: string; inviteToken?: string; divider: string }) {
  const { t } = useI18n();
  const nav = useNavigate();
  const q = useQuery('auth:sso-providers', () => sessionPort.ssoProviders());
  const [busy, setBusy] = useState<SsoProvider | null>(null);
  // Coming back from the provider with the browser's Back button restores this page from cache: re-enable it.
  useEffect(() => { const f = (e: PageTransitionEvent) => { if (e.persisted) setBusy(null); }; window.addEventListener('pageshow', f); return () => window.removeEventListener('pageshow', f); }, []);
  const providers = q.data ?? [];
  if (!providers.length) return null;
  const go = (p: SsoProvider) => {
    if (busy) return;
    setBusy(p);
    const ctx: Ctx = { provider: p, next: safeNext(next), inviteToken };
    store.set(CTX, JSON.stringify(ctx));
    const { href, external } = sessionPort.ssoStartUrl(p, inviteToken);
    if (external) window.location.assign(href); else nav(href);
  };
  return (
    <div className="ax-sso" data-state="sso-options">
      <div className="ax-sso-list">
        {providers.map((p) => {
          const M = MARK[p];
          return (
            <button key={p} type="button" className="ax-btn ax-sso-btn" data-provider={p} onClick={() => go(p)} disabled={!!busy && busy !== p} aria-busy={busy === p || undefined}>
              {busy === p ? <span className="ax-spin dark" aria-hidden /> : <M />}
              <span>{busy === p ? `${t('Đang chuyển tới')} ${SSO_NAME[p]}…` : `${t('Tiếp tục với')} ${SSO_NAME[p]}`}</span>
            </button>
          );
        })}
      </div>
      {providers.length === SSO_PROVIDERS.length && <p className="ax-sso-hint">{t('Dùng Gmail, Google Workspace, Outlook, Microsoft 365 hoặc Apple ID.')}</p>}
      <div className="ax-divider" role="separator"><span>{t(divider)}</span></div>
    </div>
  );
}

/** Outcome of a failed or cancelled provider sign-in, shown on the screen the person started from. */
export function SsoNotice({ reason, provider, invitedEmail }: { reason: SsoFailure; provider: string | null; invitedEmail?: string }) {
  const { t } = useI18n();
  const name = isProvider(provider) ? SSO_NAME[provider] : t('nhà cung cấp');
  if (reason === 'cancelled') return <Notice tone="info" state="sso-cancelled"><p>{t('Bạn đã huỷ đăng nhập với')} {name}. {t('Bạn có thể thử lại hoặc dùng email và mật khẩu.')}</p></Notice>;
  if (reason === 'unverified') return (
    <Notice tone="warning" role="alert" state="sso-unverified" title="Email chưa được xác minh">
      <p>{t('Email của tài khoản')} {name} {t('chưa được xác minh. Để bảo vệ dữ liệu, hãy xác minh email hoặc đăng nhập bằng email và mật khẩu.')}</p>
    </Notice>
  );
  if (reason === 'mismatch') return (
    <Notice tone="warning" role="alert" state="sso-invite-mismatch" title="Email không khớp với lời mời">
      <p>{t('Bạn đã chọn tài khoản')} {name} {t('dùng một email khác.')} {invitedEmail && <>{t('Lời mời này dành cho')} <b>{invitedEmail}</b>. </>}{t('Hãy chọn đúng tài khoản đó, hoặc tạo mật khẩu bên dưới.')}</p>
      {provider === 'apple' && <p>{t('Nếu bạn đã chọn “Ẩn email của tôi”, Apple sẽ gửi một địa chỉ thay thế nên không khớp với lời mời. Hãy chọn chia sẻ email thật.')}</p>}
    </Notice>
  );
  if (reason === 'rate_limited') return <Notice tone="danger" role="alert" state="sso-failed"><p>{t('Bạn đã thử đăng nhập quá nhiều lần. Vui lòng thử lại sau ít phút.')}</p></Notice>;
  return <Notice tone="danger" role="alert" state="sso-failed"><p>{t('Không thể đăng nhập với')} {name}. {t('Vui lòng thử lại.')}</p></Notice>;
}

const CODE: Record<string, SsoFailure> = { SSO_EMAIL_UNVERIFIED: 'unverified', SSO_INVITE_EMAIL_MISMATCH: 'mismatch' };
const consumed = new Set<string>();

/** /auth/callback: the server redirects here with `code` (success) or `error` (cancelled / failed). */
export function SsoCallbackPage() {
  const nav = useNavigate();
  const [sp] = useSearchParams();
  const ran = useRef(false);
  useEffect(() => {
    if (ran.current) return; ran.current = true;
    let ctx: Partial<Ctx> = {};
    try { ctx = JSON.parse(store.get(CTX) ?? '{}') as Partial<Ctx>; } catch { /* no context: generic return */ }
    store.remove(CTX);
    const provider = isProvider(ctx.provider ?? null) ? ctx.provider : undefined;
    const next = safeNext(ctx.next);
    const fail = (r: SsoFailure) => {
      const q = `sso=${r}${provider ? `&provider=${provider}` : ''}`;
      nav(ctx.inviteToken ? `/invite/${encodeURIComponent(ctx.inviteToken)}?${q}` : `/login?${q}${next ? `&next=${encodeURIComponent(next)}` : ''}`, { replace: true });
    };
    const code = sp.get('code'); const error = sp.get('error');
    if (error) return fail(error === 'access_denied' ? 'cancelled' : 'failed');
    if (!code || consumed.has(code)) return fail('failed');
    consumed.add(code);
    sessionPort.ssoComplete(code).then((r) => {
      clearCache();
      if (!ctx.inviteToken && next?.startsWith('/invite/')) return nav(next, { replace: true });
      const q = new URLSearchParams();
      if (!ctx.inviteToken && next) q.set('next', next);
      if (r.linked && provider) q.set('linked', provider);
      nav(`/workspaces${q.size ? `?${q}` : ''}`, { replace: true });
    }).catch((x: unknown) => fail(x instanceof ApiError ? (x.kind === 'rate_limited' ? 'rate_limited' : CODE[x.code ?? ''] ?? 'failed') : 'failed'));
  }, [nav, sp]);
  return <AuthLayout story="signin" title="Đang hoàn tất đăng nhập…"><div data-state="sso-completing"><LoadingState rows={2} /></div></AuthLayout>;
}

/** api-mock only: stands in for the provider's own sign-in page so the flow can be reviewed without real OAuth. */
export function SsoSimulatorPage({ identities, authorize }: { identities: { email: string; name: string; note: string }[]; authorize: (p: SsoProvider, email: string, invite?: string) => string }) {
  const { provider = '' } = useParams();
  const [sp] = useSearchParams();
  const nav = useNavigate();
  const { t } = useI18n();
  if (!isProvider(provider)) return <AuthLayout story="signin" title="Không tìm thấy trang"><Link className="ax-link" to="/login">{t('Quay lại đăng nhập')}</Link></AuthLayout>;
  const invite = sp.get('invite') ?? undefined;
  const M = MARK[provider];
  return (
    <AuthLayout story="signin" title={`${t('Mô phỏng đăng nhập')} ${SSO_NAME[provider]}`} sub="Chỉ có trong bản xem trước giao diện. Bản thật chuyển tới trang đăng nhập của nhà cung cấp.">
      <div className="ax-sim" data-state="sso-simulator">
        <span className="ax-sim-mark"><M size={22} /></span>
        {identities.map((x) => (
          <button key={x.email} type="button" className="ax-ws-card ax-sim-id" onClick={() => nav(`/auth/callback?code=${authorize(provider, x.email, invite)}`, { replace: true })}>
            <span className="ax-ws-meta"><b>{x.name}</b><span className="ax-muted">{x.email} · {t(x.note)}</span></span><span className="ax-chev" aria-hidden>→</span>
          </button>
        ))}
        <button type="button" className="ax-btn secondary" onClick={() => nav('/auth/callback?error=access_denied', { replace: true })}>{t('Huỷ')}</button>
      </div>
    </AuthLayout>
  );
}
