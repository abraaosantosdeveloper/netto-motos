// Modelos: lista com busca e filtro por tipo + formulário de cadastro e edição.
// POST /admin/models e PATCH /admin/models/{id} (If-Match). As características
// pedidas mudam com o tipo (contrato: ElectricSpecs | CombustionSpecs). As fotos
// ficam no placeholder até a integração de imagens.
import { http } from '../lib/http.js';
import { cloneTemplate, setText } from '../lib/dom.js';
import { formatBRL, parseBRLToCents, centsToInput } from '../lib/format.js';
import { reportApiError, clearFieldErrors } from '../components/api-feedback.js';
import { showToast } from '../components/toast.js';
import { state, MODEL_TYPES, getModel, saveModel, archiveModel } from './store.js';

const listEl = document.getElementById('models');
const emptyEl = document.getElementById('models-empty');
const searchEl = document.getElementById('bm');
const filtersEl = document.getElementById('model-filters');
const savedEl = document.getElementById('model-saved');

const form = document.getElementById('model-form');
const brandEl = document.getElementById('mf-brand');
const categoryEl = document.getElementById('mf-category');
const colorsEl = document.getElementById('colors');
const errorEl = form.querySelector('[data-model-error]');
const archiveBtn = form.querySelector('[data-archive]');

const MODEL_STATUS = {
  published: { label: 'Publicado', tone: 'success' },
  draft: { label: 'Rascunho', tone: 'neutral' },
  archived: { label: 'Arquivado', tone: 'neutral' },
};

const TITLE_EXAMPLE = {
  electric: 'Moto elétrica [Modelo] 3000W',
  combustion: 'Street [Modelo] 160',
};

const COMBUSTION_NUMBERS = ['displacementCc', 'powerHp', 'torqueKgfm', 'topSpeedKmh', 'tankL', 'consumptionKmL', 'rangeKm'];
const COMBUSTION_TEXT = ['transmission', 'starter', 'cooling', 'brakes', 'fuel'];

let typeFilter = 'todos';
let savedMessage = '';
let editing = null; // { id, etag } quando é edição
let lookups = null; // { brands, categories }

const number = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });

