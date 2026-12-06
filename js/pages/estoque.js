// Estoque: motos e carros com filtros (tipo, marca, combustível, ano, preço, só promoções) e ordenação.
// O estado dos filtros mora na URL (estoque.html?tipo=moto&promo=1), então dá para compartilhar o link.
// Tablet e desktop: filtros na lateral. Celular: janela "Filtros" com botão "Ver N veículos".
import { http } from '../lib/http.js';
import { h } from '../lib/dom.js';
import { parseBRLToCents, plural } from '../lib/format.js';
import { initSiteHeader } from '../components/site-header.js';
import { fillGrid, skeletonCards, stateNode } from '../components/vehicle-card.js';

const $ = (id) => document.getElementById(id);
const grid = $('stock-grid');
const PAGE_SIZE = 12;

const KINDS = [['', 'Todos'], ['moto', 'Motos'], ['carro', 'Carros']];
const KIND_PILLS = [['', 'Motos e carros'], ['moto', 'Motos'], ['carro', 'Carros']];
const SORTS = [['clicks', 'Mais procurados'], ['price_asc', 'Menor preço'], ['price_desc', 'Maior preço'], ['year', 'Mais novos'], ['km', 'Menor km']];
const HEADINGS = { '': 'Motos e carros à venda', moto: 'Motos à venda', carro: 'Carros à venda' };

/** @typedef {{ kind: string, brands: string[], fuel: string, promo: boolean, sort: string, q: string, yearMin: string, yearMax: string, priceMin: string, priceMax: string, page: number }} Filters */

const EMPTY = { kind: '', brands: [], fuel: '', promo: false, sort: 'clicks', q: '', yearMin: '', yearMax: '', priceMin: '', priceMax: '', page: 1 };

/** @returns {Filters} */
function fromUrl() {
  const p = new URLSearchParams(location.search);
  const kind = p.get('tipo');
  const sort = p.get('sort');
  return {
    ...EMPTY,
    kind: KINDS.some(([k]) => k === kind) ? kind : '',
    brands: p.getAll('brand'),
    fuel: p.get('fuel') ?? '',
    promo: p.get('promo') === '1',
    sort: SORTS.some(([k]) => k === sort) ? sort : 'clicks',
    q: (p.get('q') ?? '').trim().slice(0, 80),
    yearMin: digits(p.get('yearMin')),
    yearMax: digits(p.get('yearMax')),
    priceMin: digits(p.get('priceMin')),
    priceMax: digits(p.get('priceMax')),
    page: Math.max(1, Number(p.get('page')) || 1),
  };
}

const digits = (value) => String(value ?? '').replace(/\D/g, '').slice(0, 9);

/** Só guarda na URL o que foge do padrão. */
function toParams(f, { forApi = false } = {}) {
  const p = new URLSearchParams();
  if (f.kind) p.set(forApi ? 'kind' : 'tipo', f.kind);
  f.brands.forEach((b) => p.append('brand', b));
  if (f.fuel) p.set('fuel', f.fuel);
  if (f.promo) p.set('promo', '1');
  if (f.sort !== 'clicks') p.set('sort', f.sort);
  else if (forApi) p.set('sort', 'clicks');
  if (f.q) p.set('q', f.q);
  for (const key of ['yearMin', 'yearMax']) if (f[key]) p.set(key, f[key]);
  for (const key of ['priceMin', 'priceMax']) {
    if (!f[key]) continue;
    p.set(key, forApi ? String(parseBRLToCents(f[key])) : f[key]); // na API o preço vai em centavos
  }
  if (forApi) p.set('pageSize', String(PAGE_SIZE));
  if (f.page > 1) p.set('page', String(f.page));
  return p;
}

let filters = fromUrl();
let facets = { brands: [], fuels: [] };
let requestId = 0;

// ---------- Desenho dos filtros ----------
const toggle = (list, value) => (list.includes(value) ? list.filter((x) => x !== value) : [...list, value]);

function radioList(container, name, options, current, onPick) {
  container.replaceChildren(...options.map(([value, label]) => {
    const input = h('input', { type: 'radio', name, value, checked: value === current });
    input.addEventListener('change', () => onPick(value));
    return h('label', { class: 'check' }, [input, label]);
  }));
}

