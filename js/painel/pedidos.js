// Pedidos: filtro por situação, confirmação de pagamento (Idempotency-Key),
// desfazer pagamento e próximo status (If-Match com o ETag do pedido).
import { cloneTemplate, setText } from '../lib/dom.js';
import { formatBRL, formatDayMonth, hoursUntil, parseBRLToCents, centsToInput } from '../lib/format.js';
import { showToast } from '../components/toast.js';
import { reportApiError } from '../components/api-feedback.js';
import {
  state, ORDER_STATUS, ORDER_FLOW, ORDER_KIND,
  confirmPayment, revertPayment, setOrderStatus, loadOrders, newIdempotencyKey,
} from './store.js';

const listEl = document.getElementById('orders');
const filtersEl = document.getElementById('order-filters');

const FILTERS = {
  pend: (o) => o.status === 'awaiting_payment',
  and: (o) => o.status === 'paid' || o.status === 'ready',
  todos: () => true,
};

let filter = 'pend';
let confirming = null; // id do pedido com o painel de pagamento aberto
let reverting = null; // id do pedido com o "desfazer pagamento" aberto
let method = 'pix';
let payKey = null; // Idempotency-Key do pagamento em andamento

/** "vence em 47 h", "vence hoje", "pago 28/11"... */
function timeNote(order) {
  if (order.status === 'awaiting_payment') {
    const h = hoursUntil(order.holdUntil);
    const what = order.kind === 'reservation' ? 'reserva vence' : 'pedido vence';
    if (h <= 0) return { text: `${what} agora`, urgent: true };
    if (h < 24) return { text: `${what} hoje (${Math.ceil(h)} h)`, urgent: true };
    return { text: `${what} em ${Math.round(h)} h`, urgent: false };
  }
  if (order.paidAt && (order.status === 'paid' || order.status === 'ready')) return { text: `pago ${formatDayMonth(order.paidAt)}`, urgent: false };
  return { text: `criado ${formatDayMonth(order.createdAt)}`, urgent: false };
}

