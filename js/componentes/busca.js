// Busca do cabeçalho, igual em todas as páginas.
// Celular e tablet: a lupa abre a busca por cima do site, com o fundo borrado e escuro; os resultados ficam numa coluna.
// Desktop (≥1024px): o campo fica no cabeçalho; ao digitar, uma gaveta desce sobre o conteúdo com os resultados.
// Enter ou "Ver todos" leva ao catálogo com ?busca=. A API procura cada palavra em marca, modelo, versão e ano.
import { buscarVeiculos } from '../lib/api.js'
import { criar, criarFoto, icone, porId } from '../lib/dom.js'
import { enderecoDoVeiculo, linhaDeApoio, nomeDoVeiculo, precoFormatado } from '../lib/veiculo.js'
import { abrirJanela, fecharJanela, prepararJanela } from './janela.js'

const MINIMO_DE_LETRAS = 2
const ESPERA_AO_DIGITAR = 250
const RESULTADOS_VISIVEIS = 6
const ESQUELETOS = 3
export const TAMANHO_MAXIMO_DA_BUSCA = 60
const NO_DESKTOP = window.matchMedia('(min-width: 1024px)')

export const enderecoDaBusca = (termo) => `./catalogo.html?${new URLSearchParams({ busca: termo })}`

const contarResultados = (total) => total === 1 ? '1 resultado' : `${total} resultados`

// ---------- Conteúdo da coluna de resultados ----------

/** Lupa cinza centralizada com um texto embaixo: antes de digitar, sem resultado e erro. */
const criarAviso = (titulo, texto = '') => criar('div', { class: 'search-state' }, [
  icone('i-search', 'icon--xl search-state__icon'),
  criar('p', { class: 'search-state__title', texto: titulo }),
  texto && criar('p', { class: 'search-state__text', texto }),
])

const AVISOS = {
  inicial: () => criarAviso('O que está procurando?'),
  vazio: (termo) => criarAviso(`Nada encontrado para “${termo}”`, 'Tente só a marca ou o modelo, como “Jet” ou “Honda”.'),
  erro: () => criarAviso('Não deu para buscar agora', 'Confira sua internet e tente de novo.'),
}

function criarResultado(veiculo) {
  return criar('li', {}, [
    criar('a', { class: 'search-result', href: enderecoDoVeiculo(veiculo) }, [
      criarFoto(veiculo.capa, { class: 'search-result__img', width: 72, height: 54 }),
      criar('span', { class: 'search-result__text' }, [
        criar('strong', { class: 'search-result__name', texto: nomeDoVeiculo(veiculo) }),
        criar('span', { class: 'search-result__line', texto: linhaDeApoio(veiculo) }),
      ]),
      criar('span', { class: 'search-result__price', texto: precoFormatado(veiculo) }),
    ]),
  ])
}

const criarListaDeResultados = (itens, total, termo) => [
  criar('ul', { class: 'search-results', role: 'list' }, itens.slice(0, RESULTADOS_VISIVEIS).map(criarResultado)),
  total > RESULTADOS_VISIVEIS && criar('a', { class: 'btn btn--outline btn--block search-all', href: enderecoDaBusca(termo), texto: `Ver os ${contarResultados(total)}` }),
].filter(Boolean)

/** Esqueletos no formato das linhas de resultado (PADROES_DE_INTERFACE: lista carrega com esqueleto). */
const criarEsqueletos = () => criar('ul', { class: 'search-results', 'aria-hidden': 'true' }, Array.from({ length: ESQUELETOS }, () => criar('li', { class: 'search-result search-result--skeleton' }, [
  criar('span', { class: 'skeleton search-result__img' }),
  criar('span', { class: 'search-result__text' }, [criar('span', { class: 'skeleton skeleton--line' }), criar('span', { class: 'skeleton skeleton--line skeleton--short' })]),
])))

// ---------- Ligação campo → resultados ----------

/**
 * Espera a pessoa parar de digitar, busca e mostra na área. Resposta que chega atrasada (de um termo antigo) é ignorada.
 * @param {HTMLInputElement} campo
 * @param {HTMLElement} area  onde os resultados aparecem
 * @param {HTMLElement} aviso  texto só para leitor de tela (aria-live), com a contagem
 */
function ligarBusca(campo, area, aviso) {
  let espera
  let ultimoPedido = 0
  let termoMostrado = ''

  const mostrar = (conteudo, textoDoAviso = '') => {
    area.replaceChildren(...[conteudo].flat())
    aviso.textContent = textoDoAviso
  }

  async function buscar(termo, pedido) {
    try {
      const { itens, total } = await buscarVeiculos({ busca: termo })
      if (pedido !== ultimoPedido) return
      return itens.length ? mostrar(criarListaDeResultados(itens, total, termo), contarResultados(total)) : mostrar(AVISOS.vazio(termo), 'Nenhum resultado')
    } catch {
      if (pedido === ultimoPedido) mostrar(AVISOS.erro(), 'Não deu para buscar agora')
    }
  }

  /** Busca o que está no campo; se esse termo já está na tela, não faz nada. */
  function atualizar() {
    const termo = campo.value.trim()
    if (termo === termoMostrado) return
    termoMostrado = termo
    clearTimeout(espera)
    ultimoPedido += 1
    if (termo.length < MINIMO_DE_LETRAS) return mostrar(AVISOS.inicial())
    mostrar(criarEsqueletos(), 'Buscando…')
    const pedido = ultimoPedido
    espera = setTimeout(() => buscar(termo, pedido), ESPERA_AO_DIGITAR)
  }

  campo.addEventListener('input', atualizar)
  mostrar(AVISOS.inicial())
  return atualizar
}

