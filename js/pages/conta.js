// Minha conta (conta.html): uma página com as telas trocadas pelo endereço, como no
// artboard Conta (#compras, #pedido/NM-0042, #historico, #perfil, #seguranca,
// #enderecos, #notificacoes, #avaliacoes, #privacidade, #ajuda). Cada tela carrega
// os dados ao abrir, com esqueleto. Rotas: /me/* e /auth/* do contrato (6.1 e 6.3).
import { http, resetCsrfToken, newIdempotencyKey } from '../lib/http.js';
import { cloneTemplate, setText, safeUrl } from '../lib/dom.js';
import { formatBRL, formatDate, formatDateTime, formatDayMonth, formatLongDate, formatRelative, plural } from '../lib/format.js';
import { getSession, isStaff, signOut, revokeOtherSessions, revokeSession } from '../lib/session.js';
import { loginUrl } from '../lib/return-to.js';
import { initSiteHeader } from '../components/site-header.js';
import { initPasswordToggles } from '../components/auth-forms.js';
import { reportApiError, clearFieldErrors } from '../components/api-feedback.js';
import { showToast } from '../components/toast.js';
import { whatsappUrl } from '../components/whatsapp-link.js';

const main = document.getElementById('conteudo');
const PHOTO = './img/placeholders/produto-1x1.svg';

const TITLES = {
  inicio: 'Minha conta', compras: 'Compras', pedido: 'Detalhe da compra', historico: 'Histórico',
  perfil: 'Dados pessoais', seguranca: 'Segurança', enderecos: 'Endereços', notificacoes: 'Notificações',
  avaliacoes: 'Avaliações e perguntas', privacidade: 'Privacidade e dados', ajuda: 'Ajuda',
};

const ACTIVE = ['awaiting_payment', 'paid', 'ready'];
const PAST = ['delivered', 'cancelled', 'expired'];

let me = null;
let profile = null;
let pendingReviews = [];

// ---------- Utilidades ----------
const $ = (selector, root = main) => root.querySelector(selector);
const slot = (name) => $(`[data-slot="${name}"]`);
const skeletons = new Map([...main.querySelectorAll('[data-slot]')].map((el) => [el, [...el.children].map((c) => c.cloneNode(true))]));

/** Põe o esqueleto de volta antes de recarregar uma área. */
function resetSlot(el) {
  el.setAttribute('aria-busy', 'true');
  el.replaceChildren(...skeletons.get(el).map((c) => c.cloneNode(true)));
}

function doneSlot(el, children) {
  el.replaceChildren(...children);
  el.setAttribute('aria-busy', 'false');
}

function errorSlot(el, retry) {
  const box = cloneTemplate('account-error-tpl');
  box.querySelector('[data-retry]').addEventListener('click', retry);
  doneSlot(el, [box]);
}

function emptyBox(title, text, withLink = true) {
  const box = cloneTemplate('account-empty-tpl');
  setText(box, '.state__title', title);
  setText(box, '.state__text', text);
  if (!withLink) box.querySelector('a').remove();
  return box;
}

function button(text, className, onClick) {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = `btn ${className}`;
  b.textContent = text;
  b.addEventListener('click', onClick);
  return b;
}

function link(text, className, href) {
  const a = document.createElement('a');
  a.className = `btn ${className}`;
  a.href = href;
  a.textContent = text;
  return a;
}

function row(title, sub, actions = []) {
  const el = cloneTemplate('row-tpl');
  setText(el, '.row__title', title);
  setText(el, '.row__sub', sub);
  el.querySelector('.account__row-actions').append(...actions);
  return el;
}

function badge(text, tone) {
  const span = document.createElement('span');
  span.className = `status-badge status-badge--${tone}`;
  span.textContent = text;
  return span;
}

function setSwitch(el, on) {
  el.setAttribute('aria-checked', String(on));
}

