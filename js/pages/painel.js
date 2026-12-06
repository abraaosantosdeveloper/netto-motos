// Painel do lojista: uma tarefa só, cadastrar e manter veículos.
// Lista (à venda / rascunho / vendido), cadastro e edição (os campos mudam pelo tipo: carro, moto a
// combustão ou elétrica), promoção com data de fim e "marcar como vendido". Sem visão geral, pedidos ou clientes.
// Quem protege de verdade é a API (403 em /admin/*); aqui só mandamos quem não entrou para o login.
import { http } from '../lib/http.js';
import { h, icon } from '../lib/dom.js';
import { centsToInput, formatBRL, parseBRLToCents, plural } from '../lib/format.js';
import { getSession, signOut } from '../lib/session.js';
import { reportApiError, clearFieldErrors, showFieldErrors } from '../components/api-feedback.js';
import { showToast } from '../components/toast.js';
import { KIND, dayMonthOf, subLine } from '../lib/vehicle-view.js';

const $ = (id) => document.getElementById(id);
const PHOTO_PLACEHOLDER = './img/placeholders/produto-4x3.svg';
const STATUS = { published: 'À venda', draft: 'Rascunho', sold: 'Vendido' };
const KIND_PILLS = [['', 'Todos'], ['moto', 'Motos'], ['carro', 'Carros']];
const KIND_CHIP = { '': 'Motos e carros', moto: 'Motos', carro: 'Carros' };
const STATUS_PILLS = [['published', 'À venda'], ['draft', 'Rascunhos'], ['sold', 'Vendidos'], ['', 'Todas']];
const STATUS_CHIP = { published: 'À venda', draft: 'Rascunhos', sold: 'Vendidos', '': 'Todas as situações' };

// ---------- Estado ----------
let vehicles = [];
let summary = { onSale: 0, promotions: 0, drafts: 0, sold: 0 };
let listFilters = { kind: '', status: 'published', q: '' };
let current = null; // veículo aberto na janela de ações
let editing = null; // detalhe completo do veículo em edição (null = cadastro novo)
let options = [];
let photoCount = 0;

const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Recife' }).format(new Date());
const addDays = (n) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Recife' }).format(new Date(Date.now() + n * 86400000));

function notice(text) {
  const el = $('notice');
  el.textContent = text ?? '';
  el.hidden = !text;
}

// ---------- Janelas (<dialog>) com saída animada ----------
function closeSheet(dialog) {
  if (!dialog.open || dialog.classList.contains('is-closing')) return;
  dialog.classList.add('is-closing');
  setTimeout(() => { dialog.classList.remove('is-closing'); dialog.close(); }, 240);
}

function wireDialog(dialog, closeSelector) {
  dialog.querySelectorAll(closeSelector).forEach((b) => b.addEventListener('click', () => closeSheet(dialog)));
  dialog.addEventListener('cancel', (event) => { event.preventDefault(); closeSheet(dialog); });
  dialog.addEventListener('click', (event) => { if (event.target === dialog) closeSheet(dialog); });
}

// ---------- Lista ----------
function visible() {
  const q = listFilters.q.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
  return vehicles.filter((v) => (!listFilters.kind || v.kind === listFilters.kind)
    && (!listFilters.status || v.status === listFilters.status)
    && (!q || `${v.title} ${v.version}`.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().includes(q)));
}

const livePromo = (v) => (v.promo?.active ? v.promo : null);

function priceCell(v) {
  const promo = livePromo(v);
  return h('span', { class: 'vrow__price' }, [
    promo && h('span', { class: 'price-old', text: formatBRL(v.priceCents) }),
    h('strong', { text: formatBRL(promo ? promo.priceCents : v.priceCents) }),
    promo && h('span', { class: 'price-until', text: `-${promo.discountPercent}% até ${dayMonthOf(promo.endsAt)}` }),
  ]);
}

const thumb = (cls) => h('span', { class: cls }, [h('img', { src: PHOTO_PLACEHOLDER, alt: '', width: 64, height: 48, loading: 'lazy' })]);
const statusBadge = (v) => h('span', { class: `status status--${v.status}`, text: STATUS[v.status] });
const talks = (v, suffix = '') => h('span', { class: 'vrow__talks' }, [icon('i-whatsapp'), `${v.clicks30d}${suffix}`]);