/** Enter com o campo vazio não sai da página; com texto, o formulário vai ao catálogo (?busca=). */
function prepararEnvio(formulario, campo) {
  formulario.addEventListener('submit', (evento) => {
    if (campo.value.trim()) return
    evento.preventDefault()
    campo.focus()
  })
}

const criarCampo = (atributos) => criar('input', {
  type: 'search',
  name: 'busca',
  maxlength: TAMANHO_MAXIMO_DA_BUSCA,
  placeholder: 'Buscar marca, modelo ou ano',
  autocomplete: 'off',
  enterkeyhint: 'search',
  'aria-label': 'Buscar veículos',
  ...atributos,
})

// ---------- Celular e tablet: janela no topo, fundo borrado ----------

function criarJanelaDaBusca() {
  return criar('dialog', { class: 'search-sheet', id: 'janela-busca', 'aria-label': 'Buscar veículos' }, [
    criar('div', { class: 'search-sheet__column' }, [
      criar('form', { class: 'search-sheet__bar', role: 'search', action: './catalogo.html', method: 'get' }, [
        icone('i-search', 'icon--md search-sheet__lens'),
        criarCampo({ id: 'busca-janela', class: 'search-sheet__input' }),
        criar('button', { type: 'button', class: 'icon-btn', 'data-fechar': true, 'aria-label': 'Fechar busca' }, [icone('i-close', 'icon--md')]),
      ]),
      criar('div', { class: 'search-panel', id: 'resultados-janela' }),
      criar('p', { class: 'sr-only', 'aria-live': 'polite', id: 'aviso-janela' }),
    ]),
  ])
}

function prepararJanelaDaBusca() {
  const botao = porId('abrir-busca')
  if (!botao) return
  const janela = criarJanelaDaBusca()
  document.body.append(janela)
  prepararJanela(janela)
  const campo = porId('busca-janela')
  const atualizar = ligarBusca(campo, porId('resultados-janela'), porId('aviso-janela'))
  prepararEnvio(janela.querySelector('form'), campo)

  botao.addEventListener('click', () => {
    abrirJanela(janela)
    botao.setAttribute('aria-expanded', 'true')
    atualizar()
    campo.focus()
  })
  janela.addEventListener('close', () => botao.setAttribute('aria-expanded', 'false'))
}

// ---------- Desktop: campo no cabeçalho e gaveta que desce ----------

function prepararGaveta() {
  const formulario = document.querySelector('.search--header')
  if (!formulario) return
  const campo = formulario.querySelector('input')
  const cabecalho = formulario.closest('.site-header')
  const gaveta = criar('div', { class: 'search-drawer', id: 'gaveta-busca', tabindex: '-1', hidden: true }, [
    criar('div', { class: 'container search-drawer__inner' }, [criar('div', { class: 'search-panel', id: 'resultados-gaveta' })]),
  ])
  const aviso = criar('p', { class: 'sr-only', 'aria-live': 'polite' })
  const fundo = criar('div', { class: 'search-backdrop', hidden: true })
  cabecalho.append(gaveta, aviso)
  document.body.append(fundo)
  const atualizar = ligarBusca(campo, porId('resultados-gaveta'), aviso)
  prepararEnvio(formulario, campo)

  const temTermo = () => campo.value.trim().length >= MINIMO_DE_LETRAS
  const mostrarGaveta = (aberta) => {
    gaveta.hidden = !aberta
    fundo.hidden = !aberta
    campo.setAttribute('aria-expanded', String(aberta))
  }

  campo.addEventListener('input', () => mostrarGaveta(temTermo()))
  campo.addEventListener('focus', () => {
    atualizar()
    mostrarGaveta(temTermo())
  })
  campo.addEventListener('keydown', (evento) => {
    if (evento.key === 'Escape' && !gaveta.hidden) mostrarGaveta(false)
  })
  fundo.addEventListener('click', () => mostrarGaveta(false))
  // o foco saiu do campo e da gaveta (Tab, clique em outro lugar): a gaveta fecha
  cabecalho.addEventListener('focusout', (evento) => {
    if (!formulario.contains(evento.relatedTarget) && !gaveta.contains(evento.relatedTarget)) mostrarGaveta(false)
  })
  // a janela virou desktop com a busca do celular aberta, ou o contrário: fecha a que não vale mais
  NO_DESKTOP.addEventListener('change', () => {
    mostrarGaveta(false)
    fecharJanela(porId('janela-busca'))
  })
}

/** No catálogo, o termo buscado continua escrito nos campos. */
function preencherTermoDaUrl() {
  const termo = new URLSearchParams(location.search).get('busca')?.slice(0, TAMANHO_MAXIMO_DA_BUSCA) ?? ''
  if (!termo) return
  document.querySelectorAll('input[name="busca"]').forEach((campo) => { campo.value = termo })
}

export function prepararBusca() {
  prepararJanelaDaBusca()
  prepararGaveta()
  preencherTermoDaUrl()
}
