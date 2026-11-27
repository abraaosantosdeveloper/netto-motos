// Sessão de quem está usando o site (GET /auth/me), pedida uma vez por página.
// Esconder ou mostrar coisas aqui é só conforto de interface: quem protege o
// painel de verdade é a API, que responde 403 em /admin/* para quem não é admin.
import { http } from './http.js';

let pending = null;

/** @returns {Promise<{ id: string, name: string, email: string, role: string } | null>} */
export function getSession() {
  // 401 (sem login) ou falha de rede: trata como visitante
  pending ??= http.get('/auth/me').catch(() => null);
  return pending;
}

export async function isAdmin() {
  const user = await getSession();
  return user?.role === 'admin';
}
