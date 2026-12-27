// Galeria da página do veículo: foto principal (desliza para o lado), miniaturas e visualizador expandido.
import { criar, criarFoto, porId } from '../lib/dom.js'
import { andar, cabeInteira } from './carrossel.js'
import { TrilhoDeFotos } from './trilho-de-fotos.js'
import { VisualizadorDeFotos } from './visualizador-de-fotos.js'

export class Galeria {
  #principal = porId('fotos')
  #contador = porId('contador-fotos')
  #miniaturas = porId('miniaturas')
  #botoes = document.querySelectorAll('[data-galeria]')
  #trilho
  #visualizador
  #titulo = ''
  #fotos = []

  constructor() {
    this.#trilho = new TrilhoDeFotos(this.#principal, {
      criarConteudo: (imagem, indice) => this.#criarBotaoDeAmpliar(imagem, indice),
      aoMudar: (indice) => this.#marcarAtual(indice),
    })
    this.#visualizador = new VisualizadorDeFotos({ aoFechar: (indice) => this.#voltarDoVisualizador(indice) })
    this.#botoes.forEach((botao) => botao.addEventListener('click', () => {
      andar(this.#miniaturas, Number(botao.dataset.galeria), this.#miniaturas.clientWidth)
    }))
    // a faixa muda de largura ao girar o celular ou redimensionar a janela (e ganha largura quando a página aparece)
    new ResizeObserver(() => this.#mostrarBotoes()).observe(this.#miniaturas)
  }

  /**
   * @param {string} titulo  nome do veículo com a cor
   * @param {{ url: string }[]} fotos  sem foto cadastrada, aparece o marcador cinza
   */
  mostrar(titulo, fotos) {
    const lista = fotos.length ? fotos : [{ url: null }]
    this.#titulo = titulo
    this.#fotos = lista.map(({ url }, indice) => ({ url, alt: `${titulo}, foto ${indice + 1} de ${lista.length}` }))
    this.#miniaturas.replaceChildren(...this.#fotos.map((foto, indice) => this.#criarMiniatura(foto, indice)))
    this.#miniaturas.hidden = this.#fotos.length < 2
    this.#contador.hidden = this.#fotos.length < 2
    this.#trilho.mostrar(this.#fotos)
    this.#mostrarBotoes()
  }

  #criarBotaoDeAmpliar(imagem, indice) {
    const botao = criar('button', { type: 'button', class: 'gallery__zoom', 'aria-haspopup': 'dialog', disabled: !this.#fotos[indice].url }, [
      imagem,
      criar('span', { class: 'sr-only', texto: ' (ampliar)' }),
    ])
    botao.addEventListener('click', () => this.#visualizador.abrir({ titulo: this.#titulo, fotos: this.#fotos, indice }))
    return botao
  }

  #criarMiniatura(foto, indice) {
    const botao = criar('button', { type: 'button', class: 'gallery__thumb', 'aria-label': `Ver foto ${indice + 1} de ${this.#fotos.length}`, 'aria-pressed': 'false' }, [
      criarFoto(foto.url, { width: 120, height: 90, loading: 'lazy' }),
    ])
    botao.addEventListener('click', () => this.#trilho.irPara(indice))
    return criar('li', {}, [botao])
  }

  /** Miniatura marcada, contador e foco do teclado acompanham a foto da tela. */
  #marcarAtual(indice) {
    this.#contador.textContent = `${indice + 1} de ${this.#fotos.length}`
    this.#miniaturas.querySelectorAll('button').forEach((botao, posicao) => botao.setAttribute('aria-pressed', String(posicao === indice)))
    this.#principal.querySelectorAll('button').forEach((botao, posicao) => { botao.tabIndex = posicao === indice ? 0 : -1 })
    this.#revelarMiniatura(indice)
  }

  /** Rola só a faixa (scrollIntoView rolaria a página junto). */
  #revelarMiniatura(indice) {
    const faixa = this.#miniaturas.getBoundingClientRect()
    const miniatura = this.#miniaturas.children[indice].getBoundingClientRect()
    if (miniatura.left < faixa.left) this.#miniaturas.scrollBy({ left: miniatura.left - faixa.left })
    else if (miniatura.right > faixa.right) this.#miniaturas.scrollBy({ left: miniatura.right - faixa.right })
  }

  /** A página fica na última foto vista, com o foco nela. */
  #voltarDoVisualizador(indice) {
    this.#trilho.irPara(indice, { suave: false })
    this.#principal.children[indice].querySelector('button').focus({ preventScroll: true })
  }

  /** Os botões ‹ › só aparecem quando há mais miniaturas do que cabem na faixa. */
  #mostrarBotoes() {
    const sobra = !this.#miniaturas.hidden && !cabeInteira(this.#miniaturas)
    this.#botoes.forEach((botao) => { botao.hidden = !sobra })
  }
}
