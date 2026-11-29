// Página da moto (produto.html?id=): fotos, cor, ficha técnica, avaliações, perguntas
// e os dois caminhos de compra, Reservar (reserva.html) e Finalizar pelo WhatsApp
// (finalizar.html). Rotas: GET /models/{id}, /related, /reviews, /questions;
// POST /models/{id}/reviews (só com pedido entregue) e /questions (logado).
import { http, ApiError } from '../lib/http.js';
import { cloneTemplate, setText, safeUrl } from '../lib/dom.js';
import { formatBRL, formatDate, formatRelative, plural } from '../lib/format.js';
import { getSession } from '../lib/session.js';
import { loginUrl } from '../lib/return-to.js';
import { initSiteHeader } from '../components/site-header.js';
import { reportApiError, clearFieldErrors } from '../components/api-feedback.js';

const PHOTO_PLACEHOLDER = './img/placeholders/produto-4x3.svg';
const VISIBLE_THUMBS = 4;

const TYPES = {
  electric: { label: 'Elétrica', icon: 'i-electric' },
  combustion: { label: 'A combustão', icon: 'i-combustion' },
};

const root = document.getElementById('produto');
const status = document.getElementById('produto-status');
const buyBar = document.getElementById('buy-bar');
const skeleton = root.firstElementChild.cloneNode(true);
const id = new URLSearchParams(location.search).get('id');

const num = (value, digits = 0) => Number(value).toLocaleString('pt-BR', { minimumFractionDigits: digits, maximumFractionDigits: digits });
const stars = (value) => '★'.repeat(Math.round(value)).padEnd(5, '☆');

/** Destaques ao lado do preço, conforme o tipo. */
function keySpecs({ specs: s }) {
  if (s.type === 'electric') {
    return [['Voltagem', `${s.voltageV} V`], ['Velocidade máxima', `${s.topSpeedKmh} km/h`]];
  }
  return [['Cilindrada', `${s.displacementCc} cc`], ['Potência', `${s.powerHp} cv`], ['Velocidade máxima', `${s.topSpeedKmh} km/h`]];
}

/** Ficha técnica: elétrica só tem voltagem e velocidade; a combustão tem o resto (CombustionSpecs). */
function specRows({ specs: s }) {
  const rows = s.type === 'electric'
    ? [['Voltagem', s.voltageV, ' V'], ['Velocidade máxima', s.topSpeedKmh, ' km/h']]
    : [
        ['Cilindrada', s.displacementCc, ' cc'],
        ['Potência', s.powerHp, ' cv'],
        ['Torque', s.torqueKgfm, ' kgf·m'],
        ['Velocidade máxima', s.topSpeedKmh, ' km/h'],
        ['Tanque', s.tankL, ' L'],
        ['Consumo médio', s.consumptionKmL, ' km/L'],
        ['Autonomia', s.rangeKm, ' km'],
        ['Câmbio', s.transmission, ''],
        ['Partida', s.starter, ''],
        ['Refrigeração', s.cooling, ''],
        ['Freios', s.brakes, ''],
        ['Combustível', s.fuel, ''],
      ];
  return [['Tipo', TYPES[s.type].label, '']].concat(rows)
    .filter(([, value]) => value != null && value !== '')
    .map(([label, value, unit]) => [label, typeof value === 'number' ? `${Number(value).toLocaleString('pt-BR', { maximumFractionDigits: 1 })}${unit}` : `${value}${unit}`]);
}

/** colors[].available é a contagem arredondada (até 10); leadDays vale quando não há unidade. */
function stockText(color) {
  if (color?.available > 0) return `✓ Pronta entrega · ${plural(color.available, 'unidade', 'unidades')} nesta cor`;
  return color?.leadDays ? `Sob encomenda · ${color.leadDays} dias` : 'Sob encomenda · prazo combinado no WhatsApp';
}

