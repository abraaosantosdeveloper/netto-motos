// Entrar: só o administrador da loja (e-mail + senha, depois o código de 6 dígitos enviado por e-mail).
// Clientes não têm conta. Depois do código, vai para o painel.
import { getSession, signIn, verifyCode } from '../lib/session.js';
import { reportApiError, clearFieldErrors } from '../components/api-feedback.js';

const formPass = document.getElementById('form-senha');
const formCode = document.getElementById('form-codigo');
const title = document.querySelector('[data-title]');
const sub = document.querySelector('[data-sub]');
let emailHint = 'a******@nettomotos.com.br';

function show(step) {
  const code = step === 'codigo';
  formPass.hidden = code;
  formCode.hidden = !code;
  title.textContent = code ? 'Confirme o código' : 'Entrar no painel';
  sub.textContent = code
    ? `Enviamos um código para ${emailHint}. Vale por 10 minutos.`
    : 'Cadastre e edite os veículos da vitrine.';
  (code ? formCode : formPass).querySelector('input')?.focus();
}

/** Roda a ação com o botão travado e mostra o erro dentro do formulário. */
async function submit(form, action, errorTitle) {
  const button = form.querySelector('[type="submit"]');
  const error = form.querySelector('.form-error');
  error.hidden = true;
  clearFieldErrors(form);
  if (!form.reportValidity()) return;
  button.disabled = true;
  try {
    await action();
  } catch (err) {
    if (err?.status === 401) {
      error.textContent = err.detail || 'E-mail ou senha incorretos.';
      error.hidden = false;
    } else {
      reportApiError(err, { form, button, inline: error, title: errorTitle, toast: false });
    }
  } finally {
    if (!button.hasAttribute('aria-disabled')) button.disabled = false;
  }
}

formPass.addEventListener('submit', (event) => {
  event.preventDefault();
  submit(formPass, async () => {
    const data = new FormData(formPass);
    const result = await signIn({ email: String(data.get('email')).trim(), password: String(data.get('password')) });
    formPass.elements.namedItem('password').value = ''; // a senha não fica no campo depois de enviada
    if (result.emailHint) emailHint = result.emailHint;
    show('codigo');
  }, 'Não foi possível entrar');
});

formCode.elements.namedItem('code').addEventListener('input', (event) => {
  const digits = event.target.value.replace(/\D/g, '').slice(0, 6);
  event.target.value = digits.length > 3 ? `${digits.slice(0, 3)} ${digits.slice(3)}` : digits;
});

formCode.addEventListener('submit', (event) => {
  event.preventDefault();
  submit(formCode, async () => {
    await verifyCode(String(new FormData(formCode).get('code')).replace(/\s/g, ''));
    location.replace('./painel.html');
  }, 'Código não confirmado');
});

document.querySelector('[data-back]').addEventListener('click', () => show('senha'));

(async function start() {
  const me = await getSession();
  if (me && !me.mfaRequired) location.replace('./painel.html'); // já está dentro
  else if (me?.mfaRequired || new URLSearchParams(location.search).get('etapa') === 'codigo') show('codigo');
  else show('senha');
})();