function kebab(v) {
  const button = h('button', { type: 'button', class: 'kebab', 'aria-haspopup': 'dialog', 'aria-label': `Ações de ${v.title}` }, [icon('i-more-vertical', 'icon icon--md')]);
  button.addEventListener('click', () => openActions(v.id));
  return button;
}

function renderList() {
  const list = visible();
  $('summary').textContent = `${summary.onSale} à venda · ${summary.promotions} em promoção · ${summary.drafts} rascunho`;
  $('panel-applied').replaceChildren(...[KIND_CHIP[listFilters.kind], STATUS_CHIP[listFilters.status]].map((t) => h('li', { class: 'applied__chip', text: t })));

  $('rows').replaceChildren(...list.map((v) => h('tr', {}, [
    h('td', {}, [h('span', { class: 'vrow__who' }, [thumb('vrow__thumb'), h('span', { class: 'vrow__name' }, [h('strong', { text: v.title }), h('span', { text: `${KIND[v.kind].label} · ${v.version}` })])])]),
    h('td', { text: subLine(v) }),
    h('td', {}, [priceCell(v)]),
    h('td', {}, [talks(v)]),
    h('td', {}, [statusBadge(v)]),
    h('td', {}, [kebab(v)]),
  ])));

  $('cards').replaceChildren(...list.map((v) => h('li', { class: 'card vcard' }, [
    h('div', { class: 'vcard__top' }, [
      thumb('vcard__thumb'),
      h('span', { class: 'vcard__info' }, [
        h('strong', { text: v.title }),
        h('span', { text: subLine(v) }),
        h('span', { class: 'vcard__price' }, [h('strong', { text: formatBRL(livePromo(v)?.priceCents ?? v.priceCents) }), livePromo(v) && h('span', { class: 'badge-off', text: `-${v.promo.discountPercent}%` })]),
      ]),
      kebab(v),
    ]),
    h('div', { class: 'vcard__foot' }, [talks(v, ' conversas em 30 dias'), statusBadge(v)]),
  ])));

  $('table-wrap').hidden = false;
  $('list-empty').hidden = list.length > 0;
}

async function loadList() {
  const data = await http.get('/admin/vehicles');
  vehicles = data.items;
  summary = data.summary;
  renderList();
}

// ---------- Filtros da lista ----------
const filtersDialog = $('filters-dialog');
let draftFilters = { ...listFilters };

function renderFilterPills() {
  const countLabel = () => {
    const n = vehicles.filter((v) => (!draftFilters.kind || v.kind === draftFilters.kind) && (!draftFilters.status || v.status === draftFilters.status)).length;
    return `Ver ${plural(n, 'veículo', 'veículos')}`;
  };
  const pills = (id, options, key) => {
    $(id).replaceChildren(...options.map(([value, label]) => {
      const b = h('button', { type: 'button', class: 'pill', 'aria-pressed': String(draftFilters[key] === value), text: label });
      b.addEventListener('click', () => { draftFilters = { ...draftFilters, [key]: value }; renderFilterPills(); });
      return b;
    }));
  };
  pills('p-kind', KIND_PILLS, 'kind');
  pills('p-status', STATUS_PILLS, 'status');
  $('p-apply').textContent = countLabel();
}

document.querySelectorAll('[data-open-filters]').forEach((b) => b.addEventListener('click', () => {
  draftFilters = { ...listFilters };
  renderFilterPills();
  filtersDialog.showModal();
}));
wireDialog(filtersDialog, '[data-close-filters]');
$('p-clear').addEventListener('click', () => { draftFilters = { kind: '', status: '', q: listFilters.q }; renderFilterPills(); });
$('p-apply').addEventListener('click', () => { listFilters = { ...draftFilters, q: listFilters.q }; renderList(); closeSheet(filtersDialog); });
$('panel-q').addEventListener('input', (event) => { listFilters = { ...listFilters, q: event.target.value }; renderList(); });

// ---------- Ações do veículo (janela) ----------
const actions = $('actions-dialog');
const steps = { acoes: $('step-acoes'), promo: $('step-promo'), vendido: $('step-vendido') };
let promoDraft = { mode: 'price', value: '', startsAt: '', endsAt: '' };

const PROMO_MODES = [['price', 'Novo preço'], ['percent', 'Porcentagem'], ['amount', 'Valor em R$']];
const PROMO_LABELS = { price: 'Preço promocional (R$)', percent: 'Desconto (%)', amount: 'Desconto (R$)' };

