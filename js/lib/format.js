// Formatação no padrão brasileiro (guia §5.2). A API manda dinheiro como string
// decimal ("189.90"), sem perda de precisão; aqui só formatamos para exibir.

const brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });

/** @param {string | number} value */
export function formatBRL(value) {
  return brl.format(Number(value));
}

/** @param {number} count @param {string} singular @param {string} plural */
export function plural(count, singular, plural) {
  return `${count} ${count === 1 ? singular : plural}`;
}
