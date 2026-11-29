// Visão geral: indicadores, faturamento, categorias, mais vendidos e histórico.
// Dados de GET /admin/dashboard?period= (centavos) e dos pedidos já carregados.
import { cloneTemplate, setText } from '../lib/dom.js';
import { formatBRL, formatBRLCompact, formatDayMonth } from '../lib/format.js';
import { showToast } from '../components/toast.js';
import { reportApiError } from '../components/api-feedback.js';
import { state, pendingCount, loadDashboard, exportSales, ORDER_STATUS, MODEL_TYPES, PAYMENT_METHOD } from './store.js';

const kpisEl = document.getElementById('kpis');
const chartEl = document.getElementById('chart');
const monthsEl = document.getElementById('chart-months');
const categoriesEl = document.getElementById('categories');
const topModelsEl = document.getElementById('top-models');
const historyEl = document.getElementById('sales-history');
const periodEl = document.getElementById('period');

const BAR_MAX_PX = 140;
const thousands = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const percent = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 });

const STOCK_TONE = { in_stock: 'success', low_stock: 'warning', on_order: 'warning' };
const PERIOD_LABEL = { '7d': 'Últimos 7 dias', '30d': 'Últimos 30 dias', '90d': 'Últimos 90 dias', year: 'Este ano' };

function growthNote(series) {
  if (!series || series.length < 2) return '';
  const [prev, last] = series.slice(-2).map((p) => p.revenueCents);
  if (!prev) return '';
  const change = ((last - prev) / prev) * 100;
  return `${change >= 0 ? '▲' : '▼'} ${percent.format(Math.abs(change))}% vs. ${series[series.length - 2].label.toLowerCase()}`;
}

function renderKpis() {
  const d = state.dashboard;
  const pending = pendingCount();
  const kpis = [
    { label: 'Faturamento', value: formatBRLCompact(d.revenueCents), note: growthNote(d.series), tone: 'up', accent: 'accent' },
    { label: 'Motos vendidas', value: String(d.unitsSold), note: `${d.ordersPaid} pedidos pagos`, tone: 'neutral' },
    { label: 'Reservas ativas', value: String(d.openReservations), note: 'separadas aguardando pagamento', tone: 'warning' },
    { label: 'Ticket médio', value: formatBRLCompact(d.avgTicketCents), note: '', tone: 'neutral' },
    { label: 'A confirmar', value: String(pending), note: pending ? 'aguardando pagamento' : 'tudo em dia', tone: 'warning', accent: 'warning' },
  ];
  kpisEl.replaceChildren(...kpis.map((kpi) => {
    const card = cloneTemplate('kpi-tpl');
    if (kpi.accent) card.classList.add(`kpi--${kpi.accent}`);
    setText(card, '.kpi__label', kpi.label);
    setText(card, '.kpi__value', kpi.value);
    setText(card, '.kpi__note', kpi.note);
    if (kpi.tone !== 'neutral') card.querySelector('.kpi__note').classList.add(`kpi__note--${kpi.tone}`);
    return card;
  }));
}

function renderChart() {
  const series = state.dashboard.series ?? [];
  if (!series.length) {
    chartEl.replaceChildren();
    monthsEl.replaceChildren();
    return;
  }
  const max = Math.max(...series.map((m) => m.revenueCents), 1);
  chartEl.replaceChildren(...series.map((m) => {
    const col = cloneTemplate('bar-tpl');
    setText(col, '.chart__value', `${thousands.format(m.revenueCents / 100000)}k`);
    col.querySelector('.chart__bar').style.height = `${Math.round((m.revenueCents / max) * BAR_MAX_PX)}px`;
    return col;
  }));
  monthsEl.replaceChildren(...series.map((m) => {
    const span = document.createElement('span');
    span.textContent = m.label;
    return span;
  }));
  const first = series[0];
  const last = series[series.length - 1];
  chartEl.setAttribute('aria-label',
    `Faturamento de ${first.label} a ${last.label}, de ${formatBRLCompact(first.revenueCents)} para ${formatBRLCompact(last.revenueCents)}`);
}

