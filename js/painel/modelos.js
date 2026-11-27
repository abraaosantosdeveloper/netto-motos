// Modelos: lista com busca e filtro por tipo + formulário de cadastro.
// O cadastro troca as características pedidas conforme o tipo (elétrica ou a combustão).
import { cloneTemplate, setText } from '../lib/dom.js';
import { formatBRL } from '../lib/format.js';
import { showToast } from '../components/toast.js';
import { state, MODEL_TYPES } from './store.js';

const listEl = document.getElementById('models');
const emptyEl = document.getElementById('models-empty');
const searchEl = document.getElementById('bm');
const filtersEl = document.getElementById('model-filters');
const savedEl = document.getElementById('model-saved');

const form = document.getElementById('model-form');
const categoryEl = document.getElementById('mf-category');
const photosEl = document.getElementById('photos');
const photoAddEl = document.getElementById('photo-add');
const photoInput = document.getElementById('photo-input');
const colorsEl = document.getElementById('colors');

const MAX_PHOTOS = 12;
const PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

const MODEL_STATUS = {
  published: { label: 'Publicado', tone: 'success' },
  draft: { label: 'Rascunho', tone: 'neutral' },
  out_of_stock: { label: 'Sem estoque', tone: 'warning' },
};

const CATEGORIES = {
  electric: ['Motos elétricas', 'Scooters elétricas', 'Bicicletas elétricas'],
  combustion: ['Street', 'Trail', 'Scooters'],
};

const TITLE_EXAMPLE = {
  electric: 'Moto elétrica [Modelo] 3000W',
  combustion: 'Street [Modelo] 160',
};

let typeFilter = 'todos';
let savedMessage = '';
/** @type {{ file: File, url: string }[]} */
let photos = [];

const number = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 });

function specSummary(m) {
  const s = m.specs;
  if (m.type === 'electric') return `${s.voltageV} V · ${s.topSpeedKmh} km/h`;
  return `${s.displacementCc} cc · ${s.powerHp} cv · ${s.topSpeedKmh} km/h`;
}

function normalize(text) {
  return text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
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
    (!query || normalize(`${m.title} ${m.category}`).includes(query)));

  emptyEl.hidden = models.length > 0;
  listEl.replaceChildren(...models.map((m) => {
    const tr = cloneTemplate('model-tpl');
    const type = MODEL_TYPES[m.type];
    const status = MODEL_STATUS[m.status];
    setText(tr, '[data-col="title"]', m.title);
    setText(tr, '[data-col="meta"]', `${m.category} · ${m.photos} fotos`);
    setText(tr, '[data-col="specs"]', specSummary(m));
    setText(tr, '[data-col="price"]', formatBRL(m.price));
    setText(tr, '[data-col="stock"]', m.stock);
    setText(tr, '[data-col="rating"]', `★ ${m.ratingAvg == null ? '—' : number.format(m.ratingAvg)} (${m.ratingCount})`);
    const typeBadge = tr.querySelector('[data-col="type"]');
    typeBadge.textContent = type.label;
    typeBadge.classList.add(`badge--${type.tone}`);
    const statusBadge = tr.querySelector('[data-col="status"]');
    statusBadge.textContent = status.label;
    statusBadge.classList.add(`badge--${status.tone}`);
    return tr;
  }));
}

/** A mensagem de "salvo" aparece uma vez, na volta para a lista. */
export function clearSavedMessage() {
  savedMessage = '';
}

// ---------- Cadastro ----------
function selectedType() {
  return form.elements.namedItem('type').value;
}

function applyType() {
  const type = selectedType();
  form.querySelectorAll('[data-specs]').forEach((section) => {
    const on = section.dataset.specs === type;
    section.hidden = !on;
    // campos escondidos ficam desabilitados: não validam nem são enviados
    section.querySelector('.spec-fields').disabled = !on;
  });
  categoryEl.replaceChildren(...CATEGORIES[type].map((name) => new Option(name, name)));
  form.elements.namedItem('title').placeholder = TITLE_EXAMPLE[type];
}

