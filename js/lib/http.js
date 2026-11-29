// Cliente HTTP único da web. Páginas não chamam fetch diretamente.
// Segue docs/api-contrato.md: cookie de sessão HttpOnly (credentials: 'include'),
// CSRF só em memória, X-Request-Id, Idempotency-Key, If-Match/ETag e Problem Details.
import { config } from '../config.js';
import { loginUrl } from './return-to.js';

const UNSAFE_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

export class ApiError extends Error {
  /**
   * @param {{ status: number, type?: string, title?: string, detail?: string,
   *           correlationId?: string, errors?: { field: string, message: string }[] }} problem
   * @param {{ retryAfter?: number | null, requestId?: string }} [extra]
   */
  constructor(problem, { retryAfter = null, requestId } = {}) {
    super(problem.detail || problem.title || 'Erro inesperado');
    this.name = 'ApiError';
    this.status = problem.status;
    this.type = problem.type ?? '';
    this.title = problem.title ?? '';
    this.detail = problem.detail ?? '';
    this.errors = Array.isArray(problem.errors) ? problem.errors : [];
    this.correlationId = problem.correlationId ?? requestId ?? '';
    this.retryAfter = retryAfter; // segundos (429)
    this.redirecting = false; // true quando a página já está indo para o login
  }

  get isCsrf() { return this.status === 403 && /csrf/i.test(this.type); }
  get isMfa() { return this.status === 403 && /mfa/i.test(this.type); }
}

// ---------- CSRF: o token fica só nesta variável, nunca em storage ----------
let csrfToken = null;

async function getCsrfToken() {
  if (!csrfToken) {
    const data = await request('GET', '/auth/csrf', { redirectOn401: false });
    csrfToken = data.token;
  }
  return csrfToken;
}

/** Chamar depois de login e logout: a sessão nova tem outro token. */
export function resetCsrfToken() {
  csrfToken = null;
}

// ---------- Mocks por rota (config.mockedRoutes) ----------
const mockPatterns = config.mockedRoutes.map((route) => {
  const [method, pattern] = route.split(' ');
  return { method, regex: new RegExp(`^${pattern.replace(/:[a-zA-Z]+/g, '[^/]+')}$`) };
});

function isMocked(method, path) {
  const pathname = path.split('?')[0];
  return mockPatterns.some((r) => r.method === method && r.regex.test(pathname));
}

async function send(method, path, init) {
  if (isMocked(method, path)) {
    // o módulo de mocks só é baixado quando alguma rota ainda é mockada
    const { mockFetch } = await import('./mock-api.js');
    return mockFetch(method, path, init);
  }
  return fetch(config.apiBase + path, init);
}

/** "120" ou uma data HTTP → segundos */
function parseRetryAfter(value) {
  if (!value) return null;
  const seconds = Number(value);
  if (Number.isFinite(seconds)) return Math.max(1, Math.ceil(seconds));
  const date = Date.parse(value);
  return Number.isNaN(date) ? null : Math.max(1, Math.ceil((date - Date.now()) / 1000));
}

/**
 * @param {string} method
 * @param {string} path  caminho do contrato, sem o apiBase ("/models?type=electric")
 * @param {{ body?: unknown, signal?: AbortSignal, idempotencyKey?: string, ifMatch?: string,
 *           meta?: boolean, raw?: boolean, redirectOn401?: boolean, _csrfRetry?: boolean }} [options]
 *   meta: devolve { data, etag, status } em vez de só os dados (para usar o ETag no If-Match)
 *   raw: devolve o Blob da resposta (exportação CSV)
 *   redirectOn401: false quando 401 é uma resposta esperada (GET /auth/me de visitante)
 */
async function request(method, path, options = {}) {
  const { body, signal, idempotencyKey, ifMatch, meta = false, raw = false, redirectOn401 = true } = options;
  const requestId = crypto.randomUUID();
  const headers = { Accept: raw ? 'text/csv, */*' : 'application/json', 'X-Request-Id': requestId };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (UNSAFE_METHODS.has(method)) headers['X-CSRF-Token'] = await getCsrfToken();
  if (idempotencyKey) headers['Idempotency-Key'] = idempotencyKey;
  if (ifMatch) headers['If-Match'] = ifMatch;

  const timeout = AbortSignal.timeout(config.requestTimeoutMs);
  let response;
  try {
    response = await send(method, path, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      credentials: 'include', // cookie __Host-nm_sid, primário (www. e api. no mesmo site)
      cache: 'no-store',
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
    });
  } catch (error) {
    if (signal?.aborted) throw error; // a tela cancelou de propósito
    throw new ApiError({ status: 0, title: 'Sem conexão', detail: 'Verifique sua conexão e tente de novo.' }, { requestId });
  }

  if (response.ok) {
    const etag = response.headers.get('ETag');
    let data = null;
    if (raw) data = await response.blob();
    else {
      const text = await response.text();
      data = text ? JSON.parse(text) : null;
    }
    return meta ? { data, etag, status: response.status } : data;
  }

  const problem = await response.json().catch(() => ({}));
  const error = new ApiError({ ...problem, status: response.status }, {
    retryAfter: parseRetryAfter(response.headers.get('Retry-After')),
    requestId: response.headers.get('X-Request-Id') ?? requestId,
  });

  // CSRF vencido ou trocado: renova o token e repete uma única vez
  if (error.isCsrf && !options._csrfRetry) {
    csrfToken = null;
    return request(method, path, { ...options, _csrfRetry: true });
  }

  // Sem sessão (401) ou MFA pendente (403): vai para entrar.html com o caminho de volta
  if (redirectOn401 && (error.status === 401 || error.isMfa)) {
    error.redirecting = true;
    location.assign(loginUrl(undefined, { mfa: error.isMfa }));
  }
  throw error;
}

export const http = {
  get: (path, options) => request('GET', path, options),
  post: (path, body, options) => request('POST', path, { ...options, body }),
  put: (path, body, options) => request('PUT', path, { ...options, body }),
  patch: (path, body, options) => request('PATCH', path, { ...options, body }),
  delete: (path, options) => request('DELETE', path, options),
};

/** Chave nova para POST /orders, pagamentos e cancelamentos (repetir a mesma = mesma resposta). */
export function newIdempotencyKey() {
  return crypto.randomUUID();
}
