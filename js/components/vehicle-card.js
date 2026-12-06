// Cartão de veículo (promoções, últimas novidades, estoque e "Veja também").
import { h, icon, safeUrl } from '../lib/dom.js';
import { formatBRL } from '../lib/format.js';
import { KIND, cardChips, promoOff, promoUntil, salePriceCents } from '../lib/vehicle-view.js';

const PHOTO_PLACEHOLDER = './img/placeholders/produto-4x3.svg';

export const vehicleUrl = (v) => `./veiculo.html?id=${encodeURIComponent(v.id)}`;

/** @param {any} v VehicleCard da API */
export function renderVehicleCard(v, index = 0) {
  const kind = KIND[v.kind];
  const img = h('img', { class: 'vehicle-card__img', width: 400, height: 300, loading: 'lazy', decoding: 'async', alt: '' });
  img.addEventListener('error', () => { img.src = PHOTO_PLACEHOLDER; }, { once: true });
  img.src = v.coverUrl ? safeUrl(v.coverUrl) : PHOTO_PLACEHOLDER;

  const media = h('a', { class: 'vehicle-card__media', href: vehicleUrl(v), 'aria-label': v.title }, [
    img,
    h('span', { class: 'vehicle-card__type' }, [icon(kind.icon, 'icon--sm'), kind.label]),
    v.promo && h('span', { class: 'badge-off vehicle-card__off', text: promoOff(v) }),
  ]);

  const prices = h('p', { class: 'vehicle-card__prices' }, [
    v.promo && h('span', { class: 'price-old', text: formatBRL(v.priceCents) }),
    h('strong', { class: 'vehicle-card__price', text: formatBRL(salePriceCents(v)) }),
    v.promo && h('span', { class: 'price-until', text: promoUntil(v) }),
  ]);

  const card = h('li', { class: 'vehicle-card' }, [
    media,
    h('div', { class: 'vehicle-card__body' }, [
      h('h3', { class: 'vehicle-card__name' }, [h('a', { href: vehicleUrl(v), text: v.title })]),
      h('p', { class: 'vehicle-card__version', text: v.version }),
      h('ul', { class: 'chips', role: 'list' }, cardChips(v).map((text) => h('li', { class: 'chip', text }))),
      prices,
      h('a', { class: 'btn btn--primary btn--sm btn--block', href: vehicleUrl(v), 'aria-label': `Ver detalhes de ${v.title}`, text: 'Ver detalhes' }),
    ]),
  ]);
  card.style.setProperty('--i', String(index)); // atraso da entrada em cascata
  card.classList.add('is-entering');
  return card;
}

/** Substitui os esqueletos de uma grade pelos cartões (ou pelo estado vazio). */
export function fillGrid(grid, items, emptyNode) {
  if (!items.length && emptyNode) {
    grid.replaceChildren(emptyNode);
    return;
  }
  const fragment = document.createDocumentFragment();
  items.forEach((v, i) => fragment.append(renderVehicleCard(v, i)));
  grid.replaceChildren(fragment);
}

/** Esqueletos com a forma do cartão, enquanto a lista carrega. */
export function skeletonCards(count) {
  return Array.from({ length: count }, () => h('li', { class: 'vehicle-card vehicle-card--skeleton', 'aria-hidden': 'true' }, [
    h('div', { class: 'skeleton skeleton--media' }),
    h('div', { class: 'vehicle-card__body' }, [
      h('div', { class: 'skeleton skeleton--line' }),
      h('div', { class: 'skeleton skeleton--chips' }),
      h('div', { class: 'skeleton skeleton--price' }),
      h('div', { class: 'skeleton skeleton--btn' }),
    ]),
  ]));
}

/** Estado vazio ou de erro, para dentro de uma grade. */
export function stateNode({ image, title, text, action }) {
  return h('li', { class: 'state' }, [
    h('img', { class: 'state__img', src: `./img/ilustracoes/${image}.svg`, alt: '' }),
    h('p', { class: 'state__title', text: title }),
    h('p', { class: 'state__text', text }),
    action,
  ]);
}

/**
 * Carrega uma lista com esqueleto → conteúdo → vazio/erro.
 * @param {HTMLElement} grid
 * @param {() => Promise<any[]>} load
 * @param {{ empty: Parameters<typeof stateNode>[0], skeletons?: number }} options
 */
export async function loadGrid(grid, load, { empty, skeletons = 4 }) {
  const run = async () => {
    grid.setAttribute('aria-busy', 'true');
    grid.replaceChildren(...skeletonCards(skeletons));
    try {
      const items = await load();
      fillGrid(grid, items, items.length ? null : stateNode(empty));
    } catch (error) {
      if (error?.redirecting) return;
      console.error(error?.name === 'ApiError' ? `${error.status} ${error.correlationId}` : error);
      const retry = h('button', { type: 'button', class: 'btn btn--primary', text: 'Tentar de novo' });
      retry.addEventListener('click', run);
      grid.replaceChildren(stateNode({ image: 'erro-conexao', title: 'Não foi possível carregar os veículos', text: 'Verifique sua conexão e tente de novo.', action: retry }));
    } finally {
      grid.setAttribute('aria-busy', 'false');
    }
  };
  await run();
}
