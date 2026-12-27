// Visualizador de fotos: a foto inteira no centro da tela, sobre fundo escuro, com navegação.
// Segue PADROES_DE_INTERFACE §3 (janela.js): fecha no ×, no Esc e no toque fora da foto.
import { criar, icone } from '../lib/dom.js'
import { abrirJanela, fecharJanela, prepararJanela } from './janela.js'
import { TrilhoDeFotos } from './trilho-de-fotos.js'

const SENTIDO_DA_TECLA = { ArrowLeft: -1, ArrowRight: 1 }

export class VisualizadorDeFotos {
  #janela
  #titulo
  #contador
  #botoes
  #trilho

  /** @param {{ aoFechar?: (indice: number) => void }} [opcoes]  aoFechar recebe a última foto vista */
  constructor({ aoFechar = () => {} } = {}) {
    const lista = criar('ul', { class: 'photo-track photo-viewer__track', role: 'list' })
    this.#titulo = criar('h2', { class: 'photo-viewer__title', id: 'visualizador-titulo' })
    this.#contador = criar('p', { class: 'photo-viewer__count', 'aria-live': 'polite' })
    this.#botoes = [this.#criarBotao(-1, 'Foto anterior', 'i-chevron-left', 'prev'), this.#criarBotao(1, 'Próxima foto', 'i-chevron-right', 'next')]
    this.#trilho = new TrilhoDeFotos(lista, { aoMudar: (indice) => this.#mostrarContador(indice) })
    this.#janela = this.#criarJanela(lista)

    document.body.append(this.#janela)
    prepararJanela(this.#janela)
    this.#fecharNoFundo(lista)
    this.#navegarPeloTeclado()
    this.#janela.addEventListener('close', () => aoFechar(this.#trilho.indice))
  }

  /** @param {{ titulo: string, fotos: { url: string, alt: string }[], indice?: number }} conteudo */
  abrir({ titulo, fotos, indice = 0 }) {
    this.#titulo.textContent = titulo
    this.#botoes.forEach((botao) => { botao.hidden = fotos.length < 2 })
    // a janela abre antes: fechada, o trilho não tem largura para rolar até a foto
    abrirJanela(this.#janela)
    this.#trilho.mostrar(fotos, indice)
  }

  #criarJanela(lista) {
    const [anterior, proxima] = this.#botoes
    return criar('dialog', { class: 'photo-viewer', id: 'janela-fotos', 'aria-labelledby': 'visualizador-titulo' }, [
      criar('div', { class: 'photo-viewer__inner' }, [
        this.#titulo,
        criar('button', { type: 'button', class: 'icon-btn icon-btn--on-dark photo-viewer__close', 'data-fechar': true, 'aria-label': 'Fechar fotos' }, [icone('i-close')]),
        lista,
        anterior,
        this.#contador,
        proxima,
      ]),
    ])
  }

  #criarBotao(sentido, rotulo, nomeDoIcone, posicao) {
    const botao = criar('button', { type: 'button', class: `icon-btn icon-btn--on-dark photo-viewer__${posicao}`, 'aria-label': rotulo }, [icone(nomeDoIcone)])
    botao.addEventListener('click', () => this.#trilho.andar(sentido))
    return botao
  }

  #mostrarContador(indice) {
    this.#contador.textContent = `Foto ${indice + 1} de ${this.#trilho.total}`
  }

  /** O trilho cobre o fundo da janela: tocar nele, fora da foto, também fecha. */
  #fecharNoFundo(lista) {
    lista.addEventListener('click', (evento) => {
      if (evento.target.tagName !== 'IMG') fecharJanela(this.#janela)
    })
  }

  #navegarPeloTeclado() {
    this.#janela.addEventListener('keydown', (evento) => {
      const sentido = SENTIDO_DA_TECLA[evento.key]
      if (!sentido || this.#trilho.total < 2) return
      evento.preventDefault()
      this.#trilho.andar(sentido)
    })
  }
}