function showStep(step) {
  Object.entries(steps).forEach(([name, el]) => { el.hidden = name !== step; });
  $('act-back').hidden = step === 'acoes';
  const v = current;
  $('act-title').textContent = {
    acoes: 'Ações do veículo',
    promo: livePromo(v) ? 'Editar promoção' : 'Criar promoção',
    vendido: v.status === 'sold' ? 'Voltar à venda?' : 'Marcar como vendido?',
  }[step];
}

function openActions(id) {
  current = vehicles.find((v) => v.id === id);
  notice('');
  const v = current;
  $('act-sub').textContent = `${v.title} · ${subLine(v)}`;
  const promo = livePromo(v);
  $('act-promo-label').textContent = promo ? 'Editar promoção' : 'Criar promoção';
  $('act-promo-note').hidden = !promo;
  if (promo) $('act-promo-note').textContent = `-${promo.discountPercent}% até ${dayMonthOf(promo.endsAt)}`;
  $('act-sold-label').textContent = v.status === 'sold' ? 'Voltar à venda' : 'Marcar como vendido';
  $('act-sold').hidden = v.status === 'draft';
  const view = $('act-view');
  view.hidden = v.status !== 'published';
  view.href = `./veiculo.html?id=${encodeURIComponent(v.id)}`;
  showStep('acoes');
  actions.showModal();
}

wireDialog(actions, '[data-close-actions]');
$('act-back').addEventListener('click', () => showStep('acoes'));
$('act-edit').addEventListener('click', async () => {
  const id = current.id;
  closeSheet(actions);
  try {
    openForm(await http.get(`/admin/vehicles/${encodeURIComponent(id)}`));
  } catch (error) {
    reportApiError(error, { title: 'Não foi possível abrir o veículo' });
  }
});

// -- Promoção
const parsePromoCents = (mode, text) => {
  if (mode === 'percent') {
    const n = Number(String(text).replace(',', '.').replace(/[^\d.]/g, ''));
    return Number.isFinite(n) ? n : NaN;
  }
  return parseBRLToCents(text);
};

/** Mesmo cálculo da API: preço de venda em centavos para o modo e o valor digitados. */
function promoPriceCents(base, mode, text) {
  const value = parsePromoCents(mode, text);
  if (!Number.isFinite(value)) return NaN;
  if (mode === 'price') return value;
  if (mode === 'percent') return Math.round((base * (1 - value / 100)) / 100) * 100;
  return base - value;
}

function renderPromoPreview() {
  const base = current.priceCents;
  const price = promoPriceCents(base, promoDraft.mode, promoDraft.value);
  const ok = price > 0 && price < base;
  $('pp-off').textContent = ok ? `-${Math.round((1 - price / base) * 100)}%` : '—';
  $('pp-old').textContent = formatBRL(base);
  $('pp-price').textContent = ok ? formatBRL(price) : '—';
  $('pp-until').textContent = promoDraft.endsAt ? `Oferta até ${dayMonthOf(promoDraft.endsAt)}` : '';
}

function renderPromoModes() {
  $('promo-modes').replaceChildren(...PROMO_MODES.map(([mode, label]) => {
    const b = h('button', { type: 'button', class: 'seg', 'aria-pressed': String(promoDraft.mode === mode), text: label });
    b.addEventListener('click', () => {
      const base = current.priceCents;
      const price = promoPriceCents(base, promoDraft.mode, promoDraft.value);
      const ok = price > 0 && price < base;
      const value = !ok ? '' : mode === 'price' ? centsToInput(price) : mode === 'percent' ? String(Math.round((1 - price / base) * 100)) : centsToInput(base - price);
      promoDraft = { ...promoDraft, mode, value };
      syncPromoForm();
    });
    return b;
  }));
}

function syncPromoForm() {
  const form = steps.promo;
  renderPromoModes();
  $('promo-value-label').textContent = PROMO_LABELS[promoDraft.mode];
  form.elements.value.value = promoDraft.value;
  form.elements.startsAt.value = promoDraft.startsAt;
  form.elements.endsAt.value = promoDraft.endsAt;
  renderPromoPreview();
}

$('act-promo').addEventListener('click', () => {
  const v = current;
  const promo = livePromo(v);
  clearFieldErrors(steps.promo);
  $('promo-error').hidden = true;
  $('promo-intro').textContent = `Preço normal: ${formatBRL(v.priceCents)}. Enquanto valer, o veículo aparece na seção Promoções da loja.`;
  promoDraft = promo
    ? { mode: 'price', value: centsToInput(promo.priceCents), startsAt: promo.startsAt, endsAt: promo.endsAt }
    : { mode: 'price', value: centsToInput(Math.round((v.priceCents * 0.93) / 100) * 100), startsAt: today(), endsAt: addDays(14) };
  $('promo-remove').hidden = !promo;
  syncPromoForm();
  showStep('promo');
});