function initials(name) {
  const parts = String(name).trim().split(/\s+/);
  return (parts[0][0] + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase();
}

/** "hoje, 15h01" ou "12/07/2026" (Atividade recente). */
function whenText(iso) {
  const today = formatDate(new Date().toISOString());
  return formatDate(iso) === today ? `hoje, ${formatDateTime(iso).split(', ')[1]}` : formatDate(iso);
}

// ---------- Diálogo de confirmação ----------
const dialog = document.getElementById('confirm-dialog');
initPasswordToggles(dialog);

/**
 * Abre a confirmação e roda a ação; a caixa só fecha quando a ação dá certo.
 * @param {{ title: string, text: string, ok: string, password?: boolean, action: (password?: string) => Promise<void> }} options
 */
function confirmAction({ title, text, ok, password = false, action }) {
  const form = $('[data-confirm-form]', dialog);
  const error = $('.form-error', dialog);
  const passwordField = $('[data-confirm-password]', dialog);
  setText(dialog, '[data-confirm-title]', title);
  setText(dialog, '[data-confirm-text]', text);
  setText(dialog, '[data-confirm-ok]', ok);
  passwordField.hidden = !password;
  const input = passwordField.querySelector('input');
  input.required = password;
  input.value = '';
  error.hidden = true;
  clearFieldErrors(form);
  dialog.showModal();
  (password ? input : $('[value="cancel"]', dialog)).focus();

  return new Promise((resolve) => {
    const onSubmit = async (event) => {
      if (event.submitter?.value !== 'confirm') {
        cleanup();
        resolve(false);
        return;
      }
      event.preventDefault();
      if (password && !form.reportValidity()) return;
      const okButton = $('[data-confirm-ok]', dialog);
      okButton.disabled = true;
      try {
        await action(input.value);
        input.value = '';
        dialog.close();
        cleanup();
        resolve(true);
      } catch (err) {
        reportApiError(err, { form, button: okButton, inline: error, toast: false });
      } finally {
        if (!okButton.hasAttribute('aria-disabled')) okButton.disabled = false;
      }
    };
    const onClose = () => {
      cleanup();
      resolve(false);
    };
    function cleanup() {
      form.removeEventListener('submit', onSubmit);
      dialog.removeEventListener('close', onClose);
    }
    form.addEventListener('submit', onSubmit);
    dialog.addEventListener('close', onClose);
  });
}

// ---------- Pedidos ----------
const KIND = { reservation: 'Reserva', whatsapp: 'WhatsApp' };

function statusInfo(order) {
  const hold = order.holdUntil ? formatDayMonth(order.holdUntil) : '';
  const where = order.fulfillment === 'delivery' ? 'Entregue em casa' : 'Retirada na loja';
  switch (order.status) {
    case 'awaiting_payment':
      return {
        label: order.kind === 'reservation' ? 'Reservada' : 'Aguardando pagamento', tone: 'warn',
        sub: `Combine o pagamento até ${hold} pelo WhatsApp`,
      };
    case 'paid': return { label: 'Paga', tone: 'ok', sub: 'A loja está preparando a documentação' };
    case 'ready': return { label: order.fulfillment === 'delivery' ? 'Pronta para entrega' : 'Pronta para retirar', tone: 'info', sub: 'Paga · emplacada · combine a retirada com a loja' };
    case 'delivered': return { label: 'Entregue', tone: 'ok', sub: `${where} em ${formatDayMonth(order.deliveredAt ?? order.createdAt)}` };
    case 'cancelled': return { label: 'Cancelada', tone: 'neutral', sub: `Cancelada em ${formatDayMonth(order.cancelledAt ?? order.createdAt)}` };
    default: return { label: order.kind === 'reservation' ? 'Reserva expirada' : 'Pedido expirado', tone: 'neutral', sub: 'Pagamento não combinado no prazo' };
  }
}

function openWhatsApp(order) {
  http.post(`/me/orders/${encodeURIComponent(order.code)}/whatsapp-opened`).catch(() => {});
}

function orderCard(order) {
  const card = cloneTemplate('order-card-tpl');
  const info = statusInfo(order);
  setText(card, '.order-card__when', `${formatLongDate(order.createdAt)} · #${order.code}`);
  const img = card.querySelector('.order-row__img');
  img.src = order.item.coverUrl ? safeUrl(order.item.coverUrl) : PHOTO;
  img.addEventListener('error', () => { img.src = PHOTO; }, { once: true });
  const status = card.querySelector('.order-row__status');
  status.textContent = info.label;
  status.classList.add(`tone--${info.tone}`);
  setText(card, '.order-row__sub', info.sub);
  setText(card, '.order-row__title', `${KIND[order.kind]} · ${order.item.title} · ${order.item.colorLabel}`);
  setText(card, '.order-row__price', formatBRL(order.totalCents));
  card.querySelector('.order-card__view').href = `#pedido/${encodeURIComponent(order.code)}`;
  card.querySelector('.order-card__view').setAttribute('aria-label', `Ver compra #${order.code}`);

  const action = card.querySelector('.order-card__action');
  const model = `./produto.html?id=${encodeURIComponent(order.item.modelId)}`;
  const set = (text, cls, href, external = false) => {
    action.textContent = text;
    action.classList.add(cls);
    action.href = href;
    action.hidden = false;
    if (external) {
      action.target = '_blank';
      action.rel = 'noopener';
    }
  };
  if (order.status === 'awaiting_payment') {
    set('Pagar pelo WhatsApp', 'btn--whatsapp', whatsappUrl(order.whatsapp?.text), true);
    action.addEventListener('click', () => openWhatsApp(order));
  } else if (order.status === 'paid' || order.status === 'ready') {
    set('Falar no WhatsApp', 'btn--outline', whatsappUrl(`Olá! Sobre o pedido #${order.code}.`), true);
  } else if (order.status === 'delivered') {
    const pending = pendingReviews.some((p) => p.orderCode === order.code);
    set(pending ? 'Avaliar a moto' : 'Ver o modelo', pending ? 'btn--primary' : 'btn--outline', pending ? `${model}#avaliar` : model);
  } else {
    set(order.kind === 'reservation' ? 'Reservar de novo' : 'Ver o modelo', 'btn--outline', model);
  }
  return card;
}

async function loadCompras() {
  const el = slot('compras');
  resetSlot(el);
  try {
    const query = new URLSearchParams({ limit: '20' });
    ACTIVE.forEach((s) => query.append('status', s));
    const { items } = await http.get(`/me/orders?${query}`);
    doneSlot(el, items.length ? items.map(orderCard) : [emptyBox('Nenhuma compra em andamento', 'Quando você reservar ou finalizar uma moto, ela aparece aqui.')]);
  } catch (error) {
    if (!error.redirecting) errorSlot(el, loadCompras);
  }
}

// ---------- Detalhe da compra ----------
const STEPS = [
  ['created', 'Compra criada'], ['awaiting_payment', 'Aguardando pagamento', 'Combine no WhatsApp'], ['paid', 'Pago', 'Confirmado pela loja'],
  ['ready', 'Pronto para retirar', 'Você recebe um aviso'], ['delivered', 'Entregue', '—'],
];

function timeline(order) {
  const reached = new Map((order.timeline ?? []).map((t) => [t.status, t.at]));
  const steps = order.status === 'cancelled' || order.status === 'expired'
    ? [['created', 'Compra criada'], [order.status, order.status === 'cancelled' ? 'Cancelada' : 'Reserva expirada', '']]
    : STEPS;
  const order_ = ['created', 'awaiting_payment', 'paid', 'ready', 'delivered', 'cancelled', 'expired'];
  const currentIndex = order_.indexOf(order.status);
  return steps.map(([key, name, hint]) => {
    const li = cloneTemplate('step-tpl');
    const index = order_.indexOf(key);
    const at = key === 'created' ? order.createdAt : reached.get(key);
    const stateClass = key === order.status ? 'is-current' : (key === 'created' || index < currentIndex || at) ? 'is-done' : 'is-next';
    li.classList.add(stateClass);
    if (key === order.status) li.setAttribute('aria-current', 'step');
    setText(li, '.timeline-steps__name', name);
    setText(li, '.timeline-steps__when', at && key !== order.status ? formatDateTime(at) : hint);
    return li;
  });
}

function detailText(order) {
  switch (order.status) {
    case 'awaiting_payment': return `A moto fica separada até ${formatDateTime(order.holdUntil)}. Quando a loja confirmar o pagamento, o status muda para Pago e você recebe uma notificação.`;
    case 'paid': return 'A loja confirmou o pagamento e está cuidando do emplacamento e da documentação.';
    case 'ready': return 'Sua moto está pronta. Combine a retirada ou a entrega com a loja pelo WhatsApp.';
    case 'delivered': return `Moto entregue em ${formatDate(order.deliveredAt ?? order.createdAt)}. Boas viagens!`;
    case 'cancelled': return `Compra cancelada em ${formatDate(order.cancelledAt ?? order.createdAt)}. A moto voltou para o estoque.`;
    default: return 'O prazo venceu sem pagamento e a moto voltou para o estoque.';
  }
}

let cancelKey = null;

async function loadPedido(code) {
  const el = slot('pedido');
  resetSlot(el);
  setText(main, '[data-crumb-title]', `Compra #${code}`);
  try {
    const order = await http.get(`/me/orders/${encodeURIComponent(code)}`);
    const view = cloneTemplate('order-detail-tpl');
    view.classList.add('fade-in');
    const info = statusInfo(order);
    setText(view, '.order-detail__title', `Compra #${order.code}`);
    setText(view, '.order-detail__date', formatDateTime(order.createdAt));
    const status = view.querySelector('.order-detail__status');
    status.textContent = info.label;
    status.classList.add(`tone--${info.tone}`);
    setText(view, '.order-detail__text', detailText(order));
    view.querySelector('.timeline-steps').replaceChildren(...timeline(order));

    const pay = view.querySelector('.order-detail__pay');
    pay.hidden = order.status !== 'awaiting_payment';
    pay.href = whatsappUrl(order.whatsapp?.text);
    pay.addEventListener('click', () => openWhatsApp(order));

    const cancel = view.querySelector('.order-detail__cancel');
    cancel.hidden = order.status !== 'awaiting_payment';
    const errorEl = view.querySelector('.form-error');
    cancel.addEventListener('click', async () => {
      cancelKey ??= newIdempotencyKey();
      const confirmed = await confirmAction({
        title: `Cancelar a compra #${order.code}?`,
        text: order.kind === 'reservation' ? 'A moto deixa de ficar separada no seu nome e volta para o estoque.' : 'O pedido é cancelado e a moto volta para o estoque.',
        ok: 'Cancelar compra',
        action: () => http.post(`/me/orders/${encodeURIComponent(order.code)}/cancel`, {}, { idempotencyKey: cancelKey }),
      }).catch((err) => {
        reportApiError(err, { inline: errorEl, title: 'Não foi possível cancelar' });
        return false;
      });
      if (confirmed) {
        cancelKey = null;
        showToast({ title: 'Compra cancelada', text: `#${order.code} foi cancelada.` });
        loadPedido(code);
      }
    });

    setText(view, '.order-detail__item-title', order.kind === 'reservation' ? 'Moto reservada' : 'Moto do pedido');
    setText(view, '.order-detail__item', [order.item.title, order.item.colorLabel, ...(order.item.specsSummary ?? [])].join(' · '));
    setText(view, '.order-detail__item-price', formatBRL(order.item.unitPriceCents));
    view.querySelector('.order-detail__hold-row').hidden = order.status !== 'awaiting_payment';
    setText(view, '.order-detail__hold', order.holdUntil ? formatDateTime(order.holdUntil) : '');
    setText(view, '.order-detail__total-label', `Total · ${order.fulfillment === 'delivery' ? `Entrega${order.address ? ` em ${order.address.label}` : ''}` : 'Retirada na loja'}`);
    setText(view, '.order-detail__total', formatBRL(order.totalCents));
    doneSlot(el, [view]);
    $('#pedido-titulo').focus({ preventScroll: true });
  } catch (error) {
    if (error.redirecting) return;
    if (error.status === 404) doneSlot(el, [emptyBox('Compra não encontrada', 'Confira o código ou veja suas compras em andamento.')]);
    else errorSlot(el, () => loadPedido(code));
  }
}

// ---------- Histórico ----------
const historyForm = $('[data-history-filter]');
const historyMore = $('[data-history-more]');
let historyCursor = null;
let historyItems = [];

(function fillPeriods() {
  const year = new Date().getFullYear();
  const select = historyForm.elements.namedItem('periodo');
  select.append(new Option('Últimos 12 meses', '12m'), new Option(String(year), String(year)), new Option(String(year - 1), String(year - 1)));
})();

/** O contrato não tem filtro de período: ele é aplicado aqui, sobre o que já veio. */
function inPeriod(order) {
  const period = historyForm.elements.namedItem('periodo').value;
  if (period === '12m') return Date.now() - new Date(order.createdAt).getTime() <= 365 * 86400000;
  return new Date(order.createdAt).getFullYear() === Number(period);
}

function renderHistory() {
  const el = slot('historico');
  const items = historyItems.filter(inPeriod);
  doneSlot(el, items.length ? items.map(orderCard) : [emptyBox('Nada por aqui', 'Nenhuma compra concluída neste período.', false)]);
  historyMore.hidden = !historyCursor;
}

async function loadHistorico(append = false) {
  const el = slot('historico');
  if (!append) {
    resetSlot(el);
    historyItems = [];
    historyCursor = null;
  }
  try {
    const query = new URLSearchParams({ limit: '10' });
    PAST.forEach((s) => query.append('status', s));
    const q = historyForm.elements.namedItem('q').value.trim();
    if (q) query.set('q', q);
    if (append && historyCursor) query.set('cursor', historyCursor);
    const data = await http.get(`/me/orders?${query}`);
    historyItems = historyItems.concat(data.items);
    historyCursor = data.nextCursor;
    renderHistory();
  } catch (error) {
    if (!error.redirecting) errorSlot(el, () => loadHistorico(append));
  }
}

let historyTimer = null;
historyForm.addEventListener('input', (event) => {
  if (event.target.name !== 'q') return;
  clearTimeout(historyTimer);
  historyTimer = setTimeout(() => loadHistorico(false), 300);
});
historyForm.addEventListener('change', (event) => {
  if (event.target.name === 'periodo') renderHistory();
});
historyForm.addEventListener('submit', (event) => {
  event.preventDefault();
  loadHistorico(false);
});
historyMore.addEventListener('click', () => loadHistorico(true));

async function loadVistos() {
  const el = slot('vistos');
  resetSlot(el);
  try {
    const { items } = await http.get('/me/recently-viewed');
    doneSlot(el, items.length ? items.map((m) => {
      const li = cloneTemplate('viewed-tpl');
      li.querySelector('.viewed__link').href = `./produto.html?id=${encodeURIComponent(m.id)}`;
      const img = li.querySelector('.viewed__img');
      img.src = m.coverUrl ? safeUrl(m.coverUrl) : PHOTO;
      setText(li, '.viewed__title', m.title);
      setText(li, '.viewed__price', formatBRL(m.priceCents));
      return li;
    }) : [Object.assign(document.createElement('li'), { className: 'account__hint', textContent: 'As motos que você abrir aparecem aqui.' })]);
  } catch (error) {
    if (!error.redirecting) doneSlot(el, []);
  }
}

// ---------- Dados pessoais ----------
const profileForm = document.getElementById('perfil-form');
const EDITABLE = ['fullName', 'displayName', 'birthDate', 'phone', 'city'];

function fillProfile() {
  EDITABLE.forEach((name) => { profileForm.elements.namedItem(name).value = profile[name] ?? ''; });
  profileForm.elements.namedItem('cpfMasked').value = profile.cpfMasked ?? '';
  profileForm.elements.namedItem('email').value = profile.email ?? '';
  const hint = $('[data-email-hint]', profileForm);
  hint.textContent = profile.emailVerified ? '✓ Verificado' : 'Confira sua caixa de entrada para verificar o e-mail.';
  hint.classList.toggle('field__hint--ok', Boolean(profile.emailVerified));
  $('[data-save]', profileForm).disabled = true;
}

async function loadPerfil() {
  $('[data-profile-saved]').hidden = true;
  const grid = slot('perfil');
  grid.setAttribute('aria-busy', 'true');
  try {
    profile = await http.get('/me');
    fillProfile();
  } catch (error) {
    reportApiError(error, { title: 'Não foi possível carregar seus dados' });
  } finally {
    grid.setAttribute('aria-busy', 'false');
  }
}

profileForm.addEventListener('input', () => {
  $('[data-save]', profileForm).disabled = false;
  $('[data-profile-saved]').hidden = true;
});
profileForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const error = $('.form-error', profileForm);
  error.hidden = true;
  if (!profileForm.reportValidity()) return;
  const changes = {};
  EDITABLE.forEach((name) => {
    const value = profileForm.elements.namedItem(name).value.trim();
    if (value !== (profile[name] ?? '')) changes[name] = value || null;
  });
  const save = $('[data-save]', profileForm);
  save.disabled = true;
  try {
    profile = await http.patch('/me', changes);
    fillProfile();
    $('[data-profile-saved]').hidden = false;
    renderHello();
  } catch (err) {
    save.disabled = false;
    reportApiError(err, { form: profileForm, button: save, inline: error, title: 'Não foi possível salvar' });
  }
});

