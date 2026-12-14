// Catálogo: filtros por categoria, preço e marca (PADROES_DE_INTERFACE §5), lista paginada com "Carregar mais".
// Os filtros moram na URL (?categoria=moto&faixa=ate-20-mil&marca=honda), então o link pode ser compartilhado.
// Desktop: lateral aplicada na hora. Celular: janela com chips, que só vale ao tocar em "Ver N veículos".
import { buscarVeiculos } from '../lib/api.js'
import { CATEGORIAS, FAIXAS_DE_PRECO, MARCAS } from '../lib/catalogo.js'
import { criar, porId } from '../lib/dom.js'
import { prepararCabecalho } from '../componentes/cabecalho.js'
import { abrirJanela, fecharJanela, prepararJanela } from '../componentes/janela.js'
import { criarCartao, criarEsqueletos, criarEstado, criarEstadoDeErro } from '../componentes/cartao-veiculo.js'

const ESQUELETOS_POR_PAGINA = 6

/** Cada filtro: o nome da opção "todas" e a lista fixa de onde vêm as outras. */
const FILTROS = {
  categoria: { todas: 'Todas', opcoes: Object.fromEntries(Object.entries(CATEGORIAS).map(([chave, { nome }]) => [chave, nome])) },
  faixa: { todas: 'Qualquer valor', opcoes: Object.fromEntries(Object.entries(FAIXAS_DE_PRECO).map(([chave, { nome }]) => [chave, nome])) },
  marca: { todas: 'Todas', opcoes: MARCAS },
}

const grade = porId('grade')
const botaoCarregarMais = porId('carregar-mais')
const janelaFiltros = porId('janela-filtros')

let filtros = lerFiltrosDaUrl()
let rascunho = { ...filtros }
let paginaAtual = 1

/** Valor fora da lista fixa é ignorado (a API responderia 400). */
function lerFiltrosDaUrl() {
  const parametros = new URLSearchParams(location.search)
  return Object.fromEntries(Object.entries(FILTROS).map(([nome, { opcoes }]) => {
    const valor = parametros.get(nome) ?? ''
    return [nome, valor in opcoes ? valor : '']
  }))
}

function gravarFiltrosNaUrl() {
  const parametros = new URLSearchParams(Object.entries(filtros).filter(([, valor]) => valor))
  history.replaceState(null, '', parametros.size ? `?${parametros}` : location.pathname)
}

/** Filtros da tela → parâmetros da API. */
function parametrosDaApi(escolha, pagina = 1) {
  const faixa = FAIXAS_DE_PRECO[escolha.faixa] ?? {}
  return { categoria: escolha.categoria, marca: escolha.marca, precoMinimo: faixa.precoMinimo, precoMaximo: faixa.precoMaximo, pagina }
}

const nomesEscolhidos = (escolha) => Object.entries(escolha).filter(([, valor]) => valor).map(([nome, valor]) => FILTROS[nome].opcoes[valor])

const contarVeiculos = (total) => total === 1 ? '1 veículo' : `${total} veículos`

// ---------- Lista ----------

async function carregarPagina(pagina) {
  const primeiraPagina = pagina === 1
  grade.setAttribute('aria-busy', 'true')
  botaoCarregarMais.hidden = true
  const esqueletos = criarEsqueletos(ESQUELETOS_POR_PAGINA)
  primeiraPagina ? grade.replaceChildren(...esqueletos) : grade.append(...esqueletos)

  try {
    const resultado = await buscarVeiculos(parametrosDaApi(filtros, pagina))
    esqueletos.forEach((esqueleto) => esqueleto.remove())
    grade.append(...resultado.itens.map((veiculo, posicao) => criarCartao(veiculo, posicao)))
    if (resultado.total === 0) grade.replaceChildren(criarEstadoVazio())
    porId('contagem').textContent = contarVeiculos(resultado.total)
    paginaAtual = pagina
    botaoCarregarMais.hidden = resultado.pagina * resultado.porPagina >= resultado.total
  } catch (erro) {
    esqueletos.forEach((esqueleto) => esqueleto.remove())
    grade.append(criarEstadoDeErro(erro, () => carregarPagina(pagina)))
    porId('contagem').textContent = ''
  } finally {
    grade.setAttribute('aria-busy', 'false')
  }
}

