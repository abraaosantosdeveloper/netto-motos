// Sessão do administrador. A sessão de verdade é o cookie HttpOnly __Host-nm_sid, que o JS
// nunca lê: aqui guardamos só, em memória, a resposta de GET /auth/me. Clientes não têm conta.
// Esconder ou mostrar coisas é conforto de interface: quem bloqueia é a API (403 em /admin/*).
import { http, resetCsrfToken } from './http.js';

/** @typedef {{ id: string, name: string, displayName: string, role: 'owner'|'staff', mfaRequired: boolean }} Me */

let pending = null;

/** @returns {Promise<Me | null>} null para visitante (401) ou falha de rede */
export function getSession() {
  pending ??= http.get('/auth/me', { redirectOn401: false }).catch(() => null);
  return pending;
}

/** true só com sessão completa (senha + código). */
export async function isAdmin() {
  const me = await getSession();
  return Boolean(me && !me.mfaRequired);
}

/**
 * POST /auth/login (e-mail + senha). A API envia um código de 6 dígitos para o e-mail
 * do administrador e responde { mfaRequired: true }; a tela pede o código com verifyCode().
 */
export async function signIn({ email, password }) {
  const result = await http.post('/auth/login', { email, password }, { redirectOn401: false });
  resetCsrfToken(); // a sessão foi rotacionada
  return result;
}

/** POST /auth/mfa/verify com o código de 6 dígitos recebido por e-mail. */
export async function verifyCode(code) {
  const me = await http.post('/auth/mfa/verify', { code }, { redirectOn401: false });
  resetCsrfToken();
  pending = Promise.resolve(me);
  return me;
}

/** POST /auth/logout: revoga a sessão, limpa a memória e renova o CSRF. */
export async function signOut() {
  try {
    await http.post('/auth/logout', undefined, { redirectOn401: false });
  } finally {
    resetCsrfToken();
    pending = Promise.resolve(null);
  }
}
