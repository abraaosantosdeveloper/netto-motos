// Página do veículo: galeria, seletor de cor, "Negociar no WhatsApp", simulação de financiamento,
// descrição, ficha técnica e "Veja também". Ao abrir, conta 1 acesso para "Mais procurados".
// Os links do WhatsApp de cada cor (um por unidade) já vêm prontos da API; a mensagem do financiamento é montada aqui (GUIA §5).
// Todo botão de WhatsApp abre a escolha da unidade (Cabo ou Pte. dos Carvalhos) antes da conversa.
import { buscarVeiculo, buscarVeiculos, registrarAcesso } from '../lib/api.js'
import { criar, criarAmostra, criarFoto, porId, urlSegura } from '../lib/dom.js'
import { celularValido, cpfValido, formatarCelular, formatarCpf, formatarPreco, lerValorEmCentavos } from '../lib/formato.js'
import {
  categoriaDe, ehUsado, estaEmOferta, linhaDeApoio, linhasDaFicha, nomeDaMarca, nomeDoVeiculo, precoAtual, precoFormatado, seloDeDesconto, temFinanciamento, validadeDaOferta,
} from '../lib/veiculo.js'
import { definirCanonico, definirDadosEstruturados, definirDescricao, definirTitulo, enderecoNoSite, naoIndexar } from '../lib/seo.js'
import { abrirEscolhaDeUnidade, criarListaDeUnidades, linksDasUnidades, prepararCabecalho } from '../componentes/cabecalho.js'
import { abrirJanela, fecharJanela, prepararJanela } from '../componentes/janela.js'
import { criarCartao } from '../componentes/cartao-veiculo.js'
import { andar, cabeInteira } from '../componentes/carrossel.js'

const QUANTIDADE_VEJA_TAMBEM = 4
const MAXIMO_DE_FOTOS_NO_SEO = 10
const TEXTO_DA_TROCA = {
  nao: 'Não tenho veículo para a troca.',
  moto: 'Tenho uma moto para dar na troca.',
  carro: 'Tenho um carro para dar na troca.',
}

const parametros = new URLSearchParams(location.search)
const slug = parametros.get('slug')
const corDoCatalogo = (parametros.get('cor') ?? '').toLowerCase()
let veiculo = null
let corEscolhida = null

// ---------- Estados da página ----------

function terminarCarregamento() {
  porId('esqueleto').hidden = true
  document.querySelector('main').setAttribute('aria-busy', 'false')
}

function mostrarIndisponivel(erro) {
  terminarCarregamento()
  porId('indisponivel').hidden = false
  porId('trilha-nome').textContent = 'Indisponível'
  document.title = 'Veículo indisponível · Netto Motos'
  naoIndexar()
  if (erro && erro.status !== 404) {
    porId('indisponivel-titulo').textContent = 'Não foi possível carregar o veículo'
    porId('indisponivel-texto').textContent = erro.message
  }
}

// ---------- Galeria (cada cor tem as próprias fotos: as da bege só aparecem na bege) ----------

function mostrarGaleria(cor) {
  const principal = porId('foto-principal')
  const fotos = cor.fotos.length ? cor.fotos : [{ url: null }]
  const nome = `${nomeDoVeiculo(veiculo)} ${cor.nome}`

  const escolherFoto = (indice) => {
    principal.src = fotos[indice].url ? urlSegura(fotos[indice].url) : './img/placeholders/produto-4x3.svg'
    principal.alt = `${nome}, foto ${indice + 1} de ${fotos.length}`
    porId('miniaturas').querySelectorAll('button').forEach((botao, posicao) => botao.setAttribute('aria-pressed', String(posicao === indice)))
  }

  porId('miniaturas').replaceChildren(...fotos.map((foto, indice) => {
    const botao = criar('button', { type: 'button', class: 'gallery__thumb', 'aria-label': `Ver foto ${indice + 1} de ${fotos.length}`, 'aria-pressed': 'false' }, [
      criarFoto(foto.url, { width: 120, height: 90, loading: 'lazy' }),
    ])
    botao.addEventListener('click', () => escolherFoto(indice))
    return criar('li', {}, [botao])
  }))
  porId('miniaturas').hidden = fotos.length < 2
  porId('miniaturas').scrollLeft = 0
  escolherFoto(0)
  mostrarBotoesDaGaleria()
}