function renderCategories() {
  const cats = state.dashboard.topCategories ?? [];
  const max = Math.max(...cats.map((c) => c.share), 1);
  categoriesEl.replaceChildren(...cats.map((c) => {
    const row = cloneTemplate('category-tpl');
    setText(row, '.cat-share__name', c.name);
    setText(row, '.cat-share__value', `${formatBRLCompact(c.revenueCents)} · ${c.share}%`);
    row.querySelector('.cat-share__fill').style.width = `${Math.round((c.share / max) * 100)}%`;
    return row;
  }));
}

function renderTopModels() {
  topModelsEl.replaceChildren(...(state.dashboard.topModels ?? []).map((m, i) => {
    const tr = cloneTemplate('top-model-tpl');
    setText(tr, '[data-col="rank"]', i + 1);
    setText(tr, '[data-col="title"]', m.title);
    setText(tr, '[data-col="type"]', MODEL_TYPES[m.type]?.label ?? m.type);
    setText(tr, '[data-col="sold"]', m.unitsSold);
    setText(tr, '[data-col="revenue"]', formatBRL(m.revenueCents));
    const badge = tr.querySelector('[data-col="stock"]');
    badge.textContent = m.availability?.label ?? '—';
    badge.classList.add(`badge--${STOCK_TONE[m.availability?.status] ?? 'neutral'}`);
    return tr;
  }));
}

/** Histórico: os pedidos mais recentes (o contrato não tem uma lista de vendas separada). */
function renderHistory() {
  const recent = [...state.orders].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 6);
  historyEl.replaceChildren(...recent.map((o) => {
    const tr = cloneTemplate('sale-tpl');
    const status = ORDER_STATUS[o.status];
    const payment = (o.payments ?? []).filter((p) => !p.revertedAt).pop();
    setText(tr, '[data-col="id"]', `#${o.code}`);
    setText(tr, '[data-col="date"]', formatDayMonth(o.createdAt));
    setText(tr, '[data-col="customer"]', o.customer?.name ?? '—');
    setText(tr, '[data-col="items"]', o.item.title);
    setText(tr, '[data-col="payment"]', payment ? PAYMENT_METHOD[payment.method] ?? payment.method : '—');
    setText(tr, '[data-col="total"]', formatBRL(o.totalCents));
    const badge = tr.querySelector('[data-col="status"]');
    badge.textContent = status.label;
    badge.classList.add(`badge--${status.tone}`);
    return tr;
  }));
}

async function downloadSales(event) {
  const button = event.currentTarget;
  button.disabled = true;
  try {
    const blob = await exportSales(state.period);
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `vendas-${state.period}.csv`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 0);
    showToast({ title: 'Planilha baixada', text: 'Gerada pelo servidor, sem CPF dos clientes.' });
  } catch (error) {
    reportApiError(error, { button, title: 'Não foi possível exportar' });
  } finally {
    if (!button.hasAttribute('aria-disabled')) button.disabled = false;
  }
}

export function initGeral() {
  document.getElementById('export-sales').addEventListener('click', downloadSales);
  periodEl.addEventListener('change', async () => {
    periodEl.disabled = true;
    try {
      await loadDashboard(periodEl.value);
    } catch (error) {
      reportApiError(error, { title: 'Não foi possível trocar o período' });
    } finally {
      periodEl.disabled = false;
    }
  });
}

export function renderGeral() {
  if (!state.dashboard) return;
  const label = state.period === 'month'
    ? new Intl.DateTimeFormat('pt-BR', { month: 'long', year: 'numeric', timeZone: 'America/Recife' }).format(new Date()).replace(/^./, (c) => c.toUpperCase())
    : PERIOD_LABEL[state.period];
  document.getElementById('period-label').textContent = label;
  renderKpis();
  renderChart();
  renderCategories();
  renderTopModels();
  renderHistory();
}