// ---------- Segurança ----------
const passwordForm = document.getElementById('senha-form');
const mfaForm = document.getElementById('mfa-form');
const recovery = $('[data-recovery]');
const switches = {
  mfa: $('[data-switch="mfa"]'),
  passkey: $('[data-switch="passkey"]'),
  alert: $('[data-switch="alert"]'),
};
let prefs = [];
initPasswordToggles(passwordForm);

function renderSecurityStatus() {
  const mfa = Boolean(profile?.mfaEnabled);
  const passkey = Boolean(profile?.passkeys?.length);
  const alert = prefs.some((p) => p.type === 'new_login' && p.channel === 'email' && p.enabled);
  const score = Number(mfa) + Number(passkey) + Number(alert);
  const box = $('[data-security-status]');
  box.classList.toggle('security-status--ok', mfa);
  box.classList.toggle('security-status--warn', !mfa);
  setText(box, '[data-security-title]', score === 3 ? 'Proteção máxima' : score === 2 ? 'Proteção boa' : 'Sua conta pode ficar mais segura');
  setText(box, '[data-security-sub]', mfa ? 'Verificação em duas etapas ativa.' : 'Ative a verificação em duas etapas.');
  setSwitch(switches.mfa, mfa);
  setSwitch(switches.passkey, passkey);
  setSwitch(switches.alert, alert);
  // staff e owner: MFA obrigatório para o painel, não dá para desligar por aqui
  switches.mfa.disabled = mfa && isStaff(me);
  switches.passkey.disabled = false;
  switches.alert.disabled = false;
  setText(main, '[data-password-changed]', profile?.passwordChangedAt ? `Alterada ${formatRelative(profile.passwordChangedAt)}` : '');
  const list = $('[data-passkeys]');
  list.replaceChildren(...(profile?.passkeys ?? []).map((p) => {
    const li = document.createElement('li');
    li.append(row(p.label, `Criada em ${formatDate(p.createdAt)}`, [button('Remover', 'btn--outline', () => removePasskey(p))]));
    return li;
  }));
}

