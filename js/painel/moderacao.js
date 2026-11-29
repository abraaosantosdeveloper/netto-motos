// Moderação: avaliações pendentes (PATCH /admin/reviews/{id} { status, reply? })
// e perguntas sem resposta (POST /admin/questions/{id}/answer { body }).
// Sem artboard próprio: segue os cards e campos do painel.
import { cloneTemplate, setText } from '../lib/dom.js';
import { formatDate } from '../lib/format.js';
import { reportApiError } from '../components/api-feedback.js';
import { showToast } from '../components/toast.js';
import { state, loadModeration, moderateReview, answerQuestion } from './store.js';

const reviewsEl = document.getElementById('reviews-list');
const questionsEl = document.getElementById('questions-list');
const reviewsSkeleton = [...reviewsEl.children].map((el) => el.cloneNode(true));
const questionsSkeleton = [...questionsEl.children].map((el) => el.cloneNode(true));

function empty(text) {
  const p = document.createElement('p');
  p.className = 'p-card p-card--pad p-empty';
  p.textContent = text;
  return p;
}

export function renderAvaliacoes() {
  if (!state.reviews) return;
  reviewsEl.setAttribute('aria-busy', 'false');
  if (!state.reviews.length) {
    reviewsEl.replaceChildren(empty('Nenhuma avaliação esperando moderação.'));
    return;
  }
  reviewsEl.replaceChildren(...state.reviews.map((r) => {
    const card = cloneTemplate('review-mod-tpl');
    card.dataset.id = r.id;
    setText(card, '.mod-card__model', r.modelTitle);
    setText(card, '.mod-card__meta', `${r.authorName} · pedido #${r.orderCode} · ${formatDate(r.createdAt)}`);
    const stars = card.querySelector('.mod-card__stars');
    stars.textContent = '★'.repeat(r.rating).padEnd(5, '☆');
    stars.setAttribute('role', 'img');
    stars.setAttribute('aria-label', `${r.rating} de 5 estrelas`);
    setText(card, '.mod-card__title', r.title);
    setText(card, '.mod-card__text', r.comment);
    return card;
  }));
}

export function renderPerguntas() {
  if (!state.questions) return;
  questionsEl.setAttribute('aria-busy', 'false');
  if (!state.questions.length) {
    questionsEl.replaceChildren(empty('Nenhuma pergunta sem resposta.'));
    return;
  }
  questionsEl.replaceChildren(...state.questions.map((q) => {
    const card = cloneTemplate('question-mod-tpl');
    card.dataset.id = q.id;
    setText(card, '.mod-card__model', q.modelTitle);
    setText(card, '.mod-card__meta', `${q.authorName} · ${formatDate(q.createdAt)}`);
    setText(card, '.mod-card__text', q.body);
    return card;
  }));
}

/** Recarrega ao abrir a tela, com o esqueleto de volta enquanto espera. */
export async function openModeration(view) {
  const el = view === 'avaliacoes' ? reviewsEl : questionsEl;
  el.setAttribute('aria-busy', 'true');
  el.replaceChildren(...(view === 'avaliacoes' ? reviewsSkeleton : questionsSkeleton).map((n) => n.cloneNode(true)));
  try {
    await loadModeration();
  } catch (error) {
    el.setAttribute('aria-busy', 'false');
    el.replaceChildren(empty('Não foi possível carregar. Recarregue a página.'));
    reportApiError(error, { title: 'Não foi possível carregar' });
  }
}

export function initModeracao() {
  reviewsEl.addEventListener('submit', async (event) => {
    event.preventDefault();
    const form = event.target;
    const card = form.closest('[data-id]');
    const status = event.submitter?.value === 'rejected' ? 'rejected' : 'approved';
    const button = event.submitter;
    button.disabled = true;
    try {
      await moderateReview(card.dataset.id, status, form.elements.namedItem('reply').value.trim());
      showToast({ title: status === 'approved' ? 'Avaliação publicada' : 'Avaliação recusada' });
    } catch (error) {
      button.disabled = false;
      reportApiError(error, { form, button, inline: form.querySelector('.form-error'), title: 'Não foi possível moderar' });
    }
  });

  questionsEl.addEventListener('submit', async (event) => {
    event.preventDefault();
    const form = event.target;
    if (!form.reportValidity()) return;
    const card = form.closest('[data-id]');
    const button = form.querySelector('[type="submit"]');
    button.disabled = true;
    try {
      await answerQuestion(card.dataset.id, form.elements.namedItem('body').value.trim());
      showToast({ title: 'Pergunta respondida', text: 'O cliente foi avisado.' });
    } catch (error) {
      button.disabled = false;
      reportApiError(error, { form, button, inline: form.querySelector('.form-error'), title: 'Resposta não enviada' });
    }
  });
}
