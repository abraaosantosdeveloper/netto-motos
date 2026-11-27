// Visão geral: indicadores, faturamento, categorias, mais vendidos e histórico.
import { cloneTemplate, setText } from '../lib/dom.js';
import { formatBRL, formatBRLCompact, formatDayMonth } from '../lib/format.js';
import { state, pendingCount, ORDER_STATUS, MODEL_TYPES } from './store.js';

const kpisEl = document.getElementById('kpis');
const chartEl = document.getElementById('chart');
const monthsEl = document.getElementById('chart-months');
const categoriesEl = document.getElementById('categories');
const topModelsEl = document.getElementById('top-models');
const historyEl = document.getElementById('sales-history');

const BAR_MAX_PX = 140;
const thousands = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });

const STOCK = {
  ok: () => ({ label: 'OK', tone: 'success' }),
  low: (m) => ({ label: `Últimas ${m.stockLeft}`, tone: 'warning' }),
  out: () => ({ label: 'Repor', tone: 'warning' }),
};

function kpiValue(kpi) {
  return kpi.format === 'brl-compact' ? formatBRLCompact(kpi.value) : kpi.value;
}

function renderKpis() {
  const pending = pendingCount();
  const kpis = [
    ...state.dashboard.kpis,
    {
      label: 'A confirmar',
      value: String(pending),
      note: pending ? 'aguardando pagamento' : 'tudo em dia',
      tone: 'warning',
      accent: 'warning',
    },
  ];
  kpisEl.replaceChildren(...kpis.map((kpi) => {
    const card = cloneTemplate('kpi-tpl');
    if (kpi.accent) card.classList.add(`kpi--${kpi.accent}`);
    setText(card, '.kpi__label', kpi.label);
    setText(card, '.kpi__value', kpiValue(kpi));
    setText(card, '.kpi__note', kpi.note);
    if (kpi.tone !== 'neutral') card.querySelector('.kpi__note').classList.add(`kpi__note--${kpi.tone}`);
    return card;
  }));
}

function renderChart() {
  const months = state.dashboard.revenueByMonth;
  const max = Math.max(...months.map((m) => Number(m.value)));
  chartEl.replaceChildren(...months.map((m) => {
    const col = cloneTemplate('bar-tpl');
    setText(col, '.chart__value', `${thousands.format(Number(m.value) / 1000)}k`);
    col.querySelector('.chart__bar').style.height = `${Math.round((Number(m.value) / max) * BAR_MAX_PX)}px`;
    return col;
  }));
  monthsEl.replaceChildren(...months.map((m) => {
    const span = document.createElement('span');
    span.textContent = m.month;
    return span;
  }));
  const first = months[0];
  const last = months[months.length - 1];
  chartEl.setAttribute('aria-label',
    `Faturamento mensal de ${first.month} a ${last.month}, de ${formatBRLCompact(first.value)} para ${formatBRLCompact(last.value)}`);
}

function renderCategories() {
  const cats = state.dashboard.topCategories;
  const max = Math.max(...cats.map((c) => c.share));
  categoriesEl.replaceChildren(...cats.map((c) => {
    const row = cloneTemplate('category-tpl');
    setText(row, '.cat-share__name', c.name);
    setText(row, '.cat-share__value', `${formatBRLCompact(c.value)} · ${c.share}%`);
    row.querySelector('.cat-share__fill').style.width = `${Math.round((c.share / max) * 100)}%`;
    return row;
  }));
}

function renderTopModels() {
  topModelsEl.replaceChildren(...state.dashboard.topModels.map((m) => {
    const tr = cloneTemplate('top-model-tpl');
    const stock = STOCK[m.stock](m);
    setText(tr, '[data-col="rank"]', m.rank);
    setText(tr, '[data-col="title"]', m.title);
    setText(tr, '[data-col="type"]', MODEL_TYPES[m.type].label);
    setText(tr, '[data-col="sold"]', m.sold);
    setText(tr, '[data-col="revenue"]', formatBRL(m.revenue));
    const badge = tr.querySelector('[data-col="stock"]');
    badge.textContent = stock.label;
    badge.classList.add(`badge--${stock.tone}`);
    return tr;
  }));
}

function saleRow(sale) {
  return {
    id: sale.id,
    date: formatDayMonth(sale.date),
    customer: sale.customer,
    items: String(sale.items),
    payment: sale.payment ?? '—',
    total: formatBRL(sale.total),
    status: ORDER_STATUS[sale.status],
  };
}

function renderHistory() {
  historyEl.replaceChildren(...state.dashboard.salesHistory.map((sale) => {
    const row = saleRow(sale);
    const tr = cloneTemplate('sale-tpl');
    for (const key of ['id', 'date', 'customer', 'items', 'payment', 'total']) {
      setText(tr, `[data-col="${key}"]`, row[key]);
    }
    const badge = tr.querySelector('[data-col="status"]');
    badge.textContent = row.status.label;
    badge.classList.add(`badge--${row.status.tone}`);
    return tr;
  }));
}

/** Célula de CSV sem fórmula: o Excel executaria "=…" vindo dos dados. */
function csvCell(value) {
  let text = String(value);
  if (/^[=+\-@]/.test(text)) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
}

// TODO(US: painel): trocar por GET /admin/sales/export?period=… quando a API existir.
function exportSales() {
  const header = ['Pedido', 'Data', 'Cliente', 'Motos', 'Pagamento', 'Total', 'Status'];
  const rows = state.dashboard.salesHistory.map((sale) => {
    const r = saleRow(sale);
    return [r.id, r.date, r.customer, r.items, r.payment, r.total, r.status.label];
  });
  const csv = [header, ...rows].map((row) => row.map(csvCell).join(';')).join('\r\n');
  const url = URL.createObjectURL(new Blob(['﻿', csv], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'historico-de-vendas.csv';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

export function initGeral() {
  document.getElementById('export-sales').addEventListener('click', exportSales);
}

export function renderGeral() {
  if (!state.dashboard) return;
  document.getElementById('period-label').textContent = state.dashboard.periodLabel;
  renderKpis();
  renderChart();
  renderCategories();
  renderTopModels();
  renderHistory();
}
