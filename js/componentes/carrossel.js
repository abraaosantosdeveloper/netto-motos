// Carrossel de "Mais procurados": passa sozinho e, no fim da lista, volta ao começo (botões também dão a volta).
// Qualquer interação (botão, deslizar, rolar, teclado, mouse em cima) pausa a passagem automática;
// ela volta depois de alguns segundos sem mexer. Com "reduzir movimento" ligado no aparelho, não passa sozinho.
const INTERVALO_MS = 4500
const PAUSA_APOS_INTERACAO_MS = 8000
const FOLGA_PX = 4

const SEM_MOVIMENTO = window.matchMedia('(prefers-reduced-motion: reduce)')

/** Largura de um cartão + o espaço entre eles: a passagem automática anda um cartão por vez. */
function larguraDeUmCartao(lista) {
  const primeiro = lista.firstElementChild
  if (!primeiro) return lista.clientWidth
  return primeiro.getBoundingClientRect().width + parseFloat(getComputedStyle(lista).columnGap || '0')
}

export const estaNoFim = (lista) => lista.scrollLeft + lista.clientWidth >= lista.scrollWidth - FOLGA_PX
const estaNoComeco = (lista) => lista.scrollLeft <= FOLGA_PX
export const cabeInteira = (lista) => lista.scrollWidth <= lista.clientWidth + FOLGA_PX

/** Anda "passo" px no sentido pedido; passando do fim volta ao começo, e antes do começo vai ao fim. */
export function andar(lista, sentido, passo) {
  const comportamento = SEM_MOVIMENTO.matches ? 'auto' : 'smooth'
  if (sentido > 0 && estaNoFim(lista)) return lista.scrollTo({ left: 0, behavior: comportamento })
  if (sentido < 0 && estaNoComeco(lista)) return lista.scrollTo({ left: lista.scrollWidth, behavior: comportamento })
  lista.scrollBy({ left: sentido * passo, behavior: comportamento })
}

/**
 * @param {HTMLElement} lista  o <ul class="carousel">
 * @param {NodeListOf<HTMLButtonElement>} botoes  botões com data-rolar="-1" ou "1"
 */
export function prepararCarrossel(lista, botoes) {
  let proximoPasso = Date.now() + INTERVALO_MS
  let mouseEmCima = false
  let naTela = false

  const pausar = () => { proximoPasso = Date.now() + PAUSA_APOS_INTERACAO_MS }

  botoes.forEach((botao) => botao.addEventListener('click', () => {
    pausar()
    andar(lista, Number(botao.dataset.rolar), lista.clientWidth * 0.9)
  }))

  // deslizar no celular, roda do mouse/touchpad e teclado dentro da lista contam como interação
  ;['pointerdown', 'touchstart', 'wheel', 'keydown', 'focusin'].forEach((evento) => lista.addEventListener(evento, pausar, { passive: true }))
  lista.addEventListener('mouseenter', () => { mouseEmCima = true })
  lista.addEventListener('mouseleave', () => {
    mouseEmCima = false
    pausar()
  })

  // só passa sozinho enquanto a seção está visível na tela
  new IntersectionObserver(([entrada]) => { naTela = entrada.isIntersecting }, { threshold: 0.5 }).observe(lista)

  // confere 4x por segundo; quando não pode andar (fora da tela, aba escondida, mouse em cima, foco na lista),
  // o próximo passo fica sempre um intervalo inteiro à frente
  setInterval(() => {
    const agora = Date.now()
    const impedido = SEM_MOVIMENTO.matches || document.hidden || !naTela || mouseEmCima || cabeInteira(lista) || lista.contains(document.activeElement)
    if (impedido) proximoPasso = Math.max(proximoPasso, agora + INTERVALO_MS)
    if (impedido || agora < proximoPasso) return
    proximoPasso = agora + INTERVALO_MS
    andar(lista, 1, larguraDeUmCartao(lista))
  }, 250)
}