async function loadSeguranca() {
  Object.values(switches).forEach((s) => { s.disabled = true; });
  try {
    [profile, prefs] = await Promise.all([http.get('/me'), http.get('/me/notification-preferences')]);
    renderSecurityStatus();
  } catch (error) {
    reportApiError(error, { title: 'Não foi possível carregar a segurança da conta' });
  }
  loadSessoes();
  loadEventos();
}

async function loadSessoes() {
  const el = slot('sessoes');
  resetSlot(el);
  try {
    const { items } = await http.get('/me/sessions');
    doneSlot(el, items.map((s) => row(s.deviceLabel, `${s.city ?? 'Local desconhecido'} · ${s.current ? 'este dispositivo' : formatRelative(s.lastSeenAt)}`,
      [s.current ? badge('Ativo agora', 'ok') : button('Encerrar sessão', 'btn--outline', async (event) => {
        event.currentTarget.disabled = true;
        try {
          await revokeSession(s.id);
          showToast({ title: 'Sessão encerrada', text: s.deviceLabel });
          loadSessoes();
        } catch (err) {
          event.currentTarget.disabled = false;
          reportApiError(err, { title: 'Não foi possível encerrar a sessão' });
        }
      })])));
  } catch (error) {
    if (!error.redirecting) errorSlot(el, loadSessoes);
  }
}

const EVENT_LABEL = {
  login: 'Login', login_passkey: 'Login com biometria', login_failed: 'Tentativa de login', password_changed: 'Senha alterada',
  password_reset: 'Senha redefinida', mfa_enabled: 'Verificação em duas etapas ativada', mfa_disabled: 'Verificação em duas etapas desligada',
  session_revoked: 'Sessão encerrada', passkey_added: 'Passkey cadastrada', passkey_removed: 'Passkey removida',
};

