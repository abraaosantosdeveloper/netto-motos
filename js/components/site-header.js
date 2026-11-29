// Cabeçalho da loja, igual em todas as páginas: busca com sugestões, "Entrar" ou
// "Olá, nome" com o menu da conta (Sair), botão do painel para a equipe e os links
// do WhatsApp. Cada página chama initSiteHeader() uma vez.
import { getSession, onSessionChange, isStaff, signOut } from '../lib/session.js';
import { loginUrl } from '../lib/return-to.js';
import { initSearchDialog } from './search-dialog.js';
import { initSearchSuggest } from './search-suggest.js';
import { initWhatsAppLinks } from './whatsapp-link.js';
import { showToast } from './toast.js';

function icon(name, size = '') {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('class', `icon ${size}`.trim());
  svg.setAttribute('aria-hidden', 'true');
  const use = document.createElementNS(ns, 'use');
  use.setAttribute('href', `./img/sprite.svg#${name}`);
  svg.append(use);
  return svg;
}

function menuItem(content) {
  const li = document.createElement('li');
  li.append(content);
  return li;
}

function link(href, text) {
  const a = document.createElement('a');
  a.className = 'account-menu__item';
  a.href = href;
  a.textContent = text;
  return a;
}

/** Troca o "Entrar" do cabeçalho pelo menu da conta (ou volta a ser "Entrar"). */
function renderAccount(slot, me) {
  const adminLink = document.getElementById('admin-link');
  if (adminLink) adminLink.hidden = !isStaff(me);

  if (!me) {
    const a = document.createElement('a');
    a.className = 'header-link';
    a.href = loginUrl();
    a.append(icon('i-user'));
    const span = document.createElement('span');
    span.textContent = 'Entrar';
    a.append(span);
    slot.replaceChildren(a);
    return;
  }

  const wrap = document.createElement('div');
  wrap.className = 'account-menu';
  const toggle = document.createElement('button');
  toggle.type = 'button';
  toggle.className = 'header-link account-menu__toggle';
  toggle.setAttribute('aria-expanded', 'false');
  toggle.setAttribute('aria-controls', 'account-menu-list');
  const label = document.createElement('span');
  label.textContent = `Olá, ${me.displayName || me.name.split(' ')[0]}`;
  toggle.append(icon('i-user'), label, icon('i-chevron-down', 'icon--sm'));

  const list = document.createElement('ul');
  list.className = 'account-menu__list';
  list.id = 'account-menu-list';
  list.setAttribute('role', 'list');
  list.hidden = true;
  list.append(menuItem(link('./conta.html', 'Minha conta')), menuItem(link('./conta.html#compras', 'Minhas compras')));
  if (isStaff(me)) list.append(menuItem(link('./painel.html', 'Painel administrativo')));
  const out = document.createElement('button');
  out.type = 'button';
  out.className = 'account-menu__item account-menu__item--danger';
  out.textContent = 'Sair';
  list.append(menuItem(out));

  const close = () => {
    list.hidden = true;
    toggle.setAttribute('aria-expanded', 'false');
  };
  toggle.addEventListener('click', () => {
    const open = list.hidden;
    list.hidden = !open;
    toggle.setAttribute('aria-expanded', String(open));
    if (open) list.querySelector('a, button')?.focus();
  });
  wrap.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !list.hidden) {
      close();
      toggle.focus();
    }
  });
  document.addEventListener('click', (event) => {
    if (!wrap.contains(event.target)) close();
  });
  wrap.addEventListener('focusout', (event) => {
    if (!wrap.contains(event.relatedTarget)) close();
  });
  out.addEventListener('click', async () => {
    out.disabled = true;
    try {
      await signOut();
      location.assign('./');
    } catch {
      out.disabled = false;
      showToast({ type: 'error', title: 'Não foi possível sair', text: 'Verifique sua conexão e tente de novo.' });
    }
  });

  wrap.append(toggle, list);
  slot.replaceChildren(wrap);
}

export async function initSiteHeader() {
  initSearchDialog();
  document.querySelectorAll('form[role="search"]').forEach(initSearchSuggest);
  initWhatsAppLinks();

  const slot = document.getElementById('account-slot');
  if (!slot) return;
  // visitante já vê "Entrar" apontando para o login com o caminho de volta
  slot.querySelector('a.header-link')?.setAttribute('href', loginUrl());
  renderAccount(slot, await getSession());
  onSessionChange((me) => renderAccount(slot, me));
}
