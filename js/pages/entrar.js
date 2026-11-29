// Entrar (entrar.html): abas Entrar e Criar conta, etapa do código MFA e
// "Esqueci minha senha". Depois de entrar, volta para ?volta= (só caminhos internos,
// validados em js/lib/return-to.js) ou para a conta.
import { getSession, forgotPassword } from '../lib/session.js';
import { returnTarget } from '../lib/return-to.js';
import { setText } from '../lib/dom.js';
import { initAuthForms, initTabs } from '../components/auth-forms.js';
import { reportApiError } from '../components/api-feedback.js';
import { initSiteHeader } from '../components/site-header.js';

const tabsEl = document.querySelector('[data-auth-tabs]');
const tabs = initTabs(tabsEl);
const forms = {
  entrar: document.getElementById('painel-entrar'),
  criar: document.getElementById('painel-criar'),
  codigo: document.getElementById('painel-codigo'),
  esqueci: document.getElementById('painel-esqueci'),
};
const done = document.querySelector('[data-step-view="enviado"]');
const title = document.querySelector('[data-auth-title]');
const lead = document.querySelector('[data-auth-lead]');

const TITLES = {
  entrar: ['Entre na sua ', 'conta', 'Acompanhe suas reservas e compras, receba avisos da loja e avalie a sua moto depois.'],
  criar: ['Crie sua ', 'conta', 'É assim que você acompanha o pedido, recebe avisos e avalia a moto depois.'],
  codigo: ['Verificação em ', 'duas etapas', 'Sua conta pede um código além da senha.'],
  esqueci: ['Esqueci minha ', 'senha', ''],
  enviado: ['Confira seu ', 'e-mail', ''],
};

function setTitle(view) {
  const [text, highlight, sub] = TITLES[view];
  const span = document.createElement('span');
  span.className = 'highlight';
  span.textContent = highlight;
  title.replaceChildren(text, span);
  lead.textContent = sub;
  lead.hidden = !sub;
}

/** Troca a etapa: entrar | criar (com abas) ou codigo | esqueci | enviado (sem abas). */
function show(view) {
  const tabbed = view === 'entrar' || view === 'criar';
  forms.codigo.hidden = true;
  forms.esqueci.hidden = true;
  tabsEl.hidden = !tabbed;
  if (tabbed) {
    tabs.select(view === 'criar' ? 'painel-criar' : 'painel-entrar'); // mostra só o painel da aba
  } else {
    forms.entrar.hidden = true;
    forms.criar.hidden = true;
    if (forms[view]) forms[view].hidden = false;
  }
  done.hidden = view !== 'enviado';
  setTitle(view);
  (forms[view] ?? done).querySelector('input:not([disabled]), button')?.focus();
}

const goBack = () => location.replace(returnTarget());

initAuthForms({
  login: forms.entrar,
  register: forms.criar,
  mfa: forms.codigo,
  onMfa: () => show('codigo'),
  onSignedIn: goBack,
  onRegisteredPending: () => {
    // 202 genérico (e-mail já usado): a API avisa o dono por e-mail; aqui não dizemos nada além disso
    setText(done, '[data-done-text]', 'Enviamos um e-mail para continuar o cadastro. Se você já tiver conta, entre com sua senha.');
    show('enviado');
  },
});

tabsEl.addEventListener('click', (event) => {
  const tab = event.target.closest('[role="tab"]');
  if (tab) setTitle(tab.id === 'tab-criar' ? 'criar' : 'entrar');
});

document.addEventListener('click', (event) => {
  const go = event.target.closest('[data-go]')?.dataset.go;
  if (go) show(go);
});

forms.esqueci.addEventListener('submit', async (event) => {
  event.preventDefault();
  const form = forms.esqueci;
  const error = form.querySelector('.form-error');
  error.hidden = true;
  if (!form.reportValidity()) return;
  const button = form.querySelector('[type="submit"]');
  button.disabled = true;
  try {
    await forgotPassword(form.elements.namedItem('email').value.trim());
    setText(done, '[data-done-text]', 'Se o e-mail estiver cadastrado, você vai receber o link em alguns minutos. Confira também a caixa de spam.');
    show('enviado');
  } catch (err) {
    reportApiError(err, { form, button, inline: error, title: 'Não foi possível enviar o link', toast: false });
  } finally {
    if (!button.hasAttribute('aria-disabled')) button.disabled = false;
  }
});

async function start() {
  initSiteHeader();
  const etapa = new URLSearchParams(location.search).get('etapa');
  const me = await getSession();
  // já logado e sem MFA pendente: não há o que fazer aqui
  if (me && !me.mfaRequired && etapa !== 'codigo') {
    goBack();
    return;
  }
  if (etapa === 'codigo' || me?.mfaRequired) show('codigo');
  else if (etapa === 'esqueci') show('esqueci');
  else if (etapa === 'criar') show('criar');
  else show('entrar');
}

start();
