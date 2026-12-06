// Página do veículo: fotos, ficha técnica e "Negociar no WhatsApp".
// O botão abre wa.me com modelo, ano, km e preço já escritos. Cada clique conta 1 para o ranking
// "Mais procurados", no máximo 1 por visitante por dia, sem guardar quem é: o navegador só
// lembra "já contei este veículo hoje" (veiculo + dia), nunca um identificador da pessoa.
import { http } from '../lib/http.js';
import { h, safeUrl } from '../lib/dom.js';
import { formatBRL } from '../lib/format.js';
import { initSiteHeader } from '../components/site-header.js';
import { whatsappUrl } from '../components/whatsapp-link.js';
import { fillGrid } from '../components/vehicle-card.js';
import {
  eyebrowOf, keyFacts, kmLabel, promoOff, promoUntil, salePriceCents, specRows, whatsappMessage, yearRange,
} from '../lib/vehicle-view.js';

const $ = (id) => document.getElementById(id);
const PHOTO_PLACEHOLDER = './img/placeholders/produto-4x3.svg';
const id = new URLSearchParams(location.search).get('id');

const day = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Recife' }).format(new Date());

/** Conta o clique uma vez por veículo por dia neste navegador. Falha de rede não atrapalha a conversa. */
function countClick(vehicleId) {
  const key = `nm-wa-${vehicleId}-${day()}`;
  try {
    if (localStorage.getItem(key)) return;
    localStorage.setItem(key, '1');
  } catch {
    return; // sem storage: melhor não contar do que contar em dobro
  }
  http.post(`/vehicles/${encodeURIComponent(vehicleId)}/whatsapp-click`).catch(() => {});
}

function showMissing() {
  $('vehicle-view').hidden = true;
  $('vehicle-missing').hidden = false;
  document.title = 'Veículo indisponível · Netto Motos';
  $('crumb-name').textContent = 'Indisponível';
}

function renderGallery(v) {
  const main = $('gallery-img');
  const photos = v.photos?.length ? v.photos : [{ url: PHOTO_PLACEHOLDER, alt: v.title }];
  const select = (index) => {
    const photo = photos[index];
    main.src = safeUrl(photo.url);
    main.alt = photo.alt;
    $('gallery-thumbs').querySelectorAll('button').forEach((b, i) => b.setAttribute('aria-pressed', String(i === index)));
  };
  main.addEventListener('error', () => { main.src = PHOTO_PLACEHOLDER; }, { once: true });
  $('gallery-thumbs').replaceChildren(...photos.map((photo, i) => {
    const img = h('img', { src: safeUrl(photo.url), alt: '', width: 120, height: 90, loading: 'lazy' });
    img.addEventListener('error', () => { img.src = PHOTO_PLACEHOLDER; }, { once: true });
    const button = h('button', { type: 'button', class: 'gallery__thumb', 'aria-label': `Ver foto ${i + 1} de ${photos.length}`, 'aria-pressed': 'false' }, [img]);
    button.addEventListener('click', () => select(i));
    return h('li', {}, [button]);
  }));
  select(0);
  if (v.promo) {
    $('gallery-off').textContent = `${promoOff(v)} · promoção`;
    $('gallery-off').hidden = false;
  }
}

function render(v) {
  const price = formatBRL(salePriceCents(v));
  const message = whatsappMessage(v);
  const url = whatsappUrl(message);

  document.title = `${v.title} · Netto Motos`;
  $('crumb-name').textContent = v.title;
  const crumb = $('crumb-kind');
  crumb.textContent = v.kind === 'carro' ? 'Carros' : 'Motos';
  crumb.href = `./estoque.html?tipo=${v.kind}`;

  renderGallery(v);
  $('v-eyebrow').textContent = eyebrowOf(v);
  $('v-title').textContent = v.title;
  $('v-sub').textContent = `${v.version} · Ano ${yearRange(v)} · ${kmLabel(v)}`;
  $('v-facts').replaceChildren(...keyFacts(v).map(([label, value]) => h('div', {}, [h('dt', { text: label }), h('dd', { text: value })])));

  $('v-price').textContent = price;
  $('bar-price').textContent = price;
  for (const [el, text] of [[$('v-old'), `De ${formatBRL(v.priceCents)}`], [$('bar-old'), formatBRL(v.priceCents)]]) {
    el.textContent = text;
    el.hidden = !v.promo;
  }
  $('v-until').textContent = promoUntil(v);
  $('v-until').hidden = !v.promo;

  $('wa-message').textContent = `“${message}”`;
  for (const link of [$('wa-main'), $('wa-bar')]) {
    link.href = url;
    link.addEventListener('click', () => {
      $('wa-status').hidden = false;
      countClick(v.id);
    });
  }

  $('v-desc').textContent = v.description;
  $('v-options').replaceChildren(...(v.options ?? []).map((text) => h('li', { class: 'chip', text })));
  $('v-specs').replaceChildren(...specRows(v).map(([label, value]) => h('div', { class: 'spec-row' }, [h('dt', { text: label }), h('dd', { text: value })])));

  if (v.related?.length) {
    $('related').hidden = false;
    fillGrid($('related-grid'), v.related, null);
    $('related-grid').querySelectorAll('.vehicle-card').forEach((c) => c.classList.add('vehicle-card--related'));
  }

  $('vehicle-view').hidden = false;
  $('buy-bar').hidden = false;
}

async function start() {
  initSiteHeader();
  if (!id) return showMissing();
  try {
    render(await http.get(`/vehicles/${encodeURIComponent(id)}`));
  } catch (error) {
    if (error?.status === 404) showMissing();
    else {
      console.error(error?.name === 'ApiError' ? `${error.status} ${error.correlationId}` : error);
      showMissing();
      $('vehicle-missing').querySelector('h1').textContent = 'Não foi possível carregar o veículo';
      $('vehicle-missing').querySelector('p').textContent = 'Verifique sua conexão e tente de novo.';
    }
  } finally {
    document.querySelector('main').setAttribute('aria-busy', 'false');
  }
}

start();
