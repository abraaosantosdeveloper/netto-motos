// Lista de motos com esqueleto → conteúdo (ou vazio / erro).
// O HTML já chega com os esqueletos; aqui só trocamos quando os dados chegam.
import { cloneTemplate, setText, safeUrl } from '../lib/dom.js';
import { formatBRL } from '../lib/format.js';

const PHOTO_PLACEHOLDER = './img/placeholders/produto-4x3.svg';

const TYPES = {
  electric: { label: 'Elétrica', icon: 'i-electric' },
  combustion: { label: 'A combustão', icon: 'i-combustion' },
};

/** Características curtas mostradas no card, conforme o tipo da moto. */
function specChips(model) {
  const s = model.specs;
  if (model.type === 'electric') return [`${s.voltageV} V`, `${s.topSpeedKmh} km/h`];
  return [`${s.displacementCc} cc`, `${s.powerHp} cv`, `${s.topSpeedKmh} km/h`];
}

/** @param {any} model @param {number} index */
function renderModelCard(model, index) {
  const card = cloneTemplate('product-card-tpl');
  card.style.setProperty('--i', String(index)); // atraso da entrada em cascata
  const id = encodeURIComponent(model.id);

  card.querySelector('.product-card__link').href = `produto.html?id=${id}`;

  const img = card.querySelector('.product-card__img');
  // foto quebrada ou ausente: mostra o placeholder no lugar
  img.addEventListener('error', () => { img.src = PHOTO_PLACEHOLDER; }, { once: true });
  img.src = model.photo ? safeUrl(model.photo) : PHOTO_PLACEHOLDER;
  img.alt = model.title;

  const type = TYPES[model.type];
  const badge = card.querySelector('.product-card__type');
  badge.classList.add(`product-card__type--${model.type}`);
  badge.querySelector('use').setAttribute('href', `./img/sprite.svg#${type.icon}`);
  setText(card, '.product-card__type-text', type.label);

  setText(card, '.product-card__name-text', model.title);

  const specs = card.querySelector('.product-card__specs');
  specs.replaceChildren(...specChips(model).map((text) => {
    const li = document.createElement('li');
    li.className = 'chip';
    li.textContent = text;
    return li;
  }));

  setText(card, '.product-card__rating', model.ratingCount
    ? `★ ${model.ratingAvg.toLocaleString('pt-BR')} (${model.ratingCount} avaliações)`
    : null);
  setText(card, '.product-card__old-price', model.oldPrice ? formatBRL(model.oldPrice) : null);
  setText(card, '.product-card__price', formatBRL(model.price));

  const stock = card.querySelector('.product-card__stock');
  stock.textContent = model.inStock ? 'Pronta entrega' : `Sob encomenda · ${model.leadDays} dias`;
  stock.classList.toggle('product-card__stock--order', !model.inStock);

  const reserve = card.querySelector('.product-card__reserve');
  reserve.href = `reserva.html?id=${id}`;
  reserve.setAttribute('aria-label', `Reservar ${model.title}`);

  const add = card.querySelector('.product-card__add');
  add.dataset.modelId = model.id;
  add.setAttribute('aria-label', `Adicionar ${model.title} ao carrinho`);

  card.classList.add('is-entering');
  return card;
}

/** @param {'empty' | 'error'} kind */
function renderState(kind, onRetry) {
  const state = cloneTemplate(`${kind}-state-tpl`);
  state.querySelector('[data-retry]')?.addEventListener('click', onRetry);
  return state;
}

/**
 * Carrega e mostra motos numa grade que já tem esqueletos no HTML.
 * @param {HTMLElement} grid    a <ul> com aria-busy="true"
 * @param {() => Promise<{items: any[]}>} load
 */
export async function loadProductList(grid, load) {
  const skeletons = [...grid.children].map((el) => el.cloneNode(true));
  const status = document.getElementById(grid.getAttribute('aria-describedby'));

  const run = async () => {
    grid.setAttribute('aria-busy', 'true');
    if (!grid.querySelector('.product-card--skeleton')) grid.replaceChildren(...skeletons.map((s) => s.cloneNode(true)));

    try {
      const { items } = await load();
      if (items.length === 0) {
        grid.replaceChildren(renderState('empty'));
        if (status) status.textContent = 'Nenhuma moto encontrada.';
        return;
      }
      const fragment = document.createDocumentFragment();
      items.forEach((model, i) => fragment.append(renderModelCard(model, i)));
      grid.replaceChildren(fragment);
      if (status) status.textContent = `${items.length} motos carregadas.`;
    } catch (error) {
      console.error(error);
      grid.replaceChildren(renderState('error', run));
      if (status) status.textContent = 'Não foi possível carregar as motos.';
    } finally {
      grid.setAttribute('aria-busy', 'false');
    }
  };

  await run();
}
