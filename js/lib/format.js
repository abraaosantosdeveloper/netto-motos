// Formatação no padrão brasileiro (guia §5.2). A API manda dinheiro como string
// decimal ("189.90"), sem perda de precisão; aqui só formatamos para exibir.

const brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });

/** @param {string | number} value */
export function formatBRL(value) {
  return brl.format(Number(value));
}

const brlCompact = new Intl.NumberFormat('pt-BR', {
  style: 'currency',
  currency: 'BRL',
  notation: 'compact',
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
});

/** Valores grandes em indicadores: "R$ 168,7 mil". */
export function formatBRLCompact(value) {
  return brlCompact.format(Number(value));
}

const dayMonth = new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit', timeZone: 'UTC' });
const monthYear = new Intl.DateTimeFormat('pt-BR', { month: 'short', year: 'numeric', timeZone: 'UTC' });

/** "2026-11-24" → "24/11" */
export function formatDayMonth(isoDate) {
  return dayMonth.format(new Date(isoDate));
}

/** "2025-03-01" → "mar/2025" */
export function formatMonthYear(isoDate) {
  return monthYear.format(new Date(isoDate)).replace('.', '').replace(' de ', '/');
}

/** @param {number} count @param {string} singular @param {string} plural */
export function plural(count, singular, plural) {
  return `${count} ${count === 1 ? singular : plural}`;
}