steps.promo.addEventListener('input', (event) => {
  const { name, value } = event.target;
  if (name in promoDraft) promoDraft = { ...promoDraft, [name]: value };
  renderPromoPreview();
});

steps.promo.addEventListener('submit', async (event) => {
  event.preventDefault();
  const form = steps.promo;
  const button = form.querySelector('[type="submit"]');
  button.disabled = true;
  try {
    const value = parsePromoCents(promoDraft.mode, promoDraft.value);
    await http.put(`/admin/vehicles/${encodeURIComponent(current.id)}/promotion`, {
      mode: promoDraft.mode,
      value: Number.isFinite(value) ? value : 0,
      startsAt: promoDraft.startsAt,
      endsAt: promoDraft.endsAt,
    });
    const published = current.status === 'published';
    closeSheet(actions);
    notice(published ? `Promoção salva. ${current.title} já aparece em Promoções na loja.` : `Promoção salva. ${current.title} aparece na loja quando for publicado.`);
    await loadList();
  } catch (error) {
    reportApiError(error, { form, button, inline: $('promo-error'), title: 'Não foi possível salvar a promoção', toast: false });
  } finally {
    if (!button.hasAttribute('aria-disabled')) button.disabled = false;
  }
});

$('promo-remove').addEventListener('click', async () => {
  const v = current;
  try {
    await http.delete(`/admin/vehicles/${encodeURIComponent(v.id)}/promotion`);
    closeSheet(actions);
    notice(`Promoção removida. ${v.title} voltou ao preço normal.`);
    await loadList();
  } catch (error) {
    reportApiError(error, { inline: $('promo-error'), title: 'Não foi possível remover a promoção', toast: false });
  }
});

// -- Vendido
$('act-sold').addEventListener('click', () => {
  const sold = current.status === 'sold';
  $('sold-text').textContent = sold
    ? 'O veículo volta para o estoque e para a vitrine da loja com o preço atual.'
    : 'O veículo sai da vitrine e da seção Promoções. Os cliques no WhatsApp continuam guardados no histórico.';
  $('sold-confirm').textContent = sold ? 'Voltar à venda' : 'Marcar como vendido';
  showStep('vendido');
});

$('sold-cancel').addEventListener('click', () => showStep('acoes'));
$('sold-confirm').addEventListener('click', async () => {
  const v = current;
  const wasSold = v.status === 'sold';
  try {
    await http.put(`/admin/vehicles/${encodeURIComponent(v.id)}/sold`, { sold: !wasSold });
    closeSheet(actions);
    notice(wasSold ? `${v.title} voltou para a vitrine.` : `${v.title} marcado como vendido e retirado da vitrine.`);
    await loadList();
  } catch (error) {
    reportApiError(error, { title: 'Não foi possível atualizar o veículo' });
  }
});

// ---------- Formulário de cadastro e edição ----------
const form = $('vehicle-form');
const f = form.elements;
const viewList = $('view-list');
const viewForm = $('view-form');

function showView(name) {
  viewList.hidden = name !== 'list';
  viewForm.hidden = name !== 'form';
  window.scrollTo({ top: 0 });
}

/** Mostra só os campos do tipo escolhido: carro, moto a combustão ou moto elétrica. */
function syncType() {
  const kind = f.kind.value;
  const powertrain = kind === 'carro' ? 'carro' : f.powertrain.value;
  $('g-powertrain').hidden = kind !== 'moto';
  form.querySelectorAll('[data-group]').forEach((g) => { g.hidden = g.dataset.group !== powertrain; });
  $('type-chip').textContent = kind === 'carro' ? 'Carro' : `Moto · ${powertrain === 'eletrica' ? 'Elétrica' : 'A combustão'}`;
  return powertrain;
}

function renderOptions() {
  const chips = options.map((text, i) => {
    const x = h('button', { type: 'button', class: 'chip-x', 'aria-label': `Remover ${text}`, text: '×' });
    x.addEventListener('click', () => { options = options.filter((_, j) => j !== i); renderOptions(); });
    return h('span', { class: 'chip' }, [text, x]);
  });
  const add = h('button', { type: 'button', class: 'chip chip--add', text: '+ adicionar' });
  add.addEventListener('click', () => { $('option-form').hidden = false; $('option-input').focus(); });
  $('options-list').replaceChildren(...chips, add);
}

