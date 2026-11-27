// Cliente HTTP único da web. Páginas não chamam fetch diretamente (guia §3.3).
// Cuida de: base da API, timeout, CSRF, Idempotency-Key e erros Problem Details.
import { config } from '../config.js';

export class ApiError extends Error {
  /** @param {{status:number,title?:string,detail?:string,correlationId?:string}} problem */
  constructor(problem) {
    super(problem.detail || problem.title || 'Erro inesperado');
    this.name = 'ApiError';
    this.status = problem.status;
    this.title = problem.title;
    this.correlationId = problem.correlationId;
  }
}

const UNSAFE_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);
let csrfToken = null;

async function getCsrfToken() {
  if (!csrfToken) {
    const data = await request('GET', '/auth/csrf');
    csrfToken = data.token;
  }
  return csrfToken;
}

/** Chamar depois do login/logout: a sessão nova tem outro token. */
export function resetCsrfToken() {
  csrfToken = null;
}

async function request(method, path, { body, signal, idempotencyKey } = {}) {
  if (config.useMocks && method === 'GET') {
    return mockRequest(path, signal);
  }

  const headers = { Accept: 'application/json' };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (UNSAFE_METHODS.has(method)) headers['X-CSRF-Token'] = await getCsrfToken();
  if (idempotencyKey) headers['Idempotency-Key'] = idempotencyKey;

  const timeout = AbortSignal.timeout(config.requestTimeoutMs);
  const response = await fetch(config.apiBase + path, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
    credentials: 'same-origin',
    signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
  });

  if (response.status === 204) return null;

  const data = await response.json().catch(() => null);
  if (!response.ok) {
    throw new ApiError(data ?? { status: response.status, title: 'Erro inesperado' });
  }
  return data;
}

export const http = {
  get: (path, options) => request('GET', path, options),
  post: (path, body, options) => request('POST', path, { ...options, body }),
  patch: (path, body, options) => request('PATCH', path, { ...options, body }),
  delete: (path, options) => request('DELETE', path, options),
};

// ---------- Mocks (só desenvolvimento) ----------
const MOCK_ROUTES = [
  { match: /^\/models\b/, file: 'products.json' },
  { match: /^\/auth\/me\b/, file: 'sessao.json', fast: true },
  // painel do lojista
  { match: /^\/admin\/dashboard\b/, file: 'painel/resumo.json' },
  { match: /^\/admin\/orders\b/, file: 'painel/pedidos.json' },
  { match: /^\/admin\/models\b/, file: 'painel/modelos.json' },
  { match: /^\/admin\/customers\b/, file: 'painel/clientes.json' },
];

async function mockRequest(path, signal) {
  const route = MOCK_ROUTES.find((r) => r.match.test(path));
  if (!route) throw new ApiError({ status: 404, title: 'Mock não encontrado' });

  // a sessão responde rápido de verdade; o atraso é só para ver os esqueletos das listas
  if (!route.fast) await new Promise((resolve) => setTimeout(resolve, config.mockDelayMs));
  signal?.throwIfAborted();

  const response = await fetch(new URL(`../../mocks/${route.file}`, import.meta.url));
  return response.json();
}