/** Os botões ‹ › só aparecem quando há mais miniaturas do que cabem na faixa. */
function mostrarBotoesDaGaleria() {
  const miniaturas = porId('miniaturas')
  const sobra = !miniaturas.hidden && !cabeInteira(miniaturas)
  document.querySelectorAll('[data-galeria]').forEach((botao) => { botao.hidden = !sobra })
}

function prepararGaleria() {
  const miniaturas = porId('miniaturas')
  document.querySelectorAll('[data-galeria]').forEach((botao) => botao.addEventListener('click', () => {
    andar(miniaturas, Number(botao.dataset.galeria), miniaturas.clientWidth)
  }))
  // a faixa muda de largura ao girar o celular ou redimensionar a janela (e ganha largura quando a página aparece)
  new ResizeObserver(mostrarBotoesDaGaleria).observe(miniaturas)
}

// ---------- Cores (PADROES §8: esgotada desabilitada, primeira com estoque já escolhida) ----------

function escolherCor(cor) {
  corEscolhida = cor
  mostrarGaleria(cor)
  porId('cor-escolhida').textContent = cor.nome
  porId('cores').querySelectorAll('.color-chip').forEach((chip) => chip.setAttribute('aria-pressed', String(chip.dataset.cor === cor.nome)))
  // sem JavaScript (ou antes da escolha), o link leva à primeira unidade
  const [primeira] = linksDaCor(cor)
  porId('negociar').href = urlSegura(primeira.link)
  porId('barra-negociar').href = urlSegura(primeira.link)
}

/** Links da cor por unidade. Enquanto a API não manda "whatsapp", usa a mensagem do antigo linkWhatsapp. */
const linksDaCor = (cor) => cor.whatsapp ?? linksDasUnidades(new URL(cor.linkWhatsapp).searchParams.get('text'))

function prepararNegociar() {
  ['negociar', 'barra-negociar'].forEach((id) => porId(id).addEventListener('click', (evento) => {
    evento.preventDefault()
    abrirEscolhaDeUnidade(linksDaCor(corEscolhida))
  }))
}

function mostrarCores() {
  porId('cores').replaceChildren(...veiculo.cores.map((cor) => {
    const chip = criar('button', {
      type: 'button',
      class: 'color-chip',
      'data-cor': cor.nome,
      'aria-pressed': 'false',
      'aria-disabled': String(!cor.disponivel),
    }, [criarAmostra(cor.hex), cor.nome, !cor.disponivel && criar('span', { class: 'color-chip__out', texto: 'Esgotada' })])
    chip.addEventListener('click', () => cor.disponivel && escolherCor(cor))
    return chip
  }))
  const disponiveis = veiculo.cores.filter((cor) => cor.disponivel)
  escolherCor(disponiveis.find((cor) => cor.nome.toLowerCase() === corDoCatalogo) ?? disponiveis[0])
}

// ---------- Simular financiamento ----------

/** Valor digitado ("5000", "R$ 5.000") no formato da loja; vazio vira R$ 0. */
const valorEmReais = (texto) => formatarPreco(lerValorEmCentavos(texto))

/** Mensagem do WhatsApp, uma informação por linha. Nada disso é salvo pelo site (LGPD: só o necessário para a simulação). */
function mensagemDoFinanciamento(dados) {
  return [
    `Olá! Quero simular o financiamento do ${nomeDoVeiculo(veiculo)} na cor ${corEscolhida.nome} (${precoFormatado(veiculo)}).`,
    `Nome: ${dados.get('nome').trim()}`,
    `CPF: ${formatarCpf(dados.get('cpf'))}`,
    `Celular: ${formatarCelular(dados.get('celular'))}`,
    `Renda mensal aproximada: ${valorEmReais(dados.get('renda'))}`,
    `Entrada: ${valorEmReais(dados.get('entrada'))}, em ${dados.get('parcelas')} parcelas.`,
    TEXTO_DA_TROCA[dados.get('troca')],
  ].join('\n')
}

