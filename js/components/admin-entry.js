// Entrada do painel para administradores: botão no cabeçalho (tablet e desktop)
// e menu lateral (celular). Para clientes e visitantes nada aparece, e a loja
// continua igual. A proteção real é da API (403 em /admin/* para quem não é admin).
import { http } from '../lib/http.js';
import { isAdmin } from '../lib/session.js';

const DESKTOP = window.matchMedia('(min-width: 768px)');

function initSideMenu() {
  const dialog = document.getElementById('side-menu');
  const toggle = document.getElementById('admin-menu-toggle');
  if (!(dialog instanceof HTMLDialogElement) || !toggle) return;

  toggle.hidden = false;
  toggle.addEventListener('click', () => dialog.showModal());
  dialog.querySelector('.side-menu__close').addEventListener('click', () => dialog.close());

  // toque no fundo escurecido (à direita do menu) fecha
  dialog.addEventListener('click', (event) => {
    if (event.target === dialog && event.clientX > dialog.getBoundingClientRect().right) dialog.close();
  });

  // em telas maiores o botão do cabeçalho assume
  DESKTOP.addEventListener('change', (event) => {
    if (event.matches && dialog.open) dialog.close();
  });
}

async function showPendingCount() {
  const badge = document.getElementById('admin-pending');
  if (!badge) return;
  try {
    const orders = await http.get('/admin/orders?status=aguard&size=50');
    const pending = orders.items.filter((o) => o.status === 'aguard').length;
    badge.textContent = `${pending} a confirmar`;
    badge.hidden = pending === 0;
  } catch {
    // sem a contagem o cartão continua funcionando
  }
}

export async function initAdminEntry() {
  if (!(await isAdmin())) return;
  const link = document.getElementById('admin-link');
  if (link) link.hidden = false;
  initSideMenu();
  showPendingCount();
}
