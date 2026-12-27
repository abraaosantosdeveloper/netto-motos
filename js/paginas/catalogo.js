// Catálogo: filtros por categoria, preço, marca e cor (PADROES_DE_INTERFACE §5), lista paginada com "Carregar mais".
// Os filtros moram na URL (?categoria=moto&faixa=ate-20-mil&marca=honda&cor=Vermelha), então o link pode ser compartilhado.
// Desktop: lateral aplicada na hora. Celular: janela com chips, que só vale ao tocar em "Ver N veículos".
// Marcas: no máximo 5 por categoria e "Ver todas", que mostra só as marcas do contexto (nada de Ford em motos).
import { buscarCores, buscarVeiculos } from '../lib/api.js'
import { CATEGORIAS, FAIXAS_DE_PRECO, GRUPOS_DE_MARCAS, LOGOS_DAS_MARCAS, MARCAS, MARCAS_NO_FILTRO, MARCAS_POR_CATEGORIA } from '../lib/catalogo.js'
import { criar, criarAmostra, criarLogoDaMarca, icone, porId } from '../lib/dom.js'
import { definirCanonico, definirDescricao, definirTitulo } from '../lib/seo.js'
import { TAMANHO_MAXIMO_DA_BUSCA } from '../componentes/busca.js'
import { prepararCabecalho } from '../componentes/cabecalho.js'
import { abrirJanela, fecharJanela, prepararJanela } from '../componentes/janela.js'
import { criarCartao, criarEsqueletos, criarEstado, criarEstadoDeErro } from '../componentes/cartao-veiculo.js'

const ESQUELETOS_POR_PAGINA = 6
const SEM_FILTROS = { busca: '', categoria: '', faixa: '', marca: '', cor: '' }
const TAMANHO_MAXIMO_DA_COR = 40

/** Opções fixas de categoria e preço (marca e cor têm montagem própria). */
const OPCOES = {
  categoria: { todas: 'Todas', lista: Object.fromEntries(Object.entries(CATEGORIAS).map(([chave, { nome }]) => [chave, nome])) },
  faixa: { todas: 'Qualquer valor', lista: Object.fromEntries(Object.entries(FAIXAS_DE_PRECO).map(([chave, { nome }]) => [chave, nome])) },
}

/** Nome que o chip mostra para cada filtro escolhido. */
const ROTULOS = {
  busca: (valor) => `“${valor}”`,
  categoria: (valor) => CATEGORIAS[valor].nome,
  faixa: (valor) => FAIXAS_DE_PRECO[valor].nome,
  marca: (valor) => MARCAS[valor],
  cor: (valor) => valor,
}

const TITULOS_DA_JANELA = { filtros: 'Filtros', marcas: 'Marcas' }

const grade = porId('grade')
const botaoCarregarMais = porId('carregar-mais')
const janelaFiltros = porId('janela-filtros')
const janelaMarcas = porId('janela-marcas')

// ---------- Regras dos filtros ----------

const marcaCabeNaCategoria = (marca, categoria) => !categoria || MARCAS_POR_CATEGORIA[categoria].includes(marca)

const primeiraCategoriaDaMarca = (marca) => Object.keys(MARCAS_POR_CATEGORIA).find((categoria) => MARCAS_POR_CATEGORIA[categoria].includes(marca)) ?? ''

/** Marca sempre anda com a categoria dela; marca que não existe na categoria escolhida sai do filtro. */
function normalizar(escolha) {
  const categoria = escolha.categoria || (escolha.marca ? primeiraCategoriaDaMarca(escolha.marca) : '')
  return { ...escolha, categoria, marca: marcaCabeNaCategoria(escolha.marca, categoria) ? escolha.marca : '' }
}