/** Regra de cada campo conferido aqui, além do "required" do HTML. */
const CONFERENCIAS = {
  cpf: { valido: cpfValido, mensagem: 'Confira o CPF: os números não batem.', formatar: formatarCpf },
  celular: { valido: celularValido, mensagem: 'Informe o celular com DDD, por exemplo (81) 99180-5542.', formatar: formatarCelular },
  renda: { valido: (texto) => lerValorEmCentavos(texto) > 0, mensagem: 'Informe a sua renda mensal aproximada.', formatar: valorEmReais },
}

/** Marca o campo como inválido com a mensagem certa (MDN: setCustomValidity). Válido, mostra já formatado. */
function conferirCampo(campo) {
  const { valido, mensagem, formatar } = CONFERENCIAS[campo.name]
  const ok = campo.value.trim() === '' || valido(campo.value)
  campo.setCustomValidity(ok ? '' : mensagem)
  if (ok && campo.value.trim() !== '') campo.value = formatar(campo.value)
}

function mostrarEtapaDoFinanciamento(etapa) {
  const pronto = etapa === 'pronto'
  porId('financiamento-formulario').hidden = pronto
  porId('financiamento-pronto').hidden = !pronto
  porId('financiamento-voltar').hidden = !pronto
  porId('financiamento-titulo').textContent = pronto ? 'Mensagem pronta' : 'Simular financiamento'
}

function prepararFinanciamento() {
  const janela = porId('janela-financiamento')
  const formulario = porId('financiamento-formulario')
  prepararJanela(janela)

  porId('abrir-financiamento').addEventListener('click', () => {
    porId('financiamento-veiculo').textContent = `${nomeDoVeiculo(veiculo)} · ${corEscolhida.nome} · ${precoFormatado(veiculo)}`
    mostrarEtapaDoFinanciamento('formulario')
    abrirJanela(janela)
  })
  porId('financiamento-voltar').addEventListener('click', () => mostrarEtapaDoFinanciamento('formulario'))

  Object.keys(CONFERENCIAS).forEach((nome) => {
    const campo = formulario.elements[nome]
    campo.addEventListener('change', () => conferirCampo(campo))
    campo.addEventListener('input', () => campo.setCustomValidity(''))
  })

  formulario.addEventListener('submit', (evento) => {
    evento.preventDefault()
    Object.keys(CONFERENCIAS).forEach((nome) => conferirCampo(formulario.elements[nome]))
    if (!formulario.reportValidity()) return
    const mensagem = mensagemDoFinanciamento(new FormData(formulario))
    porId('financiamento-mensagem').textContent = mensagem
    porId('financiamento-unidades').replaceChildren(criarListaDeUnidades(linksDasUnidades(mensagem), () => fecharJanela(janela)))
    mostrarEtapaDoFinanciamento('pronto')
  })
}

// ---------- Textos, preço e ficha ----------

function mostrarDados() {
  const nome = nomeDoVeiculo(veiculo)
  const categoria = categoriaDe(veiculo)
  const emOferta = estaEmOferta(veiculo)

  definirTitulo(`${nome} · Netto Motos`)
  porId('trilha-nome').textContent = nome
  porId('trilha-categoria').textContent = categoria.nome
  porId('trilha-categoria').href = `./catalogo.html?categoria=${veiculo.categoria}`

  porId('categoria').textContent = categoria.singular
  porId('nome').textContent = nome
  porId('apoio').textContent = linhaDeApoio(veiculo)
  porId('preco').textContent = precoFormatado(veiculo)
  porId('barra-preco').textContent = precoFormatado(veiculo)

  porId('preco-antigo').hidden = !emOferta
  porId('validade').hidden = !emOferta
  porId('selo-oferta').hidden = !emOferta
  if (emOferta) {
    porId('preco-antigo').textContent = `De ${formatarPreco(veiculo.precoCentavos)}`
    porId('validade').textContent = validadeDaOferta(veiculo)
    porId('selo-oferta').textContent = seloDeDesconto(veiculo)
  }

  porId('abrir-financiamento').hidden = !temFinanciamento(veiculo)

  porId('secao-sobre').hidden = !veiculo.descricao
  porId('descricao').textContent = veiculo.descricao ?? ''
  porId('ficha').replaceChildren(...linhasDaFicha(veiculo).map(([rotulo, valor]) => criar('div', { class: 'spec-row' }, [
    criar('dt', { texto: rotulo }),
    criar('dd', { texto: valor }),
  ])))
}

