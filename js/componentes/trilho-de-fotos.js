// Trilho de fotos: uma foto por vez, lado a lado, usado na foto principal e no visualizador.
// O deslizar é a rolagem nativa com encaixe (MDN: scroll-snap-type), a mesma dos carrosséis do site:
// segue o dedo, não atrapalha a rolagem da página e aceita touchpad.
import { criar, criarFoto } from '../lib/dom.js'

const SEM_MOVIMENTO = window.matchMedia('(prefers-reduced-motion: reduce)')

export class TrilhoDeFotos {
  #lista
  #criarConteudo
  #aoMudar
  #fotos = []
  #indice = 0
  #destino = null

  /**
   * @param {HTMLElement} lista  o <ul class="photo-track">
   * @param {object} opcoes
   * @param {(imagem: HTMLImageElement, indice: number) => HTMLElement} [opcoes.criarConteudo]  o que envolve cada foto
   * @param {(indice: number) => void} [opcoes.aoMudar]  roda sempre que outra foto passa a ser a atual
   */
  constructor(lista, { criarConteudo = (imagem) => imagem, aoMudar = () => {} } = {}) {
    this.#lista = lista
    this.#criarConteudo = criarConteudo
    this.#aoMudar = aoMudar

    lista.addEventListener('scroll', () => this.#acompanharRolagem(), { passive: true })
    // a pessoa assumiu a rolagem: o destino do último botão não vale mais
    ;['pointerdown', 'touchstart', 'wheel'].forEach((evento) => lista.addEventListener(evento, () => { this.#destino = null }, { passive: true }))
    // girar o celular ou abrir a página muda a largura: a foto atual continua no lugar
    new ResizeObserver(() => this.#rolarAte(this.#indice, 'auto')).observe(lista)
  }

  get indice() { return this.#indice }
  get total() { return this.#fotos.length }

  /** @param {{ url: string | null, alt: string }[]} fotos */
  mostrar(fotos, indice = 0) {
    this.#fotos = fotos
    this.#lista.replaceChildren(...fotos.map((foto, posicao) => this.#criarItem(foto, posicao)))
    this.irPara(indice, { suave: false })
  }

  /** Vizinha desliza; foto distante troca direto, sem atravessar todas as outras. */
  irPara(indice, { suave = true } = {}) {
    const vizinha = Math.abs(indice - this.#indice) === 1
    this.#definirAtual(indice)
    this.#rolarAte(indice, suave && vizinha && !SEM_MOVIMENTO.matches ? 'smooth' : 'auto')
  }

  /** Passa para a próxima (1) ou a anterior (-1). Dá a volta nas pontas, como os carrosséis do site. */
  andar(sentido) {
    this.irPara((this.#indice + sentido + this.total) % this.total)
  }

  #criarItem(foto, posicao) {
    const imagem = criarFoto(foto.url, { alt: foto.alt, width: 800, height: 600, loading: 'lazy' })
    const item = criar('li', { class: 'photo-track__item is-loading' }, [this.#criarConteudo(imagem, posicao)])
    // se a foto falhar, criarFoto troca pelo marcador cinza, que também dispara "load"
    imagem.addEventListener('load', () => item.classList.remove('is-loading'))
    return item
  }

  #acompanharRolagem() {
    const largura = this.#lista.clientWidth
    if (!largura) return
    const indice = Math.round(this.#lista.scrollLeft / largura)
    if (this.#destino !== null && indice !== this.#destino) return
    this.#destino = null
    if (indice !== this.#indice && indice < this.total) this.#definirAtual(indice)
  }

  #definirAtual(indice) {
    this.#indice = indice
    // a atual e as vizinhas carregam já, para o deslizar não mostrar um espaço vazio
    ;[indice, indice + 1, indice - 1].forEach((posicao) => this.#lista.children[posicao]?.querySelector('img').setAttribute('loading', 'eager'))
    this.#aoMudar(indice)
  }

  #rolarAte(indice, comportamento) {
    const esquerda = indice * this.#lista.clientWidth
    // já está no lugar: não haverá rolagem para confirmar a chegada
    this.#destino = Math.abs(this.#lista.scrollLeft - esquerda) < 1 ? null : indice
    this.#lista.scrollTo({ left: esquerda, behavior: comportamento })
  }
}