function parseDecimal(text) {
  const value = Number(String(text).replace(/\./g, '').replace(',', '.'));
  return Number.isFinite(value) ? value : NaN;
}

function updateRange() {
  const range = document.getElementById('mf-range');
  if (range.dataset.edited === 'true') return;
  const tank = parseDecimal(document.getElementById('mf-tank').value);
  const consumption = parseDecimal(document.getElementById('mf-consumption').value);
  range.value = tank > 0 && consumption > 0 ? String(Math.round(tank * consumption)) : '';
}

function renderPhotos() {
  const tiles = photos.map((photo, index) => {
    const tile = cloneTemplate('photo-tpl');
    const img = tile.querySelector('img');
    img.src = photo.url;
    img.alt = `Foto ${index + 1}${index === 0 ? ' (capa)' : ''}`;
    if (index === 0) {
      const badge = document.createElement('span');
      badge.className = 'badge badge--dark';
      badge.textContent = 'Capa';
      tile.append(badge);
    }
    return tile;
  });
  photosEl.replaceChildren(...tiles, photoAddEl);
  photoAddEl.hidden = photos.length >= MAX_PHOTOS;
}

/** @param {FileList | File[]} files */
function addPhotos(files) {
  const accepted = [...files].filter((f) => PHOTO_TYPES.includes(f.type));
  if (accepted.length < files.length) {
    showToast({ type: 'error', title: 'Formato não aceito', text: 'Use fotos em JPG, PNG ou WebP.' });
  }
  const room = MAX_PHOTOS - photos.length;
  if (accepted.length > room) {
    showToast({ type: 'error', title: `Até ${MAX_PHOTOS} fotos`, text: `Só ${room} foram adicionadas.` });
  }
  accepted.slice(0, room).forEach((file) => photos.push({ file, url: URL.createObjectURL(file) }));
  renderPhotos();
}

function addColorRow() {
  colorsEl.append(cloneTemplate('color-tpl'));
}

function resetForm() {
  form.reset();
  photos.forEach((p) => URL.revokeObjectURL(p.url));
  photos = [];
  renderPhotos();
  colorsEl.replaceChildren();
  addColorRow();
  delete document.getElementById('mf-range').dataset.edited;
  applyType();
}

/** Chamado ao abrir a tela de cadastro. */
export function openModelForm() {
  resetForm();
}

function onSubmit(event) {
  event.preventDefault();
  const action = event.submitter?.value ?? 'publish';

  if (action === 'publish') {
    if (!form.checkValidity()) {
      form.reportValidity();
      return;
    }
    if (!photos.length) {
      showToast({ type: 'error', title: 'Adicione pelo menos uma foto', text: 'A primeira foto é a capa do anúncio.' });
      photoInput.focus();
      return;
    }
  }

  // TODO(US: cadastro de modelo): POST /admin/models (multipart com as fotos) com
  // status "published" ou "draft" e Idempotency-Key. Por enquanto só simula.
  savedMessage = action === 'publish'
    ? 'Modelo publicado na loja'
    : 'Rascunho salvo. Ele não aparece na loja até ser publicado.';
  location.hash = '#modelos';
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

  photoInput.addEventListener('change', () => {
    addPhotos(photoInput.files);
    photoInput.value = '';
  });
  photoAddEl.addEventListener('dragover', (event) => {
    event.preventDefault();
    photoAddEl.classList.add('is-dragover');
  });
  photoAddEl.addEventListener('dragleave', () => photoAddEl.classList.remove('is-dragover'));
  photoAddEl.addEventListener('drop', (event) => {
    event.preventDefault();
    photoAddEl.classList.remove('is-dragover');
    addPhotos(event.dataTransfer.files);
  });

  document.getElementById('add-color').addEventListener('click', () => {
    addColorRow();
    colorsEl.lastElementChild.querySelector('input').focus();
  });

  resetForm();
}