/** Troca um filtro. Escolher uma marca leva junto a categoria do grupo onde ela foi tocada. */
function mudarFiltro(escolha, nome, valor, categoriaDaMarca = '') {
  const nova = nome === 'marca' && valor ? { ...escolha, marca: valor, categoria: categoriaDaMarca } : { ...escolha, [nome]: valor }
  return normalizar(nova)
}

/**
 * { nome, categoria, marcas } de cada grupo do contexto: só a categoria escolhida, ou todos os grupos.
 * Sem categoria, a marca tocada num grupo leva a 1ª categoria dele (motos novas); a lateral troca para usadas.
 */
const gruposDeMarcas = (categoria) => (categoria
  ? [{ nome: CATEGORIAS[categoria].nome, categoria, marcas: MARCAS_POR_CATEGORIA[categoria] }]
  : GRUPOS_DE_MARCAS.map(({ nome, categorias, marcas }) => ({ nome, categoria: categorias[0], marcas }))
).filter(({ marcas }) => marcas.length > 0)

/** Categoria sem marcas no filtro (bikes elétricas): o bloco "Marca" some. */
const temFiltroDeMarca = (categoria) => gruposDeMarcas(categoria).length > 0

/** As 5 primeiras da categoria, mais a escolhida se ela estiver além delas. */
function marcasVisiveis(marcas, escolhida) {
  const primeiras = marcas.slice(0, MARCAS_NO_FILTRO)
  return marcas.includes(escolhida) && !primeiras.includes(escolhida) ? [...primeiras, escolhida] : primeiras
}

const temMaisMarcas = (categoria) => gruposDeMarcas(categoria).some(({ marcas }) => marcas.length > MARCAS_NO_FILTRO)

/** Valor fora da lista fixa é ignorado (a API responderia 400); hasOwn, e não "in", para "constructor" não passar por categoria. Busca e cor são texto livre, então só limitamos o tamanho. */
function lerFiltrosDaUrl() {
  const parametros = new URLSearchParams(location.search)
  const lido = (nome, aceita) => (aceita(parametros.get(nome) ?? '') ? parametros.get(nome) : '')
  return normalizar({
    busca: (parametros.get('busca') ?? '').trim().slice(0, TAMANHO_MAXIMO_DA_BUSCA),
    categoria: lido('categoria', (valor) => Object.hasOwn(CATEGORIAS, valor)),
    faixa: lido('faixa', (valor) => Object.hasOwn(FAIXAS_DE_PRECO, valor)),
    marca: lido('marca', (valor) => Object.hasOwn(MARCAS, valor)),
    cor: lido('cor', (valor) => valor.trim().length > 0 && valor.length <= TAMANHO_MAXIMO_DA_COR),
  })
}

let filtros = lerFiltrosDaUrl()
let rascunho = { ...filtros }
let paginaAtual = 1

function gravarFiltrosNaUrl() {
  const parametros = new URLSearchParams(Object.entries(filtros).filter(([, valor]) => valor))
  history.replaceState(null, '', parametros.size ? `?${parametros}` : location.pathname)
}

/** Filtros da tela → parâmetros da API. */
function parametrosDaApi(escolha, pagina = 1) {
  const faixa = FAIXAS_DE_PRECO[escolha.faixa] ?? {}
  return { busca: escolha.busca, categoria: escolha.categoria, marca: escolha.marca, cor: escolha.cor, precoMinimo: faixa.precoMinimo, precoMaximo: faixa.precoMaximo, pagina }
}

const nomesEscolhidos = (escolha) => Object.entries(escolha).filter(([, valor]) => valor).map(([nome, valor]) => ROTULOS[nome](valor))

/** Logo pequeno + nome, nos filtros de marca. Bike elétrica não usa logo de marca: só o raio do sprite. */
const rotuloDaMarca = (marca, categoria) => [
  categoria === 'bike_eletrica' ? icone('i-electric', 'icon--sm filter-logo') : criarLogoDaMarca(MARCAS[marca], LOGOS_DAS_MARCAS[marca], 'filter-logo'),
  MARCAS[marca],
]

