// Configuração pública da web. Tudo aqui vai para o navegador: nada de segredo.
// Fonte da verdade das rotas: docs/api-contrato.md.

const LOCAL = location.hostname === 'localhost' || location.hostname === '127.0.0.1';

/** WhatsApp da loja, só dígitos com DDI e DDD (usado em https://wa.me/). */
export const WHATSAPP_NUMBER = '5581900000000'; // [número da loja]

/**
 * Rotas atendidas pelos mocks de /mocks, no formato "MÉTODO /caminho" do contrato
 * (":param" no lugar dos ids). Conforme a API Spring ficar pronta, apague a linha da
 * rota e ela passa a ir para o servidor de verdade. Lista vazia = tudo na API.
 * Por segurança, fora de localhost os mocks ficam sempre desligados.
 */
const MOCKED_ROUTES = [
  // 6.1 Autenticação e conta
  'GET /auth/csrf',
  'GET /auth/me',
  'POST /auth/register',
  'POST /auth/login',
  'POST /auth/mfa/verify',
  'POST /auth/logout',
  'POST /auth/password/forgot',
  'POST /auth/password/reset',
  'GET /me',
  'PATCH /me',
  'PUT /me/password',
  'GET /me/sessions',
  'DELETE /me/sessions/:id',
  'POST /me/sessions/revoke-others',
  'GET /me/security-events',
  'POST /me/mfa/totp',
  'POST /me/mfa/totp/confirm',
  'DELETE /me/mfa',
  'POST /me/passkeys/options',
  'POST /me/passkeys',
  'DELETE /me/passkeys/:id',
  'GET /me/addresses',
  'POST /me/addresses',
  'PATCH /me/addresses/:id',
  'DELETE /me/addresses/:id',
  'POST /me/addresses/:id/default',
  'GET /me/notification-preferences',
  'PUT /me/notification-preferences',
  'GET /me/notifications',
  'POST /me/notifications/read',
  'GET /me/consents',
  'PUT /me/consents/:purpose',
  'POST /me/data-export',
  'POST /me/account-deletion',
  // 6.2 Catálogo
  'GET /home',
  'GET /categories',
  'GET /brands',
  'GET /models',
  'GET /models/:id',
  'GET /models/:id/related',
  'GET /models/:id/reviews',
  'GET /models/:id/questions',
  'GET /search/suggest',
  // 6.3 Pedidos
  'POST /orders',
  'GET /me/orders',
  'GET /me/orders/:code',
  'POST /me/orders/:code/cancel',
  'POST /me/orders/:code/whatsapp-opened',
  'POST /models/:id/reviews',
  'POST /models/:id/questions',
  'GET /me/questions',
  'GET /me/reviews/pending',
  'GET /me/recently-viewed',
  // 6.4 Painel
  'GET /admin/dashboard',
  'GET /admin/orders',
  'GET /admin/orders/:id',
  'POST /admin/orders/:id/payments',
  'POST /admin/payments/:id/revert',
  'PATCH /admin/orders/:id/status',
  'GET /admin/models',
  'GET /admin/models/:id',
  'POST /admin/models',
  'PATCH /admin/models/:id',
  'POST /admin/models/:id/archive',
  'GET /admin/customers',
  'GET /admin/customers/:id',
  'PUT /admin/customers/:id/note',
  'GET /admin/reviews',
  'PATCH /admin/reviews/:id',
  'GET /admin/questions',
  'POST /admin/questions/:id/answer',
  'GET /admin/sales/export',
  'GET /admin/settings',
  'PATCH /admin/settings',
];

export const config = Object.freeze({
  // Local: API Spring em localhost:8080 (profile dev). Produção: domínio próprio (contrato §1).
  apiBase: LOCAL ? 'http://localhost:8080/api/v1' : 'https://api.nettomotos.com.br/api/v1',
  requestTimeoutMs: 10000,

  mockedRoutes: Object.freeze(LOCAL ? MOCKED_ROUTES : []),
  mockDelayMs: 600, // atraso simulado, para dar para ver os esqueletos

  whatsappNumber: WHATSAPP_NUMBER,
  termsVersion: '2026-11', // versão dos termos enviada no cadastro
});