function checkList(container, options, current, onPick) {
  container.replaceChildren(...options.map((label) => {
    const input = h('input', { type: 'checkbox', value: label, checked: current.includes(label) });
    input.addEventListener('change', () => onPick(label));
    return h('label', { class: 'check' }, [input, label]);
  }));
}

function pillList(container, options, isOn, onPick) {
  container.replaceChildren(...options.map(([value, label]) => {
    const button = h('button', { type: 'button', class: 'pill', 'aria-pressed': String(isOn(value)), text: label });
    button.addEventListener('click', () => onPick(value));
    return button;
  }));
}

function appliedChips(f) {
  return [
    KIND_PILLS.find(([k]) => k === f.kind)[1],
    ...f.brands,
    ...(f.fuel ? [f.fuel] : []),
    ...(f.promo ? ['Só promoções'] : []),
    ...(f.q ? [`Busca: ${f.q}`] : []),
  ];
}

function renderApplied() {
  const chips = appliedChips(filters);
  for (const id of ['applied-desktop', 'applied-mobile']) {
    $(id).replaceChildren(...chips.map((text) => h('li', { class: 'applied__chip', text })));
  }
}

function renderSidebar() {
  const apply = (patch) => setFilters({ ...filters, ...patch, page: 1 });
  radioList($('f-kind'), 'tipo', KINDS, filters.kind, (kind) => apply({ kind }));
  checkList($('f-brand'), facets.brands, filters.brands, (brand) => apply({ brands: toggle(filters.brands, brand) }));
  radioList($('f-fuel'), 'comb', [['', 'Todos'], ...facets.fuels.map((f) => [f, f])], filters.fuel, (fuel) => apply({ fuel }));
  const form = $('filters-form');
  for (const key of ['yearMin', 'yearMax', 'priceMin', 'priceMax']) form.elements[key].value = filters[key];
  form.elements.promo.checked = filters.promo;
  $('sort').value = filters.sort;
}

// ---------- Lista ----------
function renderPager(pages) {
  const pager = $('pager');
  pager.hidden = pages <= 1;
  if (pages <= 1) return;
  const go = (page) => { setFilters({ ...filters, page }, { scroll: true }); };
  const buttons = Array.from({ length: pages }, (_, i) => {
    const page = i + 1;
    const current = page === filters.page;
    const b = h('button', { type: 'button', class: `btn ${current ? 'btn--primary' : 'btn--outline'}`, text: String(page), 'aria-label': `Página ${page}`, 'aria-current': current ? 'page' : null });
    b.addEventListener('click', () => go(page));
    return b;
  });
  if (filters.page < pages) {
    const next = h('button', { type: 'button', class: 'btn btn--outline', text: 'Próxima' });
    next.addEventListener('click', () => go(filters.page + 1));
    buttons.push(next);
  }
  pager.replaceChildren(...buttons);
}

async function load() {
  const mine = ++requestId;
  grid.setAttribute('aria-busy', 'true');
  grid.replaceChildren(...skeletonCards(8));
  $('stock-empty').hidden = true;
  $('stock-count').textContent = 'Carregando…';
  try {
    const result = await http.get(`/vehicles?${toParams(filters, { forApi: true })}`);
    if (mine !== requestId) return; // chegou uma busca mais nova
    if (facets.brands.length === 0 && result.facets) {
      facets = result.facets;
      renderSidebar();
    }
    fillGrid(grid, result.items, null);
    $('stock-count').textContent = plural(result.total, 'veículo', 'veículos');
    $('stock-empty').hidden = result.total > 0;
    renderPager(result.pages);
  } catch (error) {
    if (mine !== requestId || error?.redirecting) return;
    console.error(error?.name === 'ApiError' ? `${error.status} ${error.correlationId}` : error);
    const retry = h('button', { type: 'button', class: 'btn btn--primary', text: 'Tentar de novo' });
    retry.addEventListener('click', load);
    grid.replaceChildren(stateNode({ image: 'erro-conexao', title: 'Não foi possível carregar os veículos', text: 'Verifique sua conexão e tente de novo.', action: retry }));
    $('stock-count').textContent = '';
  } finally {
    if (mine === requestId) grid.setAttribute('aria-busy', 'false');
  }
}

