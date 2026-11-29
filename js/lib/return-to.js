// Parâmetro "volta" do login: para onde voltar depois de entrar.
// Só aceita uma página do próprio site, pelo nome relativo ("conta.html#compras",
// "produto.html?id=..."), para não virar redirecionamento aberto: nada de URL
// absoluta, "//", "/", "\", "javascript:" ou qualquer outro esquema.

const PAGE = /^(?:\.\/)?[a-z0-9][a-z0-9-]*\.html(?:[?#][^\s<>"'`\\]*)?$/i;
const NEVER_BACK_TO = new Set(['entrar.html', 'redefinir-senha.html']);

/**
 * @param {unknown} value
 * @returns {string | null} o caminho seguro (sem "./") ou null
 */
export function safeReturnPath(value) {
  if (typeof value !== 'string') return null;
  const path = value.trim();
  if (!path || path.length > 300 || !PAGE.test(path)) return null;
  try {
    const url = new URL(path, location.href);
    if (url.origin !== location.origin) return null;
  } catch {
    return null;
  }
  const clean = path.replace(/^\.\//, '');
  return NEVER_BACK_TO.has(clean.split(/[?#]/)[0].toLowerCase()) ? null : clean;
}

/** Página atual como caminho relativo ("produto.html?id=..."). */
export function currentPath() {
  const page = location.pathname.split('/').pop() || 'index.html';
  return `${page}${location.search}${location.hash}`;
}

/**
 * Endereço do login com o caminho de volta.
 * @param {string} [path] padrão: a página atual
 * @param {{ mfa?: boolean }} [options] mfa: abre direto a etapa do código
 */
export function loginUrl(path = currentPath(), { mfa = false } = {}) {
  const params = new URLSearchParams();
  const back = safeReturnPath(path);
  if (back) params.set('volta', back);
  if (mfa) params.set('etapa', 'codigo');
  const query = params.toString();
  return `entrar.html${query ? `?${query}` : ''}`;
}

/** Para onde ir depois de entrar: o "volta" da URL, se for seguro, ou a conta. */
export function returnTarget(fallback = 'conta.html') {
  return safeReturnPath(new URLSearchParams(location.search).get('volta')) ?? fallback;
}
