// Montagem segura de HTML: dados da API entram só por textContent e atributos, nunca por innerHTML.
// Referências: MDN Document.createElement, Node.textContent e Element.setAttribute.

const SVG = 'http://www.w3.org/2000/svg'

/**
 * criar('a', { class: 'btn', href: '/x', texto: 'Ver' }, [filho])
 * Atributo null, undefined ou false não é escrito; true vira atributo vazio.
 */
export function criar(tag, atributos = {}, filhos = []) {
  const elemento = document.createElement(tag)
  for (const [nome, valor] of Object.entries(atributos)) {
    if (valor === null || valor === undefined || valor === false) continue
    if (nome === 'texto') elemento.textContent = String(valor)
    else elemento.setAttribute(nome, valor === true ? '' : String(valor))
  }
  elemento.append(...filhos.filter(Boolean))
  return elemento
}

/** Ícone do sprite: <svg class="icon"><use href="./img/sprite.svg#i-car"/></svg> */
export function icone(nome, tamanho = '') {
  const svg = document.createElementNS(SVG, 'svg')
  svg.setAttribute('class', `icon ${tamanho}`.trim())
  svg.setAttribute('aria-hidden', 'true')
  const uso = document.createElementNS(SVG, 'use')
  uso.setAttribute('href', `./img/sprite.svg#${nome}`)
  svg.append(uso)
  return svg
}

/** Aceita só https ou o próprio site. Nunca javascript: ou data: vindos da API. */
export function urlSegura(url) {
  try {
    const endereco = new URL(url, document.baseURI)
    return endereco.protocol === 'https:' || endereco.origin === location.origin ? endereco.href : '#'
  } catch {
    return '#'
  }
}

/** Link de conversa do WhatsApp: só https://wa.me. Qualquer outro endereço vindo da API vira '#'. */
export function urlDoWhatsapp(url) {
  const endereco = urlSegura(url)
  return endereco.startsWith('https://wa.me/') ? endereco : '#'
}

/** Imagem que troca para o marcador cinza se a foto falhar ao carregar. */
export function criarFoto(url, atributos = {}) {
  const MARCADOR = './img/placeholders/produto-4x3.svg'
  const foto = criar('img', { alt: '', decoding: 'async', ...atributos })
  foto.addEventListener('error', () => { foto.src = MARCADOR }, { once: true })
  foto.src = url ? urlSegura(url) : MARCADOR
  return foto
}

/** Bolinha com a cor cadastrada (hex). Vai por CSSOM, porque a CSP não aceita o atributo style no HTML. */
export function criarAmostra(hex) {
  const amostra = criar('span', { class: 'swatch', 'aria-hidden': 'true' })
  amostra.style.setProperty('--cor', hex)
  return amostra
}

/**
 * Logo da marca (decorativo: o nome sempre aparece ao lado). Sem arquivo, ou se ele falhar, ficam as iniciais.
 * @param {string} nome  nome da marca, para as iniciais
 * @param {string | undefined} arquivo  arquivo em img/marcas/
 */
export function criarLogoDaMarca(nome, arquivo, classe = 'brand-logo') {
  const iniciais = criar('span', { class: `${classe} ${classe}--iniciais`, 'aria-hidden': 'true', texto: nome.slice(0, 2).toUpperCase() })
  if (!arquivo) return iniciais
  const logo = criar('img', { class: classe, src: `./img/marcas/${arquivo}`, alt: '', width: 256, height: 256, loading: 'lazy', decoding: 'async' })
  logo.addEventListener('error', () => logo.replaceWith(iniciais), { once: true })
  return logo
}

export const porId = (id) => document.getElementById(id)