function setImage(img, src, fallback = PHOTO_PLACEHOLDER) {
  img.addEventListener('error', () => { img.src = fallback; }, { once: true });
  img.src = src ? safeUrl(src) : fallback;
}

// ---------- Galeria ----------
function renderGallery(view, model) {
  const photos = model.photos?.length ? model.photos : [{ url: model.coverUrl, alt: model.coverAlt }];
  const main = view.querySelector('.gallery__img');
  const showPhoto = (photo) => {
    setImage(main, photo.url);
    main.alt = photo.alt || model.title;
  };
  showPhoto(photos[0]);

  const type = TYPES[model.type];
  const badge = view.querySelector('.gallery__type');
  badge.classList.add(`product-card__type--${model.type}`);
  badge.querySelector('use').setAttribute('href', `./img/sprite.svg#${type.icon}`);
  setText(badge, '.gallery__type-text', type.label);

  const list = view.querySelector('.gallery__thumbs');
  if (photos.length < 2) { list.hidden = true; return; }

  // até 4 miniaturas; com mais fotos, a última vira "+N" e avança pelas que sobraram
  const last = VISIBLE_THUMBS - 1;
  const more = photos.length > VISIBLE_THUMBS ? photos.length - last : 0;
  let current = 0;
  const buttons = [];
  const show = (n) => {
    current = n;
    showPhoto(photos[n]);
    buttons.forEach((b, j) => b.setAttribute('aria-pressed', String(j === Math.min(n, last))));
  };

  list.replaceChildren(...photos.slice(0, VISIBLE_THUMBS).map((photo, i) => {
    const li = cloneTemplate('thumb-tpl');
    const btn = li.querySelector('button');
    const isMore = more > 0 && i === last;
    setImage(li.querySelector('img'), photo.url);
    setText(li, '.gallery__more', isMore ? `+${more}` : null);
    btn.setAttribute('aria-label', isMore ? `Ver mais ${more} fotos` : `Foto ${i + 1} de ${photos.length}`);
    btn.setAttribute('aria-pressed', String(i === 0));
    btn.addEventListener('click', () => {
      show(isMore && current >= last ? (current + 1 < photos.length ? current + 1 : last) : i);
    });
    buttons.push(btn);
    return li;
  }));
}

// ---------- Cor, preço e botões de compra ----------
function renderBuy(view, model) {
  const colors = model.colors ?? [];
  const options = view.querySelector('.color-picker__options');
  const picker = view.querySelector('.color-picker');
  const params = new URLSearchParams(location.search);
  let chosen = colors.find((c) => c.key === params.get('cor')) ?? colors.find((c) => c.available > 0) ?? colors[0];

  const update = () => {
    const price = formatBRL(model.priceCents + (chosen?.priceDeltaCents ?? 0));
    setText(view, '.product__price', price);
    setText(buyBar, '.buy-bar__price', price);
    setText(view, '.color-picker__current', chosen?.label);
    const stock = view.querySelector('.product__stock');
    stock.textContent = stockText(chosen);
    stock.classList.toggle('product__stock--order', !(chosen?.available > 0));
    setText(buyBar, '.buy-bar__color', chosen?.label);

    // os dois caminhos levam o id e a chave da cor escolhida (colorKey)
    const query = new URLSearchParams({ id: model.id });
    if (chosen) query.set('cor', chosen.key);
    document.querySelectorAll('[data-buy]').forEach((a) => {
      a.href = `${a.dataset.buy === 'reserva' ? 'reserva' : 'finalizar'}.html?${query}`;
    });
  };

  options.replaceChildren(...colors.map((color, i) => {
    const option = cloneTemplate('color-tpl');
    const input = option.querySelector('input');
    input.value = color.key;
    input.id = `cor-${i}`;
    input.checked = color === chosen;
    input.addEventListener('change', () => { chosen = color; update(); });
    setText(option, '.color-option__name', color.label);
    return option;
  }));
  picker.hidden = colors.length === 0;
  update();
}