async function loadEventos() {
  const el = slot('eventos');
  resetSlot(el);
  try {
    const { items } = await http.get('/me/security-events?limit=10');
    doneSlot(el, items.map((e) => {
      const r = row(`${EVENT_LABEL[e.event] ?? e.event}${e.deviceLabel ? ` · ${e.deviceLabel}` : ''}`, e.city ?? '');
      r.querySelector('.account__row-actions').append(Object.assign(document.createElement('span'), { className: 'account__hint', textContent: whenText(e.createdAt) }));
      return r;
    }));
  } catch (error) {
    if (!error.redirecting) errorSlot(el, loadEventos);
  }
}

// senha
main.querySelectorAll('[data-toggle-password]').forEach((btn) => btn.addEventListener('click', () => {
  const open = passwordForm.hidden;
  passwordForm.hidden = !open;
  $('[data-password-saved]').hidden = true;
  $('[aria-controls="senha-form"]').setAttribute('aria-expanded', String(open));
  if (open) passwordForm.querySelector('input').focus();
  else passwordForm.reset();
}));
passwordForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const error = $('.form-error', passwordForm);
  error.hidden = true;
  clearFieldErrors(passwordForm);
  if (!passwordForm.reportValidity()) return;
  const submit = passwordForm.querySelector('[type="submit"]');
  submit.disabled = true;
  try {
    await http.put('/me/password', {
      currentPassword: passwordForm.elements.namedItem('currentPassword').value,
      newPassword: passwordForm.elements.namedItem('newPassword').value,
    });
    resetCsrfToken(); // a API rotaciona a sessão na troca de senha
    passwordForm.reset();
    passwordForm.hidden = true;
    $('[data-password-saved]').hidden = false;
    profile.passwordChangedAt = new Date().toISOString();
    renderSecurityStatus();
    loadEventos();
  } catch (err) {
    reportApiError(err, { form: passwordForm, button: submit, inline: error, title: 'Senha não alterada' });
  } finally {
    if (!submit.hasAttribute('aria-disabled')) submit.disabled = false;
  }
});

// MFA (app autenticador)
switches.mfa.addEventListener('click', async () => {
  if (profile.mfaEnabled) {
    const off = await confirmAction({
      title: 'Desligar a verificação em duas etapas?',
      text: 'Sua conta volta a pedir só a senha. Você pode ligar de novo quando quiser.',
      ok: 'Desligar',
      action: () => http.delete('/me/mfa'),
    });
    if (off) {
      profile.mfaEnabled = false;
      renderSecurityStatus();
    }
    return;
  }
  switches.mfa.disabled = true;
  try {
    const { otpauthUri } = await http.post('/me/mfa/totp');
    const uri = String(otpauthUri);
    const secret = uri.startsWith('otpauth://') ? new URL(uri).searchParams.get('secret') : '';
    setText(mfaForm, '[data-mfa-secret]', (secret ?? '').replace(/(.{4})/g, '$1 ').trim());
    const open = $('[data-mfa-uri]', mfaForm);
    open.hidden = !uri.startsWith('otpauth://');
    if (!open.hidden) open.href = uri; // só o esquema otpauth:, nunca outra coisa vinda da API
    mfaForm.hidden = false;
    mfaForm.querySelector('input').focus();
  } catch (error) {
    reportApiError(error, { title: 'Não foi possível começar a ativação' });
  } finally {
    switches.mfa.disabled = false;
  }
});
$('[data-mfa-cancel]', mfaForm).addEventListener('click', () => {
  mfaForm.reset();
  mfaForm.hidden = true;
  switches.mfa.focus();
});
mfaForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const error = $('.form-error', mfaForm);
  error.hidden = true;
  clearFieldErrors(mfaForm);
  if (!mfaForm.reportValidity()) return;
  const submit = mfaForm.querySelector('[type="submit"]');
  submit.disabled = true;
  try {
    const { recoveryCodes } = await http.post('/me/mfa/totp/confirm', { code: mfaForm.elements.namedItem('code').value.trim() });
    resetCsrfToken(); // a sessão é rotacionada ao confirmar o MFA
    mfaForm.reset();
    mfaForm.hidden = true;
    profile.mfaEnabled = true;
    renderSecurityStatus();
    // códigos de recuperação: mostrados uma única vez, só no DOM, e apagados em "Já guardei"
    $('[data-recovery-codes]', recovery).replaceChildren(...recoveryCodes.map((code) => Object.assign(document.createElement('li'), { textContent: code })));
    recovery.hidden = false;
    $('[data-recovery-copy]', recovery).focus();
  } catch (err) {
    reportApiError(err, { form: mfaForm, button: submit, inline: error, title: 'Código não confirmado' });
  } finally {
    if (!submit.hasAttribute('aria-disabled')) submit.disabled = false;
  }
});
$('[data-recovery-copy]', recovery).addEventListener('click', async () => {
  const codes = [...recovery.querySelectorAll('[data-recovery-codes] li')].map((li) => li.textContent).join('\n');
  try {
    await navigator.clipboard.writeText(codes);
    showToast({ title: 'Códigos copiados', text: 'Guarde num lugar seguro, fora deste aparelho.' });
  } catch {
    showToast({ type: 'error', title: 'Não deu para copiar', text: 'Selecione os códigos e copie manualmente.' });
  }
});
$('[data-recovery-done]', recovery).addEventListener('click', () => {
  $('[data-recovery-codes]', recovery).replaceChildren();
  recovery.hidden = true;
  switches.mfa.focus();
});

