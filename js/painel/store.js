// Estado do painel do lojista e todas as gravações (contrato 6.4). As telas leem
// daqui e se redesenham quando algo muda (onChange). Recursos editáveis usam o
// ETag recebido no If-Match; pagamentos usam Idempotency-Key.
import { http, newIdempotencyKey } from '../lib/http.js';

/** Status de pedido do contrato → rótulo e cor da etiqueta (canvas "Painel do lojista"). */
export const ORDER_STATUS = {
  awaiting_payment: { label: 'Aguardando pagamento', tone: 'warning' },
  paid: { label: 'Pago', tone: 'success' },
  ready: { label: 'Pronta p/ retirar', tone: 'info' },
  delivered: { label: 'Entregue', tone: 'success' },
  cancelled: { label: 'Cancelado', tone: 'neutral' },
  expired: { label: 'Expirado', tone: 'neutral' },
};

/** Próximo passo de um pedido já pago (PATCH /admin/orders/{id}/status). */
export const ORDER_FLOW = {
  paid: { next: 'ready', label: 'Marcar pronta p/ retirar' },
  ready: { next: 'delivered', label: 'Marcar entregue' },
};

/** Tipo de pedido: só existem reserva e WhatsApp, com uma moto cada. */
export const ORDER_KIND = { reservation: 'Reserva', whatsapp: 'WhatsApp' };

export const PAYMENT_METHOD = { pix: 'Pix', card: 'Cartão', financing: 'Financiamento', consortium: 'Consórcio' };

export const MODEL_TYPES = {
  electric: { label: 'Elétrica', tone: 'dark' },
  combustion: { label: 'Combustão', tone: 'neutral' },
};

export const state = {
  me: null,
  period: 'month',
  dashboard: null,
  orders: [],
  models: [],
  customers: [],
  reviews: null,
  questions: null,
};

const listeners = new Set();

/** @param {() => void} fn */
export function onChange(fn) {
  listeners.add(fn);
}

function notify() {
  listeners.forEach((fn) => fn());
}

const enc = encodeURIComponent;

export async function loadDashboard(period = state.period) {
  state.period = period;
  state.dashboard = await http.get(`/admin/dashboard?period=${enc(period)}`);
  notify();
}

export async function loadOrders() {
  const { items } = await http.get('/admin/orders?limit=50');
  state.orders = items;
  notify();
}

export async function loadModels() {
  const { items } = await http.get('/admin/models?limit=50');
  state.models = items;
  notify();
}

export async function loadCustomers(q = '') {
  const { items } = await http.get(`/admin/customers?limit=50${q ? `&q=${enc(q)}` : ''}`);
  state.customers = items;
  notify();
}

export async function loadModeration() {
  const [reviews, questions] = await Promise.all([
    http.get('/admin/reviews?status=pending'),
    http.get('/admin/questions?answered=false'),
  ]);
  state.reviews = reviews.items;
  state.questions = questions.items;
  notify();
}

export async function loadAll() {
  await Promise.all([loadDashboard(), loadOrders(), loadModels(), loadCustomers()]);
  loadModeration().catch(() => {}); // só os contadores do menu; a tela recarrega ao abrir
}

export function pendingCount() {
  return state.orders.filter((o) => o.status === 'awaiting_payment').length;
}

function replaceOrder(order) {
  const i = state.orders.findIndex((o) => o.id === order.id);
  if (i >= 0) state.orders[i] = order;
  notify();
}

/** GET /admin/orders/{id}: pedido completo (pagamentos, histórico) + ETag para o If-Match. */
export function getOrder(id) {
  return http.get(`/admin/orders/${enc(id)}`, { meta: true });
}

/**
 * Confirma o pagamento (POST /admin/orders/{id}/payments). A mesma chave é reaproveitada
 * se a pessoa clicar de novo depois de um erro de rede: a API não cria dois pagamentos.
 * @param {string} id @param {{ method: string, amountCents: number }} payment @param {string} key
 */
export async function confirmPayment(id, payment, key) {
  const order = await http.post(`/admin/orders/${enc(id)}/payments`, payment, { idempotencyKey: key });
  replaceOrder(order);
  return order;
}

export { newIdempotencyKey };

/** Desfaz o último pagamento válido (POST /admin/payments/{id}/revert). */
export async function revertPayment(orderId, reason) {
  const { data } = await getOrder(orderId);
  const payment = [...(data.payments ?? [])].reverse().find((p) => !p.revertedAt);
  if (!payment) throw Object.assign(new Error('Sem pagamento'), { status: 409, detail: 'Este pedido não tem pagamento para desfazer.' });
  const order = await http.post(`/admin/payments/${enc(payment.id)}/revert`, { reason });
  replaceOrder(order);
  return order;
}

/** Muda o status com If-Match (412 se alguém mexeu antes; 409 se a transição não vale). */
export async function setOrderStatus(id, to) {
  const { etag } = await getOrder(id);
  const order = await http.patch(`/admin/orders/${enc(id)}/status`, { to }, { ifMatch: etag });
  replaceOrder(order);
  return order;
}

export function getModel(id) {
  return http.get(`/admin/models/${enc(id)}`, { meta: true });
}

/** POST /admin/models ou PATCH /admin/models/{id} com If-Match. */
export async function saveModel(body, { id, etag } = {}) {
  const saved = id
    ? await http.patch(`/admin/models/${enc(id)}`, body, { ifMatch: etag })
    : await http.post('/admin/models', body);
  await loadModels();
  return saved;
}

export async function archiveModel(id) {
  await http.post(`/admin/models/${enc(id)}/archive`);
  await loadModels();
}

export function getCustomer(id) {
  return http.get(`/admin/customers/${enc(id)}`, { meta: true });
}

/** PUT /admin/customers/{id}/note com If-Match; devolve o ETag novo. */
export async function saveCustomerNote(id, body, etag) {
  const { etag: next } = await http.put(`/admin/customers/${enc(id)}/note`, { body }, { ifMatch: etag, meta: true });
  return next;
}

export async function moderateReview(id, status, reply) {
  await http.patch(`/admin/reviews/${enc(id)}`, { status, ...(reply ? { reply } : {}) });
  state.reviews = state.reviews.filter((r) => r.id !== id);
  notify();
}

export async function answerQuestion(id, body) {
  await http.post(`/admin/questions/${enc(id)}/answer`, { body });
  state.questions = state.questions.filter((q) => q.id !== id);
  notify();
}

export function getSettings() {
  return http.get('/admin/settings', { meta: true });
}

export function saveSettings(body, etag) {
  return http.patch('/admin/settings', body, { ifMatch: etag, meta: true });
}

/** GET /admin/sales/export (só owner): CSV gerado no servidor, sem CPF. */
export function exportSales(period = state.period) {
  return http.get(`/admin/sales/export?period=${enc(period)}`, { raw: true });
}
