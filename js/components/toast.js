// Toasts no canto inferior direito (guia §5.5).
import { cloneTemplate, setText } from '../lib/dom.js';

const AUTO_CLOSE_MS = 5000;
const MAX_VISIBLE = 3;

/**
 * @param {{ type?: 'success' | 'error', title: string, text?: string }} options
 */
export function showToast({ type = 'success', title, text }) {
  const region = document.getElementById('toast-region');
  if (!region) return;

  const toast = cloneTemplate('toast-tpl');
  toast.classList.add(`toast--${type}`);
  if (type === 'error') toast.setAttribute('role', 'alert');
  setText(toast, '.toast__title', title);
  setText(toast, '.toast__text', text);

  const close = () => toast.remove();
  toast.querySelector('.toast__close').addEventListener('click', close);

  region.append(toast);
  while (region.children.length > MAX_VISIBLE) region.firstElementChild.remove();

  // erro fica até fechar; sucesso some sozinho, pausando com mouse ou foco
  if (type === 'error') return;
  let timer = setTimeout(close, AUTO_CLOSE_MS);
  const pause = () => clearTimeout(timer);
  const resume = () => { timer = setTimeout(close, AUTO_CLOSE_MS); };
  toast.addEventListener('mouseenter', pause);
  toast.addEventListener('mouseleave', resume);
  toast.addEventListener('focusin', pause);
  toast.addEventListener('focusout', resume);
}
