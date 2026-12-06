// Configuração pública da web. Tudo aqui vai para o navegador: nada de segredo.
// Rotas da vitrine simplificada: docs/vitrine-simplificada.md.

const LOCAL = location.hostname === 'localhost' || location.hostname === '127.0.0.1';

/** WhatsApp da loja, só dígitos com DDI e DDD (usado em https://wa.me/). */
export const WHATSAPP_NUMBER = '558191805542';

/**
 * Rotas atendidas pelos mocks de /mocks, no formato "MÉTODO /caminho" do contrato
 * (":param" no lugar dos ids). Conforme a API Spring ficar pronta, apague a linha da
 * rota e ela passa a ir para o servidor de verdade. Lista vazia = tudo na API.
 * Por segurança, fora de localhost os mocks ficam sempre desligados.
 */
const MOCKED_ROUTES = [
  // Acesso do administrador (único login do site)
  'GET /auth/csrf',
  'GET /auth/me',
  'POST /auth/login',
  'POST /auth/mfa/verify',
  'POST /auth/logout',
  // Vitrine pública (sem conta)
  'GET /home',
  'GET /vehicles',
  'GET /vehicles/:id',
  'POST /vehicles/:id/whatsapp-click',
  // Painel: só veículos
  'GET /admin/vehicles',
  'GET /admin/vehicles/:id',
  'POST /admin/vehicles',
  'PATCH /admin/vehicles/:id',
  'PUT /admin/vehicles/:id/promotion',
  'DELETE /admin/vehicles/:id/promotion',
  'PUT /admin/vehicles/:id/sold',
];

export const config = Object.freeze({
  // Local: API Spring em localhost:8080 (profile dev). Produção: domínio próprio (contrato §1).
  apiBase: LOCAL ? 'http://localhost:8080/api/v1' : 'https://api.nettomotos.com.br/api/v1',
  requestTimeoutMs: 10000,

  mockedRoutes: Object.freeze(LOCAL ? MOCKED_ROUTES : []),
  mockDelayMs: 600, // atraso simulado, para dar para ver os esqueletos

  whatsappNumber: WHATSAPP_NUMBER,
});
