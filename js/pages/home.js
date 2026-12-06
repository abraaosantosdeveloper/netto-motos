// Página inicial: Promoções, Mais procurados e Últimas novidades vêm de uma única chamada, GET /home.
// Promoções: o veículo entra quando o administrador salva uma promoção com data de fim.
// Mais procurados: ranking pelos cliques em "Negociar no WhatsApp" dos últimos 7 dias.
import { http } from '../lib/http.js';
import { h, icon, safeUrl } from '../lib/dom.js';
import { formatBRL } from '../lib/format.js';
import { initSiteHeader } from '../components/site-header.js';
import { fillGrid, skeletonCards, stateNode, vehicleUrl } from '../components/vehicle-card.js';
import { salePriceCents, subLine } from '../lib/vehicle-view.js';

const promos = document.getElementById('promos');
const top = document.getElementById('top');
const latest = document.getElementById('latest');
const PHOTO_PLACEHOLDER = './img/placeholders/produto-4x3.svg';

function renderTopItem(v, index) {
  const img = h('img', { src: v.coverUrl ? safeUrl(v.coverUrl) : PHOTO_PLACEHOLDER, alt: '', width: 96, height: 72, loading: 'lazy' });
  img.addEventListener('error', () => { img.src = PHOTO_PLACEHOLDER; }, { once: true });
  return h('li', { class: 'top-item fade-in' }, [
    h('span', { class: 'top-item__rank', text: String(index + 1), 'aria-hidden': 'true' }),
    h('a', { class: 'top-item__photo', href: vehicleUrl(v), tabindex: '-1', 'aria-hidden': 'true' }, [img]),
    h('span', { class: 'top-item__body' }, [
      h('a', { class: 'top-item__name', href: vehicleUrl(v) }, [h('span', { class: 'sr-only', text: `${index + 1}º: ` }), v.title]),
      h('span', { class: 'top-item__sub', text: subLine(v) }),
      h('span', { class: 'top-item__meta' }, [
        h('strong', { text: formatBRL(salePriceCents(v)) }),
        h('span', { class: 'top-item__talks' }, [icon('i-whatsapp'), `${v.clicks7d} conversas`]),
      ]),
    ]),
  ]);
}

function topSkeletons() {
  return Array.from({ length: 4 }, () => h('li', { class: 'top-item', 'aria-hidden': 'true' }, [
    h('div', { class: 'skeleton top-item__photo' }),
    h('span', { class: 'top-item__body' }, [h('div', { class: 'skeleton skeleton--line' }), h('div', { class: 'skeleton skeleton--chips' })]),
  ]));
}

async function load() {
  [promos, latest, top].forEach((el) => el.setAttribute('aria-busy', 'true'));
  promos.replaceChildren(...skeletonCards(4));
  latest.replaceChildren(...skeletonCards(4));
  top.replaceChildren(...topSkeletons());

  try {
    const home = await http.get('/home');
    fillGrid(promos, home.promotions, home.promotions.length ? null : stateNode({
      image: 'sem-resultados',
      title: 'Nenhuma promoção no momento',
      text: 'Volte em breve ou veja todo o estoque.',
      action: h('a', { class: 'btn btn--outline', href: './estoque.html', text: 'Ver estoque' }),
    }));
    fillGrid(latest, home.latest, null);
    top.replaceChildren(...home.top.map(renderTopItem));
  } catch (error) {
    if (error?.redirecting) return;
    console.error(error?.name === 'ApiError' ? `${error.status} ${error.correlationId}` : error);
    const retry = h('button', { type: 'button', class: 'btn btn--primary', text: 'Tentar de novo' });
    retry.addEventListener('click', load);
    promos.replaceChildren(stateNode({ image: 'erro-conexao', title: 'Não foi possível carregar os veículos', text: 'Verifique sua conexão e tente de novo.', action: retry }));
    latest.replaceChildren();
    top.replaceChildren();
  } finally {
    [promos, latest, top].forEach((el) => el.setAttribute('aria-busy', 'false'));
  }
}

initSiteHeader();
load();