// ---------- Avaliações: GET /models/{id}/reviews ----------
function reviewItem(r) {
  const el = cloneTemplate('review-tpl');
  const st = el.querySelector('.review__stars');
  st.textContent = stars(r.rating);
  st.setAttribute('role', 'img');
  st.setAttribute('aria-label', `${r.rating} de 5 estrelas`);
  setText(el, '.review__title', r.title);
  setText(el, '.review__author', r.authorName);
  setText(el, '.review__date', formatDate(r.createdAt));
  el.querySelector('.review__verified').hidden = !r.verified;
  setText(el, '.review__text', r.comment);
  const photos = el.querySelector('.review__photos');
  photos.replaceChildren(...(r.photos ?? []).map((photo, i) => {
    const li = document.createElement('li');
    const img = document.createElement('img');
    img.className = 'review__photo';
    img.width = 80;
    img.height = 80;
    img.loading = 'lazy';
    img.alt = photo.alt || `Foto ${i + 1} da avaliação de ${r.authorName}`;
    setImage(img, photo.url, './img/placeholders/produto-1x1.svg');
    li.append(img);
    return li;
  }));
  photos.hidden = !r.photos?.length;
  el.querySelector('.review__reply').hidden = !r.reply;
  setText(el, '.review__reply-text', r.reply?.body);
  return el;
}

function renderSummary(layout, summary) {
  setText(layout, '.reviews-summary__avg', num(summary.avg, 1));
  const summaryStars = layout.querySelector('.reviews-summary__stars');
  summaryStars.textContent = stars(summary.avg);
  summaryStars.setAttribute('role', 'img');
  summaryStars.setAttribute('aria-label', `${num(summary.avg, 1)} de 5 estrelas`);
  setText(layout, '.reviews-summary__count', [
    plural(summary.count, 'avaliação', 'avaliações'),
    summary.withPhotos ? `${summary.withPhotos} com fotos` : null,
  ].filter(Boolean).join(' · '));
  layout.querySelector('.reviews-summary__dist').replaceChildren(...[5, 4, 3, 2, 1].map((n) => {
    const row = cloneTemplate('dist-tpl');
    const qty = summary.dist?.[n] ?? 0;
    setText(row, '.dist-row__label', `${n} ★`);
    setText(row, '.dist-row__qty', qty);
    row.querySelector('.dist-row__fill').style.width = `${summary.count ? Math.round((qty / summary.count) * 100) : 0}%`;
    row.setAttribute('aria-label', `${n} ${n === 1 ? 'estrela' : 'estrelas'}: ${qty}`);
    return row;
  }));
  const photosBtn = layout.querySelector('[data-review-photos]');
  photosBtn.textContent = summary.withPhotos ? `Com fotos (${summary.withPhotos})` : 'Com fotos';
  photosBtn.hidden = !summary.withPhotos;
}