// ---------- SEO (Google Search Central: dados estruturados de produto e de navegação estrutural) ----------

/** Product + Offer e BreadcrumbList. Preço em reais com ponto ("15990.00"), como pede o schema.org. Campo vazio some no JSON. */
function dadosEstruturados(endereco) {
  const nome = nomeDoVeiculo(veiculo)
  const categoria = categoriaDe(veiculo)
  const fotos = veiculo.cores.flatMap((cor) => cor.fotos.map((foto) => foto.url)).filter(Boolean).slice(0, MAXIMO_DE_FOTOS_NO_SEO)
  return {
    '@graph': [
      {
        '@type': 'Product',
        name: nome,
        description: veiculo.descricao || undefined,
        image: fotos,
        brand: veiculo.marca ? { '@type': 'Brand', name: nomeDaMarca(veiculo.marca) } : undefined,
        model: veiculo.modelo,
        category: categoria.singular,
        offers: {
          '@type': 'Offer',
          url: endereco,
          priceCurrency: 'BRL',
          price: (precoAtual(veiculo) / 100).toFixed(2),
          priceValidUntil: estaEmOferta(veiculo) ? veiculo.promocaoAte.slice(0, 10) : undefined,
          availability: veiculo.cores.some((cor) => cor.disponivel) ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock',
          itemCondition: ehUsado(veiculo) ? 'https://schema.org/UsedCondition' : 'https://schema.org/NewCondition',
          seller: { '@type': 'Organization', '@id': enderecoNoSite('#loja'), name: 'Netto Motos' },
        },
      },
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Início', item: enderecoNoSite('') },
          { '@type': 'ListItem', position: 2, name: categoria.nome, item: enderecoNoSite(`catalogo.html?categoria=${veiculo.categoria}`) },
          { '@type': 'ListItem', position: 3, name: nome },
        ],
      },
    ],
  }
}

/** Título, descrição, canônico (só o slug: ?cor= é a mesma página) e JSON-LD. */
function mostrarMetadados() {
  const nome = nomeDoVeiculo(veiculo)
  definirDescricao(`${nome}, ${linhaDeApoio(veiculo)}, por ${precoFormatado(veiculo)} na Netto Motos. Veja fotos, cores e ficha técnica e negocie no WhatsApp.`)
  const endereco = definirCanonico('veiculo.html', { slug: veiculo.slug })
  definirDadosEstruturados(dadosEstruturados(endereco))
}

/** Outros veículos da mesma categoria. Se falhar, a seção simplesmente não aparece. */
async function mostrarVejaTambem() {
  try {
    const { itens } = await buscarVeiculos({ categoria: veiculo.categoria })
    const outros = itens.filter((item) => item.slug !== veiculo.slug).slice(0, QUANTIDADE_VEJA_TAMBEM)
    porId('grade-veja-tambem').replaceChildren(...outros.map(criarCartao))
    porId('veja-tambem').hidden = outros.length === 0
  } catch {
    porId('veja-tambem').hidden = true
  }
}

async function iniciar() {
  prepararCabecalho()
  if (!slug) return mostrarIndisponivel()
  try {
    veiculo = await buscarVeiculo(slug)
  } catch (erro) {
    return mostrarIndisponivel(erro)
  }

  mostrarDados()
  mostrarMetadados()
  prepararGaleria()
  mostrarCores()
  prepararNegociar()
  prepararFinanciamento()
  terminarCarregamento()
  porId('veiculo').hidden = false
  porId('barra-compra').hidden = false

  registrarAcesso(slug)
  mostrarVejaTambem()
}

iniciar()
