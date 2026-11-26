// Lista de produtos com esqueleto → conteúdo (ou vazio / erro).
// O HTML já chega com os esqueletos; aqui só trocamos quando os dados chegam.
import { cloneTemplate, setText, safeUrl } from '../lib/dom.js';
import { formatBRL } from '../lib/format.js';

/** @param {any} product @param {number} index */
function renderProductCard(product, index) {
  const card = cloneTemplate('product-card-tpl');
  card.style.setProperty('--i', String(index)); // atraso da entrada em cascata

  const link = card.querySelector('.product-card__link');
  link.href = `produto.html?id=${encodeURIComponent(product.id)}`;

  const img = card.querySelector('.product-card__img');
  img.src = safeUrl(product.imageUrl);
  img.alt = product.name;

  setText(card, '.product-card__name-text', product.name);
  setText(card, '.product-card__old-price', product.oldPrice ? formatBRL(product.oldPrice) : null);
  setText(card, '.product-card__price', formatBRL(product.price));

  const stock = card.querySelector('.product-card__stock');
  stock.textContent = product.inStock ? 'Em estoque · retire hoje' : 'Sob encomenda';
  stock.classList.toggle('product-card__stock--order', !product.inStock);

  const add = card.querySelector('.product-card__add');
  add.dataset.productId = product.id;
  add.setAttribute('aria-label', `Adicionar ${product.name} ao carrinho`);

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
 * Carrega e mostra produtos numa grade que já tem esqueletos no HTML.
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
        if (status) status.textContent = 'Nenhum produto encontrado.';
        return;
      }
      const fragment = document.createDocumentFragment();
      items.forEach((product, i) => fragment.append(renderProductCard(product, i)));
      grid.replaceChildren(fragment);
      if (status) status.textContent = `${items.length} produtos carregados.`;
    } catch (error) {
      console.error(error);
      grid.replaceChildren(renderState('error', run));
      if (status) status.textContent = 'Não foi possível carregar os produtos.';
    } finally {
      grid.setAttribute('aria-busy', 'false');
    }
  };

  await run();
}