const contarVeiculos = (total) => total === 1 ? '1 veículo' : `${total} veículos`

// ---------- Cores (vêm da API, uma vez por categoria) ----------

const coresPorCategoria = new Map()

function coresDa(categoria) {
  if (!coresPorCategoria.has(categoria)) coresPorCategoria.set(categoria, buscarCores(categoria).catch(() => []))
  return coresPorCategoria.get(categoria)
}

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
    grade.append(...resultado.itens.map((veiculo, posicao) => criarCartao(veiculo, posicao, filtros.cor)))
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
  limpar.addEventListener('click', () => aplicarFiltros(SEM_FILTROS))
  return criarEstado({ imagem: 'sem-resultados', titulo: 'Nenhum veículo com esses filtros', texto: 'Tente outra faixa de preço, marca ou cor.', acao: limpar })
}

// ---------- Cabeçalho, chips e lateral (desktop) ----------

/** Descrição de cada página de categoria; sem categoria, a do catálogo inteiro. */
const DESCRICOES = {
  '': 'Motos novas e usadas, bikes elétricas e carros usados à venda em Pernambuco. Filtre por categoria, preço, marca e cor e negocie no WhatsApp.',
  moto: 'Motos novas à venda em Pernambuco: Shineray, Honda, Yamaha e mais. Veja fotos, cores e preço e negocie no WhatsApp.',
  moto_usada: 'Motos usadas à venda em Pernambuco. Veja fotos, ano, km e preço e negocie direto no WhatsApp.',
  bike_eletrica: 'Bikes elétricas à venda em Pernambuco. Veja fotos, cores, autonomia e preço e negocie no WhatsApp.',
  carro: 'Carros usados à venda em Pernambuco. Veja fotos, ano, km e preço e negocie direto no WhatsApp.',
}

/**
 * SEO: categoria e marca formam páginas próprias ("motos Honda"); faixa de preço e cor são só recortes,
 * então o canônico os deixa de fora e o Google junta esses endereços na página da categoria/marca.
 */
function mostrarMetadados() {
  definirDescricao(DESCRICOES[filtros.categoria])
  definirCanonico('catalogo.html', { categoria: filtros.categoria, marca: filtros.marca })
}

function mostrarFiltrosEscolhidos() {
  const categoria = CATEGORIAS[filtros.categoria]
  const titulo = categoria?.nome ?? (filtros.busca ? 'Resultados da busca' : 'Catálogo')
  porId('titulo-catalogo').textContent = titulo
  porId('trilha').textContent = titulo
  // na aba e no Google a marca entra no título ("Motos novas Honda"); o h1 continua só com a categoria
  definirTitulo(`${[titulo, MARCAS[filtros.marca]].filter(Boolean).join(' ')} · Netto Motos`)
  mostrarMetadados()

  const nomes = nomesEscolhidos(filtros)
  const chips = (nomes.length ? nomes : ['Todos os veículos']).map((nome) => criar('li', { class: 'applied__chip', texto: nome }))
  porId('chips-celular').replaceChildren(...chips)
  porId('chips-desktop').replaceChildren(...chips.map((chip) => chip.cloneNode(true)))
  porId('limpar-lateral').hidden = nomes.length === 0
}

const criarOpcao = (nome, valor, rotulo, marcada, extras = {}) => criar('label', { class: 'check' }, [
  criar('input', { type: 'radio', name: nome, value: valor, checked: marcada, ...extras }),
  ...[rotulo].flat(),
])

