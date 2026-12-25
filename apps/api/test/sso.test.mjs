import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createServer } from 'node:http';
import { after, before, describe, test } from 'node:test';
import { account, apiBase, call, dropDatabase, ownerUrl, setupDatabase, sql, startApi, stopApi } from './helpers.mjs';

// Google / Microsoft sign-in against a local fake provider that plays the token endpoint: PKCE, state, nonce,
// verified-email rules, account linking, single-use codes. No real provider is contacted.
const GOOGLE_ID = 'test-google-client';
const MS_ID = 'test-ms-client';
const MS_CONSUMER = '9188040d-6c67-4c5b-b112-36a304b66dad';
const pending = new Map(); // code -> { claims, challenge }
let fake, fakeBase;
const jwt = (claims) => ['{"alg":"none"}', JSON.stringify(claims)].map((s) => Buffer.from(s).toString('base64url')).join('.') + '.sig';

before(async () => {
  fake = createServer(async (req, res) => {
    let body = ''; for await (const ch of req) body += ch;
    const f = new URLSearchParams(body);
    const p = pending.get(f.get('code'));
    const okVerifier = p && createHash('sha256').update(f.get('code_verifier') ?? '').digest('base64url') === p.challenge;
    if (!okVerifier || !f.get('client_secret')) { res.writeHead(400, { 'Content-Type': 'application/json' }); return res.end('{"error":"invalid_grant"}'); }
    pending.delete(f.get('code'));
    res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify({ id_token: jwt(p.claims), access_token: 'x' }));
  });
  await new Promise((r) => fake.listen(0, '127.0.0.1', r));
  fakeBase = `http://127.0.0.1:${fake.address().port}`;
  await setupDatabase();
  await startApi({
    GOOGLE_CLIENT_ID: '', GOOGLE_CLIENT_SECRET: '', MICROSOFT_CLIENT_ID: '', MICROSOFT_CLIENT_SECRET: '', APP_URL: '', VERCEL_PROJECT_PRODUCTION_URL: '',
    SSO_GOOGLE_AUTH_URL: `${fakeBase}/google/auth`, SSO_GOOGLE_TOKEN_URL: `${fakeBase}/google/token`,
    SSO_MICROSOFT_AUTH_URL: `${fakeBase}/ms/auth`, SSO_MICROSOFT_TOKEN_URL: `${fakeBase}/ms/token`,
  });
});
after(async () => { await stopApi(); await dropDatabase(); fake.close(); });

const enable = () => Object.assign(process.env, { GOOGLE_CLIENT_ID: GOOGLE_ID, GOOGLE_CLIENT_SECRET: 'g-secret', MICROSOFT_CLIENT_ID: MS_ID, MICROSOFT_CLIENT_SECRET: 'm-secret' });

/** Runs start → provider → callback; `claims(nonce)` builds the ID token. Returns the redirect target of the callback. */
async function signIn(provider, claims, { tamperState = false, providerError } = {}) {
  const s = await fetch(`${apiBase()}/auth/sso/${provider}/start`, { redirect: 'manual' });
  assert.equal(s.status, 302);
  const auth = new URL(s.headers.get('location'));
  const cookie = s.headers.get('set-cookie').split(';')[0];
  const code = `pc_${Math.random().toString(36).slice(2)}`;
  pending.set(code, { claims: claims(auth.searchParams.get('nonce')), challenge: auth.searchParams.get('code_challenge') });
  const q = providerError ? `error=${providerError}` : `code=${code}&state=${tamperState ? 'other' : auth.searchParams.get('state')}`;
  const cb = await fetch(`${apiBase()}/auth/sso/${provider}/callback?${q}`, { redirect: 'manual', headers: { cookie } });
  assert.equal(cb.status, 302);
  return { auth, back: new URL(cb.headers.get('location')) };
}
const exchange = (code) => call('/auth/sso/exchange', { method: 'POST', body: { code } });
const google = (email, sub, extra = {}) => (nonce) => ({ iss: 'https://accounts.google.com', aud: GOOGLE_ID, sub, email, email_verified: true, name: 'Lan Nguyễn', nonce, exp: Math.floor(Date.now() / 1000) + 600, ...extra });

