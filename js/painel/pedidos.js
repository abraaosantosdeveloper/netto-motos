// Pedidos: filtro por situação, confirmação de pagamento e próximos passos.
import { cloneTemplate, setText } from '../lib/dom.js';
import { formatBRL } from '../lib/format.js';
import { state, ORDER_STATUS, ORDER_FLOW, confirmPayment, setOrderStatus } from './store.js';

const listEl = document.getElementById('orders');
const filtersEl = document.getElementById('order-filters');

const FILTERS = {
  pend: (o) => o.status === 'aguard',
  and: (o) => o.status === 'pago' || o.status === 'separado',
  todos: () => true,
};

let filter = 'pend';
let confirming = null; // id do pedido com o painel de pagamento aberto
let method = 'Pix';

function renderOrder(order) {
  const el = cloneTemplate('order-tpl');
  el.dataset.id = order.id;
  const status = ORDER_STATUS[order.status];
  const flow = ORDER_FLOW[order.status];
  const isConfirming = confirming === order.id;

  setText(el, '.order__title', `${order.id} · ${order.customer}`);
  setText(el, '.order__desc', `${order.kind === 'reserva' ? 'Reserva' : 'Carrinho'} · ${order.summary} · ${order.delivery}`);
  const time = el.querySelector('.order__time');
  time.textContent = order.timeNote;
  time.classList.toggle('order__time--urgent', order.urgent);
  setText(el, '.order__total', formatBRL(order.total));

  const badge = el.querySelector('.order__status');
  badge.textContent = status.label;
  badge.classList.add(`badge--${status.tone}`);

  el.querySelector('[data-action="open-pay"]').hidden = order.status !== 'aguard' || isConfirming;
  const next = el.querySelector('[data-action="next"]');
  next.hidden = !flow;
  if (flow) next.textContent = flow.label;

  const panel = el.querySelector('.pay-confirm');
  panel.hidden = !isConfirming;
  if (isConfirming) {
    panel.querySelectorAll('[data-method]').forEach((btn) => {
      btn.setAttribute('aria-pressed', String(btn.dataset.method === method));
    });
    panel.querySelector('.pay-confirm__value').value = formatBRL(order.total);
  }
  return el;
}

export function renderPedidos() {
  filtersEl.querySelectorAll('[data-filter]').forEach((btn) => {
    btn.setAttribute('aria-pressed', String(btn.dataset.filter === filter));
  });
  const orders = state.orders.filter(FILTERS[filter]);
  if (!orders.length) {
    const empty = document.createElement('p');
    empty.className = 'p-empty';
    empty.textContent = 'Nenhum pedido nesta situação.';
    listEl.replaceChildren(empty);
    return;
  }
  listEl.replaceChildren(...orders.map(renderOrder));
}

export function initPedidos() {
  filtersEl.addEventListener('click', (event) => {
    const btn = event.target.closest('[data-filter]');
    if (!btn) return;
    filter = btn.dataset.filter;
    confirming = null;
    renderPedidos();
  });

  // Um único ouvinte na lista, em vez de um por botão
  listEl.addEventListener('click', (event) => {
    const orderEl = event.target.closest('.order');
    if (!orderEl) return;
    const id = orderEl.dataset.id;

    const methodBtn = event.target.closest('[data-method]');
    if (methodBtn) {
      method = methodBtn.dataset.method;
      orderEl.querySelectorAll('[data-method]').forEach((btn) => {
        btn.setAttribute('aria-pressed', String(btn === methodBtn));
      });
      return;
    }

    const action = event.target.closest('[data-action]')?.dataset.action;
    if (action === 'open-pay') {
      confirming = id;
      method = 'Pix';
      renderPedidos();
      listEl.querySelector(`.order[data-id="${CSS.escape(id)}"] [data-method]`)?.focus();
    } else if (action === 'cancel-pay') {
      confirming = null;
      renderPedidos();
    } else if (action === 'confirm-pay') {
      const amount = orderEl.querySelector('.pay-confirm__value').value;
      confirming = null;
      confirmPayment(id, { method, amount });
    } else if (action === 'next') {
      const order = state.orders.find((o) => o.id === id);
      setOrderStatus(id, ORDER_FLOW[order.status].next);
    }
  });
}

/** Ao sair da tela, fecha o painel de pagamento aberto. */
export function resetPedidos() {
  confirming = null;
}
