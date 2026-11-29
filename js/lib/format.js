// Formatação no padrão brasileiro. A API manda dinheiro em centavos inteiros
// (campos terminados em "Cents") e datas ISO em UTC; aqui só formatamos para exibir,
// sempre no fuso de America/Recife (contrato §4).

const TZ = 'America/Recife';
const brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const brlCompact = new Intl.NumberFormat('pt-BR', {
  style: 'currency',
  currency: 'BRL',
  notation: 'compact',
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
});

/** 1899000 → "R$ 18.990,00" */
export function formatBRL(cents) {
  return brl.format(Number(cents) / 100);
}

/** Valores grandes em indicadores: 16870000 → "R$ 168,7 mil". */
export function formatBRLCompact(cents) {
  return brlCompact.format(Number(cents) / 100);
}

/** "18.990,00", "18990" ou "18990.5" → centavos inteiros (NaN se não der). */
export function parseBRLToCents(text) {
  const clean = String(text).replace(/[^\d,.-]/g, '');
  const normalized = clean.includes(',') ? clean.replace(/\./g, '').replace(',', '.') : clean;
  const value = Number(normalized);
  return normalized !== '' && Number.isFinite(value) ? Math.round(value * 100) : NaN;
}

/** 1899000 → "18.990,00" (para preencher campos de valor) */
export function centsToInput(cents) {
  return (Number(cents) / 100).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

const dayMonth = new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit', timeZone: TZ });
const fullDate = new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: TZ });
const longDate = new Intl.DateTimeFormat('pt-BR', { day: 'numeric', month: 'long', timeZone: TZ });
const monthYear = new Intl.DateTimeFormat('pt-BR', { month: 'short', year: 'numeric', timeZone: TZ });
const hour = new Intl.DateTimeFormat('pt-BR', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: TZ });

/** "2026-11-24T12:00:00Z" → "24/11" */
export function formatDayMonth(iso) {
  return dayMonth.format(new Date(iso));
}

/** → "24/11/2026" */
export function formatDate(iso) {
  return fullDate.format(new Date(iso));
}

/** → "22 de novembro" */
export function formatLongDate(iso) {
  return longDate.format(new Date(iso));
}

/** → "24/11, 15h02" (ou "24/11, 09h" quando é hora cheia) */
export function formatDateTime(iso) {
  const [h, m] = hour.format(new Date(iso)).split(':');
  return `${formatDayMonth(iso)}, ${h}h${m === '00' ? '' : m}`;
}

/** "2025-03-01" → "mar/2025" */
export function formatMonthYear(iso) {
  return monthYear.format(new Date(iso)).replace('.', '').replace(' de ', '/');
}

/** "há 20 min", "há 3 h", "ontem", "há 4 dias" ou a data */
export function formatRelative(iso) {
  const minutes = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (minutes < 1) return 'agora';
  if (minutes < 60) return `há ${minutes} min`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `há ${hours} h`;
  const days = Math.round(hours / 24);
  if (days === 1) return 'ontem';
  if (days < 30) return `há ${days} dias`;
  return formatDate(iso);
}

/** Horas que faltam até a data (negativo se já passou). */
export function hoursUntil(iso) {
  return (new Date(iso).getTime() - Date.now()) / 3600000;
}

/** @param {number} count @param {string} singular @param {string} plural */
export function plural(count, singular, plural) {
  return `${count} ${count === 1 ? singular : plural}`;
}