describe('third-party sign-in', () => {
  test('no credentials: no providers listed, start falls back to the app with an error', async () => {
    assert.deepEqual((await call('/auth/sso/providers')).body, { providers: [] });
    const s = await fetch(`${apiBase()}/auth/sso/google/start`, { redirect: 'manual' });
    assert.equal(s.status, 302);
    assert.match(s.headers.get('location'), /\/auth\/callback\?error=failed$/);
  });

  test('start: PKCE S256, state, nonce, exact redirect URI, httpOnly flow cookie', async () => {
    enable();
    assert.deepEqual((await call('/auth/sso/providers')).body, { providers: ['google', 'microsoft'] });
    const s = await fetch(`${apiBase()}/auth/sso/google/start`, { redirect: 'manual' });
    const u = new URL(s.headers.get('location'));
    assert.equal(u.origin + u.pathname, `${fakeBase}/google/auth`);
    assert.equal(u.searchParams.get('client_id'), GOOGLE_ID);
    assert.equal(u.searchParams.get('code_challenge_method'), 'S256');
    assert.equal(u.searchParams.get('redirect_uri'), `${apiBase()}/auth/sso/google/callback`);
    assert.ok(u.searchParams.get('state') && u.searchParams.get('nonce'));
    assert.match(s.headers.get('set-cookie'), /HttpOnly; SameSite=Lax/);
  });

  test('new Google account: created, one-time code, session works; code cannot be reused', async () => {
    const { back } = await signIn('google', google('lan.new@qa.sotasync.test', 'g-1'));
    assert.equal(back.pathname, '/auth/callback');
    const r = await exchange(back.searchParams.get('code'));
    assert.equal(r.status, 200);
    assert.equal(r.body.email, 'lan.new@qa.sotasync.test');
    assert.equal(r.body.created, true);
    assert.equal(r.body.displayName, 'Lan Nguyễn');
    assert.equal((await call('/workspaces', { token: r.body.token })).status, 200);
    assert.equal((await exchange(back.searchParams.get('code'))).status, 400);
    // No usable password for an SSO-only account.
    assert.equal((await call('/auth/login', { method: 'POST', body: { email: 'lan.new@qa.sotasync.test', password: 'any-guess-password-1' } })).status, 401);
  });

  test('verified email of an existing password account links it; next time the identity alone signs in', async () => {
    const a = await account('linker');
    const first = await exchange((await signIn('google', google(a.email.toUpperCase(), 'g-2'))).back.searchParams.get('code'));
    assert.equal(first.status, 200);
    assert.equal(first.body.linked, true);
    assert.equal(first.body.email, a.email);
    const again = await exchange((await signIn('google', google('changed@qa.sotasync.test', 'g-2'))).back.searchParams.get('code'));
    assert.equal(again.body.linked, false);
    assert.equal(again.body.email, a.email);
    const rows = await sql(ownerUrl, `SELECT action FROM "AuditEvent" WHERE "entityId" = (SELECT id FROM "User" WHERE email = $1) ORDER BY "at"`, [a.email]);
    assert.ok(rows.some((r) => r.action === 'account.identity_linked'));
  });

  test('unverified email is refused with a stable code and nothing is created', async () => {
    const { back } = await signIn('google', google('nover@qa.sotasync.test', 'g-3', { email_verified: false }));
    const r = await exchange(back.searchParams.get('code'));
    assert.equal(r.status, 403);
    assert.equal(r.body.code, 'SSO_EMAIL_UNVERIFIED');
    assert.equal((await sql(ownerUrl, `SELECT 1 FROM "User" WHERE email = 'nover@qa.sotasync.test'`)).length, 0);
  });

  test('Microsoft: personal account accepted; work account without verified-domain claim refused', async () => {
    const ms = (email, sub, tid, extra = {}) => (nonce) => ({ iss: `https://login.microsoftonline.com/${tid}/v2.0`, aud: MS_ID, sub, tid, email, name: 'Minh Trần', nonce, exp: Math.floor(Date.now() / 1000) + 600, ...extra });
    const ok = await exchange((await signIn('microsoft', ms('minh@outlook.test', 'm-1', MS_CONSUMER))).back.searchParams.get('code'));
    assert.equal(ok.status, 200);
    const work = '11111111-2222-3333-4444-555555555555';
    const no = await exchange((await signIn('microsoft', ms('boss@corp.test', 'm-2', work))).back.searchParams.get('code'));
    assert.equal(no.body.code, 'SSO_EMAIL_UNVERIFIED');
    const yes = await exchange((await signIn('microsoft', ms('boss@corp.test', 'm-3', work, { xms_edov: true }))).back.searchParams.get('code'));
    assert.equal(yes.status, 200);
  });

  test('wrong state, wrong nonce, wrong audience, expired token, cancelled: no account, generic failure', async () => {
    const st = await signIn('google', google('s1@qa.sotasync.test', 'g-4'), { tamperState: true });
    assert.equal(st.back.search, '?error=failed');
    const nonce = await exchange((await signIn('google', (n) => google('s2@qa.sotasync.test', 'g-5')(n + 'x'))).back.searchParams.get('code'));
    assert.equal(nonce.body.code, 'SSO_FAILED');
    const aud = await exchange((await signIn('google', google('s3@qa.sotasync.test', 'g-6', { aud: 'someone-else' }))).back.searchParams.get('code'));
    assert.equal(aud.body.code, 'SSO_FAILED');
    const exp = await exchange((await signIn('google', google('s4@qa.sotasync.test', 'g-7', { exp: 1 }))).back.searchParams.get('code'));
    assert.equal(exp.body.code, 'SSO_FAILED');
    const cancel = await signIn('google', google('s5@qa.sotasync.test', 'g-8'), { providerError: 'access_denied' });
    assert.equal(cancel.back.search, '?error=access_denied');
    assert.equal((await sql(ownerUrl, `SELECT 1 FROM "User" WHERE email LIKE 's_@qa.sotasync.test'`)).length, 0);
  });

  test('callback without the flow cookie (another browser) fails', async () => {
    const s = await fetch(`${apiBase()}/auth/sso/google/start`, { redirect: 'manual' });
    const state = new URL(s.headers.get('location')).searchParams.get('state');
    const cb = await fetch(`${apiBase()}/auth/sso/google/callback?code=x&state=${state}`, { redirect: 'manual' });
    assert.match(cb.headers.get('location'), /error=failed$/);
  });
});
