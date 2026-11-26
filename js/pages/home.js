// Página inicial
import { http } from '../lib/http.js';
import { loadProductList } from '../components/product-list.js';
import { updateCartBadge } from '../components/cart-badge.js';
import { showToast } from '../components/toast.js';
import { initSearchDialog } from '../components/search-dialog.js';

const bestSellers = document.getElementById('best-sellers');
let cartQuantity = 0;

// Um único ouvinte na grade, em vez de um por botão
bestSellers.addEventListener('click', (event) => {
  const button = event.target.closest('.product-card__add');
  if (!button) return;

  // TODO(US: carrinho): POST /cart/items com o productId; por enquanto só simula
  cartQuantity += 1;
  updateCartBadge(cartQuantity);
  showToast({ title: 'Adicionado ao carrinho', text: 'Você pode continuar comprando.' });
});

initSearchDialog();
updateCartBadge(cartQuantity);
loadProductList(bestSellers, () => http.get('/products?sort=best_sellers&size=8'));
