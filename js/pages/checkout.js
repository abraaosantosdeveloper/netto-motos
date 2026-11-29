// Fluxo curto de compra, sempre com uma moto e sem quantidade:
// moto → identificação → revisão → concluído. reserva.html e finalizar.html usam
// este mesmo script; o modo vem de <main data-fluxo="reserva | whatsapp">.
// Contrato: POST /orders (+ Idempotency-Key) → Order com holdUntil e whatsapp.text.
import { http, ApiError, newIdempotencyKey } from '../lib/http.js';
import { cloneTemplate, setText, safeUrl } from '../lib/dom.js';
import { formatBRL, formatDateTime } from '../lib/format.js';
import { getSession } from '../lib/session.js';
import { currentPath } from '../lib/return-to.js';
import { reportApiError, clearFieldErrors } from '../components/api-feedback.js';
import { initAuthForms, initTabs } from '../components/auth-forms.js';
import { whatsappUrl, whatsappDisplay } from '../components/whatsapp-link.js';

const main = document.getElementById('conteudo');
const MODE = main.dataset.fluxo === 'whatsapp' ? 'whatsapp' : 'reserva';
const IS_RESERVATION = MODE === 'reserva';

// Textos do canvas (artboards Reserva e Finalizar), um conjunto por modo
const COPY = IS_RESERVATION
  ? {
      steps: ['Reserva', 'Identificação', 'Revisão', 'Reserva criada', 'Paga pela loja'],
      t1: 'Sua', t1b: 'reserva',
      lead: 'A moto fica separada no seu nome por 48 h depois que você confirmar. Nesse prazo você combina com a loja o pagamento, o financiamento e a documentação pelo WhatsApp. Reservar não cobra nada.',
      unitNote: '1 unidade · reservada por 48 h',
      verb: 'reservar',
      boxTitle: 'Sua reserva',
      backLabel: 'Voltar à reserva',
      confirmLabel: 'Confirmar reserva e ir para o WhatsApp',
      busyLabel: 'Confirmando reserva…',
      doneTitle: 'Reserva', doneVerb: 'confirmada',
      doneStatus: 'Reservada · aguardando pagamento',
      kind: 'reservation',
    }
  : {
      steps: ['Moto escolhida', 'Identificação', 'Revisão', 'Pedido criado', 'Pago pela loja'],
      t1: 'Finalizar', t1b: 'pelo WhatsApp',
      lead: 'Confira a moto, entre na sua conta e a gente continua a conversa no WhatsApp: pagamento, financiamento e documentação são combinados direto com a loja.',
      unitNote: '1 unidade · pagamento combinado no WhatsApp',
      verb: 'finalizar',
      boxTitle: 'Sua moto',
      backLabel: 'Voltar à moto',
      confirmLabel: 'Criar pedido e ir para o WhatsApp',
      busyLabel: 'Criando pedido…',
      doneTitle: 'Pedido', doneVerb: 'criado',
      doneStatus: 'Aguardando pagamento',
      kind: 'whatsapp',
    };

const DELIVERY = {
  pickup: { label: 'Retirada na loja' },
  delivery: { label: 'Entrega' },
};

const PHOTO_PLACEHOLDER = './img/placeholders/produto-1x1.svg';
const params = new URLSearchParams(location.search);
const modelId = params.get('id');

const state = {
  step: 1,
  model: null,
  color: null,
  removed: false,
  user: null,
  address: null, // endereço padrão para entrega
  idempotencyKey: null, // o mesmo enquanto o usuário tenta de novo o mesmo pedido
  order: null,
};

const stepsEl = document.getElementById('checkout-steps');
const itemBox = document.getElementById('checkout-item');
const itemSkeleton = [...itemBox.children].map((el) => el.cloneNode(true)); // esqueleto do HTML
const sections = [...main.querySelectorAll('[data-step]')];
const reviewForm = document.getElementById('review-form');

// ---------- Textos fixos do modo ----------
function applyCopy(root = document) {
  root.querySelectorAll('[data-copy]').forEach((el) => { el.textContent = COPY[el.dataset.copy]; });
}

