// Redefinir senha (redefinir-senha.html?token=...).
// O token vale 30 min e é de uso único (contrato §3): ele sai da barra de endereço
// na hora, antes de qualquer requisição, fica só nesta variável e vai no corpo do POST.
import { resetPassword } from '../lib/session.js';
import { initPasswordToggles } from '../components/auth-forms.js';
import { reportApiError, clearFieldErrors } from '../components/api-feedback.js';
import { initSiteHeader } from '../components/site-header.js';

const url = new URL(location.href);
const token = url.searchParams.get('token') ?? new URLSearchParams(url.hash.slice(1)).get('token');
url.searchParams.delete('token');
url.hash = '';
history.replaceState(null, '', `${url.pathname}${url.search}`);

const form = document.getElementById('redefinir-form');
const done = document.querySelector('[data-reset-done]');
const invalid = document.querySelector('[data-reset-invalid]');

function showInvalid(message) {
  form.hidden = true;
  invalid.hidden = false;
  if (message) invalid.querySelector('[data-invalid-text]').textContent = message;
  invalid.querySelector('a').focus();
}

initPasswordToggles(form);

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  const error = form.querySelector('.form-error');
  error.hidden = true;
  clearFieldErrors(form);
  if (!form.reportValidity()) return;
  const password = form.elements.namedItem('password').value;
  if (password !== form.elements.namedItem('confirm').value) {
    error.textContent = 'As duas senhas precisam ser iguais.';
    error.hidden = false;
    form.elements.namedItem('confirm').focus();
    return;
  }
  const button = form.querySelector('[type="submit"]');
  button.disabled = true;
  try {
    await resetPassword({ token, password });
    form.reset();
    form.hidden = true;
    done.hidden = false;
    done.querySelector('a').focus();
  } catch (err) {
    // link vencido, usado ou inválido: não adianta tentar de novo com o mesmo token
    if (err?.status === 400 || err?.status === 404 || err?.status === 410) showInvalid(err.detail);
    else reportApiError(err, { form, button, inline: error, title: 'Não foi possível salvar a senha', toast: false });
  } finally {
    if (!button.hasAttribute('aria-disabled')) button.disabled = false;
  }
});

if (!token) showInvalid();
initSiteHeader();
