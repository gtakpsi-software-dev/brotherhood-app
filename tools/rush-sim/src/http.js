const { record } = require('./stats');

const TIMEOUT_MS = 30000;

const routeKey = (path) =>
  path
    .split('?')[0]
    .replace(/\/checkin\/token\/[^/]+/, '/checkin/token/:token')
    .replace(/[a-f0-9]{24}/gi, ':id')
    .replace(/R-\d{2,4}/g, ':code')
    .replace(/\d{4}-\d{2}-\d{2}/g, ':date');

class ApiError extends Error {
  constructor(what, res) {
    super(`${what} failed: ${res.status || 'no response'} ${res.message}`);
    this.status = res.status;
    this.res = res;
  }
}

const request = async (service, base, { method = 'GET', path, token, body, form, ip, timeoutMs = TIMEOUT_MS }) => {
  const headers = {};
  if (token) headers.authorization = `Bearer ${token}`;
  if (ip) headers['x-forwarded-for'] = ip;
  let payload;
  if (form) payload = form;
  else if (body !== undefined) {
    headers['content-type'] = 'application/json';
    payload = JSON.stringify(body);
  }
  const started = performance.now();
  const out = { status: 0, ok: false, data: null, text: '', html: false, message: '' };
  try {
    const res = await fetch(base + path, { method, headers, body: payload, signal: AbortSignal.timeout(timeoutMs) });
    out.status = res.status;
    out.ok = res.status >= 200 && res.status < 300;
    const type = res.headers.get('content-type') || '';
    out.html = type.includes('text/html');
    if (type.includes('json')) out.data = await res.json().catch(() => null);
    else out.text = await res.text().catch(() => '');
    out.message = out.data?.message || (out.ok ? '' : out.text.slice(0, 120).replace(/\s+/g, ' '));
  } catch (error) {
    out.message = error.name === 'TimeoutError' ? 'timed out' : error.message;
  } finally {
    out.ms = performance.now() - started;
    record(`${service} ${method} ${routeKey(path)}`, out.ms, out.status);
  }
  return out;
};

const client = (service, base, prefix, { token, ip } = {}) => {
  const call = (method) => (path, body, extra = {}) => request(service, base, { method, path: prefix + path, token, ip, body, ...extra });
  return { get: call('GET'), post: call('POST'), put: call('PUT'), patch: call('PATCH'), del: call('DELETE') };
};

const must = (res, what) => {
  if (!res.ok) throw new ApiError(what, res);
  return res.data;
};

module.exports = { request, client, must, ApiError, routeKey };
