// Painel do lojista: uma página com as telas trocadas pelo endereço (#geral, #pedidos,
// #modelos, #modelos/novo, #clientes, #clientes/<id>), como no canvas "Painel do lojista".
// Só administradores entram: os outros voltam para a loja antes de ver qualquer coisa.
import { showToast } from '../components/toast.js';
import { isAdmin } from '../lib/session.js';
import { loadAll, onChange, pendingCount } from '../painel/store.js';
import { initGeral, renderGeral } from '../painel/geral.js';
import { initPedidos, renderPedidos, resetPedidos } from '../painel/pedidos.js';
import { initModelos, renderModelos, openModelForm, clearSavedMessage } from '../painel/modelos.js';
import { initClientes, renderClientes, renderCliente, findCustomer } from '../painel/clientes.js';

const main = document.getElementById('conteudo');
const scroller = document.getElementById('painel-scroll');
const loading = document.getElementById('painel-loading');
const backLink = document.getElementById('topbar-back');
const pendingBadge = document.querySelector('[data-pending-badge]');

const TITLES = {
  geral: 'Visão geral',
  pedidos: 'Pedidos',
  modelos: 'Modelos',
  'modelos/novo': 'Cadastrar modelo',
  clientes: 'Clientes',
};

let ready = false;
let current = null;

/** "#clientes/carla" → { view: 'clientes/detalhe', section: 'clientes', id: 'carla' } */
function parseRoute() {
  const [section, sub] = decodeURIComponent(location.hash.slice(1)).split('/');
  if (section === 'modelos' && sub === 'novo') return { view: 'modelos/novo', section };
  if (section === 'clientes' && sub) return { view: 'clientes/detalhe', section, id: sub };
  if (section in TITLES) return { view: section, section };
  return { view: 'geral', section: 'geral' };
}

function renderView(route) {
  if (route.view === 'geral') renderGeral();
  if (route.view === 'pedidos') renderPedidos();
  if (route.view === 'modelos') renderModelos();
  if (route.view === 'clientes') renderClientes();
  if (route.view === 'clientes/detalhe') renderCliente(route.id);
}

function renderBadge() {
  const pending = pendingCount();
  pendingBadge.hidden = !pending;
  pendingBadge.textContent = String(pending);
}

function show() {
  if (!ready) return;
  const route = parseRoute();
  const customer = route.id ? findCustomer(route.id) : null;
  if (route.view === 'clientes/detalhe' && !customer) {
    location.replace('#clientes');
    return;
  }

  const changed = current !== null && current.view + current.id !== route.view + route.id;
  if (current?.view === 'pedidos' && route.view !== 'pedidos') resetPedidos();
  if (changed && route.view !== 'modelos') clearSavedMessage();
  if (route.view === 'modelos/novo' && current?.view !== 'modelos/novo') openModelForm();

  document.querySelectorAll('[data-view]').forEach((el) => {
    el.hidden = el.dataset.view !== route.view;
  });
  document.querySelectorAll('[data-nav]').forEach((el) => {
    if (el.dataset.nav === route.section) el.setAttribute('aria-current', 'page');
    else el.removeAttribute('aria-current');
  });

  const title = customer ? customer.name : TITLES[route.view];
  document.querySelectorAll('[data-view-title]').forEach((el) => { el.textContent = title; });
  document.title = `${title} · Painel do lojista · Netto Motos`;
  backLink.hidden = route.view !== 'clientes/detalhe';

  renderView(route);
  if (changed) {
    scroller.scrollTo(0, 0);
    main.focus({ preventScroll: true });
  }
  current = route;
}

async function start() {
  // Isto só evita mostrar a tela; quem barra de verdade é a API (403 em /admin/*).
  // TODO(US: login): sem sessão, mandar para o login (conta.html?volta=painel.html).
  if (!(await isAdmin())) {
    location.replace('./');
    return;
  }
  document.body.removeAttribute('data-auth');

  try {
    await loadAll();
  } catch {
    loading.textContent = 'Não foi possível carregar o painel. Verifique sua conexão e recarregue a página.';
    showToast({ type: 'error', title: 'Não foi possível carregar o painel', text: 'Verifique sua conexão e tente de novo.' });
    return;
  }
  loading.hidden = true;
  ready = true;
  renderBadge();
  show();
}

initGeral();
initPedidos();
initModelos();
initClientes();

// qualquer mudança nos dados (pagamento confirmado, status novo) redesenha a tela aberta
onChange(() => {
  if (!ready) return;
  renderBadge();
  renderView(parseRoute());
});
window.addEventListener('hashchange', show);
start();
