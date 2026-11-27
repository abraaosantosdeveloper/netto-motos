// Estado do painel do lojista: dados vindos da API (ou dos mocks) e as mudanças
// feitas na sessão. As telas leem daqui e se redesenham quando algo muda.
import { http } from '../lib/http.js';

/** Status de pedido → rótulo e cor da etiqueta (canvas "Painel do lojista"). */
export const ORDER_STATUS = {
  aguard: { label: 'Aguardando pagamento', tone: 'warning' },
  pago: { label: 'Pago', tone: 'success' },
  separado: { label: 'Pronta p/ retirar', tone: 'info' },
  entregue: { label: 'Entregue', tone: 'success' },
  cancel: { label: 'Cancelado', tone: 'neutral' },
  expirada: { label: 'Reserva expirada', tone: 'neutral' },
};

/** Próximo passo de um pedido já pago. */
export const ORDER_FLOW = {
  pago: { next: 'separado', label: 'Marcar pronta p/ retirar' },
  separado: { next: 'entregue', label: 'Marcar entregue' },
};

export const MODEL_TYPES = {
  electric: { label: 'Elétrica', tone: 'dark' },
  combustion: { label: 'Combustão', tone: 'neutral' },
};

export const state = {
  dashboard: null,
  orders: [],
  models: [],
  customers: [],
};

const listeners = new Set();

/** @param {() => void} fn */
export function onChange(fn) {
  listeners.add(fn);
}

function notify() {
  listeners.forEach((fn) => fn());
}

export async function loadAll() {
  const [dashboard, orders, models, customers] = await Promise.all([
    http.get('/admin/dashboard?period=month'),
    http.get('/admin/orders?size=50'),
    http.get('/admin/models?size=100'),
    http.get('/admin/customers?size=50'),
  ]);
  state.dashboard = dashboard;
  state.orders = orders.items;
  state.models = models.items;
  state.customers = customers.items;
  notify();
}

export function pendingCount() {
  return state.orders.filter((o) => o.status === 'aguard').length;
}

/**
 * Confirma o pagamento de um pedido.
 * TODO(US: painel pedidos): POST /admin/orders/{id}/payment { method, amount } com Idempotency-Key.
 * Enquanto a API não existe, só muda o status na sessão.
 * @param {string} id @param {{ method: string, amount: string }} _payment
 */
export function confirmPayment(id, _payment) {
  setOrderStatus(id, 'pago');
}

/**
 * TODO(US: painel pedidos): PATCH /admin/orders/{id} { status }.
 * @param {string} id @param {keyof ORDER_STATUS} status
 */
export function setOrderStatus(id, status) {
  const order = state.orders.find((o) => o.id === id);
  if (!order) return;
  order.status = status;
  notify();
}

/** Pedidos do cliente: os em aberto (de /admin/orders) e o histórico antigo. */
export function customerOrders(customer) {
  const current = state.orders
    .filter((o) => o.customerId === customer.id)
    .map((o) => ({
      id: o.id,
      date: o.date,
      summary: `${o.kind === 'reserva' ? 'Reserva' : 'Carrinho'} · ${o.summary}`,
      total: o.total,
      status: o.status,
    }));
  return current.concat(customer.history);
}
