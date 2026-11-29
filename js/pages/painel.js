// Painel do lojista: uma página com as telas trocadas pelo endereço (#geral, #pedidos,
// #modelos, #modelos/novo, #modelos/<id>, #clientes, #clientes/<id>, #avaliacoes,
// #perguntas, #configuracoes), como no canvas "Painel do lojista".
// Proteção de interface (quem barra de verdade é a API, com 401/403 em /admin/*):
// sem sessão → entrar.html?volta=painel.html; cliente → "Acesso restrito";
// staff/owner com MFA pendente → etapa do código.
import { showToast } from '../components/toast.js';
import { getSession, isStaff, isOwner } from '../lib/session.js';
import { loginUrl } from '../lib/return-to.js';
import { state, loadAll, onChange, pendingCount } from '../painel/store.js';
import { initGeral, renderGeral } from '../painel/geral.js';
import { initPedidos, renderPedidos, resetPedidos } from '../painel/pedidos.js';
import { initModelos, renderModelos, openModelForm, clearSavedMessage } from '../painel/modelos.js';
import { initClientes, renderClientes, renderCliente } from '../painel/clientes.js';
import { initModeracao, renderAvaliacoes, renderPerguntas, openModeration } from '../painel/moderacao.js';
import { initConfiguracoes, openConfiguracoes } from '../painel/configuracoes.js';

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
  avaliacoes: 'Avaliações',
  perguntas: 'Perguntas',
  configuracoes: 'Configurações da loja',
};

let ready = false;
let current = null;
let showing = 0; // descarta respostas de telas que já foram trocadas

/** "#clientes/<id>" → { view: 'clientes/detalhe', section: 'clientes', id } */
function parseRoute() {
  const [section, sub] = decodeURIComponent(location.hash.slice(1)).split('/');
  if (section === 'modelos' && sub) return { view: 'modelos/novo', section, id: sub === 'novo' ? null : sub };
  if (section === 'clientes' && sub) return { view: 'clientes/detalhe', section, id: sub };
  if (section === 'configuracoes' && !isOwner(state.me)) return { view: 'geral', section: 'geral' };
  if (section in TITLES) return { view: section, section };
  return { view: 'geral', section: 'geral' };
}

function renderView(route) {
  if (route.view === 'geral') renderGeral();
  if (route.view === 'pedidos') renderPedidos();
  if (route.view === 'modelos') renderModelos();
  if (route.view === 'clientes') renderClientes();
  if (route.view === 'avaliacoes') renderAvaliacoes();
  if (route.view === 'perguntas') renderPerguntas();
}

function renderBadges() {
  const pending = pendingCount();
  pendingBadge.hidden = !pending;
  pendingBadge.textContent = String(pending);
  const reviews = document.querySelector('[data-reviews-badge]');
  const questions = document.querySelector('[data-questions-badge]');
  reviews.hidden = !state.reviews?.length;
  reviews.textContent = String(state.reviews?.length ?? 0);
  questions.hidden = !state.questions?.length;
  questions.textContent = String(state.questions?.length ?? 0);
}

function setTitle(title) {
  document.querySelectorAll('[data-view-title]').forEach((el) => { el.textContent = title; });
  document.title = `${title} · Painel do lojista · Netto Motos`;
}

async function show() {
  if (!ready) return;
  const token = ++showing;
  const route = parseRoute();
  const changed = current !== null && `${current.view}${current.id}` !== `${route.view}${route.id}`;
  if (current?.view === 'pedidos' && route.view !== 'pedidos') resetPedidos();
  if (changed && route.view !== 'modelos') clearSavedMessage();

  document.querySelectorAll('[data-view]').forEach((el) => {
    el.hidden = el.dataset.view !== route.view;
  });
  document.querySelectorAll('[data-nav]').forEach((el) => {
    if (el.dataset.nav === route.section) el.setAttribute('aria-current', 'page');
    else el.removeAttribute('aria-current');
  });
  backLink.hidden = route.view !== 'clientes/detalhe';
  setTitle(TITLES[route.view] ?? 'Cliente');
  current = route;

  renderView(route);
  if (changed) {
    scroller.scrollTo(0, 0);
    main.focus({ preventScroll: true });
  }

  // telas que buscam dados ao abrir
  let title = null;
  if (route.view === 'modelos/novo') title = await openModelForm(route.id);
  if (route.view === 'clientes/detalhe') {
    title = await renderCliente(route.id);
    if (title === null && token === showing) {
      location.replace('#clientes');
      return;
    }
  }
  if (route.view === 'avaliacoes' || route.view === 'perguntas') openModeration(route.view);
  if (route.view === 'configuracoes') openConfiguracoes();
  if (title && token === showing) setTitle(title);
}

function showDenied() {
  document.body.removeAttribute('data-auth');
  loading.hidden = true;
  document.querySelectorAll('.painel-nav, .painel-tabs, .painel-head').forEach((el) => { el.hidden = true; });
  document.querySelector('[data-denied]').hidden = false;
  setTitle('Acesso restrito');
}

async function start() {
  const me = await getSession();
  if (!me) {
    location.replace(loginUrl('painel.html'));
    return;
  }
  if (!isStaff(me)) {
    showDenied();
    return;
  }
  if (me.mfaRequired) {
    location.replace(loginUrl('painel.html', { mfa: true }));
    return;
  }
  state.me = me;
  document.querySelectorAll('[data-owner-only]').forEach((el) => { el.hidden = !isOwner(me); });
  document.body.removeAttribute('data-auth');

  try {
    await loadAll();
  } catch (error) {
    if (error?.redirecting) return;
    loading.textContent = 'Não foi possível carregar o painel. Verifique sua conexão e recarregue a página.';
    showToast({ type: 'error', title: 'Não foi possível carregar o painel', text: 'Verifique sua conexão e tente de novo.' });
    return;
  }
  loading.hidden = true;
  ready = true;
  renderBadges();
  show();
}

initGeral();
initPedidos();
initModelos();
initClientes();
initModeracao();
initConfiguracoes();

// qualquer mudança nos dados (pagamento confirmado, status novo) redesenha a tela aberta
onChange(() => {
  if (!ready) return;
  renderBadges();
  renderView(parseRoute());
});
window.addEventListener('hashchange', show);
start();