function montarLateral() {
  for (const [nome, { todas, lista }] of Object.entries(OPCOES)) {
    const itens = [['', todas], ...Object.entries(lista)].map(([valor, rotulo]) => criarOpcao(nome, valor, rotulo, filtros[nome] === valor))
    porId(`lateral-${nome}`).replaceChildren(...itens)
  }

  const semCategoria = !filtros.categoria
  const grupos = gruposDeMarcas(filtros.categoria).flatMap(({ nome, categoria, marcas }) => [
    semCategoria && criar('p', { class: 'filters__group', texto: nome }),
    ...marcasVisiveis(marcas, filtros.marca).map((marca) => criarOpcao('marca', marca, rotuloDaMarca(marca, categoria), filtros.marca === marca && filtros.categoria === categoria, { 'data-categoria': categoria })),
  ]).filter(Boolean)
  porId('lateral-marca').replaceChildren(criarOpcao('marca', '', 'Todas', !filtros.marca), ...grupos)
  porId('lateral-ver-marcas').hidden = !temMaisMarcas(filtros.categoria)
  porId('lateral-marca').closest('fieldset').hidden = !temFiltroDeMarca(filtros.categoria)

  montarCoresDaLateral()
}

async function montarCoresDaLateral() {
  const cores = await coresDa(filtros.categoria)
  const itens = cores.map(({ nome, hex }) => criarOpcao('cor', nome, [criarAmostra(hex), nome], filtros.cor.toLowerCase() === nome.toLowerCase()))
  porId('lateral-cor').replaceChildren(criarOpcao('cor', '', 'Todas', !filtros.cor), ...itens)
  porId('lateral-cor').closest('fieldset').hidden = cores.length === 0
}

// ---------- "Ver todas" as marcas ----------

const tituloDasMarcas = (categoria) => (categoria ? `Marcas de ${CATEGORIAS[categoria].nome.toLowerCase()}` : 'Todas as marcas')

/** Todas as marcas do contexto, divididas por categoria. Usado na janela (desktop) e na etapa da janela de filtros (celular). */
function criarListaDeMarcas(escolha, prefixo, aoEscolher) {
  return gruposDeMarcas(escolha.categoria).map(({ nome, categoria, marcas }) => {
    const rotulo = `${prefixo}-${categoria}`
    const pilulas = marcas.map((marca) => {
      const pilula = criar('button', { type: 'button', class: 'pill', 'aria-pressed': String(escolha.marca === marca && escolha.categoria === categoria) }, rotuloDaMarca(marca, categoria))
      pilula.addEventListener('click', () => aoEscolher(categoria, marca))
      return pilula
    })
    return criar('div', { class: 'sheet-group' }, [
      criar('span', { class: 'sheet-group__label', id: rotulo, texto: nome }),
      criar('div', { class: 'sheet-group__pills', role: 'group', 'aria-labelledby': rotulo }, pilulas),
    ])
  })
}

function abrirTodasAsMarcas() {
  porId('janela-marcas-titulo').textContent = tituloDasMarcas(filtros.categoria)
  porId('lista-todas-marcas').replaceChildren(...criarListaDeMarcas(filtros, 'todas-marcas', async (categoria, marca) => {
    await fecharJanela(janelaMarcas)
    aplicarFiltros(mudarFiltro(filtros, 'marca', marca, categoria))
  }))
  abrirJanela(janelaMarcas)
}

// ---------- Janela de filtros (celular), com a etapa "Marcas" dentro dela ----------

let contagemPendente = null

function irParaEtapa(etapa) {
  janelaFiltros.querySelectorAll('[data-etapa]').forEach((bloco) => { bloco.hidden = bloco.dataset.etapa !== etapa })
  porId('janela-filtros-titulo').textContent = etapa === 'marcas' ? tituloDasMarcas(rascunho.categoria) : TITULOS_DA_JANELA[etapa]
  porId('janela-voltar').hidden = etapa === 'filtros'
}

function trocarRascunho(nome, valor, categoriaDaMarca) {
  rascunho = mudarFiltro(rascunho, nome, valor, categoriaDaMarca)
  montarJanela()
  contarRascunho()
}

