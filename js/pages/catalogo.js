// Catálogo (catalogo.html): GET /models com filtros, ordenação, contagem e
// paginação por cursor. O estado dos filtros mora na URL (dá para compartilhar o
// link) e é a única fonte da verdade: cada mudança troca a URL e recarrega a lista.
// Parâmetros na URL = nomes do contrato (type, category, brand, voltage, speedMin,
// priceMin/priceMax em centavos, availability, q, sort, cursor), mais "cc" (faixas
// de cilindrada viram ccMin/ccMax) e "pagina" (só para mostrar "Página 2").
import { http } from '../lib/http.js';
import { cloneTemplate, setText } from '../lib/dom.js';
import { formatBRL, parseBRLToCents, plural } from '../lib/format.js';
import { renderModelCard, renderState } from '../components/product-list.js';
import { initSiteHeader } from '../components/site-header.js';

const PAGE_SIZE = 12;
const MULTI = ['category', 'brand', 'voltage', 'cc', 'availability'];
const KEEP = ['type', 'q', 'sort', 'speedMin', 'priceMin', 'priceMax', ...MULTI];

const grid = document.getElementById('catalogo-grid');
const status = document.getElementById('catalogo-status');
const form = document.getElementById('filtros');
const filtersPanel = document.getElementById('filtros-painel');
const sortSelect = document.querySelector('[data-sort]');
const pager = document.querySelector('[data-pager]');
const skeletons = [...grid.children].map((el) => el.cloneNode(true));

let controller = null;
let facetLabels = new Map(); // "category:<id>" → "Street", para os chips

/** Estado atual = query string. */
const readState = () => new URLSearchParams(location.search);

/** Troca a URL (com histórico) e recarrega. resetPage: filtro novo volta para a página 1. */
function navigate(params, { resetPage = true } = {}) {
  if (resetPage) {
    params.delete('cursor');
    params.delete('pagina');
  }
  [...params.keys()].forEach((key) => { if (!params.get(key)) params.delete(key); });
  const query = params.toString();
  history.pushState(null, '', `${location.pathname}${query ? `?${query}` : ''}`);
  load();
}

/** URL → parâmetros da API. */
function apiQuery(state) {
  const api = new URLSearchParams();
  ['type', 'q', 'speedMin', 'priceMin', 'priceMax', 'cursor'].forEach((key) => {
    if (state.get(key)) api.set(key, state.get(key));
  });
  ['category', 'brand', 'voltage'].forEach((key) => state.getAll(key).forEach((v) => api.append(key, v)));
  // faixas de cilindrada marcadas viram um intervalo só (do menor mínimo ao maior máximo)
  const ranges = state.getAll('cc').map((r) => r.split('-').map(Number)).filter(([a, b]) => b >= a);
  if (ranges.length) {
    api.set('ccMin', String(Math.min(...ranges.map(([a]) => a))));
    api.set('ccMax', String(Math.max(...ranges.map(([, b]) => b))));
  }
  // disponibilidade: só filtra quando uma das duas está marcada
  const availability = state.getAll('availability');
  if (availability.length === 1) api.set('availability', availability[0]);
  api.set('sort', state.get('sort') || (state.get('q') ? 'relevance' : 'most_viewed'));
  api.set('limit', String(PAGE_SIZE));
  return api;
}

// ---------- Título, contagem e tipo ----------
function renderHeading(state, data) {
  const q = state.get('q');
  const type = state.get('type');
  const categories = state.getAll('category');
  let title = 'Todas as motos';
  if (q) title = `Resultados para "${q}"`;
  else if (categories.length === 1 && facetLabels.has(`category:${categories[0]}`)) title = facetLabels.get(`category:${categories[0]}`);
  else if (type === 'electric') title = 'Motos elétricas';
  else if (type === 'combustion') title = 'Motos a combustão';
  setText(document, '[data-title]', title);
  setText(document, '[data-crumb]', title);
  document.title = `${title} · Netto Motos`;
  if (data) setText(document, '[data-count]', plural(data.total ?? data.items.length, 'modelo', 'modelos'));

  document.querySelectorAll('[data-type]').forEach((btn) => {
    btn.setAttribute('aria-pressed', String(btn.dataset.type === (type ?? '')));
  });
  sortSelect.value = state.get('sort') || (q ? 'relevance' : 'most_viewed');
}

// ---------- Filtros (opções vindas do facets) ----------
function renderOptions(group, options, name, checked) {
  const fieldset = form.querySelector(`[data-group="${group}"]`);
  const box = fieldset.querySelector('[data-options]');
  box.replaceChildren(...options.map((opt) => {
    const label = cloneTemplate('filter-option-tpl');
    const input = label.querySelector('input');
    input.name = name;
    input.value = opt.value;
    input.checked = checked.includes(opt.value);
    setText(label, '.filters__label', `${opt.label} (${opt.count})`);
    facetLabels.set(`${name}:${opt.value}`, opt.label);
    return label;
  }));
  fieldset.hidden = options.length === 0;
}

