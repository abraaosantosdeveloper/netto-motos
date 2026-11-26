import { plural } from '../lib/format.js';

/** Atualiza o contador do carrinho no cabeçalho. */
export function updateCartBadge(quantity) {
  const badge = document.getElementById('cart-count');
  const link = document.getElementById('cart-link');
  if (!badge || !link) return;

  badge.textContent = quantity > 99 ? '99+' : String(quantity);
  badge.hidden = quantity === 0;
  link.setAttribute('aria-label', `Carrinho, ${plural(quantity, 'item', 'itens')}`);
}
