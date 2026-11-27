// Página inicial
import { http } from '../lib/http.js';
import { loadProductList } from '../components/product-list.js';
import { updateCartBadge } from '../components/cart-badge.js';
import { showToast } from '../components/toast.js';
import { initSearchDialog } from '../components/search-dialog.js';
import { initAdminEntry } from '../components/admin-entry.js';

const featured = document.getElementById('best-sellers');
let cartQuantity = 0;

// Um único ouvinte na grade, em vez de um por botão
featured.addEventListener('click', (event) => {
  const button = event.target.closest('.product-card__add');
  if (!button) return;

  // TODO(US: carrinho): POST /cart/items com o modelId e a cor; por enquanto só simula
  cartQuantity += 1;
  updateCartBadge(cartQuantity);
  showToast({ title: 'Moto adicionada ao carrinho', text: 'Escolha a cor e finalize quando quiser.' });
});

initSearchDialog();
initAdminEntry();
updateCartBadge(cartQuantity);
loadProductList(featured, () => http.get('/models?status=published&sort=most_viewed&size=8'));
