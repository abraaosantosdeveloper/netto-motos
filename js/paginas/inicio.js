// Início: Ofertas, Mais procurados (carrossel deitado) e Marcas, a partir de GET /api/inicio.
import { buscarInicio } from '../lib/api.js'
import { LOGOS_DAS_MARCAS, MARCAS } from '../lib/catalogo.js'
import { criar, criarLogoDaMarca, porId } from '../lib/dom.js'
import { prepararCabecalho } from '../componentes/cabecalho.js'
import {
  criarCartao, criarCartaoDestaque, criarEsqueletos, criarEsqueletosDestaque, criarEstadoDeErro,
} from '../componentes/cartao-veiculo.js'

const QUANTIDADE_DE_ESQUELETOS = 4

const ofertas = porId('ofertas')
const maisProcurados = porId('mais-procurados')

function mostrarCarregando() {
  ofertas.replaceChildren(...criarEsqueletos(QUANTIDADE_DE_ESQUELETOS))
  maisProcurados.replaceChildren(...criarEsqueletosDestaque(QUANTIDADE_DE_ESQUELETOS))
  ofertas.setAttribute('aria-busy', 'true')
  maisProcurados.setAttribute('aria-busy', 'true')
}

/** Seção sem veículos some: o Início não mostra lista vazia. */
function preencherSecao(secao, lista, veiculos, criarItem) {
  secao.hidden = veiculos.length === 0
  lista.replaceChildren(...veiculos.map(criarItem))
  lista.setAttribute('aria-busy', 'false')
}

async function carregarVitrine() {
  mostrarCarregando()
  try {
    const inicio = await buscarInicio()
    preencherSecao(porId('secao-ofertas'), ofertas, inicio.ofertas, criarCartao)
    preencherSecao(porId('secao-mais-procurados'), maisProcurados, inicio.maisProcurados, criarCartaoDestaque)
  } catch (erro) {
    ofertas.replaceChildren(criarEstadoDeErro(erro, carregarVitrine))
    ofertas.setAttribute('aria-busy', 'false')
    porId('secao-mais-procurados').hidden = true
  }
}

function prepararCarrossel() {
  document.querySelectorAll('[data-rolar]').forEach((botao) => {
    botao.addEventListener('click', () => {
      const sentido = Number(botao.dataset.rolar)
      maisProcurados.scrollBy({ left: sentido * maisProcurados.clientWidth * 0.9, behavior: 'smooth' })
    })
  })
}

/** Marcas da lista fixa, com o logo de img/marcas/ (ou as iniciais, para marca ainda sem logo). */
function mostrarMarcas() {
  porId('marcas').replaceChildren(...Object.entries(MARCAS).map(([slug, nome]) => criar('li', {}, [
    criar('a', { class: 'brand-tile', href: `./catalogo.html?marca=${slug}` }, [
      criarLogoDaMarca(nome, LOGOS_DAS_MARCAS[slug], 'brand-tile__mark'),
      criar('span', { class: 'brand-tile__name', texto: nome }),
    ]),
  ])))
}

prepararCabecalho()
prepararCarrossel()
mostrarMarcas()
carregarVitrine()
