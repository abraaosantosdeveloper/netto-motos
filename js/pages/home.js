// Página inicial: destaques, contagens por tipo e por categoria vêm de GET /home.
import { http } from '../lib/http.js';
import { plural } from '../lib/format.js';
import { loadProductList } from '../components/product-list.js';
import { initSiteHeader } from '../components/site-header.js';

const featured = document.getElementById('best-sellers');

/** Links e contadores das categorias: o HTML marca cada um pelo ícone da categoria. */
function applyHome(home) {
  const byIcon = new Map((home.categories ?? []).map((c) => [c.icon, c]));
  document.querySelectorAll('[data-category-icon]').forEach((link) => {
    const category = byIcon.get(link.dataset.categoryIcon);
    if (!category) return;
    link.href = `./catalogo.html?category=${encodeURIComponent(category.id)}`;
    const count = link.querySelector('[data-category-count]');
    if (count) count.textContent = plural(category.count, 'modelo', 'modelos');
  });
  document.querySelectorAll('[data-type-count]').forEach((el) => {
    const count = home.typeCounts?.[el.dataset.typeCount];
    if (count != null) el.firstChild.textContent = `Ver ${plural(count, 'modelo', 'modelos')}`;
  });
  const delivered = document.querySelector('[data-delivered]');
  if (delivered && home.stats?.delivered) delivered.textContent = `${home.stats.delivered}+`;
}

initSiteHeader();
loadProductList(featured, async () => {
  const home = await http.get('/home');
  applyHome(home);
  return { items: home.featured };
});
