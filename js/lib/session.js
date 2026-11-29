// Sessão de quem está usando o site. A sessão de verdade é o cookie HttpOnly
// __Host-nm_sid, que o JS nunca lê: aqui só guardamos em memória a resposta de
// GET /auth/me (nome e papel) para decidir o que mostrar. Nada vai para storage.
// Esconder ou mostrar coisas é só conforto de interface: quem bloqueia é a API.
import { config } from '../config.js';
import { http, resetCsrfToken } from './http.js';

/** @typedef {{ id: string, name: string, displayName: string, role: 'customer'|'staff'|'owner', mfaRequired: boolean, emailVerified: boolean }} Me */

let pending = null;
const listeners = new Set();

/** @returns {Promise<Me | null>} null para visitante (401) ou falha de rede */
export function getSession() {
  pending ??= http.get('/auth/me', { redirectOn401: false }).catch(() => null);
  return pending;
}

/** Avisa quem desenha o cabeçalho quando a sessão muda (entrar, sair). */
export function onSessionChange(fn) {
  listeners.add(fn);
}

function setSession(me) {
  pending = Promise.resolve(me);
  listeners.forEach((fn) => fn(me));
  return me;
}

export const isStaff = (me) => me?.role === 'staff' || me?.role === 'owner';
export const isOwner = (me) => me?.role === 'owner';

/** staff ou owner: veem o painel. */
export async function isAdmin() {
  return isStaff(await getSession());
}

/**
 * POST /auth/login. Se a conta tiver MFA, a resposta é { mfaRequired: true } e a
 * tela pede o código com verifyMfa().
 * @returns {Promise<{ mfaRequired: true } | Me>}
 */
export async function signIn({ login, password }) {
  const result = await http.post('/auth/login', { login, password }, { redirectOn401: false });
  resetCsrfToken(); // a sessão foi rotacionada
  if (result?.mfaRequired && !result.role) return { mfaRequired: true };
  return setSession(result);
}

/** POST /auth/mfa/verify com { code } ou { recoveryCode }. */
export async function verifyMfa({ code, recoveryCode }) {
  const body = recoveryCode ? { recoveryCode } : { code };
  const me = await http.post('/auth/mfa/verify', body, { redirectOn401: false });
  resetCsrfToken();
  return setSession(me);
}

/** POST /auth/register: cria a conta já entrando com ela. */
export async function signUp({ fullName, email, phone, cpf, city, password, acceptTerms }) {
  const me = await http.post('/auth/register', {
    fullName, email, phone, cpf, city, password, acceptTerms: acceptTerms === true, termsVersion: config.termsVersion,
  }, { redirectOn401: false, meta: true });
  resetCsrfToken();
  // 202: o e-mail já tinha conta. A API não diz isso (anti-enumeração) e avisa o dono por e-mail.
  if (me.status === 202 || !me.data) return null;
  return setSession(me.data);
}

/** POST /auth/logout: revoga a sessão, limpa a memória e renova o CSRF. */
export async function signOut() {
  try {
    await http.post('/auth/logout', undefined, { redirectOn401: false });
  } finally {
    resetCsrfToken();
    setSession(null);
  }
}

/** POST /auth/password/forgot (a API responde sempre 202). */
export function forgotPassword(email) {
  return http.post('/auth/password/forgot', { email }, { redirectOn401: false });
}

/** POST /auth/password/reset: o token vai no corpo, nunca na URL. */
export function resetPassword({ token, password }) {
  return http.post('/auth/password/reset', { token, password }, { redirectOn401: false });
}

/** "Sair de todos os outros dispositivos". */
export function revokeOtherSessions() {
  return http.post('/me/sessions/revoke-others');
}

/** Encerra uma sessão específica de "Dispositivos conectados". */
export function revokeSession(id) {
  return http.delete(`/me/sessions/${encodeURIComponent(id)}`);
}