function renderOrder(order) {
  const el = cloneTemplate('order-tpl');
  el.dataset.id = order.id;
  const status = ORDER_STATUS[order.status];
  const flow = ORDER_FLOW[order.status];
  const isConfirming = confirming === order.id;
  const isReverting = reverting === order.id;
  const fulfillment = order.fulfillment === 'delivery' ? 'entrega' : 'retirada';

  setText(el, '.order__title', `#${order.code} · ${order.customer?.name ?? ''}`);
  setText(el, '.order__desc', `${ORDER_KIND[order.kind]} · ${order.item.title} (${order.item.colorLabel}) · ${fulfillment}`);
  const time = el.querySelector('.order__time');
  const note = timeNote(order);
  time.textContent = note.text;
  time.classList.toggle('order__time--urgent', note.urgent);
  setText(el, '.order__total', formatBRL(order.totalCents));

  const badge = el.querySelector('.order__status');
  badge.textContent = status.label;
  badge.classList.add(`badge--${status.tone}`);

  el.querySelector('[data-action="open-pay"]').hidden = order.status !== 'awaiting_payment' || isConfirming;
  el.querySelector('[data-action="open-revert"]').hidden = order.status !== 'paid' || isReverting;
  const next = el.querySelector('[data-action="next"]');
  next.hidden = !flow;
  if (flow) next.textContent = flow.label;

  const panel = el.querySelector('.pay-confirm:not(.revert-form)');
  panel.hidden = !isConfirming;
  if (isConfirming) {
    panel.querySelectorAll('[data-method]').forEach((btn) => {
      btn.setAttribute('aria-pressed', String(btn.dataset.method === method));
    });
    panel.querySelector('.pay-confirm__value').value = centsToInput(order.totalCents);
  }
  el.querySelector('.revert-form').hidden = !isReverting;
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

/** 412 (outra pessoa mexeu) e 409 (transição inválida): mostra e recarrega a lista. */
async function handleWriteError(error, button, title) {
  reportApiError(error, { button, title });
  if (error?.status === 412 || error?.status === 409) {
    confirming = null;
    reverting = null;
    await loadOrders().catch(() => {});
  }
}

/** Abre a confirmação de pagamento de um pedido (também usado pela ficha do cliente). */
export function openPayment(id) {
  filter = 'pend';
  confirming = id;
  reverting = null;
  method = 'pix';
  payKey = newIdempotencyKey();
}

export function initPedidos() {
  filtersEl.addEventListener('click', (event) => {
    const btn = event.target.closest('[data-filter]');
    if (!btn) return;
    filter = btn.dataset.filter;
    confirming = null;
    reverting = null;
    renderPedidos();
  });

  // Um único ouvinte na lista, em vez de um por botão
  listEl.addEventListener('click', async (event) => {
    const orderEl = event.target.closest('.order');
    if (!orderEl) return;
    const id = orderEl.dataset.id;
    const order = state.orders.find((o) => o.id === id);

    const methodBtn = event.target.closest('[data-method]');
    if (methodBtn) {
      method = methodBtn.dataset.method;
      orderEl.querySelectorAll('[data-method]').forEach((btn) => {
        btn.setAttribute('aria-pressed', String(btn === methodBtn));
      });
      return;
    }

    const actionBtn = event.target.closest('[data-action]');
    const action = actionBtn?.dataset.action;
    if (action === 'open-pay') {
      openPayment(id);
      renderPedidos();
      listEl.querySelector(`.order[data-id="${CSS.escape(id)}"] [data-method]`)?.focus();
    } else if (action === 'cancel-pay') {
      confirming = null;
      renderPedidos();
    } else if (action === 'confirm-pay') {
      const amountCents = parseBRLToCents(orderEl.querySelector('.pay-confirm__value').value);
      if (!(amountCents > 0)) {
        showToast({ type: 'error', title: 'Valor inválido', text: 'Informe o valor recebido, ex.: 18.990,00' });
        orderEl.querySelector('.pay-confirm__value').focus();
        return;
      }
      actionBtn.disabled = true;
      try {
        const updated = await confirmPayment(id, { method, amountCents }, payKey);
        confirming = null;
        payKey = null;
        showToast({
          title: updated.status === 'paid' ? 'Pagamento confirmado' : 'Pagamento registrado',
          text: updated.status === 'paid' ? `#${order.code} passou para "Pago" e o cliente foi avisado.` : `Falta receber parte do valor de #${order.code}.`,
        });
        renderPedidos();
      } catch (error) {
        actionBtn.disabled = false;
        handleWriteError(error, actionBtn, 'Pagamento não confirmado');
      }
    } else if (action === 'open-revert') {
      reverting = id;
      confirming = null;
      renderPedidos();
      listEl.querySelector(`.order[data-id="${CSS.escape(id)}"] .revert-form__reason`)?.focus();
    } else if (action === 'cancel-revert') {
      reverting = null;
      renderPedidos();
    } else if (action === 'next') {
      actionBtn.disabled = true;
      try {
        const updated = await setOrderStatus(id, ORDER_FLOW[order.status].next);
        showToast({ title: 'Status atualizado', text: `#${order.code}: ${ORDER_STATUS[updated.status].label}.` });
      } catch (error) {
        actionBtn.disabled = false;
        handleWriteError(error, actionBtn, 'Status não alterado');
      }
    }
  });

  listEl.addEventListener('submit', async (event) => {
    const form = event.target.closest('.revert-form');
    if (!form) return;
    event.preventDefault();
    if (!form.reportValidity()) return;
    const id = form.closest('.order').dataset.id;
    const order = state.orders.find((o) => o.id === id);
    const button = form.querySelector('[type="submit"]');
    button.disabled = true;
    try {
      await revertPayment(id, form.elements.namedItem('reason').value.trim());
      reverting = null;
      showToast({ title: 'Pagamento desfeito', text: `#${order.code} voltou para "Aguardando pagamento".` });
      renderPedidos();
    } catch (error) {
      button.disabled = false;
      handleWriteError(error, button, 'Pagamento não desfeito');
    }
  });
}

/** Ao sair da tela, fecha os painéis abertos. */
export function resetPedidos() {
  confirming = null;
  reverting = null;
}