// Passkeys (WebAuthn)
const b64urlToBytes = (value) => Uint8Array.from(atob(String(value).replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
const bytesToB64url = (buffer) => btoa(String.fromCharCode(...new Uint8Array(buffer))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

function deviceLabel() {
  const ua = navigator.userAgent;
  const os = /iPhone|iPad/.test(ua) ? 'iPhone' : /Android/.test(ua) ? 'Android' : /Mac/.test(ua) ? 'Mac' : /Windows/.test(ua) ? 'Windows' : 'Este aparelho';
  return os;
}

async function addPasskey() {
  if (!window.PublicKeyCredential || !navigator.credentials?.create) {
    showToast({ type: 'error', title: 'Passkey indisponível', text: 'Este navegador não suporta entrar com biometria.' });
    return;
  }
  switches.passkey.disabled = true;
  try {
    const options = await http.post('/me/passkeys/options');
    const credential = await navigator.credentials.create({
      publicKey: {
        ...options,
        challenge: b64urlToBytes(options.challenge),
        user: { ...options.user, id: b64urlToBytes(options.user.id) },
        excludeCredentials: (options.excludeCredentials ?? []).map((c) => ({ ...c, id: b64urlToBytes(c.id) })),
      },
    });
    const passkey = await http.post('/me/passkeys', {
      id: credential.id,
      rawId: bytesToB64url(credential.rawId),
      type: credential.type,
      label: deviceLabel(),
      response: {
        clientDataJSON: bytesToB64url(credential.response.clientDataJSON),
        attestationObject: bytesToB64url(credential.response.attestationObject),
      },
    });
    profile.passkeys = [...(profile.passkeys ?? []), passkey];
    renderSecurityStatus();
    showToast({ title: 'Passkey cadastrada', text: 'Na próxima vez, entre com a biometria deste aparelho.' });
  } catch (error) {
    if (error?.name === 'NotAllowedError' || error?.name === 'AbortError') return; // a pessoa cancelou no aparelho
    reportApiError(error, { title: 'Não foi possível cadastrar a passkey' });
  } finally {
    switches.passkey.disabled = false;
  }
}

async function removePasskey(passkey) {
  const removed = await confirmAction({
    title: 'Remover esta passkey?',
    text: `${passkey.label} deixa de entrar com biometria.`,
    ok: 'Remover',
    action: () => http.delete(`/me/passkeys/${encodeURIComponent(passkey.id)}`),
  });
  if (removed) {
    profile.passkeys = profile.passkeys.filter((p) => p.id !== passkey.id);
    renderSecurityStatus();
  }
}

switches.passkey.addEventListener('click', () => {
  if (profile?.passkeys?.length) removePasskey(profile.passkeys[0]);
  else addPasskey();
});

// Alerta de novo acesso = preferência new_login por e-mail
async function savePrefs(next, revert) {
  try {
    prefs = await http.put('/me/notification-preferences', next) ?? next;
  } catch (error) {
    revert();
    reportApiError(error, { title: 'Preferência não salva' });
  }
}

switches.alert.addEventListener('click', () => {
  const on = switches.alert.getAttribute('aria-checked') !== 'true';
  const previous = prefs;
  const next = prefs.some((p) => p.type === 'new_login' && p.channel === 'email')
    ? prefs.map((p) => (p.type === 'new_login' && p.channel === 'email' ? { ...p, enabled: on } : p))
    : [...prefs, { type: 'new_login', channel: 'email', enabled: on }];
  prefs = next;
  renderSecurityStatus();
  savePrefs(next, () => {
    prefs = previous;
    renderSecurityStatus();
  });
});

$('[data-revoke-others]').addEventListener('click', async () => {
  const done = await confirmAction({
    title: 'Sair de todos os outros dispositivos?',
    text: 'Os outros aparelhos vão precisar entrar de novo. Este continua conectado.',
    ok: 'Sair dos outros',
    action: () => revokeOtherSessions(),
  });
  if (done) {
    showToast({ title: 'Pronto', text: 'Os outros dispositivos foram desconectados.' });
    loadSessoes();
  }
});

// ---------- Endereços ----------
const addressForm = document.getElementById('endereco-form');
const addressNew = $('[data-address-new]');
let addresses = [];
let editing = null;

function addressLine(a) {
  return `${a.street}, ${a.number}${a.complement ? ` · ${a.complement}` : ''} · ${a.district} · ${a.city}, ${a.state} · ${a.cep}`;
}

function openAddressForm(address) {
  editing = address;
  addressForm.reset();
  clearFieldErrors(addressForm);
  $('.form-error', addressForm).hidden = true;
  setText(addressForm, '[data-address-form-title]', address ? `Editar ${address.label}` : 'Novo endereço');
  if (address) {
    ['label', 'recipient', 'cep', 'street', 'number', 'complement', 'district', 'city', 'state'].forEach((name) => {
      addressForm.elements.namedItem(name).value = address[name] ?? '';
    });
  } else {
    addressForm.elements.namedItem('recipient').value = profile?.fullName ?? me?.name ?? '';
  }
  addressForm.hidden = false;
  addressNew.setAttribute('aria-expanded', 'true');
  addressForm.querySelector('input').focus();
}

function closeAddressForm() {
  addressForm.hidden = true;
  editing = null;
  addressNew.setAttribute('aria-expanded', 'false');
}

async function loadEnderecos() {
  const el = slot('enderecos');
  resetSlot(el);
  try {
    ({ items: addresses } = await http.get('/me/addresses'));
    doneSlot(el, addresses.length ? addresses.map((a) => {
      const actions = [button('Editar', 'btn--outline', () => openAddressForm(a))];
      if (!a.isDefault) {
        actions.push(button('Tornar padrão', 'btn--outline', async (event) => {
          event.currentTarget.disabled = true;
          try {
            await http.post(`/me/addresses/${encodeURIComponent(a.id)}/default`);
            loadEnderecos();
          } catch (err) {
            event.currentTarget.disabled = false;
            reportApiError(err, { title: 'Não foi possível mudar o padrão' });
          }
        }));
      }
      actions.push(button('Remover', 'btn--outline', async () => {
        const removed = await confirmAction({
          title: `Remover o endereço ${a.label}?`,
          text: 'Pedidos antigos continuam com o endereço que foi usado neles.',
          ok: 'Remover',
          action: () => http.delete(`/me/addresses/${encodeURIComponent(a.id)}`),
        });
        if (removed) loadEnderecos();
      }));
      const r = row(a.label, addressLine(a), actions);
      r.classList.add('account__row--top');
      if (a.isDefault) r.querySelector('.row__title').append(' ', badge('Padrão', 'dark'));
      return r;
    }) : [emptyBox('Nenhum endereço cadastrado', 'Cadastre onde você quer receber a moto.', false)]);
    el.firstElementChild?.classList.add('account__row--first');
  } catch (error) {
    if (!error.redirecting) errorSlot(el, loadEnderecos);
  }
}

addressNew.addEventListener('click', () => openAddressForm(null));
$('[data-address-cancel]', addressForm).addEventListener('click', () => {
  closeAddressForm();
  addressNew.focus();
});
addressForm.elements.namedItem('state').addEventListener('input', (event) => {
  event.target.value = event.target.value.toUpperCase();
});
addressForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const error = $('.form-error', addressForm);
  error.hidden = true;
  clearFieldErrors(addressForm);
  if (!addressForm.reportValidity()) return;
  const body = Object.fromEntries(['label', 'recipient', 'cep', 'street', 'number', 'complement', 'district', 'city', 'state']
    .map((name) => [name, addressForm.elements.namedItem(name).value.trim()]));
  const submit = addressForm.querySelector('[type="submit"]');
  submit.disabled = true;
  try {
    if (editing) await http.patch(`/me/addresses/${encodeURIComponent(editing.id)}`, body);
    else await http.post('/me/addresses', body);
    closeAddressForm();
    showToast({ title: 'Endereço salvo', text: body.label });
    loadEnderecos();
  } catch (err) {
    reportApiError(err, { form: addressForm, button: submit, inline: error, title: 'Endereço não salvo' });
  } finally {
    if (!submit.hasAttribute('aria-disabled')) submit.disabled = false;
  }
});

// ---------- Notificações ----------
const PREF_TYPES = [
  ['order_status', 'Status das compras'],
  ['question_answer', 'Respostas às minhas perguntas'],
  ['review_reminder', 'Lembrete para avaliar'],
  ['promotions', 'Promoções da loja'],
];

async function loadNotificacoes() {
  const list = slot('notificacoes');
  const table = slot('preferencias');
  resetSlot(list);
  resetSlot(table);
  try {
    const data = await http.get('/me/notifications?limit=20');
    doneSlot(list, data.items.length ? data.items.map((n) => {
      const li = cloneTemplate('notification-tpl');
      li.classList.toggle('notification--unread', !n.readAt);
      setText(li, '.notification__title', n.title);
      setText(li, '.notification__when', formatRelative(n.createdAt));
      return li;
    }) : [Object.assign(document.createElement('li'), { className: 'account__row account__hint', textContent: 'Nenhuma notificação por enquanto.' })]);
    // abriu a lista = leu: zera o contador
    if (data.unread) http.post('/me/notifications/read').then(() => setBadge('notificacoes', 0)).catch(() => {});
  } catch (error) {
    if (!error.redirecting) errorSlot(list, loadNotificacoes);
  }
  try {
    prefs = await http.get('/me/notification-preferences');
    doneSlot(table, PREF_TYPES.map(([type, label]) => {
      const tr = cloneTemplate('pref-tpl');
      setText(tr, '.prefs__label', label);
      tr.querySelectorAll('[data-channel]').forEach((input) => {
        const channel = input.dataset.channel;
        input.checked = prefs.some((p) => p.type === type && p.channel === channel && p.enabled);
        input.setAttribute('aria-label', `${label}: ${{ email: 'por e-mail', whatsapp: 'por WhatsApp', app: 'no app' }[channel]}`);
        input.addEventListener('change', () => {
          const previous = prefs;
          const exists = prefs.some((p) => p.type === type && p.channel === channel);
          const next = exists
            ? prefs.map((p) => (p.type === type && p.channel === channel ? { ...p, enabled: input.checked } : p))
            : [...prefs, { type, channel, enabled: input.checked }];
          prefs = next;
          savePrefs(next, () => {
            prefs = previous;
            input.checked = !input.checked;
          });
        });
      });
      return tr;
    }));
  } catch (error) {
    if (!error.redirecting) doneSlot(table, []);
  }
}

// ---------- Avaliações e perguntas ----------
async function loadAvaliacoes() {
  const toReview = slot('para-avaliar');
  const questions = slot('perguntas');
  resetSlot(toReview);
  resetSlot(questions);
  try {
    ({ items: pendingReviews } = await http.get('/me/reviews/pending'));
    doneSlot(toReview, pendingReviews.length ? pendingReviews.map((p) => row(p.title, `Recebida em ${formatDayMonth(p.deliveredAt)}`,
      [link('Avaliar', 'btn--primary', `./produto.html?id=${encodeURIComponent(p.modelId)}#avaliar`)]))
      : [row('Nenhuma compra para avaliar', 'Quando sua moto for entregue, ela aparece aqui.')]);
  } catch (error) {
    if (!error.redirecting) errorSlot(toReview, loadAvaliacoes);
  }
  try {
    const { items } = await http.get('/me/questions');
    doneSlot(questions, items.length ? items.map((q) => {
      const r = row(q.body, `${q.answer ? 'Respondida' : 'Aguardando resposta'} · ${q.modelTitle ?? ''}`,
        [link('Ver', 'btn--outline', `./produto.html?id=${encodeURIComponent(q.modelId)}#perguntas`)]);
      r.querySelector('.row__sub').classList.toggle('tone--ok', Boolean(q.answer));
      return r;
    }) : [row('Nenhuma pergunta ainda', 'Pergunte à loja na página de qualquer moto.')]);
  } catch (error) {
    if (!error.redirecting) errorSlot(questions, loadAvaliacoes);
  }
}

// ---------- Privacidade ----------
const CONSENTS = {
  marketing: ['Novidades e promoções', 'Receber ofertas da loja por e-mail e WhatsApp.'],
  analytics_cookies: ['Cookies de medição', 'Ajudam a entender como o site é usado. Os essenciais ficam sempre ligados.'],
};

async function loadPrivacidade() {
  const el = slot('consentimentos');
  resetSlot(el);
  $('[data-export-ok]').hidden = true;
  try {
    const consents = await http.get('/me/consents');
    doneSlot(el, consents.filter((c) => CONSENTS[c.purpose]).map((c, i) => {
      const [title, sub] = CONSENTS[c.purpose];
      const toggle = document.createElement('button');
      toggle.type = 'button';
      toggle.className = 'switch';
      toggle.setAttribute('role', 'switch');
      toggle.setAttribute('aria-label', title);
      setSwitch(toggle, c.granted);
      toggle.addEventListener('click', async () => {
        const granted = toggle.getAttribute('aria-checked') !== 'true';
        setSwitch(toggle, granted);
        toggle.disabled = true;
        try {
          await http.put(`/me/consents/${encodeURIComponent(c.purpose)}`, { granted });
        } catch (err) {
          setSwitch(toggle, !granted);
          reportApiError(err, { title: 'Preferência não salva' });
        } finally {
          toggle.disabled = false;
        }
      });
      const r = row(title, sub, [toggle]);
      if (i === 0) r.classList.add('account__row--first');
      return r;
    }));
  } catch (error) {
    if (!error.redirecting) errorSlot(el, loadPrivacidade);
  }
}

$('[data-export]').addEventListener('click', async (event) => {
  const btn = event.currentTarget;
  btn.disabled = true;
  try {
    await http.post('/me/data-export');
    $('[data-export-ok]').hidden = false;
  } catch (err) {
    reportApiError(err, { button: btn, title: 'Pedido não enviado' });
  } finally {
    if (!btn.hasAttribute('aria-disabled')) btn.disabled = false;
  }
});

$('[data-delete-account]').addEventListener('click', async () => {
  const deleted = await confirmAction({
    title: 'Excluir sua conta?',
    text: 'Seus dados pessoais serão apagados. Pedidos com nota fiscal ficam guardados pelo prazo legal. Não dá para desfazer.',
    ok: 'Excluir conta',
    password: true,
    action: (password) => http.post('/me/account-deletion', { password }),
  });
  if (deleted) {
    resetCsrfToken();
    showToast({ title: 'Conta excluída', text: 'Seus dados pessoais foram apagados.' });
    setTimeout(() => location.assign('./'), 1500);
  }
});

// ---------- Início ----------
function setBadge(name, count) {
  const el = $(`[data-badge="${name}"]`);
  if (!el) return;
  el.hidden = !count;
  el.textContent = String(count);
}

function renderHello() {
  const name = profile?.fullName ?? me.name;
  const first = profile?.displayName || me.displayName || name.split(' ')[0];
  const hello = $('[data-hello]');
  const span = document.createElement('span');
  span.className = 'highlight';
  span.textContent = first;
  hello.replaceChildren('Olá, ', span);
  main.querySelectorAll('[data-initials]').forEach((el) => { el.textContent = initials(name); });
  const since = profile?.createdAt ? new Date(profile.createdAt).getFullYear() : null;
  setText(main, '[data-hello-sub]', [profile?.email, isStaff(me) ? (me.role === 'owner' ? 'dono da loja' : 'equipe da loja') : since && `cliente desde ${since}`].filter(Boolean).join(' · '));
}

async function loadInicio() {
  const current = slot('current');
  resetSlot(current);
  const query = new URLSearchParams({ limit: '20' });
  ACTIVE.forEach((s) => query.append('status', s));
  const [profileResult, orders, notifications, reviews, admin] = await Promise.allSettled([
    http.get('/me'),
    http.get(`/me/orders?${query}`),
    http.get('/me/notifications?limit=1'),
    http.get('/me/reviews/pending'),
    isStaff(me) ? http.get('/admin/orders?status=awaiting_payment&limit=50', { redirectOn401: false }) : Promise.resolve(null),
  ]);
  if (profileResult.status === 'fulfilled') profile = profileResult.value;
  renderHello();

  if (orders.status === 'fulfilled') {
    const list = orders.value.items;
    setBadge('compras', list.length);
    const first = list.find((o) => o.status === 'awaiting_payment') ?? list[0];
    if (first) {
      const card = orderCard(first);
      const body = document.createElement('div');
      body.className = 'account__current';
      body.append(...card.children);
      doneSlot(current, [body]);
    } else {
      doneSlot(current, [row('Nenhuma compra em andamento', 'Escolha uma moto no catálogo para reservar ou finalizar.', [link('Ver motos', 'btn--outline', './catalogo.html')])]);
    }
  } else if (!orders.reason?.redirecting) {
    errorSlot(current, loadInicio);
  }
  if (notifications.status === 'fulfilled') setBadge('notificacoes', notifications.value.unread ?? 0);
  if (reviews.status === 'fulfilled') {
    pendingReviews = reviews.value.items;
    const n = pendingReviews.length;
    setText(main, '[data-reviews-hint]', n ? `${plural(n, 'compra', 'compras')} para avaliar` : 'Suas avaliações e perguntas');
  }
  const adminCard = $('[data-admin-card]');
  adminCard.hidden = !isStaff(me);
  if (admin.status === 'fulfilled' && admin.value) {
    const pending = admin.value.items.length;
    const el = $('[data-admin-pending]');
    el.hidden = !pending;
    el.textContent = `${pending} a confirmar`;
  }
}

// ---------- Rotas ----------
const LOADERS = {
  inicio: loadInicio, compras: loadCompras, historico: () => { loadHistorico(false); loadVistos(); },
  perfil: loadPerfil, seguranca: loadSeguranca, enderecos: loadEnderecos, notificacoes: loadNotificacoes,
  avaliacoes: loadAvaliacoes, privacidade: loadPrivacidade, ajuda: () => {},
};

function parseRoute() {
  const [view, arg] = decodeURIComponent(location.hash.slice(1)).split('/');
  if (view === 'pedido' && arg) return { view, arg };
  return { view: view in LOADERS ? view : 'inicio' };
}

function show() {
  const { view, arg } = parseRoute();
  main.querySelectorAll('[data-view]').forEach((el) => { el.hidden = el.dataset.view !== view; });
  const crumb = $('[data-crumb]');
  crumb.hidden = view === 'inicio';
  const back = $('[data-back]');
  back.href = view === 'pedido' ? '#compras' : '#';
  setText(crumb, '[data-back-label]', view === 'pedido' ? 'Compras' : 'Minha conta');
  setText(crumb, '[data-crumb-title]', TITLES[view]);
  document.title = `${TITLES[view]} · Netto Motos`;
  document.querySelectorAll('#toast-region .toast--error').forEach((t) => t.remove());
  if (view === 'pedido') loadPedido(arg);
  else LOADERS[view]();
  if (view !== 'inicio') {
    window.scrollTo({ top: 0 });
    main.querySelector(`[data-view="${view}"] h1`)?.focus({ preventScroll: true });
  }
}

$('[data-signout]').addEventListener('click', async (event) => {
  event.currentTarget.disabled = true;
  try {
    await signOut();
  } finally {
    location.assign('./');
  }
});

async function start() {
  initSiteHeader();
  me = await getSession();
  if (!me) {
    location.replace(loginUrl());
    return;
  }
  window.addEventListener('hashchange', show);
  show();
  if (parseRoute().view !== 'inicio') {
    // badges e avaliações pendentes também servem às outras telas (ex.: "Avaliar a moto")
    http.get('/me/reviews/pending').then(({ items }) => { pendingReviews = items; }).catch(() => {});
  }
}

start();
