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

const SVG_NS = 'http://www.w3.org/2000/svg';

/**
 * Cria um elemento só com textContent e atributos (nada de innerHTML).
 * @param {string} tag
 * @param {Record<string, string | number | boolean | null | undefined> & { class?: string, text?: string }} [attrs]
 * @param {(Node | string | null | false | undefined)[]} [children]
 */
export function h(tag, attrs = {}, children = []) {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (value == null || value === false) continue;
    if (key === 'text') el.textContent = String(value);
    else el.setAttribute(key, value === true ? '' : String(value));
  }
  el.append(...children.filter((c) => c != null && c !== false));
  return el;
}

/** Ícone do sprite: <svg class="icon icon--sm"><use href="./img/sprite.svg#i-NOME"/></svg> */
export function icon(name, size = '') {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('class', `icon ${size}`.trim());
  svg.setAttribute('aria-hidden', 'true');
  const use = document.createElementNS(SVG_NS, 'use');
  use.setAttribute('href', `./img/sprite.svg#${name}`);
  svg.append(use);
  return svg;
}
