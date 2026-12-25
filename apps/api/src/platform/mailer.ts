/**
 * Email provider adapter. Configured only through environment variables (no secrets in code or logs):
 *   EMAIL_PROVIDER=resend      the only adapter today (HTTPS API; any Resend-compatible endpoint)
 *   EMAIL_API_KEY              provider key (Vercel env / secret store)
 *   EMAIL_FROM                 verified sender, e.g. "SotaSync <no-reply@example.vn>"
 *   EMAIL_API_URL              optional override of the endpoint (tests, regional endpoints)
 *   EMAIL_ALLOWED_DOMAINS      optional comma list; when set, other recipient domains are blocked (Staging guard)
 * Without EMAIL_PROVIDER + key + from, nothing is sent and messages stay queued: the product never pretends.
 */
export type SendResult = { ok: true; id: string } | { ok: false; retryable: boolean; error: string };
export interface OutgoingMail { id: string; to: string; toName: string | null; subject: string; text: string; attachment?: { filename: string; content: Uint8Array } | null }

export function mailConfig() {
  const provider = process.env.EMAIL_PROVIDER?.trim() || null;
  const configured = provider === 'resend' && !!process.env.EMAIL_API_KEY && !!process.env.EMAIL_FROM;
  const allowed = (process.env.EMAIL_ALLOWED_DOMAINS ?? '').split(',').map((d) => d.trim().toLowerCase()).filter(Boolean);
  return { provider: configured ? provider : null, configured, from: configured ? process.env.EMAIL_FROM! : null, allowedDomains: allowed };
}
export const recipientAllowed = (address: string, allowed: string[]) => !allowed.length || allowed.includes(address.split('@')[1]?.toLowerCase() ?? '');

/** Sends one message. The message id doubles as the provider idempotency key, so a retry after a timeout cannot send twice. */
export async function sendMail(m: OutgoingMail): Promise<SendResult> {
  const cfg = mailConfig();
  if (!cfg.configured) return { ok: false, retryable: true, error: 'provider_not_configured' };
  const url = process.env.EMAIL_API_URL || 'https://api.resend.com/emails';
  try {
    const r = await fetch(url, {
      method: 'POST', signal: AbortSignal.timeout(10_000),
      headers: { Authorization: `Bearer ${process.env.EMAIL_API_KEY}`, 'Content-Type': 'application/json', 'Idempotency-Key': m.id },
      body: JSON.stringify({ from: cfg.from, to: [m.toName ? `${m.toName.replace(/[<>"]/g, '')} <${m.to}>` : m.to], subject: m.subject, text: m.text,
        ...(m.attachment ? { attachments: [{ filename: m.attachment.filename, content: Buffer.from(m.attachment.content).toString('base64') }] } : {}) }),
    });
    const body = await r.json().catch(() => ({})) as { id?: string; message?: string; name?: string };
    if (r.ok && body.id) return { ok: true, id: String(body.id) };
    const reason = `HTTP ${r.status}${body.name ? ` ${body.name}` : ''}${body.message ? `: ${String(body.message).slice(0, 200)}` : ''}`;
    return { ok: false, retryable: r.status === 429 || r.status >= 500 || (r.ok && !body.id), error: reason };
  } catch (e) {
    return { ok: false, retryable: true, error: e instanceof Error && e.name === 'TimeoutError' ? 'timeout' : 'network_error' };
  }
}
