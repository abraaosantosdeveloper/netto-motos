// Clientes: lista com busca (GET /admin/customers?q=) e ficha do cliente
// (GET /admin/customers/{id}) com totais, compras e a observação interna,
// salva com PUT /admin/customers/{id}/note + If-Match.
import { cloneTemplate, setText } from '../lib/dom.js';
import { formatBRL, formatDayMonth, formatMonthYear, plural } from '../lib/format.js';
import { reportApiError } from '../components/api-feedback.js';
import { showToast } from '../components/toast.js';
import { state, ORDER_STATUS, ORDER_KIND, loadCustomers, getCustomer, saveCustomerNote } from './store.js';
import { openPayment } from './pedidos.js';

const listEl = document.getElementById('customers');
const emptyEl = document.getElementById('customers-empty');
const searchEl = document.getElementById('bc');
const detailOrdersEl = document.getElementById('cd-orders');
const noteForm = document.getElementById('note-form');

let current = null; // { customer, etag }
let searchTimer = null;

function initials(name) {
  const parts = name.trim().split(/\s+/);
  return (parts[0][0] + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase();
}

export function renderClientes() {
  emptyEl.hidden = state.customers.length > 0;
  listEl.replaceChildren(...state.customers.map((c) => {
    const row = cloneTemplate('customer-tpl');
    row.href = `#clientes/${encodeURIComponent(c.id)}`;
    setText(row, '.customer__initials', initials(c.name));
    setText(row, '.customer__name', c.name);
    const last = c.lastOrderAt ? formatDayMonth(c.lastOrderAt) : '—';
    setText(row, '.customer__meta', `${c.interest ? `Interesse: ${c.interest} · ` : ''}${plural(c.ordersCount, 'pedido', 'pedidos')} · último em ${last}`);
    setText(row, '.customer__total', formatBRL(c.totalSpentCents));
    setText(row, '.customer__pending', c.pendingCount ? `${c.pendingCount} a confirmar` : '');
    return row;
  }));
}

/**
 * Abre a ficha do cliente. Toda leitura de cliente no painel vai para o audit_log da API.
 * @returns {Promise<string|null>} o nome (para o título) ou null se não existe
 */
export async function renderCliente(id) {
  const status = noteForm.querySelector('[data-note-saved]');
  status.textContent = '';
  noteForm.querySelector('.form-error').hidden = true;
  try {
    const { data: c, etag } = await getCustomer(id);
    current = { customer: c, etag };
    setText(document, '#cd-initials', initials(c.name));
    setText(document, '#cd-name', c.name);
    setText(document, '#cd-contact', `${c.phone} · ${c.email}`);
    setText(document, '#cd-interest', `${c.interest ? `Interesse: ${c.interest} · ` : ''}cliente desde ${formatMonthYear(c.createdAt)}`);
    document.getElementById('cd-whatsapp').href = `https://wa.me/55${c.phone.replace(/\D/g, '')}`;

    const counted = c.history.filter((o) => !['cancelled', 'expired', 'awaiting_payment'].includes(o.status));
    setText(document, '#cd-total', formatBRL(c.totalSpentCents));
    setText(document, '#cd-count', String(c.ordersCount));
    setText(document, '#cd-ticket', counted.length ? formatBRL(Math.round(c.totalSpentCents / counted.length)) : '—');
    setText(document, '#cd-reviews', String(c.reviewsCount ?? 0));
    setText(document, '#hc', `O que ${c.name.split(' ')[0]} comprou`);

    detailOrdersEl.replaceChildren(...c.history.map((o) => {
      const row = cloneTemplate('customer-order-tpl');
      row.dataset.id = o.id ?? '';
      const st = ORDER_STATUS[o.status];
      setText(row, '.customer-order__title', `#${o.code} · ${formatDayMonth(o.createdAt)}`);
      setText(row, '.customer-order__items', `${ORDER_KIND[o.kind] ?? ''} · ${o.title}`);
      setText(row, '.customer-order__total', formatBRL(o.totalCents));
      const badge = row.querySelector('.customer-order__status');
      badge.textContent = st.label;
      badge.classList.add(`badge--${st.tone}`);
      row.querySelector('[data-action="pay"]').hidden = o.status !== 'awaiting_payment' || !o.id;
      return row;
    }));
    noteForm.elements.namedItem('body').value = c.note?.body ?? '';
    return c.name;
  } catch (error) {
    if (error.status === 404) return null;
    reportApiError(error, { title: 'Não foi possível abrir o cliente' });
    return 'Cliente';
  }
}

export function findCustomer(id) {
  return state.customers.find((c) => c.id === id) ?? null;
}

export function initClientes() {
  searchEl.addEventListener('input', () => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => {
      loadCustomers(searchEl.value.trim()).catch((error) => reportApiError(error, { title: 'Busca indisponível' }));
    }, 300);
  });

  // "Confirmar pagamento" na ficha leva para Pedidos com a escolha da forma de pagamento aberta
  detailOrdersEl.addEventListener('click', (event) => {
    const btn = event.target.closest('[data-action="pay"]');
    if (!btn) return;
    openPayment(btn.closest('[data-id]').dataset.id);
    location.hash = '#pedidos';
  });

  noteForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (!current) return;
    const error = noteForm.querySelector('.form-error');
    const status = noteForm.querySelector('[data-note-saved]');
    const button = noteForm.querySelector('[type="submit"]');
    error.hidden = true;
    status.textContent = '';
    button.disabled = true;
    try {
      current.etag = await saveCustomerNote(current.customer.id, noteForm.elements.namedItem('body').value.trim(), current.etag);
      status.textContent = '✓ Observação salva';
    } catch (err) {
      reportApiError(err, { form: noteForm, button, inline: error, title: 'Observação não salva' });
      if (err?.status === 412) showToast({ type: 'error', title: 'Recarregue a ficha', text: 'Outra pessoa da equipe salvou uma observação antes.' });
    } finally {
      if (!button.hasAttribute('aria-disabled')) button.disabled = false;
    }
  });
}