async function loadReviews(view, model) {
  const body = view.querySelector('.reviews__body');
  const query = { sort: 'relevant', withPhotos: false, cursor: null };
  let layout = null;

  const fetchPage = () => {
    const params = new URLSearchParams({ sort: query.sort, limit: '5' });
    if (query.withPhotos) params.set('withPhotos', 'true');
    if (query.cursor) params.set('cursor', query.cursor);
    return http.get(`/models/${encodeURIComponent(model.id)}/reviews?${params}`);
  };

  const showPage = (data, append) => {
    const list = layout.querySelector('.reviews__list');
    const items = data.items.map(reviewItem);
    if (append) list.append(...items);
    else list.replaceChildren(...items);
    query.cursor = data.nextCursor;
    layout.querySelector('[data-reviews-more]').hidden = !data.nextCursor;
  };

  try {
    const data = await fetchPage();
    if (!data.summary?.count) {
      body.replaceChildren(cloneTemplate('no-reviews-tpl'));
      return;
    }
    layout = cloneTemplate('reviews-tpl');
    layout.classList.add('fade-in');
    renderSummary(layout, data.summary);
    showPage(data, false);
    body.replaceChildren(layout);

    layout.querySelector('.reviews__filters').addEventListener('click', async (event) => {
      const btn = event.target.closest('button');
      if (!btn) return;
      if (btn.hasAttribute('data-review-photos')) query.withPhotos = btn.getAttribute('aria-pressed') !== 'true';
      else query.sort = btn.dataset.reviewSort;
      layout.querySelectorAll('[data-review-sort]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.reviewSort === query.sort)));
      layout.querySelector('[data-review-photos]').setAttribute('aria-pressed', String(query.withPhotos));
      query.cursor = null;
      try {
        showPage(await fetchPage(), false);
      } catch (error) {
        reportApiError(error, { title: 'Não foi possível carregar as avaliações' });
      }
    });
    layout.querySelector('[data-reviews-more]').addEventListener('click', async (event) => {
      event.currentTarget.disabled = true;
      try {
        showPage(await fetchPage(), true);
      } catch (error) {
        reportApiError(error, { title: 'Não foi possível carregar mais avaliações' });
      } finally {
        event.currentTarget.disabled = false;
      }
    });
  } catch (error) {
    if (error?.redirecting) return;
    body.replaceChildren(cloneTemplate('no-reviews-tpl'));
  } finally {
    body.setAttribute('aria-busy', 'false');
  }
}

/** Formulário de avaliação: só aparece para quem tem pedido entregue desta moto. */
async function initReviewForm(view, model, me) {
  if (!me) return;
  const form = view.querySelector('#avaliar');
  let pending;
  try {
    const { items } = await http.get('/me/reviews/pending', { redirectOn401: false });
    pending = items.find((p) => p.modelId === model.id);
  } catch {
    return;
  }
  if (!pending) return;
  form.hidden = false;
  view.querySelector('[data-review-cta]').hidden = false;

  const words = ['Toque para dar sua nota', 'Péssimo', 'Ruim', 'Regular', 'Bom', 'Excelente'];
  const ratingInput = form.elements.namedItem('rating');
  const starButtons = [...form.querySelectorAll('[data-value]')];
  form.querySelector('[data-stars]').addEventListener('click', (event) => {
    const btn = event.target.closest('[data-value]');
    if (!btn) return;
    const value = Number(btn.dataset.value);
    ratingInput.value = String(value);
    starButtons.forEach((b) => b.setAttribute('aria-pressed', String(Number(b.dataset.value) <= value)));
    setText(form, '[data-stars-text]', words[value]);
  });
  const comment = form.elements.namedItem('comment');
  comment.addEventListener('input', () => {
    setText(form, '[data-comment-count]', `Mínimo de 20 caracteres · ${comment.value.length}/1000`);
  });

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const error = form.querySelector('.form-error');
    error.hidden = true;
    clearFieldErrors(form);
    if (!ratingInput.value) {
      error.textContent = 'Escolha de 1 a 5 estrelas.';
      error.hidden = false;
      starButtons[0].focus();
      return;
    }
    if (!form.reportValidity()) return;
    const button = form.querySelector('[type="submit"]');
    button.disabled = true;
    try {
      await http.post(`/models/${encodeURIComponent(model.id)}/reviews`, {
        orderCode: pending.orderCode,
        rating: Number(ratingInput.value),
        title: form.elements.namedItem('title').value.trim(),
        comment: comment.value.trim(),
      });
      form.hidden = true;
      view.querySelector('[data-review-cta]').hidden = true;
      view.querySelector('[data-review-sent]').hidden = false;
    } catch (err) {
      reportApiError(err, { form, button, inline: error, title: 'Não foi possível enviar a avaliação' });
    } finally {
      if (!button.hasAttribute('aria-disabled')) button.disabled = false;
    }
  });
}

