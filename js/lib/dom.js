// Renderização segura: dados entram só por textContent e atributos (guia §8.1 e §8.3).

/**
 * Clona o primeiro elemento de um <template>.
 * @param {string} id
 * @returns {HTMLElement}
 */
export function cloneTemplate(id) {
  const template = document.getElementById(id);
  if (!(template instanceof HTMLTemplateElement)) {
    throw new Error(`Template #${id} não encontrado`);
  }
  return /** @type {HTMLElement} */ (template.content.firstElementChild.cloneNode(true));
}

/**
 * Preenche o texto de um elemento dentro de root. Texto vazio esconde o elemento.
 * @param {ParentNode} root
 * @param {string} selector
 * @param {string | number | null | undefined} text
 */
export function setText(root, selector, text) {
  const el = root.querySelector(selector);
  if (!el) return;
  el.textContent = text == null ? '' : String(text);
  el.hidden = text == null || text === '';
}

/**
 * Aceita só caminhos internos e https. Nunca javascript: ou data: vindos da API.
 * @param {string} url
 * @returns {string}
 */
export function safeUrl(url) {
  try {
    const parsed = new URL(url, document.baseURI); // relativo à página, não à raiz do servidor
    const sameOrigin = parsed.origin === location.origin;
    return sameOrigin || parsed.protocol === 'https:' ? parsed.href : '#';
  } catch {
    return '#';
  }
}