function renderFilters(state, facets) {
  form.querySelector('[data-filters-skeleton]')?.remove();
  const type = state.get('type');
  renderOptions('category', facets.category ?? [], 'category', state.getAll('category'));
  renderOptions('brand', facets.brand ?? [], 'brand', state.getAll('brand'));
  renderOptions('voltage', type === 'combustion' ? [] : (facets.voltage ?? []), 'voltage', state.getAll('voltage'));
  renderOptions('cc', type === 'electric' ? [] : (facets.displacement ?? [])
    .filter((r) => r.count > 0 || state.getAll('cc').includes(`${r.min}-${r.max}`))
    .map((r) => ({ value: `${r.min}-${r.max}`, label: r.label.replace(/^./, (c) => c.toUpperCase()), count: r.count })), 'cc', state.getAll('cc'));
  syncFixedFields(state);
}

/** Campos que já estão no HTML (velocidade, preço, disponibilidade). */
function syncFixedFields(state) {
  form.querySelectorAll('[name="speedMin"]').forEach((r) => { r.checked = r.value === (state.get('speedMin') ?? ''); });
  const reais = (cents) => (cents ? String(Math.round(Number(cents) / 100)) : '');
  form.elements.namedItem('priceMin').value = reais(state.get('priceMin'));
  form.elements.namedItem('priceMax').value = reais(state.get('priceMax'));
  form.querySelectorAll('[name="availability"]').forEach((c) => { c.checked = state.getAll('availability').includes(c.value); });
}

/** Formulário → URL. */
function formState() {
  const params = readState();
  KEEP.forEach((key) => { if (!['type', 'q', 'sort'].includes(key)) params.delete(key); });
  const data = new FormData(form);
  MULTI.forEach((key) => data.getAll(key).forEach((v) => params.append(key, String(v))));
  if (data.get('speedMin')) params.set('speedMin', String(data.get('speedMin')));
  const min = parseBRLToCents(data.get('priceMin'));
  const max = parseBRLToCents(data.get('priceMax'));
  if (min > 0) params.set('priceMin', String(min));
  if (max > 0) params.set('priceMax', String(max));
  return params;
}

// ---------- Chips dos filtros ativos ----------
const TYPE_LABEL = { electric: 'Elétricas', combustion: 'A combustão' };
const AVAILABILITY_LABEL = { in_stock: 'Pronta entrega', on_order: 'Sob encomenda' };

function activeFilters(state) {
  const chips = [];
  state.getAll('category').forEach((v) => chips.push(['category', v, facetLabels.get(`category:${v}`) ?? 'Categoria']));
  state.getAll('brand').forEach((v) => chips.push(['brand', v, facetLabels.get(`brand:${v}`) ?? 'Marca']));
  state.getAll('voltage').forEach((v) => chips.push(['voltage', v, `${v} V`]));
  state.getAll('cc').forEach((v) => chips.push(['cc', v, facetLabels.get(`cc:${v}`) ?? `${v} cc`]));
  if (state.get('speedMin')) chips.push(['speedMin', state.get('speedMin'), `Acima de ${Number(state.get('speedMin')) - 1} km/h`]);
  if (state.get('priceMin')) chips.push(['priceMin', state.get('priceMin'), `A partir de ${formatBRL(state.get('priceMin'))}`]);
  if (state.get('priceMax')) chips.push(['priceMax', state.get('priceMax'), `Até ${formatBRL(state.get('priceMax'))}`]);
  state.getAll('availability').forEach((v) => chips.push(['availability', v, AVAILABILITY_LABEL[v] ?? v]));
  if (state.get('q')) chips.push(['q', state.get('q'), `Busca: ${state.get('q')}`]);
  return chips;
}

function renderChips(state) {
  const chips = activeFilters(state);
  const list = document.querySelector('[data-chips]');
  list.replaceChildren(...chips.map(([key, value, label]) => {
    const li = cloneTemplate('chip-tpl');
    setText(li, '.catalog__chip-text', label);
    const remove = li.querySelector('.catalog__chip-remove');
    remove.setAttribute('aria-label', `Remover filtro ${label}`);
    remove.addEventListener('click', () => {
      const params = readState();
      const rest = params.getAll(key).filter((v) => v !== value);
      params.delete(key);
      rest.forEach((v) => params.append(key, v));
      navigate(params);
    });
    return li;
  }));
  document.querySelector('[data-active-filters]').hidden = chips.length === 0;
  const count = chips.filter(([key]) => key !== 'q').length;
  setText(document, '[data-filter-count]', count ? ` (${count})` : '');
}