// ---------- Indicador de etapas ----------
function renderSteps() {
  stepsEl.replaceChildren(...COPY.steps.map((name, i) => {
    const n = i + 1;
    const li = document.createElement('li');
    li.className = 'checkout-steps__item';
    li.classList.toggle('is-done', n <= state.step);
    if (n === state.step) li.setAttribute('aria-current', 'step');
    const bar = document.createElement('span');
    bar.className = 'checkout-steps__bar';
    bar.setAttribute('aria-hidden', 'true');
    const label = document.createElement('span');
    label.className = 'checkout-steps__label';
    label.textContent = name;
    li.append(bar, label);
    return li;
  }));
}

function goTo(step) {
  state.step = step;
  // avisos de erro da etapa anterior não valem mais
  document.querySelectorAll('#toast-region .toast--error').forEach((toast) => toast.remove());
  sections.forEach((s) => { s.hidden = Number(s.dataset.step) !== step; });
  renderSteps();
  const title = sections.find((s) => !s.hidden)?.querySelector('h1');
  window.scrollTo({ top: 0 });
  title?.focus({ preventScroll: true });
}

// ---------- Etapa 1: a moto ----------
const unitPrice = () => state.model.priceCents + (state.color?.priceDeltaCents ?? 0);

function stockInfo(color) {
  if (color?.available > 2) return { text: 'Pronta entrega', tone: 'ok' };
  if (color?.available === 1) return { text: 'Última unidade', tone: 'warn' };
  if (color?.available > 0) return { text: `Últimas ${color.available} unidades`, tone: 'warn' };
  return { text: color?.leadDays ? `Sob encomenda · ${color.leadDays} dias` : 'Sob encomenda', tone: 'warn' };
}

function renderItem() {
  const { model, color } = state;
  const total = state.removed ? 0 : unitPrice();
  document.querySelectorAll('[data-total]').forEach((el) => { el.textContent = formatBRL(total); });
  document.querySelectorAll('[data-line]').forEach((el) => { el.textContent = `1× ${model.title}`; });
  main.querySelector('[data-action="continue"]').disabled = state.removed;

  if (state.removed) {
    const removed = cloneTemplate('checkout-removed-tpl');
    setText(removed, '.checkout-item__removed-text', `"${model.title}" removido.`);
    itemBox.replaceChildren(removed, cloneTemplate('checkout-empty-tpl'));
    return;
  }

  const row = cloneTemplate('checkout-item-tpl');
  row.classList.add('fade-in'); // entra suave no lugar do esqueleto
  const img = row.querySelector('.checkout-item__img');
  img.addEventListener('error', () => { img.src = PHOTO_PLACEHOLDER; }, { once: true });
  img.src = model.coverUrl ? safeUrl(model.coverUrl) : PHOTO_PLACEHOLDER;

  const back = new URLSearchParams({ id: model.id });
  if (color) back.set('cor', color.key);
  const name = row.querySelector('.checkout-item__name');
  name.href = `produto.html?${back}`;
  name.textContent = model.title;

  setText(row, '.checkout-item__variant', [color?.label, ...(model.specsSummary ?? []).slice(0, 2)].filter(Boolean).join(' · '));
  const stock = stockInfo(color);
  const stockEl = row.querySelector('.checkout-item__stock');
  stockEl.textContent = stock.text;
  stockEl.classList.add(`checkout-item__stock--${stock.tone}`);
  setText(row, '.checkout-item__unit', COPY.unitNote);
  setText(row, '.checkout-item__price', formatBRL(unitPrice()));
  row.querySelector('[data-action="remove"]').setAttribute('aria-label', `Remover ${model.title}`);
  itemBox.replaceChildren(row);
}

function renderItemState(tplId, onRetry) {
  const box = cloneTemplate(tplId);
  box.classList.add('fade-in');
  box.querySelector('[data-retry]')?.addEventListener('click', onRetry);
  itemBox.replaceChildren(box);
  document.querySelectorAll('[data-total]').forEach((el) => { el.textContent = '—'; });
}