const criarPilula = (rotulo, escolhida, aoTocar) => {
  const pilula = criar('button', { type: 'button', class: 'pill', 'aria-pressed': String(escolhida) }, [rotulo].flat())
  pilula.addEventListener('click', aoTocar)
  return pilula
}

function montarJanela() {
  for (const [nome, { todas, lista }] of Object.entries(OPCOES)) {
    const pilulas = [['', todas], ...Object.entries(lista)].map(([valor, rotulo]) => criarPilula(rotulo, rascunho[nome] === valor, () => trocarRascunho(nome, valor)))
    porId(`janela-${nome}`).replaceChildren(...pilulas)
  }

  const semCategoria = !rascunho.categoria
  const grupos = gruposDeMarcas(rascunho.categoria).flatMap(({ nome, categoria, marcas }) => [
    semCategoria && criar('span', { class: 'sheet-group__sub', texto: nome }),
    ...marcasVisiveis(marcas, rascunho.marca).map((marca) => criarPilula(rotuloDaMarca(marca, categoria), rascunho.marca === marca && rascunho.categoria === categoria, () => trocarRascunho('marca', marca, categoria))),
  ]).filter(Boolean)
  porId('janela-marca').replaceChildren(criarPilula('Todas', !rascunho.marca, () => trocarRascunho('marca', '')), ...grupos)
  porId('janela-ver-marcas').hidden = !temMaisMarcas(rascunho.categoria)
  porId('janela-marca').closest('.sheet-group').hidden = !temFiltroDeMarca(rascunho.categoria)

  porId('janela-todas-marcas').replaceChildren(...criarListaDeMarcas(rascunho, 'etapa-marcas', (categoria, marca) => {
    trocarRascunho('marca', marca, categoria)
    irParaEtapa('filtros')
  }))

  montarCoresDaJanela()
}

async function montarCoresDaJanela() {
  const cores = await coresDa(rascunho.categoria)
  const pilulas = cores.map(({ nome, hex }) => criarPilula([criarAmostra(hex), nome], rascunho.cor.toLowerCase() === nome.toLowerCase(), () => trocarRascunho('cor', nome)))
  porId('janela-cor').replaceChildren(criarPilula('Todas', !rascunho.cor, () => trocarRascunho('cor', '')), ...pilulas)
  porId('janela-cor').closest('.sheet-group').hidden = cores.length === 0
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
  irParaEtapa('filtros')
  montarJanela()
  contarRascunho()
  abrirJanela(janelaFiltros)
}

// ---------- Aplicar ----------

function aplicarFiltros(novosFiltros) {
  filtros = normalizar(novosFiltros)
  gravarFiltrosNaUrl()
  mostrarFiltrosEscolhidos()
  montarLateral()
  carregarPagina(1)
}

function prepararEventos() {
  porId('filtros-lateral').addEventListener('change', ({ target }) => aplicarFiltros(mudarFiltro(filtros, target.name, target.value, target.dataset.categoria)))
  porId('limpar-lateral').addEventListener('click', () => aplicarFiltros(SEM_FILTROS))
  porId('lateral-ver-marcas').addEventListener('click', abrirTodasAsMarcas)
  botaoCarregarMais.addEventListener('click', () => carregarPagina(paginaAtual + 1))
  prepararJanela(janelaMarcas)

  document.querySelectorAll('[data-abrir-filtros]').forEach((botao) => botao.addEventListener('click', abrirFiltros))
  prepararJanela(janelaFiltros)
  porId('janela-voltar').addEventListener('click', () => irParaEtapa('filtros'))
  porId('janela-ver-marcas').addEventListener('click', () => irParaEtapa('marcas'))
  porId('janela-limpar').addEventListener('click', () => {
    rascunho = { ...SEM_FILTROS }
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
gravarFiltrosNaUrl() // a URL fica igual ao filtro que vale (ex.: marca de bike sai)
mostrarFiltrosEscolhidos()
montarLateral()
carregarPagina(1)