function criarEstadoVazio() {
  const limpar = criar('button', { type: 'button', class: 'btn btn--outline', texto: 'Limpar filtros' })
  limpar.addEventListener('click', () => aplicarFiltros({ categoria: '', faixa: '', marca: '' }))
  return criarEstado({ imagem: 'sem-resultados', titulo: 'Nenhum veículo com esses filtros', texto: 'Tente outra faixa de preço ou outra marca.', acao: limpar })
}

// ---------- Cabeçalho, chips e lateral ----------

function mostrarFiltrosEscolhidos() {
  const categoria = CATEGORIAS[filtros.categoria]
  const titulo = categoria?.nome ?? 'Catálogo'
  porId('titulo-catalogo').textContent = titulo
  porId('trilha').textContent = titulo
  document.title = `${titulo} · Netto Motos`

  const nomes = nomesEscolhidos(filtros)
  const chips = (nomes.length ? nomes : ['Todos os veículos']).map((nome) => criar('li', { class: 'applied__chip', texto: nome }))
  porId('chips-celular').replaceChildren(...chips)
  porId('chips-desktop').replaceChildren(...chips.map((chip) => chip.cloneNode(true)))
  porId('limpar-lateral').hidden = nomes.length === 0
}

function montarLateral() {
  for (const [nome, { todas, opcoes }] of Object.entries(FILTROS)) {
    const itens = [['', todas], ...Object.entries(opcoes)].map(([valor, rotulo]) => criar('label', { class: 'check' }, [
      criar('input', { type: 'radio', name: nome, value: valor, checked: filtros[nome] === valor }),
      rotulo,
    ]))
    porId(`lateral-${nome}`).replaceChildren(...itens)
  }
}

// ---------- Janela de filtros (celular) ----------

let contagemPendente = null

function montarJanela() {
  for (const [nome, { todas, opcoes }] of Object.entries(FILTROS)) {
    const chips = [['', todas], ...Object.entries(opcoes)].map(([valor, rotulo]) => {
      const chip = criar('button', { type: 'button', class: 'pill', 'aria-pressed': String(rascunho[nome] === valor), texto: rotulo })
      chip.addEventListener('click', () => {
        rascunho = { ...rascunho, [nome]: valor }
        montarJanela()
        contarRascunho()
      })
      return chip
    })
    porId(`janela-${nome}`).replaceChildren(...chips)
  }
}

/** "Ver N veículos": pergunta à API quantos veículos o rascunho traria, antes de aplicar. */
async function contarRascunho() {
  const aplicar = porId('janela-aplicar')
  aplicar.textContent = 'Contando…'
  contagemPendente?.abort()
  const controle = new AbortController()
  contagemPendente = controle
  try {
    const { total } = await buscarVeiculos(parametrosDaApi(rascunho))
    if (!controle.signal.aborted) aplicar.textContent = `Ver ${contarVeiculos(total)}`
  } catch {
    if (!controle.signal.aborted) aplicar.textContent = 'Ver veículos'
  }
}

function abrirFiltros() {
  rascunho = { ...filtros }
  montarJanela()
  contarRascunho()
  abrirJanela(janelaFiltros)
}

// ---------- Aplicar ----------

function aplicarFiltros(novosFiltros) {
  filtros = { ...novosFiltros }
  gravarFiltrosNaUrl()
  mostrarFiltrosEscolhidos()
  montarLateral()
  carregarPagina(1)
}

function prepararEventos() {
  porId('filtros-lateral').addEventListener('change', (evento) => aplicarFiltros({ ...filtros, [evento.target.name]: evento.target.value }))
  porId('limpar-lateral').addEventListener('click', () => aplicarFiltros({ categoria: '', faixa: '', marca: '' }))
  botaoCarregarMais.addEventListener('click', () => carregarPagina(paginaAtual + 1))

  document.querySelectorAll('[data-abrir-filtros]').forEach((botao) => botao.addEventListener('click', abrirFiltros))
  prepararJanela(janelaFiltros)
  porId('janela-limpar').addEventListener('click', () => {
    rascunho = { categoria: '', faixa: '', marca: '' }
    montarJanela()
    contarRascunho()
  })
  porId('janela-aplicar').addEventListener('click', async () => {
    await fecharJanela(janelaFiltros)
    aplicarFiltros(rascunho)
  })
}

prepararCabecalho()
prepararEventos()
mostrarFiltrosEscolhidos()
montarLateral()
carregarPagina(1)