async function loadModel() {
  itemBox.setAttribute('aria-busy', 'true');
  itemBox.replaceChildren(...itemSkeleton.map((el) => el.cloneNode(true)));
  try {
    if (!modelId) throw new ApiError({ status: 404, title: 'Moto não encontrada' });
    const [model, user] = await Promise.all([
      http.get(`/models/${encodeURIComponent(modelId)}`),
      getSession(),
    ]);
    state.model = model;
    state.user = user;
    const colors = model.colors ?? [];
    state.color = colors.find((c) => c.key === params.get('cor')) ?? colors[0] ?? null;
    main.querySelector('[data-guest-note]').hidden = Boolean(user);
    document.title = `${document.title.split(' · ')[0]} · ${model.title} · Netto Motos`;
    renderItem();
  } catch (error) {
    if (error?.redirecting) return;
    if (error instanceof ApiError && error.status === 404) renderItemState('not-found-tpl');
    else renderItemState('error-state-tpl', loadModel);
  } finally {
    itemBox.setAttribute('aria-busy', 'false');
  }
}

// ---------- Etapa 2: identificação ----------
const tabsEl = main.querySelector('.checkout-tabs');
const tabs = initTabs(tabsEl);
const mfaForm = document.getElementById('painel-codigo');
main.querySelector('[data-forgot-link]').href = `entrar.html?etapa=esqueci&volta=${encodeURIComponent(currentPath())}`;

initAuthForms({
  login: document.getElementById('painel-login'),
  register: document.getElementById('painel-novo'),
  mfa: mfaForm,
  onMfa: () => {
    tabsEl.hidden = true;
    document.getElementById('painel-login').hidden = true;
    mfaForm.hidden = false;
    mfaForm.querySelector('input:not([disabled])').focus();
  },
  onSignedIn: async (me) => {
    state.user = me;
    await prepareReview();
    goTo(3);
  },
  onRegisteredPending: () => {
    // 202: e-mail já cadastrado. Sem dizer isso (anti-enumeração), mandamos entrar.
    tabs.select('painel-login');
    const error = document.querySelector('#painel-login .form-error');
    error.textContent = 'Se este e-mail já tiver conta, enviamos uma mensagem para ele. Entre com sua senha para continuar.';
    error.hidden = false;
  },
});

// ---------- Etapa 3: revisão ----------
async function prepareReview() {
  const u = state.user;
  setText(main, '[data-user]', u ? [u.name, u.email].filter(Boolean).join(' · ') : '');
  try {
    const [me, addresses] = await Promise.all([
      http.get('/me').catch(() => null),
      http.get('/me/addresses').catch(() => ({ items: [] })),
    ]);
    if (me) setText(main, '[data-user]', [me.fullName, me.phone, me.email].filter(Boolean).join(' · '));
    state.address = addresses.items.find((a) => a.isDefault) ?? addresses.items[0] ?? null;
  } finally {
    renderDelivery();
  }
}

function selectedDelivery() {
  return new FormData(reviewForm).get('delivery') === 'delivery' ? 'delivery' : 'pickup';
}

function renderDelivery() {
  const delivery = selectedDelivery();
  setText(main, '[data-delivery-label]', DELIVERY[delivery].label);
  const box = main.querySelector('[data-address]');
  box.hidden = delivery !== 'delivery';
  const a = state.address;
  setText(main, '[data-address-text]', a
    ? `${a.label} · ${a.street}, ${a.number} · ${a.district} · ${a.city}, ${a.state}`
    : 'Você ainda não tem endereço cadastrado.');
  const link = main.querySelector('[data-address-link]');
  link.textContent = a ? 'Trocar endereço' : 'Cadastrar endereço';
}

reviewForm.addEventListener('change', (event) => {
  if (event.target.name === 'delivery') renderDelivery();
});

function setBusy(button, busy) {
  button.disabled = busy;
  button.setAttribute('aria-busy', String(busy));
  const label = button.querySelector('[data-copy]');
  const spinner = button.querySelector('.icon--spin');
  if (spinner) spinner.hidden = !busy;
  if (label) label.textContent = busy ? COPY.busyLabel : COPY.confirmLabel;
}

