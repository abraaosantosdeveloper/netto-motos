// Clientes: lista com busca e ficha do cliente (compras, totais e observações).
import { cloneTemplate, setText } from '../lib/dom.js';
import { formatBRL, formatDayMonth, formatMonthYear, plural } from '../lib/format.js';
import { state, ORDER_STATUS, customerOrders, confirmPayment } from './store.js';

const listEl = document.getElementById('customers');
const emptyEl = document.getElementById('customers-empty');
const searchEl = document.getElementById('bc');
const detailOrdersEl = document.getElementById('cd-orders');

let currentId = null;

function initials(name) {
  const parts = name.trim().split(/\s+/);
  return (parts[0][0] + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase();
}

function normalize(text) {
  return text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

/** Totais do cliente: cancelados e reservas expiradas não contam. */
function summary(customer) {
  const orders = customerOrders(customer);
  const counted = orders.filter((o) => o.status !== 'cancel' && o.status !== 'expirada');
  const total = counted.reduce((sum, o) => sum + Number(o.total), 0);
  return {
    orders,
    total,
    pending: orders.filter((o) => o.status === 'aguard').length,
    ticket: orders.length ? total / orders.length : null,
  };
}

export function findCustomer(id) {
  return state.customers.find((c) => c.id === id) ?? null;
}

export function renderClientes() {
  const query = normalize(searchEl.value.trim());
  const digits = query.replace(/\D/g, '');
  const customers = state.customers.filter((c) => !query ||
    normalize(`${c.name} ${c.email} ${c.interest}`).includes(query) ||
    (digits && c.phone.replace(/\D/g, '').includes(digits)));

  emptyEl.hidden = customers.length > 0;
  listEl.replaceChildren(...customers.map((c) => {
    const s = summary(c);
    const row = cloneTemplate('customer-tpl');
    row.href = `#clientes/${encodeURIComponent(c.id)}`;
    setText(row, '.customer__initials', initials(c.name));
    setText(row, '.customer__name', c.name);
    const last = s.orders.length ? formatDayMonth(s.orders[0].date) : '—';
    setText(row, '.customer__meta', `Interesse: ${c.interest} · ${plural(s.orders.length, 'pedido', 'pedidos')} · último em ${last}`);
    setText(row, '.customer__total', formatBRL(s.total));
    setText(row, '.customer__pending', s.pending ? `${s.pending} a confirmar` : '');
    return row;
  }));
}

/** @param {string} id */
export function renderCliente(id) {
  const c = findCustomer(id);
  if (!c) return;
  if (currentId !== id) document.getElementById('obs').value = ''; // TODO(US: clientes): GET/PUT da observação
  currentId = id;

  const s = summary(c);
  setText(document, '#cd-initials', initials(c.name));
  setText(document, '#cd-name', c.name);
  setText(document, '#cd-contact', `${c.phone} · ${c.email}`);
  setText(document, '#cd-interest', `Interesse: ${c.interest} · cliente desde ${formatMonthYear(c.since)}`);
  document.getElementById('cd-whatsapp').href = `https://wa.me/55${c.phone.replace(/\D/g, '')}`;

  setText(document, '#cd-total', formatBRL(s.total));
  setText(document, '#cd-count', String(s.orders.length));
  setText(document, '#cd-ticket', s.ticket == null ? '—' : formatBRL(s.ticket));
  setText(document, '#cd-reviews', String(c.reviews));
  setText(document, '#hc', `O que ${c.name.split(' ')[0]} comprou`);

  detailOrdersEl.replaceChildren(...s.orders.map((o) => {
    const row = cloneTemplate('customer-order-tpl');
    row.dataset.id = o.id;
    const status = ORDER_STATUS[o.status];
    setText(row, '.customer-order__title', `${o.id} · ${formatDayMonth(o.date)}`);
    setText(row, '.customer-order__items', o.summary);
    setText(row, '.customer-order__total', formatBRL(o.total));
    const badge = row.querySelector('.customer-order__status');
    badge.textContent = status.label;
    badge.classList.add(`badge--${status.tone}`);
    row.querySelector('[data-action="pay"]').hidden = o.status !== 'aguard';
    return row;
  }));
}

export function initClientes() {
  searchEl.addEventListener('input', renderClientes);
  detailOrdersEl.addEventListener('click', (event) => {
    const btn = event.target.closest('[data-action="pay"]');
    if (!btn) return;
    const order = state.orders.find((o) => o.id === btn.closest('[data-id]').dataset.id);
    // TODO(US: painel pedidos): abrir a escolha da forma de pagamento, como em Pedidos
    confirmPayment(order.id, { method: 'Pix', amount: order.total });
  });
}