function setFilters(next, { scroll = false } = {}) {
  filters = next;
  const query = toParams(filters).toString();
  history.replaceState(null, '', `${location.pathname}${query ? `?${query}` : ''}`);
  $('stock-title').textContent = HEADINGS[filters.kind];
  document.title = `${HEADINGS[filters.kind]} · Netto Motos`;
  renderApplied();
  renderSidebar();
  load();
  if (scroll) $('conteudo').scrollIntoView({ behavior: 'smooth', block: 'start' });
}

// ---------- Janela de filtros (celular) ----------
const dialog = $('filters-dialog');
let draft = { ...EMPTY };
let draftRequest = 0;
let draftTimer;

function closeDialog() {
  if (dialog.classList.contains('is-closing')) return;
  dialog.classList.add('is-closing');
  setTimeout(() => { dialog.classList.remove('is-closing'); dialog.close(); }, 240);
}

function renderDraft() {
  const set = (patch) => { draft = { ...draft, ...patch, page: 1 }; renderDraft(); };
  pillList($('d-kind'), KIND_PILLS, (k) => draft.kind === k, (kind) => set({ kind }));
  pillList($('d-brand'), facets.brands.map((b) => [b, b]), (b) => draft.brands.includes(b), (b) => set({ brands: toggle(draft.brands, b) }));
  pillList($('d-fuel'), [['', 'Todos'], ...facets.fuels.map((f) => [f, f])], (f) => draft.fuel === f, (fuel) => set({ fuel }));
  pillList($('d-promo'), [['p', 'Só promoções']], () => draft.promo, () => set({ promo: !draft.promo }));
  pillList($('d-sort'), SORTS, (s) => draft.sort === s, (sort) => set({ sort }));
  dialog.querySelector('[name="dPriceMin"]').value = draft.priceMin;
  dialog.querySelector('[name="dPriceMax"]').value = draft.priceMax;
  refreshDraftCount();
}

/** "Ver 3 veículos": pergunta à API quantos resultados esse filtro teria. */
function refreshDraftCount() {
  const button = $('d-apply');
  clearTimeout(draftTimer);
  const mine = ++draftRequest;
  button.textContent = 'Ver veículos';
  draftTimer = setTimeout(async () => {
    try {
      const params = toParams({ ...draft, page: 1 }, { forApi: true });
      params.set('pageSize', '1');
      const { total } = await http.get(`/vehicles?${params}`);
      if (mine === draftRequest) button.textContent = `Ver ${plural(total, 'veículo', 'veículos')}`;
    } catch { /* o botão continua como "Ver veículos" */ }
  }, 150);
}

function openDialog() {
  draft = { ...filters };
  renderDraft();
  dialog.showModal();
}

document.querySelectorAll('[data-open-filters]').forEach((b) => b.addEventListener('click', openDialog));
dialog.querySelector('[data-close-filters]').addEventListener('click', closeDialog);
dialog.addEventListener('cancel', (event) => { event.preventDefault(); closeDialog(); });
dialog.addEventListener('click', (event) => { if (event.target === dialog) closeDialog(); });
for (const [name, key] of [['dPriceMin', 'priceMin'], ['dPriceMax', 'priceMax']]) {
  dialog.querySelector(`[name="${name}"]`).addEventListener('input', (event) => {
    draft = { ...draft, [key]: digits(event.target.value) };
    refreshDraftCount();
  });
}
$('d-clear').addEventListener('click', () => { draft = { ...EMPTY, q: draft.q }; renderDraft(); });
$('d-apply').addEventListener('click', () => { setFilters({ ...draft, page: 1 }); closeDialog(); });

// ---------- Barra lateral e ordenação ----------
$('filters-form').addEventListener('submit', (event) => event.preventDefault());
$('filters-form').addEventListener('change', (event) => {
  const { name, type, checked, value } = event.target;
  if (name === 'promo') setFilters({ ...filters, promo: checked, page: 1 });
  else if (['yearMin', 'yearMax', 'priceMin', 'priceMax'].includes(name) && type !== 'radio') {
    event.target.value = digits(value);
    setFilters({ ...filters, [name]: digits(value), page: 1 });
  }
});
$('sort').addEventListener('change', (event) => setFilters({ ...filters, sort: event.target.value, page: 1 }));
$('reset-filters').addEventListener('click', () => setFilters({ ...EMPTY }));

initSiteHeader();
renderApplied();
renderSidebar();
$('stock-title').textContent = HEADINGS[filters.kind];
document.title = `${HEADINGS[filters.kind]} · Netto Motos`;
load();