/** 409: mostra o detail e oferece uma saída (outra cor ou "Minhas compras"). */
function showConflict(error) {
  const link = reviewForm.querySelector('[data-conflict-link]');
  if (/too-many-open-orders/.test(error.type)) {
    link.href = './conta.html#compras';
    link.textContent = 'Ver minhas compras em aberto';
  } else {
    link.href = `./produto.html?id=${encodeURIComponent(state.model.id)}`;
    link.textContent = 'Escolher outra cor';
  }
  link.hidden = false;
}

reviewForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const button = reviewForm.querySelector('[data-action="confirm"]');
  const errorEl = reviewForm.querySelector('.form-error');
  reviewForm.querySelector('[data-conflict-link]').hidden = true;
  errorEl.hidden = true;
  clearFieldErrors(reviewForm);
  const data = new FormData(reviewForm);
  const clean = (v) => (String(v ?? '').trim() || undefined);
  const fulfillment = selectedDelivery();
  if (fulfillment === 'delivery' && !state.address) {
    errorEl.textContent = 'Cadastre um endereço para receber em casa, ou escolha retirar na loja.';
    errorEl.hidden = false;
    return;
  }
  setBusy(button, true);
  state.idempotencyKey ??= newIdempotencyKey();
  try {
    const order = await http.post('/orders', {
      kind: COPY.kind,
      modelId: state.model.id,
      colorKey: state.color?.key,
      fulfillment,
      ...(fulfillment === 'delivery' ? { addressId: state.address.id } : {}),
      tradeIn: clean(data.get('tradeIn')),
      note: clean(data.get('note')),
    }, { idempotencyKey: state.idempotencyKey });
    state.order = order;
    renderDone(order);
    goTo(4);
  } catch (error) {
    // nada é apagado: troca, observação e entrega continuam como o usuário deixou
    reportApiError(error, { form: reviewForm, button, inline: errorEl, title: 'Pedido não criado' });
    if (error?.status === 409) showConflict(error);
    // 409/422 não criaram nada: a próxima tentativa é outro pedido, com outra chave
    if (error?.status === 409 || error?.status === 422) state.idempotencyKey = null;
  } finally {
    if (!button.hasAttribute('aria-disabled')) setBusy(button, false);
  }
});

// ---------- Etapa 4: concluído ----------
function renderDone(order) {
  const code = `#${order.code}`;
  main.querySelectorAll('[data-code-hash]').forEach((el) => { el.textContent = code; });

  // a mensagem vem pronta da API (whatsapp.text); o número é o de config.js
  setText(main, '[data-message]', order.whatsapp.text);
  const link = main.querySelector('[data-whatsapp-order]');
  link.href = whatsappUrl(order.whatsapp.text);
  setText(main, '[data-store-phone]', whatsappDisplay());

  const expires = main.querySelector('[data-expires]');
  expires.hidden = !order.holdUntil;
  if (order.holdUntil) setText(main, '[data-expires-text]', formatDateTime(order.holdUntil));
}

main.querySelector('[data-whatsapp-order]').addEventListener('click', () => {
  // registra que o cliente abriu a conversa; se falhar, não atrapalha
  if (state.order) http.post(`/me/orders/${encodeURIComponent(state.order.code)}/whatsapp-opened`).catch(() => {});
});

// ---------- Ações ----------
main.addEventListener('click', async (event) => {
  const action = event.target.closest('[data-action]')?.dataset.action;
  if (action === 'continue') {
    if (state.user) {
      await prepareReview();
      goTo(3);
    } else {
      goTo(2);
    }
  } else if (action === 'back') {
    goTo(1);
  } else if (action === 'remove') {
    state.removed = true;
    renderItem();
    itemBox.querySelector('[data-action="undo"]').focus();
  } else if (action === 'undo') {
    state.removed = false;
    renderItem();
    itemBox.querySelector('.checkout-item__name').focus();
  }
});

applyCopy();
renderSteps();
renderDelivery();
loadModel();
