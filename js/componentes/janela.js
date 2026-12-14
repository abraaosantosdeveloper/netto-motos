// Janela (PADROES_DE_INTERFACE §3) sobre o <dialog> nativo (MDN: HTMLDialogElement.showModal).
// Entra subindo e para no centro; sai descendo em ~0,24 s em TODA forma de fechar (×, Esc, toque fora, salvar).
// O que acontece depois de fechar (aviso, troca de tela) só roda quando a janela já saiu.

const SEM_MOVIMENTO = window.matchMedia('(prefers-reduced-motion: reduce)')

export function abrirJanela(janela) {
  janela.classList.remove('is-closing')
  janela.showModal()
}

/** Fecha com a animação de saída. Devolve uma Promise que resolve quando a janela sumiu. */
export function fecharJanela(janela) {
  if (!janela.open) return Promise.resolve()
  if (SEM_MOVIMENTO.matches) {
    janela.close()
    return Promise.resolve()
  }
  janela.classList.add('is-closing')
  return new Promise((resolver) => {
    janela.addEventListener('animationend', () => {
      janela.classList.remove('is-closing')
      janela.close()
      resolver()
    }, { once: true })
  })
}

/** Liga os jeitos de fechar: botões [data-fechar], tecla Esc e toque no fundo escurecido. */
export function prepararJanela(janela) {
  janela.querySelectorAll('[data-fechar]').forEach((botao) => botao.addEventListener('click', () => fecharJanela(janela)))

  // Esc dispara "cancel": trocamos o fechamento seco pela animação
  janela.addEventListener('cancel', (evento) => {
    evento.preventDefault()
    fecharJanela(janela)
  })

  // o clique no fundo chega com o próprio <dialog> como alvo
  janela.addEventListener('click', (evento) => {
    if (evento.target === janela) fecharJanela(janela)
  })
}
