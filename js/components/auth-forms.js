// Formulários de acesso, usados em entrar.html e na etapa Identificação da
// reserva/finalização: Entrar (e-mail ou CPF + senha), Criar conta, código MFA
// e o botão "mostrar senha". Os nomes dos campos são os do contrato (6.1).
import { signIn, signUp, verifyMfa } from '../lib/session.js';
import { reportApiError, clearFieldErrors } from './api-feedback.js';

/** Liga todos os botões [data-password-toggle] dentro de root. */
export function initPasswordToggles(root = document) {
  root.querySelectorAll('[data-password-toggle]').forEach((button) => {
    const input = button.closest('.password')?.querySelector('input');
    const use = button.querySelector('use');
    if (!input) return;
    button.addEventListener('click', () => {
      const show = input.type === 'password';
      input.type = show ? 'text' : 'password';
      button.setAttribute('aria-pressed', String(show));
      button.setAttribute('aria-label', show ? 'Ocultar senha' : 'Mostrar senha');
      use?.setAttribute('href', `./img/sprite.svg#${show ? 'i-eye-off' : 'i-eye'}`);
      input.focus();
    });
  });
}

function formError(form) {
  return form.querySelector('.form-error');
}

/**
 * Envio comum: limpa erros, bloqueia o botão, chama a ação e trata o erro.
 * @param {HTMLFormElement} form
 * @param {() => Promise<void>} action
 */
async function submit(form, action, title) {
  const button = form.querySelector('[type="submit"]');
  const error = formError(form);
  if (error) error.hidden = true;
  clearFieldErrors(form);
  if (!form.reportValidity()) return;
  button.disabled = true;
  try {
    await action();
  } catch (err) {
    // 401 do login: a API sempre responde "E-mail/CPF ou senha incorretos" (sem dizer qual)
    const message = err?.status === 401 ? (err.detail || 'E-mail/CPF ou senha incorretos.') : null;
    if (message && error) {
      error.textContent = message;
      error.hidden = false;
      form.querySelector('[name="password"]')?.focus();
    } else {
      reportApiError(err, { form, button, inline: error, title, toast: !error });
    }
  } finally {
    if (!button.hasAttribute('aria-disabled')) button.disabled = false;
  }
}

/**
 * @param {{ login?: HTMLFormElement, register?: HTMLFormElement, mfa?: HTMLFormElement,
 *           onSignedIn: (me: any) => void, onMfa: () => void, onRegisteredPending?: () => void }} options
 *   onMfa: o login pediu o código (mostra o formulário de MFA)
 *   onRegisteredPending: cadastro respondeu 202 (e-mail já usado; a API avisa o dono por e-mail)
 */
export function initAuthForms({ login, register, mfa, onSignedIn, onMfa, onRegisteredPending }) {
  [login, register, mfa].forEach((form) => form && initPasswordToggles(form));

  login?.addEventListener('submit', (event) => {
    event.preventDefault();
    submit(login, async () => {
      const data = new FormData(login);
      const result = await signIn({ login: String(data.get('login')).trim(), password: String(data.get('password')) });
      login.elements.namedItem('password').value = ''; // a senha não fica no campo depois de enviada
      if (result.mfaRequired) onMfa();
      else onSignedIn(result);
    }, 'Não foi possível entrar');
  });

  register?.addEventListener('submit', (event) => {
    event.preventDefault();
    submit(register, async () => {
      const data = new FormData(register);
      const me = await signUp({
        fullName: String(data.get('fullName')).trim(),
        email: String(data.get('email')).trim(),
        phone: String(data.get('phone')).trim(),
        cpf: String(data.get('cpf')).replace(/\D/g, ''),
        city: String(data.get('city') ?? '').trim(),
        password: String(data.get('password')),
        acceptTerms: data.get('acceptTerms') === 'on',
      });
      register.elements.namedItem('password').value = '';
      if (me) onSignedIn(me);
      else onRegisteredPending?.();
    }, 'Não foi possível criar a conta');
  });

  if (mfa) {
    const useRecovery = mfa.querySelector('[data-mfa-recovery]');
    const codeField = mfa.querySelector('[data-mfa-code]');
    const recoveryField = mfa.querySelector('[data-mfa-recovery-field]');
    useRecovery?.addEventListener('click', () => {
      const toRecovery = recoveryField.hidden;
      recoveryField.hidden = !toRecovery;
      codeField.hidden = toRecovery;
      recoveryField.querySelector('input').disabled = !toRecovery;
      codeField.querySelector('input').disabled = toRecovery;
      useRecovery.textContent = toRecovery ? 'Usar o código do app' : 'Usar um código de recuperação';
      (toRecovery ? recoveryField : codeField).querySelector('input').focus();
    });
    mfa.addEventListener('submit', (event) => {
      event.preventDefault();
      submit(mfa, async () => {
        const data = new FormData(mfa);
        const me = await verifyMfa({
          code: data.get('code') ? String(data.get('code')).replace(/\s/g, '') : undefined,
          recoveryCode: data.get('recoveryCode') ? String(data.get('recoveryCode')).trim() : undefined,
        });
        onSignedIn(me);
      }, 'Código não confirmado');
    });
  }
}

/** Abas Entrar / Criar conta (padrão WAI-ARIA tabs, com setas). */
export function initTabs(tablist) {
  const tabs = [...tablist.querySelectorAll('[role="tab"]')];
  const select = (tab) => {
    tabs.forEach((t) => {
      const on = t === tab;
      t.setAttribute('aria-selected', String(on));
      t.tabIndex = on ? 0 : -1;
      document.getElementById(t.getAttribute('aria-controls')).hidden = !on;
    });
  };
  tabs.forEach((tab, i) => {
    tab.addEventListener('click', () => select(tab));
    tab.addEventListener('keydown', (event) => {
      const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
      if (!step) return;
      const next = tabs[(i + step + tabs.length) % tabs.length];
      select(next);
      next.focus();
    });
  });
  return { select: (id) => select(tabs.find((t) => t.getAttribute('aria-controls') === id) ?? tabs[0]) };
}