// ---------- Perguntas: GET/POST /models/{id}/questions ----------
function questionItem(q) {
  const li = cloneTemplate('question-tpl');
  setText(li, '.question__body', q.body);
  const answer = li.querySelector('.question__answer');
  answer.hidden = !q.answer;
  if (q.answer) {
    setText(li, '.question__answer-text', q.answer.body);
    setText(li, '.question__when', `· respondida ${formatRelative(q.answer.createdAt)}`);
  }
  return li;
}

async function loadQuestions(view, model) {
  const list = view.querySelector('.questions__list');
  const more = view.querySelector('[data-questions-more]');
  let cursor = null;
  const fetchPage = async (append) => {
    const params = new URLSearchParams({ limit: '3' });
    if (cursor) params.set('cursor', cursor);
    const data = await http.get(`/models/${encodeURIComponent(model.id)}/questions?${params}`);
    const items = data.items.map(questionItem);
    if (append) list.append(...items);
    else list.replaceChildren(...items);
    cursor = data.nextCursor;
    more.hidden = !cursor;
    more.textContent = `Ver as ${data.total} perguntas →`;
  };
  try {
    await fetchPage(false);
  } catch {
    list.replaceChildren();
  } finally {
    list.setAttribute('aria-busy', 'false');
  }
  more.addEventListener('click', async () => {
    more.disabled = true;
    try {
      await fetchPage(true);
    } catch (error) {
      reportApiError(error, { title: 'Não foi possível carregar as perguntas' });
    } finally {
      more.disabled = false;
    }
  });
}

function initQuestionForm(view, model, me) {
  const form = view.querySelector('#pergunta-form');
  const input = form.querySelector('[data-question-input]');
  input.placeholder = model.type === 'electric'
    ? 'Ex.: quanto tempo leva para carregar? precisa de habilitação?'
    : 'Ex.: aceita moto usada na troca? qual o consumo na cidade?';
  const sent = view.querySelector('[data-question-sent]');
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const error = form.querySelector('.form-error');
    error.hidden = true;
    sent.hidden = true;
    if (!form.reportValidity()) return;
    // visitante: pergunta exige conta (a API responderia 401)
    if (!me) {
      location.assign(loginUrl(`produto.html?id=${encodeURIComponent(model.id)}#perguntas`));
      return;
    }
    const button = form.querySelector('[type="submit"]');
    button.disabled = true;
    try {
      await http.post(`/models/${encodeURIComponent(model.id)}/questions`, { body: input.value.trim() });
      form.reset();
      sent.hidden = false;
    } catch (err) {
      reportApiError(err, { form, button, inline: error, title: 'Não foi possível enviar a pergunta' });
    } finally {
      if (!button.hasAttribute('aria-disabled')) button.disabled = false;
    }
  });
}

// ---------- Modelos parecidos: GET /models/{id}/related ----------
async function renderRelated(view, model) {
  const grid = view.querySelector('.related__grid');
  const section = view.querySelector('.related');
  try {
    const { items } = await http.get(`/models/${encodeURIComponent(model.id)}/related?limit=4`);
    if (!items.length) { section.hidden = true; return; }
    grid.replaceChildren(...items.map((m) => {
      const card = cloneTemplate('related-tpl');
      card.classList.add('fade-in');
      const img = card.querySelector('.related-card__media');
      setImage(img, m.coverUrl);
      img.alt = '';
      const link = card.querySelector('.related-card__name');
      link.href = `produto.html?id=${encodeURIComponent(m.id)}`;
      link.textContent = m.title;
      setText(card, '.related-card__specs', m.specsSummary.slice(0, 2).join(' · '));
      setText(card, '.related-card__price', formatBRL(m.priceCents));
      return card;
    }));
  } catch {
    section.hidden = true;
  } finally {
    grid.setAttribute('aria-busy', 'false');
  }
}