function normalize(text) {
  return String(text).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

// ---------- Lista ----------
export function renderModelos() {
  filtersEl.querySelectorAll('[data-filter]').forEach((btn) => {
    btn.setAttribute('aria-pressed', String(btn.dataset.filter === typeFilter));
  });

  savedEl.hidden = !savedMessage;
  savedEl.textContent = savedMessage ? `✓ ${savedMessage}` : '';

  const query = normalize(searchEl.value.trim());
  const models = state.models.filter((m) =>
    (typeFilter === 'todos' || m.type === typeFilter) &&
    (!query || normalize(`${m.title} ${m.brand?.name ?? ''} ${m.category?.name ?? ''}`).includes(query)));

  emptyEl.hidden = models.length > 0;
  listEl.replaceChildren(...models.map((m) => {
    const tr = cloneTemplate('model-tpl');
    const type = MODEL_TYPES[m.type];
    const status = MODEL_STATUS[m.status] ?? MODEL_STATUS.draft;
    const title = tr.querySelector('[data-col="title"]');
    const link = document.createElement('a');
    link.href = `#modelos/${encodeURIComponent(m.id)}`;
    link.className = 'model-cell__link';
    link.textContent = m.title;
    title.replaceChildren(link);
    setText(tr, '[data-col="meta"]', `${m.category?.name ?? '—'} · ${m.photosCount ?? 0} fotos`);
    setText(tr, '[data-col="specs"]', (m.specsSummary ?? []).join(' · '));
    setText(tr, '[data-col="price"]', formatBRL(m.priceCents));
    setText(tr, '[data-col="stock"]', m.stock ?? 0);
    setText(tr, '[data-col="rating"]', `★ ${m.ratingCount ? number.format(m.ratingAvg) : '—'} (${m.ratingCount ?? 0})`);
    const typeBadge = tr.querySelector('[data-col="type"]');
    typeBadge.textContent = type.label;
    typeBadge.classList.add(`badge--${type.tone}`);
    const statusBadge = tr.querySelector('[data-col="status"]');
    statusBadge.textContent = m.status === 'published' && !m.stock ? 'Sem estoque' : status.label;
    statusBadge.classList.add(`badge--${m.status === 'published' && !m.stock ? 'warning' : status.tone}`);
    return tr;
  }));
}

/** A mensagem de "salvo" aparece uma vez, na volta para a lista. */
export function clearSavedMessage() {
  savedMessage = '';
}

// ---------- Formulário ----------
const field = (name) => form.elements.namedItem(name);

function selectedType() {
  return field('type').value;
}

async function ensureLookups() {
  if (lookups) return lookups;
  const [brands, categories] = await Promise.all([http.get('/brands'), http.get('/categories')]);
  lookups = { brands: brands.items, categories: categories.items };
  return lookups;
}

function applyType(keep = {}) {
  const type = selectedType();
  form.querySelectorAll('[data-specs]').forEach((section) => {
    const on = section.dataset.specs === type;
    section.hidden = !on;
    // campos escondidos ficam desabilitados: não validam nem são enviados
    section.querySelector('.spec-fields').disabled = !on;
  });
  if (lookups) {
    categoryEl.replaceChildren(...lookups.categories.filter((c) => c.type === type).map((c) => new Option(c.name, c.id)));
    if (keep.categoryId) categoryEl.value = keep.categoryId;
  }
  field('title').placeholder = TITLE_EXAMPLE[type];
}

function parseDecimal(text) {
  const value = Number(String(text).replace(/\./g, '').replace(',', '.'));
  return text === '' || text == null ? undefined : (Number.isFinite(value) ? value : NaN);
}

function updateRange() {
  const range = document.getElementById('mf-range');
  if (range.dataset.edited === 'true') return;
  const tank = parseDecimal(document.getElementById('mf-tank').value);
  const consumption = parseDecimal(document.getElementById('mf-consumption').value);
  range.value = tank > 0 && consumption > 0 ? String(Math.round(tank * consumption)) : '';
}

function addColorRow(color) {
  const row = cloneTemplate('color-tpl');
  if (color) {
    row.querySelector('[name="colorLabel"]').value = color.label;
    row.querySelector('[name="colorHex"]').value = color.hex?.toLowerCase() ?? '#1b1f2a';
    row.querySelector('[name="colorStock"]').value = String(color.stock ?? color.available ?? 0);
    row.querySelector('[name="colorLeadDays"]').value = color.leadDays ?? '';
    row.dataset.key = color.key;
  }
  colorsEl.append(row);
}

function slug(text) {
  return normalize(text).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}

function readColors() {
  return [...colorsEl.querySelectorAll('.color-row')].map((row) => {
    const label = row.querySelector('[name="colorLabel"]').value.trim();
    const lead = row.querySelector('[name="colorLeadDays"]').value.trim();
    return {
      key: row.dataset.key || slug(label),
      label,
      hex: row.querySelector('[name="colorHex"]').value.toUpperCase(),
      priceDeltaCents: 0,
      stock: Number(row.querySelector('[name="colorStock"]').value.trim() || 0),
      leadDays: lead ? Number(lead) : null,
    };
  }).filter((c) => c.label);
}

function readSpecs(type) {
  if (type === 'electric') {
    return { voltageV: Number(field('voltageV').value), topSpeedKmh: parseDecimal(form.querySelector('[data-specs="electric"] [name="topSpeedKmh"]').value) };
  }
  const box = form.querySelector('[data-specs="combustion"]');
  const specs = {};
  COMBUSTION_NUMBERS.forEach((name) => {
    const value = parseDecimal(box.querySelector(`[name="${name}"]`).value);
    if (value !== undefined) specs[name] = value;
  });
  COMBUSTION_TEXT.forEach((name) => { specs[name] = box.querySelector(`[name="${name}"]`).value; });
  return specs;
}

function fillSpecs(type, specs = {}) {
  const box = form.querySelector(`[data-specs="${type}"]`);
  Object.entries(specs).forEach(([name, value]) => {
    const input = box.querySelector(`[name="${name}"]`);
    if (!input || value == null) return;
    input.value = typeof value === 'number' && input.tagName !== 'SELECT' ? String(value).replace('.', ',') : String(value);
  });
}

function resetForm() {
  form.reset();
  clearFieldErrors(form);
  errorEl.hidden = true;
  colorsEl.replaceChildren();
  delete document.getElementById('mf-range').dataset.edited;
  archiveBtn.hidden = true;
}

/**
 * Abre o formulário: novo (sem id) ou edição (GET /admin/models/{id} com ETag).
 * @returns {Promise<string>} o título da tela
 */
export async function openModelForm(id) {
  resetForm();
  editing = null;
  form.setAttribute('aria-busy', 'true');
  try {
    await ensureLookups();
    brandEl.replaceChildren(new Option('Escolha a marca', ''), ...lookups.brands.map((b) => new Option(b.name, b.id)));
    if (!id) {
      applyType();
      addColorRow();
      return 'Cadastrar modelo';
    }
    const { data: m, etag } = await getModel(id);
    editing = { id, etag };
    form.querySelector(`[name="type"][value="${m.type}"]`).checked = true;
    applyType({ categoryId: m.category?.id });
    field('title').value = m.title;
    brandEl.value = m.brand?.id ?? '';
    field('modelYear').value = m.modelYear ?? '';
    field('priceCents').value = m.priceCents ? centsToInput(m.priceCents) : '';
    field('description').value = m.description ?? '';
    fillSpecs(m.type, m.specs);
    (m.colors ?? []).forEach(addColorRow);
    if (!m.colors?.length) addColorRow();
    archiveBtn.hidden = false;
    return `Editar ${m.title}`;
  } catch (error) {
    reportApiError(error, { inline: errorEl, title: 'Não foi possível abrir o modelo' });
    return id ? 'Editar modelo' : 'Cadastrar modelo';
  } finally {
    form.setAttribute('aria-busy', 'false');
  }
}

async function onSubmit(event) {
  event.preventDefault();
  const status = event.submitter?.value === 'draft' ? 'draft' : 'published';
  errorEl.hidden = true;
  clearFieldErrors(form);
  if (status === 'published' && !form.checkValidity()) {
    form.reportValidity();
    return;
  }
  const type = selectedType();
  const colors = readColors();
  if (status === 'published' && !colors.length) {
    errorEl.textContent = 'Cadastre pelo menos uma cor com o estoque.';
    errorEl.hidden = false;
    colorsEl.querySelector('input')?.focus();
    return;
  }
  const body = {
    type,
    title: field('title').value.trim(),
    description: field('description').value.trim(),
    brandId: brandEl.value || undefined,
    categoryId: categoryEl.value || undefined,
    modelYear: field('modelYear').value.trim(),
    priceCents: parseBRLToCents(field('priceCents').value) || 0,
    specs: readSpecs(type),
    colors,
    status,
  };
  const button = event.submitter ?? form.querySelector('[type="submit"]');
  button.disabled = true;
  try {
    await saveModel(body, editing ?? {});
    savedMessage = status === 'published'
      ? (editing ? 'Alterações publicadas na loja' : 'Modelo publicado na loja')
      : 'Rascunho salvo. Ele não aparece na loja até ser publicado.';
    location.hash = '#modelos';
  } catch (error) {
    // 412: outra pessoa salvou antes; a mensagem pede para recarregar
    reportApiError(error, { form, button, inline: errorEl, title: 'Modelo não salvo' });
  } finally {
    if (!button.hasAttribute('aria-disabled')) button.disabled = false;
  }
}

export function initModelos() {
  searchEl.addEventListener('input', renderModelos);
  filtersEl.addEventListener('click', (event) => {
    const btn = event.target.closest('[data-filter]');
    if (!btn) return;
    typeFilter = btn.dataset.filter;
    renderModelos();
  });

  form.addEventListener('change', (event) => {
    if (event.target.name === 'type') applyType();
  });
  form.addEventListener('submit', onSubmit);

  document.getElementById('mf-tank').addEventListener('input', updateRange);
  document.getElementById('mf-consumption').addEventListener('input', updateRange);
  document.getElementById('mf-range').addEventListener('input', (event) => {
    event.target.dataset.edited = String(event.target.value !== '');
    if (event.target.value === '') updateRange();
  });

  document.getElementById('add-color').addEventListener('click', () => {
    addColorRow();
    colorsEl.lastElementChild.querySelector('input').focus();
  });
  colorsEl.addEventListener('click', (event) => {
    const remove = event.target.closest('[data-remove-color]');
    if (!remove) return;
    remove.closest('.color-row').remove();
    document.getElementById('add-color').focus();
  });

  archiveBtn.addEventListener('click', async () => {
    if (!editing) return;
    archiveBtn.disabled = true;
    try {
      await archiveModel(editing.id);
      savedMessage = 'Modelo arquivado. Ele saiu da loja.';
      showToast({ title: 'Modelo arquivado' });
      location.hash = '#modelos';
    } catch (error) {
      reportApiError(error, { button: archiveBtn, inline: errorEl, title: 'Não foi possível arquivar' });
    } finally {
      archiveBtn.disabled = false;
    }
  });
}
