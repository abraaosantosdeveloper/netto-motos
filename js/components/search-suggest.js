// Sugestões da busca (GET /search/suggest): debounce de 250 ms, mínimo de 2
// caracteres, setas para navegar, Enter na sugestão abre a moto e Enter sem
// sugestão escolhida vai para o catálogo com ?q= (o próprio form faz isso).
// Padrão combobox da WAI-ARIA, com aria-activedescendant.
import { http } from '../lib/http.js';
import { formatBRL } from '../lib/format.js';

const DEBOUNCE_MS = 250;
const MIN_CHARS = 2;
const MAX_CHARS = 60;
const TYPES = { electric: 'Elétrica', combustion: 'A combustão' };
let counter = 0;

/** @param {HTMLFormElement} form */
export function initSearchSuggest(form) {
  const input = form.querySelector('input[type="search"]');
  if (!input) return;
  const id = `sugestoes-${++counter}`;
  const list = document.createElement('ul');
  list.className = 'search-suggest';
  list.id = id;
  list.setAttribute('role', 'listbox');
  list.setAttribute('aria-label', 'Sugestões de motos');
  list.hidden = true;
  const status = document.createElement('p');
  status.className = 'sr-only';
  status.setAttribute('role', 'status');
  form.classList.add('search--suggest');
  form.append(list, status);

  input.setAttribute('role', 'combobox');
  input.setAttribute('aria-autocomplete', 'list');
  input.setAttribute('aria-expanded', 'false');
  input.setAttribute('aria-controls', id);
  input.maxLength = MAX_CHARS;

  let timer = null;
  let controller = null;
  let active = -1;
  let items = [];

  const options = () => [...list.querySelectorAll('[role="option"]')];

  function close() {
    list.hidden = true;
    input.setAttribute('aria-expanded', 'false');
    input.removeAttribute('aria-activedescendant');
    active = -1;
  }

  function highlight(index) {
    const opts = options();
    if (!opts.length) return;
    active = (index + opts.length) % opts.length;
    opts.forEach((opt, i) => opt.setAttribute('aria-selected', String(i === active)));
    input.setAttribute('aria-activedescendant', opts[active].id);
    opts[active].scrollIntoView({ block: 'nearest' });
  }

  function open(model) {
    location.assign(`produto.html?id=${encodeURIComponent(model.id)}`);
  }

  function render(query) {
    list.replaceChildren(...items.map((model, i) => {
      const li = document.createElement('li');
      li.id = `${id}-${i}`;
      li.className = 'search-suggest__option';
      li.setAttribute('role', 'option');
      li.setAttribute('aria-selected', 'false');
      const title = document.createElement('span');
      title.className = 'search-suggest__title';
      title.textContent = model.title;
      const meta = document.createElement('span');
      meta.className = 'search-suggest__meta';
      meta.textContent = `${TYPES[model.type] ?? ''} · ${formatBRL(model.priceCents)}`;
      li.append(title, meta);
      li.addEventListener('mousedown', (event) => event.preventDefault()); // não tira o foco do campo
      li.addEventListener('click', () => open(model));
      return li;
    }));
    if (!items.length) {
      const li = document.createElement('li');
      li.className = 'search-suggest__empty';
      li.textContent = `Nenhuma moto para "${query}". Tecle Enter para ver o catálogo.`;
      list.append(li);
    }
    list.hidden = false;
    input.setAttribute('aria-expanded', 'true');
    active = -1;
    status.textContent = items.length ? `${items.length} sugestões. Use as setas para escolher.` : 'Nenhuma sugestão.';
  }

  async function fetchSuggestions(query) {
    controller?.abort();
    controller = new AbortController();
    try {
      const data = await http.get(`/search/suggest?q=${encodeURIComponent(query)}`, { signal: controller.signal, redirectOn401: false });
      if (input.value.trim() !== query) return; // o usuário já digitou outra coisa
      items = (data.items ?? []).slice(0, 6);
      render(query);
    } catch (error) {
      if (error.name !== 'AbortError') close(); // sem sugestão, a busca normal continua funcionando
    }
  }

  input.addEventListener('input', () => {
    clearTimeout(timer);
    const query = input.value.trim();
    if (query.length < MIN_CHARS) {
      controller?.abort();
      close();
      return;
    }
    timer = setTimeout(() => fetchSuggestions(query), DEBOUNCE_MS);
  });

  input.addEventListener('keydown', (event) => {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      if (list.hidden) return;
      event.preventDefault();
      highlight(active + (event.key === 'ArrowDown' ? 1 : -1));
    } else if (event.key === 'Enter' && !list.hidden && active >= 0 && items[active]) {
      event.preventDefault();
      open(items[active]);
    } else if (event.key === 'Escape' && !list.hidden) {
      event.preventDefault();
      event.stopPropagation(); // não fecha a modal de busca junto
      close();
    }
  });

  input.addEventListener('blur', () => setTimeout(close, 120));
  form.addEventListener('submit', (event) => {
    if (input.value.trim().length < 1) event.preventDefault();
    close();
  });
}