function renderProduct(model, me) {
  const view = cloneTemplate('product-tpl');
  view.classList.add('fade-in'); // entra suave no lugar do esqueleto
  document.title = `${model.title} · Netto Motos`;

  const cat = view.querySelector('.breadcrumb__cat');
  cat.href = `./catalogo.html?category=${encodeURIComponent(model.category?.id ?? '')}`;
  cat.textContent = model.category?.name ?? 'Motos';
  setText(view, '.breadcrumb__current', model.title);

  renderGallery(view, model);

  setText(view, '.product__cat', model.category?.name);
  setText(view, '.product__title', model.title);
  setText(view, '.product__meta-text', [
    model.brand?.name && `Marca ${model.brand.name}`,
    model.modelYear && `Ano/modelo ${model.modelYear}`,
  ].filter(Boolean).join(' · ') + (model.ratingCount || model.questionsCount ? ' · ' : ''));
  const rating = view.querySelector('.product__rating');
  rating.hidden = !model.ratingCount;
  if (model.ratingCount) {
    const st = document.createElement('span');
    st.className = 'product__rating-stars';
    st.setAttribute('aria-hidden', 'true');
    st.textContent = stars(model.ratingAvg);
    rating.replaceChildren(st, ` ${num(model.ratingAvg, 1)} (${plural(model.ratingCount, 'avaliação', 'avaliações')})`);
  }
  const questionsLink = view.querySelector('.product__questions');
  questionsLink.hidden = !model.questionsCount;
  questionsLink.textContent = `${model.ratingCount ? ' · ' : ''}${plural(model.questionsCount ?? 0, 'pergunta', 'perguntas')}`;

  view.querySelector('.key-specs').replaceChildren(...keySpecs(model).map(([label, value]) => {
    const li = document.createElement('li');
    li.className = 'key-spec';
    const l = document.createElement('span');
    l.className = 'key-spec__label';
    l.textContent = label;
    const v = document.createElement('strong');
    v.className = 'key-spec__value';
    v.textContent = value;
    li.append(l, v);
    return li;
  }));

  setText(view, '.product__description-text', model.description);
  setText(view, '.spec-sheet__type', `· ${TYPES[model.type].label}`);
  view.querySelector('.spec-sheet__list').replaceChildren(...specRows(model).map(([label, value]) => {
    const row = cloneTemplate('spec-tpl');
    setText(row, 'dt', label);
    setText(row, 'dd', value);
    return row;
  }));

  root.replaceChildren(view);
  renderBuy(view, model); // depois de inserir: atualiza também os links da barra fixa
  buyBar.hidden = false;
  loadReviews(view, model);
  initReviewForm(view, model, me);
  loadQuestions(view, model);
  initQuestionForm(view, model, me);
  renderRelated(view, model);
  if (location.hash) document.querySelector(location.hash)?.scrollIntoView();
}

function renderState(tplId, onRetry) {
  const state = cloneTemplate(tplId);
  state.classList.add('fade-in');
  state.querySelector('[data-retry]')?.addEventListener('click', onRetry);
  root.replaceChildren(state);
  buyBar.hidden = true;
  document.body.classList.remove('has-buy-bar');
}

async function load() {
  root.setAttribute('aria-busy', 'true');
  if (!root.querySelector('.product--skeleton')) root.replaceChildren(skeleton.cloneNode(true));
  try {
    if (!id) throw new ApiError({ status: 404, title: 'Moto não encontrada' });
    const [model, me] = await Promise.all([http.get(`/models/${encodeURIComponent(id)}`), getSession()]);
    renderProduct(model, me);
    status.textContent = `${model.title} carregada.`;
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) {
      document.title = 'Moto não encontrada · Netto Motos';
      renderState('not-found-tpl');
      status.textContent = 'Moto não encontrada.';
    } else if (!error?.redirecting) {
      renderState('error-state-tpl', load);
      status.textContent = 'Não foi possível carregar a moto.';
    }
  } finally {
    root.setAttribute('aria-busy', 'false');
  }
}

initSiteHeader();
load();
