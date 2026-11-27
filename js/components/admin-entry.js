// Entrada do painel para administradores: botão no cabeçalho (tablet e desktop).
// Para clientes e visitantes nada aparece, e a loja continua igual. No celular o
// acesso fica na página da conta. A proteção real é da API (403 em /admin/*).
import { isAdmin } from '../lib/session.js';

export async function initAdminEntry() {
  if (!(await isAdmin())) return;
  const link = document.getElementById('admin-link');
  if (link) link.hidden = false;
}
