// Como cada tela reage aos erros da API (contrato §4, tabela de status):
// 422 → cada errors[].message embaixo do campo errors[].field;
// 429 → desativa o botão pelo tempo do Retry-After;
// 412 → "Alguém alterou este item. Recarregue.";
// 5xx → mensagem genérica com o correlationId.
import { showToast } from './toast.js';

const held = new WeakMap();

/** Texto para o usuário a partir de um ApiError (ou de um erro qualquer). */
export function errorMessage(error) {
  const status = error?.status;
  if (status === 0) return 'Sem conexão. Verifique sua internet e tente de novo.';
  if (status === 400) return 'Não foi possível processar o pedido. Confira os dados e tente de novo.';
  if (status === 403) return error.detail || 'Você não tem permissão para fazer isso.';
  if (status === 404) return error.detail || 'Não encontramos o que você procurou.';
  if (status === 409) return error.detail || 'Não foi possível concluir por causa de um conflito.';
  if (status === 412) return 'Alguém alterou este item. Recarregue.';
  if (status === 422) return error.detail || 'Confira os campos destacados.';
  if (status === 429) {
    const wait = error.retryAfter ? ` em ${error.retryAfter} s` : ' daqui a pouco';
    return `Muitas tentativas. Tente de novo${wait}.`;
  }
  if (status >= 500) {
    const code = error.correlationId ? ` Código do erro: ${error.correlationId}.` : '';
    return `Algo deu errado do nosso lado. Tente de novo.${code}`;
  }
  return 'Não foi possível concluir. Tente de novo.';
}

/** Tira as mensagens de erro de campo de um formulário. */
export function clearFieldErrors(form) {
  if (!form) return;
  form.querySelectorAll('.field-error[data-api]').forEach((el) => el.remove());
  form.querySelectorAll('[aria-invalid="true"]').forEach((el) => {
    el.removeAttribute('aria-invalid');
    const ids = (el.getAttribute('aria-describedby') ?? '').split(' ').filter((id) => !id.startsWith('erro-'));
    if (ids.length) el.setAttribute('aria-describedby', ids.join(' '));
    else el.removeAttribute('aria-describedby');
  });
}

/**
 * Coloca cada errors[].message embaixo do campo name=errors[].field.
 * @returns {string[]} mensagens que não acharam campo (vão para o aviso geral)
 */
export function showFieldErrors(form, errors) {
  const leftover = [];
  let first = null;
  errors.forEach(({ field, message }, i) => {
    const input = form?.querySelector(`[name="${CSS.escape(field ?? '')}"]`);
    if (!input) {
      leftover.push(message);
      return;
    }
    const id = `erro-${field}-${i}`;
    const span = document.createElement('span');
    span.className = 'field-error';
    span.dataset.api = '';
    span.id = id;
    span.textContent = message;
    (input.closest('label, .field, .fld') ?? input.parentElement).append(span);
    input.setAttribute('aria-invalid', 'true');
    input.setAttribute('aria-describedby', `${input.getAttribute('aria-describedby') ?? ''} ${id}`.trim());
    first ??= input;
  });
  first?.focus();
  return leftover;
}

/** Desativa o botão por alguns segundos (429), com contagem regressiva no texto. */
export function holdButton(button, seconds) {
  if (!button || !seconds) return;
  clearInterval(held.get(button)?.timer);
  const label = held.get(button)?.label ?? button.textContent;
  let left = seconds;
  button.disabled = true;
  button.setAttribute('aria-disabled', 'true');
  const tick = () => {
    if (left <= 0) {
      clearInterval(held.get(button).timer);
      held.delete(button);
      button.disabled = false;
      button.removeAttribute('aria-disabled');
      button.textContent = label;
      return;
    }
    button.textContent = `Tente de novo em ${left} s`;
    left -= 1;
  };
  held.set(button, { label, timer: setInterval(tick, 1000) });
  tick();
}

/**
 * Trata um erro da API numa tela.
 * @param {unknown} error
 * @param {{ form?: HTMLFormElement, button?: HTMLButtonElement, title?: string,
 *           inline?: HTMLElement, toast?: boolean }} [options]
 *   inline: elemento role="alert" que recebe a mensagem geral (além do toast)
 * @returns {string} a mensagem mostrada
 */
export function reportApiError(error, { form, button, title = 'Não foi possível concluir', inline, toast = true } = {}) {
  if (error?.redirecting) return ''; // já está indo para o login
  if (error?.name === 'AbortError') return '';
  // erro já tratado na tela: aviso no console só com status, tipo e correlationId (nada de dado pessoal)
  console.warn(error?.name === 'ApiError' ? `${error.status} ${error.type} ${error.correlationId}` : error);

  clearFieldErrors(form);
  let message = errorMessage(error);
  if (error?.status === 422 && error.errors?.length) {
    const leftover = showFieldErrors(form, error.errors);
    message = leftover.length ? leftover.join(' ') : 'Confira os campos destacados.';
  }
  if (error?.status === 429) holdButton(button, error.retryAfter ?? 30);

  if (inline) {
    inline.textContent = message;
    inline.hidden = false;
  }
  if (toast) showToast({ type: 'error', title, text: message });
  return message;
}