// ---------- Paginação por cursor ----------
function renderPager(state, data) {
  const page = Number(state.get('pagina')) || 1;
  const pages = Math.max(1, Math.ceil((data.total ?? 0) / PAGE_SIZE));
  const prev = pager.querySelector('[data-prev]');
  const next = pager.querySelector('[data-next]');
  pager.hidden = !data.nextCursor && page === 1;

  // "Anterior": volta no histórico quando viemos da página anterior; senão, recomeça da 1
  prev.hidden = page === 1;
  const first = readState();
  first.delete('cursor');
  first.delete('pagina');
  prev.href = `?${first}`;

  next.hidden = !data.nextCursor;
  if (data.nextCursor) {
    const nextState = readState();
    nextState.set('cursor', data.nextCursor);
    nextState.set('pagina', String(page + 1));
    next.href = `?${nextState}`;
  }
  setText(pager, '[data-page]', `Página ${page} de ${pages}`);
}

pager.addEventListener('click', (event) => {
  const link = event.target.closest('a[href]');
  if (!link) return;
  event.preventDefault();
  if (link.hasAttribute('data-prev') && history.state?.fromPage) {
    history.back();
    return;
  }
  history.pushState({ fromPage: true }, '', link.getAttribute('href'));
  load();
  document.getElementById('catalogo-titulo').scrollIntoView({ block: 'start' });
});

// ---------- Carga ----------
async function load() {
  const state = readState();
  renderHeading(state, null);
  syncFixedFields(state);
  controller?.abort();
  controller = new AbortController();
  grid.setAttribute('aria-busy', 'true');
  grid.replaceChildren(...skeletons.map((s) => s.cloneNode(true)));
  status.textContent = 'Carregando motos…';
  try {
    const data = await http.get(`/models?${apiQuery(state)}`, { signal: controller.signal });
    renderFilters(state, data.facets ?? {});
    renderHeading(state, data);
    renderChips(state);
    if (!data.items.length) {
      grid.replaceChildren(renderState('empty'));
      status.textContent = 'Nenhuma moto encontrada.';
      pager.hidden = true;
      return;
    }
    grid.replaceChildren(...data.items.map(renderModelCard));
    renderPager(state, data);
    status.textContent = `${plural(data.total ?? data.items.length, 'moto encontrada', 'motos encontradas')}.`;
  } catch (error) {
    if (error.name === 'AbortError' || error.redirecting) return;
    grid.replaceChildren(renderState('error', load));
    status.textContent = 'Não foi possível carregar as motos.';
    pager.hidden = true;
  } finally {
    grid.setAttribute('aria-busy', 'false');
  }
}

// ---------- Interação ----------
document.querySelector('.catalog__types').addEventListener('click', (event) => {
  const btn = event.target.closest('[data-type]');
  if (!btn) return;
  const params = readState();
  params.set('type', btn.dataset.type);
  // trocar de tipo invalida filtros que só valem para o outro
  ['category', 'voltage', 'cc', 'brand'].forEach((key) => params.delete(key));
  navigate(params);
});

sortSelect.addEventListener('change', () => {
  const params = readState();
  params.set('sort', sortSelect.value);
  navigate(params);
});

// desktop: cada clique já filtra; os campos de preço aplicam ao sair do campo ou com Enter
form.addEventListener('change', (event) => {
  if (event.target === sortSelect || filtersPanel.classList.contains('is-open')) return;
  if (event.target.name === 'priceMin' || event.target.name === 'priceMax') return;
  navigate(formState());
});
form.addEventListener('submit', (event) => {
  event.preventDefault();
  closeFilters();
  navigate(formState());
});
['priceMin', 'priceMax'].forEach((name) => {
  form.elements.namedItem(name).addEventListener('change', () => {
    if (!filtersPanel.classList.contains('is-open')) navigate(formState());
  });
});

document.addEventListener('click', (event) => {
  if (!event.target.closest('[data-clear]')) return;
  const params = new URLSearchParams();
  const type = readState().get('type');
  if (type) params.set('type', type);
  navigate(params);
});

// celular: painel de filtros em tela cheia e ordenação sob demanda
const openFiltersBtn = document.querySelector('[data-open-filters]');
function openFilters() {
  filtersPanel.classList.add('is-open');
  openFiltersBtn.setAttribute('aria-expanded', 'true');
  document.documentElement.classList.add('has-panel');
  filtersPanel.querySelector('input, button')?.focus();
}
function closeFilters() {
  if (!filtersPanel.classList.contains('is-open')) return;
  filtersPanel.classList.remove('is-open');
  openFiltersBtn.setAttribute('aria-expanded', 'false');
  document.documentElement.classList.remove('has-panel');
  openFiltersBtn.focus();
}
openFiltersBtn.addEventListener('click', openFilters);
document.querySelector('[data-close-filters]').addEventListener('click', () => {
  syncFixedFields(readState()); // fechar sem aplicar descarta o que mudou
  closeFilters();
});
filtersPanel.addEventListener('keydown', (event) => {
  if (event.key === 'Escape') closeFilters();
});
const sortBtn = document.querySelector('[data-open-sort]');
sortBtn.addEventListener('click', () => {
  const sort = document.getElementById('ordenar');
  const open = !sort.classList.contains('is-open');
  sort.classList.toggle('is-open', open);
  sortBtn.setAttribute('aria-expanded', String(open));
  if (open) sortSelect.focus();
});

window.addEventListener('popstate', load);

initSiteHeader();
load();
