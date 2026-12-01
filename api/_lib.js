import crypto from 'node:crypto';

const SHEET_ID = () => { const v = process.env.SHEET_ID; if (!v) throw new Error('SHEET_ID missing'); return v; };
const COOKIE = '__Host-masia';
const MAX_AGE = 60 * 60 * 24 * 30; // 30 days

function sa() {
  const raw = process.env.GOOGLE_SERVICE_ACCOUNT_JSON;
  if (!raw) return null;
  const txt = raw.trim().startsWith('{') ? raw : Buffer.from(raw, 'base64').toString('utf8');
  return JSON.parse(txt);
}
function password() {
  const p = process.env.APP_PASSWORD || '';
  if (p.length < 12) throw new Error('APP_PASSWORD missing or shorter than 12 characters');
  return p;
}
// Signing key changes if the password changes, which logs every device out.
function key() {
  return crypto.createHash('sha256').update('masia|' + password() + '|' + (process.env.SHEET_ID || '')).digest();
}
const sha = s => crypto.createHash('sha256').update(String(s)).digest();

export function checkPassword(given) {
  return crypto.timingSafeEqual(sha(given || ''), sha(password()));
}
export function sessionCookie() {
  const exp = Math.floor(Date.now() / 1000) + MAX_AGE;
  const sig = crypto.createHmac('sha256', key()).update('s|' + exp).digest('base64url');
  return `${COOKIE}=${exp}.${sig}; Path=/; Max-Age=${MAX_AGE}; HttpOnly; Secure; SameSite=Strict`;
}
export const clearCookie = () => `${COOKIE}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Strict`;
export function authed(req) {
  const m = (req.headers.cookie || '').match(new RegExp(COOKIE + '=(\\d+)\\.([A-Za-z0-9_-]+)'));
  if (!m) return false;
  if (+m[1] < Date.now() / 1000) return false;
  const want = crypto.createHmac('sha256', key()).update('s|' + m[1]).digest();
  const got = Buffer.from(m[2], 'base64url');
  return got.length === want.length && crypto.timingSafeEqual(got, want);
}

// Keyless access: Vercel's OIDC token is exchanged with Google (Workload Identity
// Federation) for a short-lived token of the Sheet's service account. No key file exists.
let oidc = null;
export const useRequest = req => { oidc = req.headers['x-vercel-oidc-token'] || process.env.VERCEL_OIDC_TOKEN || null; };
const SCOPE = 'https://www.googleapis.com/auth/spreadsheets';
let tok = null;
async function post(url, body, headers = {}) {
  const r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error((j.error_description || j.error?.message || j.error || 'HTTP ' + r.status) + ' at ' + new URL(url).host);
  return j;
}
async function federatedToken() {
  const pn = process.env.GCP_PROJECT_NUMBER, saEmail = process.env.GCP_SERVICE_ACCOUNT_EMAIL;
  const pool = process.env.GCP_POOL_ID || 'vercel', prov = process.env.GCP_PROVIDER_ID || 'vercel';
  if (!pn || !saEmail) throw new Error('GCP_PROJECT_NUMBER or GCP_SERVICE_ACCOUNT_EMAIL missing');
  if (!oidc) throw new Error('No Vercel OIDC token on this request');
  const sts = await post('https://sts.googleapis.com/v1/token', {
    grantType: 'urn:ietf:params:oauth:grant-type:token-exchange',
    audience: `//iam.googleapis.com/projects/${pn}/locations/global/workloadIdentityPools/${pool}/providers/${prov}`,
    scope: 'https://www.googleapis.com/auth/cloud-platform',
    requestedTokenType: 'urn:ietf:params:oauth:token-type:access_token',
    subjectTokenType: 'urn:ietf:params:oauth:token-type:jwt',
    subjectToken: oidc });
  const g = await post(`https://iamcredentials.googleapis.com/v1/projects/-/serviceAccounts/${saEmail}:generateAccessToken`,
    { scope: [SCOPE], lifetime: '3600s' }, { authorization: 'Bearer ' + sts.access_token });
  return { v: g.accessToken, exp: Date.parse(g.expireTime) };
}
async function keyToken(s) {
  const now = Math.floor(Date.now() / 1000);
  const b = o => Buffer.from(JSON.stringify(o)).toString('base64url');
  const unsigned = b({ alg: 'RS256', typ: 'JWT' }) + '.' + b({ iss: s.client_email, scope: SCOPE,
    aud: 'https://oauth2.googleapis.com/token', iat: now, exp: now + 3600 });
  const sig = crypto.createSign('RSA-SHA256').update(unsigned).sign(s.private_key, 'base64url');
  const r = await fetch('https://oauth2.googleapis.com/token', { method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: unsigned + '.' + sig }) });
  const j = await r.json();
  if (!r.ok) throw new Error('Google auth failed: ' + (j.error_description || j.error || r.status));
  return { v: j.access_token, exp: Date.now() + j.expires_in * 1000 };
}
async function token() {
  if (tok && tok.exp > Date.now() + 60000) return tok.v;
  const s = sa();
  tok = s ? await keyToken(s) : await federatedToken();
  return tok.v;
}
const base = r => `https://sheets.googleapis.com/v4/spreadsheets/${SHEET_ID()}/values/${encodeURIComponent(r)}`;
export async function readRange(range) {
  const r = await fetch(base(range), { headers: { authorization: 'Bearer ' + await token() } });
  const j = await r.json();
  if (!r.ok) throw new Error(j.error?.message || 'read failed');
  return { range: j.range, values: j.values || [] };
}
export async function writeRange(range, values) {
  const r = await fetch(base(range) + '?valueInputOption=USER_ENTERED', {
    method: 'PUT', headers: { authorization: 'Bearer ' + await token(), 'content-type': 'application/json' },
    body: JSON.stringify({ range, majorDimension: 'ROWS', values }) });
  const j = await r.json();
  if (!r.ok) throw new Error(j.error?.message || 'write failed');
  return { updatedCells: j.updatedCells };
}

// Only these ranges can ever be read or written through the app.
export const READS = ["'Monthly balances'!A1:P200", 'Planning!B4:K34', "'Cost of living'!A1:C120", 'Portfolio!A4:P19'];
const MB = /^'Monthly balances'!([ABDFGHIJKMO])(\d{1,3})(?::([ABDFGHIJKMO])(\d{1,3}))?$/;
const PLAN = /^Planning!(C6|C7|C9|C11|C16|C17|C18|C19|J6|J14|J15)$/;
export function writeAllowed(range, values) {
  if (!Array.isArray(values) || values.length !== 1 || !Array.isArray(values[0])) return false;
  if (values[0].some(v => !(typeof v === 'number' || (typeof v === 'string' && v.length <= 40)))) return false;
  if (PLAN.test(range)) return values[0].length === 1;
  const m = range.match(MB);
  if (!m) return false;
  const row = +m[2];
  if (row < 2 || row > 400) return false;
  if (!m[3]) return values[0].length === 1;
  if (+m[4] !== row || m[3] < m[1]) return false;
  for (let c = m[1].charCodeAt(0); c <= m[3].charCodeAt(0); c++) if (!'ABDFGHIJKMO'.includes(String.fromCharCode(c))) return false;
  return values[0].length === m[3].charCodeAt(0) - m[1].charCodeAt(0) + 1;
}
export const noStore = res => { res.setHeader('Cache-Control', 'no-store, private'); };
