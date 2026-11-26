// Modal de busca do celular. Usa <dialog> nativo: foco preso dentro,
// Esc fecha e o foco volta sozinho para o botão da lupa.
const DESKTOP = window.matchMedia('(min-width: 768px)');

export function initSearchDialog() {
  const dialog = document.getElementById('search-dialog');
  const toggle = document.getElementById('search-toggle');
  if (!(dialog instanceof HTMLDialogElement) || !toggle) return;

  const input = dialog.querySelector('input[type="search"]');

  toggle.addEventListener('click', () => {
    dialog.showModal();
    input.focus();
  });

  dialog.querySelector('.search-dialog__close').addEventListener('click', () => dialog.close());

  // toque no fundo escurecido (fora da caixa) fecha
  dialog.addEventListener('click', (event) => {
    const box = dialog.getBoundingClientRect();
    const outside = event.clientY > box.bottom || event.clientY < box.top;
    if (event.target === dialog && outside) dialog.close();
  });

  // se a tela crescer com a modal aberta, a barra do cabeçalho assume
  DESKTOP.addEventListener('change', (event) => {
    if (event.matches && dialog.open) dialog.close();
  });
}