function addOption() {
  const input = $('option-input');
  const text = input.value.trim();
  if (text && !options.includes(text) && options.length < 20) options = [...options, text];
  input.value = '';
  $('option-form').hidden = true;
  renderOptions();
}

$('option-add').addEventListener('click', addOption);
$('option-input').addEventListener('keydown', (event) => { if (event.key === 'Enter') { event.preventDefault(); addOption(); } });

function renderPhotos() {
  const tiles = Array.from({ length: photoCount }, (_, i) => h('div', { class: 'photo-tile', text: i === 0 ? 'Capa' : `Foto ${i + 1}` }));
  const add = h('button', { type: 'button', class: 'photo-add', 'aria-label': 'Adicionar fotos' }, [icon('i-image', 'icon'), 'Adicionar']);
  add.addEventListener('click', () => $('photo-input').click());
  $('photo-grid').replaceChildren(...tiles, add);
}

$('photo-input').addEventListener('change', (event) => {
  const files = [...event.target.files].filter((file) => /^image\/(jpeg|png)$/.test(file.type) && file.size <= 8 * 1024 * 1024);
  if (files.length < event.target.files.length) showToast({ type: 'error', title: 'Algumas fotos foram ignoradas', text: 'Use JPG ou PNG de até 8 MB.' });
  // O envio de verdade (Cloudinary assinado pela API) entra com o backend; no mock só contamos as fotos.
  photoCount = Math.min(20, photoCount + files.length);
  event.target.value = '';
  renderPhotos();
});

f.kind.addEventListener('change', syncType);
f.powertrain.addEventListener('change', syncType);
$('promo-on').addEventListener('change', (event) => { $('promo-fields').hidden = !event.target.checked; });

const text = (v) => (v == null ? '' : String(v));

function openForm(vehicle = null) {
  editing = vehicle;
  clearFieldErrors(form);
  $('form-error').hidden = true;
  form.reset();
  const v = vehicle ?? { kind: 'moto', powertrain: 'combustao', attrs: {}, options: [], photos: 0 };
  const a = v.attrs ?? {};
  f.kind.value = v.kind;
  f.powertrain.value = v.powertrain === 'eletrica' ? 'eletrica' : 'combustao';
  for (const key of ['brand', 'model', 'version', 'color', 'yearManufacture', 'yearModel', 'plateEnd', 'description']) f[key].value = text(v[key]);
  f.km.value = v.km != null ? v.km.toLocaleString('pt-BR') : '';
  f.priceCents.value = v.priceCents ? centsToInput(v.priceCents) : '';
  f.engine.value = text(a.engine);
  f.gearboxCar.value = a.gearbox || 'Manual';
  f.fuelCar.value = v.fuel || 'Flex';
  f.doors.value = a.doors || '4';
  f.displacementCc.value = text(a.displacementCc);
  f.fuelBike.value = v.fuel === 'Gasolina' ? 'Gasolina' : 'Flex';
  f.gearboxBike.value = text(a.gearbox);
  f.starter.value = a.starter || 'Elétrica';
  for (const key of ['motorW', 'batteryV', 'topSpeedKmh', 'rangeKm']) f[key].value = text(a[key]);
  f.showInLatest.checked = Boolean(v.showInLatest);
  const promo = v.promo?.active ? v.promo : null;
  $('promo-on').checked = Boolean(promo);
  $('promo-fields').hidden = !promo;
  f.promoPrice.value = promo ? centsToInput(promo.priceCents) : '';
  f.promoEnds.value = promo ? promo.endsAt : addDays(14);
  options = [...(v.options ?? [])];
  photoCount = v.photos ?? 0;
  renderOptions();
  renderPhotos();
  $('option-form').hidden = true;
  syncType();
  $('form-eyebrow').textContent = vehicle ? 'Editar veículo' : 'Novo veículo';
  $('form-title').textContent = vehicle ? vehicle.title : 'Cadastrar veículo';
  showView('form');
  f.brand.focus();
}

const toInt = (value) => {
  const digits = String(value).replace(/\D/g, '');
  return digits ? Number.parseInt(digits, 10) : null;
};

function collect(status) {
  const powertrain = syncType();
  const kind = f.kind.value;
  const attrs = {
    carro: { engine: f.engine.value.trim(), gearbox: f.gearboxCar.value, doors: f.doors.value },
    combustao: { displacementCc: f.displacementCc.value.trim(), gearbox: f.gearboxBike.value.trim(), starter: f.starter.value },
    eletrica: { motorW: f.motorW.value.trim(), batteryV: f.batteryV.value.trim(), topSpeedKmh: f.topSpeedKmh.value.trim(), rangeKm: f.rangeKm.value.trim(), charge: editing?.attrs?.charge ?? '' },
  }[powertrain];
  const price = parseBRLToCents(f.priceCents.value);
  return {
    kind, powertrain,
    brand: f.brand.value.trim(), model: f.model.value.trim(), version: f.version.value.trim(), color: f.color.value.trim(),
    yearManufacture: toInt(f.yearManufacture.value), yearModel: toInt(f.yearModel.value),
    km: toInt(f.km.value),
    priceCents: Number.isFinite(price) ? price : null,
    fuel: powertrain === 'eletrica' ? 'Elétrica' : powertrain === 'carro' ? f.fuelCar.value : f.fuelBike.value,
    plateEnd: f.plateEnd.value.trim(), description: f.description.value.trim(),
    options, attrs, photos: photoCount, showInLatest: f.showInLatest.checked, status,
  };
}

/** Promoção do formulário: cria, atualiza ou tira, depois de o veículo estar salvo. */
async function syncPromotion(saved) {
  const on = $('promo-on').checked;
  const had = Boolean(editing?.promo);
  if (on) {
    const price = parseBRLToCents(f.promoPrice.value);
    await http.put(`/admin/vehicles/${encodeURIComponent(saved.id)}/promotion`, {
      mode: 'price', value: Number.isFinite(price) ? price : 0, startsAt: editing?.promo?.startsAt ?? today(), endsAt: f.promoEnds.value,
    });
  } else if (had) {
    await http.delete(`/admin/vehicles/${encodeURIComponent(saved.id)}/promotion`);
  }
}

async function save(status, button) {
  const error = $('form-error');
  error.hidden = true;
  clearFieldErrors(form);
  button.disabled = true;
  try {
    const body = collect(status);
    const saved = editing
      ? await http.patch(`/admin/vehicles/${encodeURIComponent(editing.id)}`, body)
      : await http.post('/admin/vehicles', body);
    try {
      await syncPromotion(saved);
    } catch (promoError) {
      // o veículo já foi salvo; só a promoção não passou: o erro aparece nos campos dela
      if (promoError?.status === 422) {
        const rename = { value: 'promoPrice', endsAt: 'promoEnds', startsAt: 'promoEnds' };
        promoError.errors = promoError.errors.map((e) => ({ ...e, field: rename[e.field] ?? e.field }));
      }
      editing = saved;
      $('form-title').textContent = saved.title;
      throw promoError;
    }
    const wasEditing = Boolean(editing);
    listFilters = { ...listFilters, status: status === 'draft' ? 'draft' : listFilters.status === 'draft' ? 'published' : listFilters.status };
    showView('list');
    notice(status === 'draft'
      ? 'Rascunho salvo. Ele não aparece na loja até ser publicado.'
      : wasEditing ? 'Alterações publicadas na loja.'
        : `Veículo publicado. Ele já aparece no estoque${body.showInLatest ? ' e em Últimas novidades' : ''}.`);
    await loadList();
  } catch (err) {
    reportApiError(err, { form, button, inline: error, title: 'Não foi possível salvar o veículo', toast: false });
  } finally {
    if (!button.hasAttribute('aria-disabled')) button.disabled = false;
  }
}

form.addEventListener('submit', (event) => { event.preventDefault(); save('published', $('publish')); });
$('save-draft').addEventListener('click', () => save('draft', $('save-draft')));
$('new-vehicle').addEventListener('click', () => { notice(''); openForm(null); });
$('back-to-list').addEventListener('click', () => showView('list'));

$('sign-out').addEventListener('click', async () => {
  try { await signOut(); } finally { location.assign('./entrar.html'); }
});

// ---------- Início ----------
(async function start() {
  const me = await getSession();
  if (!me || me.mfaRequired) {
    location.replace('./entrar.html');
    return;
  }
  document.body.dataset.auth = 'ok';
  try {
    await loadList();
  } catch (error) {
    reportApiError(error, { title: 'Não foi possível carregar os veículos' });
    $('summary').textContent = 'Não foi possível carregar.';
  }
})();
